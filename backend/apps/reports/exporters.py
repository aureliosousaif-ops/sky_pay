import csv
from io import BytesIO, StringIO

from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def to_csv(report: dict) -> str:
    buf = StringIO()
    buf.write("\ufeff")  # BOM para o Excel reconhecer UTF-8
    writer = csv.writer(buf, delimiter=";")
    writer.writerow(report["columns"])
    for row in report["rows"]:
        # Neutraliza injeção de fórmulas em planilhas.
        writer.writerow(
            [("'" + c) if isinstance(c, str) and c[:1] in ("=", "+", "-", "@") and not c[1:2].isdigit() else c for c in row]
        )
    return buf.getvalue()


def to_pdf(report: dict, start, end) -> bytes:
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), title=report["title"])
    styles = getSampleStyleSheet()
    story = [
        Paragraph(f"<b>SKY TECH PAY</b> — {report['title']}", styles["Title"]),
        Paragraph(
            f"Período: {start:%d/%m/%Y} a {end:%d/%m/%Y} · Gerado em {timezone.localtime():%d/%m/%Y %H:%M}", styles["Normal"]
        ),
        Spacer(1, 12),
    ]
    data = [report["columns"]] + [[str(c) for c in row] for row in report["rows"]] or [["Sem dados"]]
    if not report["rows"]:
        data.append(["Sem dados no período"] + [""] * (len(report["columns"]) - 1))
    table = Table(data, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#5B21B6")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F3F0FF")]),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#D4D4D8")),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
            ]
        )
    )
    story.append(table)
    doc.build(story)
    return buf.getvalue()
