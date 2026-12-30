from datetime import date, timedelta

from django.http import HttpResponse
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import PanelPermission
from apps.core.audit import log_action
from apps.core.exceptions import BusinessError

from .exporters import to_csv, to_pdf
from .services import REPORT_TITLES, REPORTS


def _parse_range(params):
    today = timezone.localdate()
    try:
        start = date.fromisoformat(params.get("start")) if params.get("start") else today - timedelta(days=30)
        end = date.fromisoformat(params.get("end")) if params.get("end") else today
    except ValueError as exc:
        raise BusinessError("Datas inválidas (use AAAA-MM-DD).") from exc
    if start > end:
        raise BusinessError("Data inicial maior que a final.")
    if (end - start).days > 731:
        raise BusinessError("Período máximo de 2 anos.")
    return start, end


class ReportView(APIView):
    permission_classes = [PanelPermission]
    required_perm = "reports.view"

    def get(self, request, slug):
        if slug not in REPORTS:
            raise BusinessError("Relatório inexistente.", http_status=404)
        start, end = _parse_range(request.query_params)
        report = REPORTS[slug](start, end)
        fmt = request.query_params.get("export")
        if fmt == "csv":
            log_action("report.exported", "report", slug, {"format": "csv"}, request=request)
            response = HttpResponse(to_csv(report), content_type="text/csv; charset=utf-8")
            response["Content-Disposition"] = f'attachment; filename="{slug}-{start}-{end}.csv"'
            return response
        if fmt == "pdf":
            log_action("report.exported", "report", slug, {"format": "pdf"}, request=request)
            response = HttpResponse(to_pdf(report, start, end), content_type="application/pdf")
            response["Content-Disposition"] = f'attachment; filename="{slug}-{start}-{end}.pdf"'
            return response
        return Response({**report, "start": start, "end": end, "slug": slug})


class ReportListView(APIView):
    permission_classes = [PanelPermission]
    required_perm = "reports.view"

    def get(self, request):
        return Response([{"slug": k, "title": REPORT_TITLES[k]} for k in REPORTS])
