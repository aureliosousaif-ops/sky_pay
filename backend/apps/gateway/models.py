from django.core.serializers.json import DjangoJSONEncoder
from django.db import models


class WebhookEvent(models.Model):
    """Toda notificação recebida é registrada antes de qualquer processamento."""

    class Status(models.TextChoices):
        RECEIVED = "received", "Recebido"
        PROCESSED = "processed", "Processado"
        IGNORED = "ignored", "Ignorado"
        FAILED = "failed", "Falhou"
        INVALID_SIGNATURE = "invalid_signature", "Assinatura inválida"
        DUPLICATE = "duplicate", "Duplicado"

    provider = models.CharField(max_length=20, default="mercadopago")
    topic = models.CharField(max_length=60, db_index=True)
    action = models.CharField(max_length=60, blank=True)
    resource_id = models.CharField(max_length=80, db_index=True)
    request_id = models.CharField(max_length=80, blank=True, db_index=True)
    dedupe_key = models.CharField(max_length=200, unique=True)
    signature_valid = models.BooleanField(default=False)
    live_mode = models.BooleanField(null=True)
    payload = models.JSONField(default=dict, blank=True, encoder=DjangoJSONEncoder)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.RECEIVED, db_index=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    error = models.CharField(max_length=500, blank=True)
    received_at = models.DateTimeField(auto_now_add=True, db_index=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-received_at"]
        indexes = [models.Index(fields=["topic", "resource_id"])]
