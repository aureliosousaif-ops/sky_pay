"""Fluxo de pagamento: criação da order no Mercado Pago e conciliação de status.

Regras:
- O valor cobrado vem sempre do banco (Invoice.total), nunca do frontend.
- Aprovação só ocorre a partir de dados obtidos da API oficial (resposta da criação, consulta ou webhook revalidado).
- Toda mudança de status gera histórico; transições são idempotentes e não regridem.
"""

import logging
import uuid
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.billing.models import Invoice, Notification, Payment, PaymentMethod, PaymentStatusHistory
from apps.core.exceptions import BusinessError
from apps.core.models import SystemSettings
from apps.core.money import to_money
from apps.gateway.mercadopago import orders as mp_orders
from apps.gateway.mercadopago.client import MercadoPagoClient, MercadoPagoError

from . import ledger
from .notifications import notify
from .pricing import estimate_fee, validate_installments

logger = logging.getLogger("skytechpay")

STATUS_RANK = {
    "created": 0,
    "error": 0,
    "pending": 1,
    "in_process": 2,
    "approved": 3,
    "rejected": 3,
    "cancelled": 3,
    "expired": 3,
    "partially_refunded": 4,
    "refunded": 5,
}


class ReconciliationError(Exception):
    """Dados do gateway não conferem com a cobrança local."""


def transition(payment: Payment, new_status: str, detail: str, source: str) -> bool:
    """Aplica a mudança de status se for avanço válido. Retorna True se mudou."""
    old = payment.status
    if old == new_status and payment.status_detail == (detail or payment.status_detail):
        return False
    if STATUS_RANK.get(new_status, 0) < STATUS_RANK.get(old, 0):
        logger.info("Ignorando regressão de status %s -> %s (payment=%s)", old, new_status, payment.pk)
        return False
    payment.status = new_status
    payment.status_detail = (detail or "")[:80]
    PaymentStatusHistory.objects.create(
        payment=payment, from_status=old, to_status=new_status, status_detail=payment.status_detail, source=source
    )
    return old != new_status


def _method_enabled(code: str) -> bool:
    method = PaymentMethod.objects.filter(code=code).first()
    return method is None or method.enabled


