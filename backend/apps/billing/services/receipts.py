from io import BytesIO

from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from apps.core.models import SystemSettings


def _brl(value) -> str:
    return "R$ " + f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def render_receipt_pdf(payment) -> bytes:
    system = SystemSettings.load()
    invoice = payment.invoice
    buf = BytesIO()
    pdf = canvas.Canvas(buf, pagesize=A4)
    width, height = A4
    pdf.setFillColor(colors.HexColor("#0B0B12"))
    pdf.rect(0, height - 90, width, 90, fill=1, stroke=0)
    pdf.setFillColor(colors.HexColor("#A78BFA"))
    pdf.setFont("Helvetica-Bold", 20)
    pdf.drawString(40, height - 55, "SKY TECH PAY")
    pdf.setFillColor(colors.white)
    pdf.setFont("Helvetica", 10)
    pdf.drawString(40, height - 72, "Comprovante de pagamento")
    pdf.setFillColor(colors.black)
    y = height - 130
    rows = [
        ("Empresa", system.company_name),
        ("Cobrança", invoice.number),
        ("Cliente", invoice.customer.name),
        ("Descrição", invoice.description[:80]),
        ("Valor", _brl(payment.amount)),
        ("Meio", "PIX" if payment.method == "pix" else f"Cartão de crédito ({payment.installments}x)"),
        ("Status", payment.get_status_display()),
        ("Aprovado em", timezone.localtime(payment.approved_at).strftime("%d/%m/%Y %H:%M") if payment.approved_at else "-"),
        ("ID Mercado Pago", payment.gateway_order_id or payment.gateway_payment_id or "-"),
    ]
    if payment.refunded_amount:
        rows.append(("Estornado", _brl(payment.refunded_amount)))
    for label, value in rows:
        pdf.setFont("Helvetica-Bold", 10)
        pdf.drawString(40, y, label)
        pdf.setFont("Helvetica", 10)
        pdf.drawString(170, y, str(value))
        y -= 22
    pdf.setFont("Helvetica-Oblique", 8)
    pdf.setFillColor(colors.grey)
    pdf.drawString(40, 40, f"Emitido em {timezone.localtime().strftime('%d/%m/%Y %H:%M')} - documento sem valor fiscal.")
    pdf.showPage()
    pdf.save()
    return buf.getvalue()
