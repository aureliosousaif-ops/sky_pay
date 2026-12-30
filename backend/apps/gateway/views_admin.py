from django.conf import settings
from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import PanelPermission
from apps.core.audit import log_action
from apps.core.exceptions import BusinessError
from apps.core.models import SystemSettings
from apps.core.serializers import MercadoPagoSettingsSerializer, SystemSettingsSerializer

from .mercadopago.client import MercadoPagoClient, MercadoPagoError
from .mercadopago.config import active_environment, get_credentials
from .models import WebhookEvent
from .services import process_event


class SystemSettingsView(APIView):
    permission_classes = [PanelPermission]
    required_perm = "settings.manage"

    def get(self, request):
        return Response(SystemSettingsSerializer(SystemSettings.load()).data)

    def patch(self, request):
        serializer = SystemSettingsSerializer(SystemSettings.load(), data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_action("settings.updated", "system_settings", 1, dict(serializer.validated_data), request=request)
        return Response(serializer.data)


class MercadoPagoSettingsView(APIView):
    permission_classes = [PanelPermission]
    required_perm = "integration.manage"

    def get(self, request):
        system = SystemSettings.load()
        data = MercadoPagoSettingsSerializer.represent(system)
        data["active_environment"] = active_environment(system)
        data["webhook_url"] = f"{settings.BACKEND_PUBLIC_URL}/api/webhooks/mercadopago/"
        return Response(data)

    def patch(self, request):
        system = SystemSettings.load()
        serializer = MercadoPagoSettingsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        changed = serializer.save_to(system)
        # Segredos nunca entram na auditoria: só o nome dos campos alterados.
        log_action("integration.mercadopago_updated", "system_settings", 1, {"fields": changed}, request=request)
        return self.get(request)


class MercadoPagoTestView(APIView):
    permission_classes = [PanelPermission]
    required_perm = "integration.manage"

    def post(self, request):
        env = request.data.get("environment") or active_environment()
        if env not in ("sandbox", "production"):
            raise BusinessError("Ambiente inválido.")
        try:
            client = MercadoPagoClient(get_credentials(env))
            methods = client.get("/v1/payment_methods")
        except MercadoPagoError as exc:
            return Response({"ok": False, "environment": env, "detail": exc.message}, status=200)
        available = sorted({m.get("id") for m in methods if m.get("status") == "active"}) if isinstance(methods, list) else []
        log_action("integration.mercadopago_tested", "system_settings", 1, {"environment": env}, request=request)
        return Response({"ok": True, "environment": env, "payment_methods": available[:30]})


class WebhookEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = WebhookEvent
        fields = [
            "id",
            "topic",
            "action",
            "resource_id",
            "request_id",
            "signature_valid",
            "live_mode",
            "status",
            "attempts",
            "error",
            "received_at",
            "processed_at",
        ]


class WebhookEventViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = WebhookEventSerializer
    permission_classes = [PanelPermission]
    required_perm = "integration.manage"
    filterset_fields = ["status", "topic", "signature_valid"]
    search_fields = ["resource_id", "request_id"]
    queryset = WebhookEvent.objects.all()

    @action(detail=True, methods=["post"])
    def reprocess(self, request, pk=None):
        event = self.get_object()
        if not event.signature_valid:
            raise BusinessError("Eventos com assinatura inválida não são reprocessados.", http_status=409)
        ok = process_event(event)
        log_action("webhook.reprocessed", "webhook_event", event.pk, {"ok": ok}, request=request)
        return Response(WebhookEventSerializer(event).data)