def start_payment(*, token: str, method: str, payer: dict, card: dict | None = None, idempotency_key: str | None = None):
    if method not in (PaymentMethod.PIX, PaymentMethod.CREDIT_CARD):
        raise BusinessError("Meio de pagamento inválido.")
    gateway_error = None
    with transaction.atomic():
        try:
            invoice = Invoice.objects.select_for_update().select_related("customer").get(public_token=token)
        except Invoice.DoesNotExist as exc:
            raise BusinessError("Cobrança não encontrada.", http_status=404) from exc

        if idempotency_key:
            existing = invoice.payments.filter(idempotency_key=idempotency_key).first()
            if existing:
                return existing
        if not invoice.is_payable:
            raise BusinessError("Esta cobrança não está disponível para pagamento.", code="not_payable", http_status=409)
        if invoice.payments.filter(status=Payment.Status.APPROVED).exists():
            raise BusinessError("Esta cobrança já foi paga.", code="already_paid", http_status=409)
        if invoice.payments.filter(status=Payment.Status.IN_PROCESS).exists():
            raise BusinessError("Já existe um pagamento em análise para esta cobrança.", code="in_process", http_status=409)
        if method == "pix" and not invoice.allow_pix or method == "credit_card" and not invoice.allow_card:
            raise BusinessError("Meio de pagamento não permitido para esta cobrança.")
        if not _method_enabled(method):
            raise BusinessError("Meio de pagamento temporariamente indisponível.")

        installments = 1
        if method == "credit_card":
            if not card or not card.get("token") or not card.get("payment_method_id"):
                raise BusinessError("Dados do cartão incompletos.")
            installments = validate_installments(card.get("installments", 1), invoice.max_installments)
        else:
            reusable = (
                invoice.payments.filter(
                    method="pix", status=Payment.Status.PENDING, created_at__gte=timezone.now() - timedelta(hours=23)
                )
                .exclude(pix_qr_code="")
                .first()
            )
            if reusable:
                return reusable

        client = MercadoPagoClient()
        payment = Payment.objects.create(
            invoice=invoice,
            method=method,
            amount=invoice.total,
            installments=installments,
            idempotency_key=idempotency_key or uuid.uuid4().hex,
            environment=client.credentials.environment,
            payer_email=payer.get("email", "")[:254],
            card_brand=(card or {}).get("payment_method_id", "")[:30],
            subscription_cycle=getattr(invoice, "subscription_cycle", None),
        )
        PaymentStatusHistory.objects.create(payment=payment, to_status=payment.status, source="checkout")
        payload = mp_orders.build_order_payload(
            external_reference=invoice.external_reference,
            amount=invoice.total,
            description=invoice.description,
            payer=payer,
            method=method,
            card={**card, "installments": installments} if card else None,
        )
        try:
            order = mp_orders.create_order(client, payload, payment.idempotency_key)
        except MercadoPagoError as exc:
            gateway_error = exc
            rejected = exc.status == 402
            transition(payment, "rejected" if rejected else "error", exc.code or "gateway_error", "checkout")
            payment.save()
            if rejected:
                notify(Notification.Event.PAYMENT_REJECTED, invoice.customer, invoice=invoice)
        else:
            payment.gateway_order_id = order.get("id")
            payment.save(update_fields=["gateway_order_id", "updated_at"])
            try:
                apply_order(order, source="checkout", payment=payment)
            except ReconciliationError:
                logger.error("Order %s não confere com a cobrança %s", payment.gateway_order_id, invoice.number)
                transition(payment, "error", "reconciliation_failed", "checkout")
                payment.save()
                gateway_error = MercadoPagoError(409, "reconciliation_failed", "reconciliation_failed")
            payment.refresh_from_db()
    if gateway_error is not None:
        if gateway_error.status == 402:
            raise BusinessError(
                "Pagamento recusado. Verifique os dados do cartão ou escolha outro meio.",
                code="payment_rejected",
                http_status=402,
            )
        raise BusinessError("Não foi possível iniciar o pagamento agora. Tente novamente.", code="gateway_error", http_status=502)
    return payment


def apply_order(order: dict, *, source: str, payment: Payment | None = None) -> Payment:
    """Concilia uma order obtida da API oficial com o pagamento local."""
    order_id = order.get("id")
    with transaction.atomic():
        qs = Payment.objects.select_for_update()
        try:
            payment = qs.get(pk=payment.pk) if payment else qs.get(gateway_order_id=order_id)
        except Payment.DoesNotExist as exc:
            raise ReconciliationError(f"Order {order_id} sem pagamento local") from exc
        invoice = Invoice.objects.select_for_update().select_related("customer", "service").get(pk=payment.invoice_id)

        if order.get("external_reference") != invoice.external_reference:
            raise ReconciliationError("external_reference não confere")
        if to_money(order.get("total_amount", "0")) != payment.amount:
            raise ReconciliationError("Valor da order não confere com a cobrança")

        tx = mp_orders.first_payment(order)
        new_status = mp_orders.map_status(
            tx.get("status") or order.get("status"), tx.get("status_detail") or order.get("status_detail")
        )
        detail = tx.get("status_detail") or order.get("status_detail") or ""
        pm = tx.get("payment_method") or {}
        payment.gateway_payment_id = tx.get("id") or payment.gateway_payment_id
        if pm.get("qr_code"):
            payment.pix_qr_code = pm.get("qr_code", "")
            payment.pix_qr_code_base64 = pm.get("qr_code_base64", "")
            payment.ticket_url = pm.get("ticket_url", "")[:600]
        payment.gateway_response = _safe_snapshot(order)
        payment.last_synced_at = timezone.now()
        changed = transition(payment, new_status, detail, source)
        if changed and new_status == "approved":
            paid = to_money(tx.get("paid_amount") or order.get("total_paid_amount") or payment.amount)
            confirm_payment(payment, invoice, paid)
        elif changed and new_status == "rejected":
            notify(Notification.Event.PAYMENT_REJECTED, invoice.customer, invoice=invoice)
        elif changed and new_status == "refunded":
            _apply_gateway_refund(payment, invoice)
        payment.save()
    return payment


