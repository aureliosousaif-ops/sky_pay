import logging

from django.db import transaction

from apps.billing.models import Invoice, Payment, Refund
from apps.core.exceptions import BusinessError
from apps.core.money import to_money
from apps.gateway.mercadopago import orders as mp_orders
from apps.gateway.mercadopago import payments as mp_payments
from apps.gateway.mercadopago.client import MercadoPagoClient, MercadoPagoError
from apps.gateway.mercadopago.config import get_credentials

from . import ledger
from .payments import transition

logger = logging.getLogger("skytechpay")
REFUNDABLE = (Payment.Status.APPROVED, Payment.Status.PARTIALLY_REFUNDED)


def request_refund(*, payment_id: int, amount=None, reason: str, user=None) -> Refund:
    error = None
    with transaction.atomic():
        payment = Payment.objects.select_for_update().select_related("invoice").get(pk=payment_id)
        if payment.status not in REFUNDABLE:
            raise BusinessError("Somente pagamentos aprovados podem ser estornados.", http_status=409)
        refundable = payment.refundable_amount
        value = refundable if amount in (None, "") else to_money(amount)
        if value <= 0 or value > refundable:
            raise BusinessError(f"Valor de estorno inválido. Disponível: R$ {refundable:.2f}")
        if payment.refunds.filter(status=Refund.Status.PENDING).exists():
            raise BusinessError("Já existe um estorno em processamento.", http_status=409)
        is_total = value == payment.paid_amount and payment.refunded_amount == 0
        refund = Refund.objects.create(payment=payment, amount=value, reason=reason[:255], requested_by=user)
        client = MercadoPagoClient(get_credentials(payment.environment))
        try:
            if payment.gateway_order_id:
                response = mp_orders.refund_order(
                    client,
                    payment.gateway_order_id,
                    str(refund.idempotency_key),
                    amount=None if is_total else value,
                    transaction_id=payment.gateway_payment_id,
                )
                refunds = ((response or {}).get("transactions") or {}).get("refunds") or [{}]
                refund.gateway_refund_id = str(refunds[-1].get("id", ""))[:64]
            else:
                response = mp_payments.refund_payment(
                    client, payment.gateway_payment_id, str(refund.idempotency_key), amount=None if is_total else value
                )
                refund.gateway_refund_id = str((response or {}).get("id", ""))[:64]
        except MercadoPagoError as exc:
            refund.status = Refund.Status.REJECTED
            refund.error_message = exc.message[:255]
            refund.save()
            error = exc
        else:
            refund.status = Refund.Status.APPROVED
            refund.save()
            payment.refunded_amount += value
            full = payment.refunded_amount >= payment.paid_amount
            transition(payment, "refunded" if full else "partially_refunded", "refund", "admin")
            payment.save()
            invoice = Invoice.objects.select_for_update().get(pk=payment.invoice_id)
            invoice.status = Invoice.Status.REFUNDED if full else Invoice.Status.PARTIALLY_REFUNDED
            invoice.save(update_fields=["status", "updated_at"])
            ledger.record_refund(payment, value, refund=refund)
    if error:
        raise BusinessError(f"Estorno recusado pelo Mercado Pago: {error.message}", code="refund_failed", http_status=502)
    return refund
