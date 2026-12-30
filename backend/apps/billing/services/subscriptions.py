"""Assinaturas: cartão via API de Assinaturas do Mercado Pago; PIX com fatura individual por ciclo.

PIX não possui débito automático aqui: a cada ciclo é emitida uma nova cobrança com QR Code próprio.
"""

import calendar
import logging
from datetime import date, timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.billing.models import Contract, Invoice, Notification, Payment, PaymentStatusHistory, Subscription, SubscriptionInvoice
from apps.core.exceptions import BusinessError
from apps.core.models import SystemSettings
from apps.core.money import to_money
from apps.gateway.mercadopago import payments as mp_payments
from apps.gateway.mercadopago import subscriptions as mp_subs
from apps.gateway.mercadopago.client import MercadoPagoClient, MercadoPagoError

from .notifications import notify
from .payments import confirm_payment, transition

logger = logging.getLogger("skytechpay")


def add_period(start: date, frequency: int, frequency_type: str) -> date:
    if frequency_type == "days":
        return start + timedelta(days=frequency)
    month = start.month - 1 + frequency
    year = start.year + month // 12
    month = month % 12 + 1
    day = min(start.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def create_subscription(*, customer, service, method, card_token=None, payer_email=None, start_date=None, amount=None):
    if not service.is_recurring:
        raise BusinessError("O serviço selecionado não é recorrente.")
    if service.status != service.Status.ACTIVE:
        raise BusinessError("Serviço inativo.")
    if method not in (Subscription.Method.CARD, Subscription.Method.PIX):
        raise BusinessError("Método inválido para assinatura.")
    start_date = start_date or timezone.localdate()
    if start_date < timezone.localdate():
        raise BusinessError("A data de início não pode estar no passado.")
    amount = to_money(amount if amount not in (None, "") else service.price)
    if customer.subscriptions.filter(service=service, status__in=["pending", "active", "paused"]).exists():
        raise BusinessError("O cliente já possui assinatura ativa deste serviço.", http_status=409)

    with transaction.atomic():
        contract = Contract.objects.create(customer=customer, service=service, price=amount, start_date=start_date)
        sub = Subscription.objects.create(
            customer=customer,
            service=service,
            contract=contract,
            amount=amount,
            frequency=service.frequency,
            frequency_type=service.frequency_type,
            method=method,
            start_date=start_date,
            next_billing_date=start_date,
            status=Subscription.Status.ACTIVE if method == Subscription.Method.PIX else Subscription.Status.PENDING,
        )
        if method == Subscription.Method.CARD:
            client = MercadoPagoClient()
            try:
                data = mp_subs.create_preapproval(
                    client,
                    reason=f"{service.name} - SKY TECH",
                    external_reference=sub.reference,
                    payer_email=payer_email or customer.email,
                    amount=amount,
                    frequency=sub.frequency,
                    frequency_type=sub.frequency_type,
                    start_date=start_date,
                    back_url=f"{settings.FRONTEND_URL}/cliente/assinaturas",
                    card_token_id=card_token,
                )
            except MercadoPagoError as exc:
                raise BusinessError(
                    f"Mercado Pago recusou a assinatura: {exc.message}", code="subscription_failed", http_status=502
                ) from exc
            sub.gateway_preapproval_id = data.get("id", "")
            sub.gateway_init_point = data.get("init_point", "") or ""
            sub.status = mp_subs.PREAPPROVAL_STATUS_MAP.get(data.get("status"), "pending")
            next_payment = (data.get("next_payment_date") or "")[:10]
            if next_payment:
                sub.next_billing_date = date.fromisoformat(next_payment)
            sub.save()
        else:
            generate_pix_cycle(sub)
    return sub


def generate_pix_cycle(sub: Subscription) -> SubscriptionInvoice | None:
    """Emite a cobrança PIX do próximo ciclo (idempotente por número de ciclo)."""
    with transaction.atomic():
        sub = Subscription.objects.select_for_update().get(pk=sub.pk)
        if sub.status != Subscription.Status.ACTIVE or sub.method != Subscription.Method.PIX:
            return None
        last = sub.cycles.order_by("-cycle_number").first()
        number = (last.cycle_number + 1) if last else 1
        period_start = sub.next_billing_date
        period_end = add_period(period_start, sub.frequency, sub.frequency_type) - timedelta(days=1)
        invoice = Invoice.objects.create(
            customer=sub.customer,
            service=sub.service,
            contract=sub.contract,
            subscription=sub,
            description=f"{sub.service.name} - ciclo {number} ({period_start:%d/%m/%Y} a {period_end:%d/%m/%Y})",
            amount=sub.amount,
            due_date=period_start,
            max_installments=1,
            allow_pix=True,
            allow_card=False,
        )
        cycle = SubscriptionInvoice.objects.create(
            subscription=sub,
            invoice=invoice,
            cycle_number=number,
            period_start=period_start,
            period_end=period_end,
            amount=sub.amount,
            status=SubscriptionInvoice.Status.PENDING,
        )
        sub.next_billing_date = period_end + timedelta(days=1)
        sub.save(update_fields=["next_billing_date", "updated_at"])
    notify(Notification.Event.INVOICE_CREATED, sub.customer, invoice=invoice)
    return cycle


def generate_due_pix_cycles(today: date | None = None) -> int:
    today = today or timezone.localdate()
    lead = SystemSettings.load().reminder_days_before_due
    created = 0
    due = Subscription.objects.filter(
        status=Subscription.Status.ACTIVE, method=Subscription.Method.PIX, next_billing_date__lte=today + timedelta(days=lead)
    )
    for sub in due:
        if generate_pix_cycle(sub):
            created += 1
    return created


def cancel_subscription(sub: Subscription, *, reason: str = "") -> Subscription:
    with transaction.atomic():
        sub = Subscription.objects.select_for_update().select_related("customer", "service").get(pk=sub.pk)
        if sub.status == Subscription.Status.CANCELLED:
            return sub
        if sub.method == Subscription.Method.CARD and sub.gateway_preapproval_id:
            client = MercadoPagoClient()
            try:
                mp_subs.cancel_preapproval(client, sub.gateway_preapproval_id)
            except MercadoPagoError as exc:
                raise BusinessError(f"Não foi possível cancelar no Mercado Pago: {exc.message}", http_status=502) from exc
        _mark_cancelled(sub, reason)
    notify(Notification.Event.SUBSCRIPTION_CANCELLED, sub.customer, subscription=sub)
    return sub


def _mark_cancelled(sub: Subscription, reason: str):
    sub.status = Subscription.Status.CANCELLED
    sub.cancelled_at = timezone.now()
    sub.cancel_reason = reason[:255]
    sub.save()
    if sub.contract:
        sub.contract.status = Contract.Status.CANCELLED
        sub.contract.end_date = timezone.localdate()
        sub.contract.save(update_fields=["status", "end_date", "updated_at"])
    for cycle in sub.cycles.filter(status__in=["pending", "scheduled"]).select_related("invoice"):
        cycle.status = SubscriptionInvoice.Status.CANCELLED
        cycle.save(update_fields=["status", "updated_at"])
        if (
            cycle.invoice
            and cycle.invoice.is_payable
            and not cycle.invoice.payments.filter(status__in=["approved", "in_process"]).exists()
        ):
            cycle.invoice.status = Invoice.Status.CANCELLED
            cycle.invoice.save(update_fields=["status", "updated_at"])


def sync_preapproval(data: dict) -> Subscription | None:
    """Atualiza a assinatura a partir do recurso preapproval consultado na API oficial."""
    sub = Subscription.objects.filter(gateway_preapproval_id=data.get("id")).select_related("customer", "service").first()
    if not sub:
        return None
    new_status = mp_subs.PREAPPROVAL_STATUS_MAP.get(data.get("status"), sub.status)
    was_cancelled = sub.status == Subscription.Status.CANCELLED
    next_payment = (data.get("next_payment_date") or "")[:10]
    if next_payment:
        sub.next_billing_date = date.fromisoformat(next_payment)
    if new_status == Subscription.Status.CANCELLED and not was_cancelled:
        _mark_cancelled(sub, "Cancelada no Mercado Pago")
        notify(Notification.Event.SUBSCRIPTION_CANCELLED, sub.customer, subscription=sub)
    elif not was_cancelled:
        sub.status = new_status
        sub.save()
    return sub


def handle_authorized_payment(data: dict, client: MercadoPagoClient) -> SubscriptionInvoice | None:
    """Registra uma cobrança recorrente do cartão (renovação ou tentativa)."""
    sub = (
        Subscription.objects.filter(gateway_preapproval_id=data.get("preapproval_id"))
        .select_related("customer", "service")
        .first()
    )
    if not sub:
        return None
    auth_id = str(data.get("id"))
    amount = to_money(data.get("transaction_amount") or sub.amount)
    with transaction.atomic():
        sub = Subscription.objects.select_for_update().get(pk=sub.pk)
        cycle = sub.cycles.filter(gateway_authorized_payment_id=auth_id).first()
        if not cycle:
            last = sub.cycles.order_by("-cycle_number").first()
            number = (last.cycle_number + 1) if last else 1
            start = date.fromisoformat((data.get("debit_date") or data.get("date_created") or str(timezone.localdate()))[:10])
            cycle = SubscriptionInvoice.objects.create(
                subscription=sub,
                cycle_number=number,
                period_start=start,
                period_end=add_period(start, sub.frequency, sub.frequency_type) - timedelta(days=1),
                amount=amount,
                gateway_authorized_payment_id=auth_id,
                status=SubscriptionInvoice.Status.SCHEDULED,
            )
        cycle.attempts = int(data.get("retry_attempt") or cycle.attempts or 0)
        cycle.last_attempt_at = timezone.now()
        mp_payment_ref = data.get("payment") or {}
        if data.get("status") == "recycling":
            cycle.status = SubscriptionInvoice.Status.PENDING
        if mp_payment_ref.get("id"):
            cycle.gateway_payment_id = str(mp_payment_ref["id"])
        cycle.save()
    if cycle.gateway_payment_id:
        record_subscription_payment(
            cycle, mp_payments.get_payment(client, cycle.gateway_payment_id), client.credentials.environment
        )
    return cycle


def record_subscription_payment(cycle: SubscriptionInvoice, mp_payment: dict, environment: str) -> Payment:
    """Concilia um pagamento recorrente consultado em /v1/payments/{id}."""
    sub = cycle.subscription
    new_status = mp_payments.PAYMENT_STATUS_MAP.get(mp_payment.get("status"), "pending")
    with transaction.atomic():
        cycle = SubscriptionInvoice.objects.select_for_update().get(pk=cycle.pk)
        if not cycle.invoice:
            cycle.invoice = Invoice.objects.create(
                customer=sub.customer,
                service=sub.service,
                contract=sub.contract,
                subscription=sub,
                description=f"{sub.service.name} - renovação ciclo {cycle.cycle_number}",
                amount=cycle.amount,
                due_date=cycle.period_start,
                allow_pix=False,
                allow_card=False,
                notes="Cobrança automática no cartão (Assinaturas Mercado Pago).",
            )
            cycle.save(update_fields=["invoice", "updated_at"])
        invoice = Invoice.objects.select_for_update().select_related("customer").get(pk=cycle.invoice_id)
        payment, created = Payment.objects.select_for_update().get_or_create(
            idempotency_key=f"mp-payment-{mp_payment.get('id')}",
            defaults={
                "invoice": invoice,
                "subscription_cycle": cycle,
                "gateway_payment_id": str(mp_payment.get("id")),
                "method": "credit_card",
                "amount": invoice.total,
                "environment": environment,
                "installments": 1,
                "card_brand": (mp_payment.get("payment_method_id") or "")[:30],
                "payer_email": ((mp_payment.get("payer") or {}).get("email") or "")[:254],
            },
        )
        if created:
            PaymentStatusHistory.objects.create(payment=payment, to_status=payment.status, source="webhook")
        if to_money(mp_payment.get("transaction_amount") or 0) != payment.amount:
            logger.error("Valor do pagamento recorrente %s não confere", mp_payment.get("id"))
            transition(payment, "error", "amount_mismatch", "webhook")
            payment.save()
            return payment
        payment.last_synced_at = timezone.now()
        changed = transition(payment, new_status, mp_payment.get("status_detail") or "", "webhook")
        if changed and new_status == "approved":
            confirm_payment(payment, invoice, to_money(mp_payment.get("transaction_amount")))
        elif changed and new_status == "rejected":
            cycle.status = SubscriptionInvoice.Status.FAILED if cycle.status != "pending" else cycle.status
            cycle.save(update_fields=["status", "updated_at"])
            notify(Notification.Event.PAYMENT_REJECTED, invoice.customer, invoice=invoice)
        payment.save()
    return payment
