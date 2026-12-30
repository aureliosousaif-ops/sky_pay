"""Relatórios financeiros a partir do livro-razão e das cobranças."""

from datetime import date, datetime, time, timedelta

from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone

from apps.billing.models import FinancialTransaction, Invoice, Payment, Refund, Subscription
from apps.core.money import ZERO


def _range(start: date, end: date):
    tz = timezone.get_current_timezone()
    return datetime.combine(start, time.min, tzinfo=tz), datetime.combine(end + timedelta(days=1), time.min, tzinfo=tz)


def _s(v):
    return f"{(v or ZERO):.2f}"


def revenue_by_period(start, end):
    a, b = _range(start, end)
    rows = (
        FinancialTransaction.objects.filter(occurred_at__gte=a, occurred_at__lt=b)
        .annotate(day=TruncDate("occurred_at"))
        .values("day")
        .annotate(
            received=Sum("amount", filter=Q(kind="payment")),
            fees=Sum("amount", filter=Q(kind="fee")),
            refunds=Sum("amount", filter=Q(kind="refund")),
        )
        .order_by("day")
    )
    return {
        "title": "Faturamento por período",
        "columns": ["Data", "Recebido", "Taxas (estim.)", "Estornos", "Líquido (estim.)"],
        "rows": [
            [
                r["day"].strftime("%d/%m/%Y"),
                _s(r["received"]),
                _s(r["fees"]),
                _s(r["refunds"]),
                _s((r["received"] or ZERO) - (r["fees"] or ZERO) - (r["refunds"] or ZERO)),
            ]
            for r in rows
        ],
    }


def revenue_by_service(start, end):
    a, b = _range(start, end)
    rows = (
        FinancialTransaction.objects.filter(occurred_at__gte=a, occurred_at__lt=b, kind="payment")
        .values("service__name")
        .annotate(total=Sum("amount"), count=Count("id"))
        .order_by("-total")
    )
    return {
        "title": "Receita por serviço",
        "columns": ["Serviço", "Recebimentos", "Total"],
        "rows": [[r["service__name"] or "Avulso", r["count"], _s(r["total"])] for r in rows],
    }


def payments_by_method(start, end):
    a, b = _range(start, end)
    rows = (
        Payment.objects.filter(created_at__gte=a, created_at__lt=b)
        .values("method")
        .annotate(
            approved=Count("id", filter=Q(status__in=["approved", "partially_refunded", "refunded"])),
            rejected=Count("id", filter=Q(status="rejected")),
            total=Sum("amount", filter=Q(status__in=["approved", "partially_refunded", "refunded"])),
        )
    )
    names = {"pix": "PIX", "credit_card": "Cartão de crédito"}
    return {
        "title": "Pagamentos por método",
        "columns": ["Método", "Aprovados", "Recusados", "Total aprovado"],
        "rows": [[names.get(r["method"], r["method"]), r["approved"], r["rejected"], _s(r["total"])] for r in rows],
    }


def pending_invoices(start, end):
    qs = Invoice.objects.filter(status__in=Invoice.PAYABLE_STATUSES, due_date__gte=start, due_date__lte=end).select_related(
        "customer"
    )
    return {
        "title": "Pagamentos pendentes",
        "columns": ["Cobrança", "Cliente", "Vencimento", "Status", "Total"],
        "rows": [[i.number, i.customer.name, i.due_date.strftime("%d/%m/%Y"), i.get_status_display(), _s(i.total)] for i in qs],
    }


def active_subscriptions(start, end):
    qs = Subscription.objects.filter(status="active").select_related("customer", "service")
    return {
        "title": "Assinaturas ativas",
        "columns": ["Cliente", "Serviço", "Método", "Valor", "Próxima cobrança"],
        "rows": [
            [
                s.customer.name,
                s.service.name,
                s.get_method_display(),
                _s(s.amount),
                s.next_billing_date.strftime("%d/%m/%Y") if s.next_billing_date else "-",
            ]
            for s in qs
        ],
    }


def gateway_fees(start, end):
    a, b = _range(start, end)
    rows = (
        FinancialTransaction.objects.filter(occurred_at__gte=a, occurred_at__lt=b, kind="fee")
        .values("method")
        .annotate(total=Sum("amount"), count=Count("id"))
    )
    return {
        "title": "Taxas do gateway (estimadas)",
        "columns": ["Método", "Lançamentos", "Total"],
        "rows": [[r["method"], r["count"], _s(r["total"])] for r in rows],
    }


def refunds_report(start, end):
    a, b = _range(start, end)
    qs = Refund.objects.filter(created_at__gte=a, created_at__lt=b).select_related("payment__invoice__customer")
    return {
        "title": "Estornos",
        "columns": ["Data", "Cobrança", "Cliente", "Motivo", "Status", "Valor"],
        "rows": [
            [
                timezone.localtime(r.created_at).strftime("%d/%m/%Y"),
                r.payment.invoice.number,
                r.payment.invoice.customer.name,
                r.reason,
                r.get_status_display(),
                _s(r.amount),
            ]
            for r in qs
        ],
    }


def net_revenue(start, end):
    a, b = _range(start, end)
    agg = FinancialTransaction.objects.filter(occurred_at__gte=a, occurred_at__lt=b).aggregate(
        received=Sum("amount", filter=Q(kind="payment")),
        fees=Sum("amount", filter=Q(kind="fee")),
        refunds=Sum("amount", filter=Q(kind="refund")),
    )
    received, fees, refunds = (agg["received"] or ZERO), (agg["fees"] or ZERO), (agg["refunds"] or ZERO)
    return {
        "title": "Receita líquida estimada",
        "columns": ["Indicador", "Valor"],
        "rows": [
            ["Recebido", _s(received)],
            ["(-) Taxas estimadas", _s(fees)],
            ["(-) Estornos", _s(refunds)],
            ["Receita líquida estimada", _s(received - fees - refunds)],
        ],
    }


REPORTS = {
    "revenue": revenue_by_period,
    "by-service": revenue_by_service,
    "by-method": payments_by_method,
    "pending": pending_invoices,
    "subscriptions": active_subscriptions,
    "fees": gateway_fees,
    "refunds": refunds_report,
    "net": net_revenue,
}

REPORT_TITLES = {
    "revenue": "Faturamento por período",
    "by-service": "Receita por serviço",
    "by-method": "Pagamentos por método",
    "pending": "Pagamentos pendentes",
    "subscriptions": "Assinaturas ativas",
    "fees": "Taxas do gateway (estimadas)",
    "refunds": "Estornos",
    "net": "Receita líquida estimada",
}
