import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.billing.models import Invoice, Notification, Payment
from apps.core.exceptions import BusinessError
from apps.core.models import SystemSettings
from apps.gateway.mercadopago import orders as mp_orders
from apps.gateway.mercadopago.client import MercadoPagoClient, MercadoPagoError
from apps.gateway.mercadopago.config import get_credentials

from .notifications import notify

logger = logging.getLogger("skytechpay")


def create_invoice(*, data: dict, user=None, send_notification=True) -> Invoice:
    if data.get("due_date") and data["due_date"] < timezone.localdate():
        raise BusinessError("O vencimento não pode estar no passado.")
    service = data.get("service")
    if service and service.status != service.Status.ACTIVE:
        raise BusinessError("Serviço inativo não pode receber novas cobranças.")
    invoice = Invoice(created_by=user, **data)
    invoice.save()
    if send_notification:
        notify(Notification.Event.INVOICE_CREATED, invoice.customer, invoice=invoice)
    return invoice


def cancel_invoice(invoice: Invoice) -> Invoice:
    with transaction.atomic():
        invoice = Invoice.objects.select_for_update().get(pk=invoice.pk)
        if not invoice.is_payable:
            raise BusinessError("Somente cobranças pendentes ou vencidas podem ser canceladas.", http_status=409)
        if invoice.payments.filter(status__in=[Payment.Status.APPROVED, Payment.Status.IN_PROCESS]).exists():
            raise BusinessError("Há pagamento aprovado ou em análise; utilize estorno.", http_status=409)
        pending = list(invoice.payments.filter(status=Payment.Status.PENDING).exclude(gateway_order_id=None))
        invoice.status = Invoice.Status.CANCELLED
        invoice.save(update_fields=["status", "updated_at"])
    for payment in pending:
        try:
            client = MercadoPagoClient(get_credentials(payment.environment))
            mp_orders.cancel_order(client, payment.gateway_order_id, f"cancel-{payment.idempotency_key}"[:64])
            payment.status = Payment.Status.CANCELLED
            payment.save(update_fields=["status", "updated_at"])
        except (MercadoPagoError, BusinessError) as exc:
            logger.warning("Não foi possível cancelar a order %s: %s", payment.gateway_order_id, exc)
    return invoice


def mark_overdue(today=None) -> int:
    today = today or timezone.localdate()
    return Invoice.objects.filter(status=Invoice.Status.PENDING, due_date__lt=today).update(
        status=Invoice.Status.OVERDUE, updated_at=timezone.now()
    )


def send_due_reminders(today=None) -> int:
    today = today or timezone.localdate()
    days = SystemSettings.load().reminder_days_before_due
    qs = Invoice.objects.filter(
        status=Invoice.Status.PENDING, due_date__gte=today, due_date__lte=today + timedelta(days=days), reminder_sent_at=None
    ).select_related("customer")
    count = 0
    for invoice in qs:
        notify(Notification.Event.INVOICE_DUE_SOON, invoice.customer, invoice=invoice)
        invoice.reminder_sent_at = timezone.now()
        invoice.save(update_fields=["reminder_sent_at", "updated_at"])
        count += 1
    return count
