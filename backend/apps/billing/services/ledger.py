from django.db import IntegrityError, transaction

from apps.billing.models import FinancialTransaction


def _entry(entry_key, **kwargs):
    if FinancialTransaction.objects.filter(entry_key=entry_key).exists():
        return None
    try:
        with transaction.atomic():
            return FinancialTransaction.objects.create(entry_key=entry_key, **kwargs)
    except IntegrityError:
        return None  # já lançado por processamento concorrente


def record_payment(payment):
    invoice = payment.invoice
    common = {"invoice": invoice, "payment": payment, "method": payment.method, "service": invoice.service}
    _entry(
        f"payment:{payment.pk}",
        kind=FinancialTransaction.Kind.PAYMENT,
        direction=FinancialTransaction.Direction.CREDIT,
        amount=payment.amount,
        description=f"Recebimento {invoice.number}",
        **common,
    )
    if payment.fee_amount:
        _entry(
            f"fee:{payment.pk}",
            kind=FinancialTransaction.Kind.FEE,
            direction=FinancialTransaction.Direction.DEBIT,
            amount=payment.fee_amount,
            description=f"Taxa estimada {invoice.number}",
            **common,
        )


def record_refund(payment, amount, refund=None, key_suffix=None):
    invoice = payment.invoice
    _entry(
        f"refund:{refund.pk}" if refund else f"refund:gw:{payment.pk}:{key_suffix}",
        kind=FinancialTransaction.Kind.REFUND,
        direction=FinancialTransaction.Direction.DEBIT,
        amount=amount,
        invoice=invoice,
        payment=payment,
        refund=refund,
        method=payment.method,
        service=invoice.service,
        description=f"Estorno {invoice.number}",
    )