def confirm_payment(payment: Payment, invoice: Invoice, paid_amount):
    """Marca a cobrança como paga, lança no razão e notifica. Chamar dentro de transação com locks."""
    system = SystemSettings.load()
    payment.paid_amount = paid_amount
    payment.approved_at = timezone.now()
    payment.fee_amount = estimate_fee(payment.method, payment.amount, system)
    payment.net_amount = payment.amount - payment.fee_amount
    if paid_amount < payment.amount:
        payment.status_detail = "amount_mismatch"
        logger.error("Pagamento %s com valor pago menor que o devido", payment.pk)
        payment.save()
        return
    already_paid = invoice.payments.filter(status=Payment.Status.APPROVED).exclude(pk=payment.pk).exists()
    if already_paid or invoice.status == Invoice.Status.PAID:
        # Pagamento duplicado confirmado pelo gateway: não liquida de novo; sinaliza para estorno.
        payment.status_detail = "duplicate_needs_refund"
        logger.error("Pagamento duplicado detectado na cobrança %s (payment=%s)", invoice.number, payment.pk)
        payment.save()
        ledger.record_payment(payment)
        return
    payment.save()
    invoice.status = Invoice.Status.PAID
    invoice.paid_at = payment.approved_at
    invoice.save(update_fields=["status", "paid_at", "updated_at"])
    ledger.record_payment(payment)
    cycle = getattr(invoice, "subscription_cycle", None)
    if cycle:
        cycle.status = cycle.Status.PAID
        cycle.paid_at = payment.approved_at
        cycle.save(update_fields=["status", "paid_at", "updated_at"])
    notify(Notification.Event.PAYMENT_APPROVED, invoice.customer, invoice=invoice, once=True)
    if cycle and cycle.cycle_number > 1:
        notify(
            Notification.Event.SUBSCRIPTION_RENEWED, invoice.customer, invoice=invoice, subscription=cycle.subscription, once=True
        )


def _apply_gateway_refund(payment: Payment, invoice: Invoice):
    remaining = payment.paid_amount - payment.refunded_amount
    if remaining > 0:
        ledger.record_refund(payment, remaining, key_suffix="full")
        payment.refunded_amount = payment.paid_amount
    if invoice.status in (Invoice.Status.PAID, Invoice.Status.PARTIALLY_REFUNDED):
        invoice.status = Invoice.Status.REFUNDED
        invoice.save(update_fields=["status", "updated_at"])


def sync_payment(payment: Payment) -> Payment:
    """Consulta a order na API oficial e concilia."""
    if not payment.gateway_order_id:
        return payment
    from apps.gateway.mercadopago.config import get_credentials

    client = MercadoPagoClient(get_credentials(payment.environment))
    order = mp_orders.get_order(client, payment.gateway_order_id)
    return apply_order(order, source="sync")


def _safe_snapshot(order: dict) -> dict:
    """Guarda só o necessário da resposta (sem tokens de cartão nem QR em base64)."""
    tx = mp_orders.first_payment(order)
    pm = dict(tx.get("payment_method") or {})
    pm.pop("token", None)
    pm.pop("qr_code_base64", None)
    return {
        "id": order.get("id"),
        "status": order.get("status"),
        "status_detail": order.get("status_detail"),
        "total_amount": order.get("total_amount"),
        "total_paid_amount": order.get("total_paid_amount"),
        "external_reference": order.get("external_reference"),
        "payment": {
            "id": tx.get("id"),
            "status": tx.get("status"),
            "status_detail": tx.get("status_detail"),
            "amount": tx.get("amount"),
            "paid_amount": tx.get("paid_amount"),
            "payment_method": pm,
        },
    }
