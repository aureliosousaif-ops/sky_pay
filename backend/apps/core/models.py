from decimal import Decimal

from django.conf import settings
from django.db import models

from . import crypto


class TimeStamped(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class SystemSettings(TimeStamped):
    """Configuração única do sistema (linha id=1). Segredos ficam criptografados."""

    class MPEnvironment(models.TextChoices):
        SANDBOX = "sandbox", "Sandbox"
        PRODUCTION = "production", "Produção"

    company_name = models.CharField(max_length=120, default="SKY TECH")
    support_email = models.EmailField(blank=True)
    support_whatsapp = models.CharField(max_length=30, blank=True)
    instagram = models.CharField(max_length=60, blank=True)

    mp_environment = models.CharField(max_length=12, choices=MPEnvironment.choices, default=MPEnvironment.SANDBOX)
    mp_production_enabled = models.BooleanField(
        default=False, help_text="Trava de segurança: produção só funciona com esta opção ligada explicitamente."
    )
    mp_sandbox_access_token_enc = models.TextField(blank=True)
    mp_sandbox_public_key = models.CharField(max_length=120, blank=True)
    mp_sandbox_webhook_secret_enc = models.TextField(blank=True)
    mp_production_access_token_enc = models.TextField(blank=True)
    mp_production_public_key = models.CharField(max_length=120, blank=True)
    mp_production_webhook_secret_enc = models.TextField(blank=True)

    # Estimativa de taxas do gateway para receita líquida (ajustável conforme contrato).
    fee_pix_percent = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.99"))
    fee_card_percent = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("4.98"))
    fee_fixed_amount = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))

    reminder_days_before_due = models.PositiveIntegerField(default=3)
    default_max_installments = models.PositiveSmallIntegerField(default=12)

    class Meta:
        verbose_name = "Configurações do sistema"

    @classmethod
    def load(cls) -> "SystemSettings":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    def set_secret(self, field: str, value: str):
        setattr(self, f"{field}_enc", crypto.encrypt(value))

    def get_secret(self, field: str) -> str:
        return crypto.decrypt(getattr(self, f"{field}_enc"))


class AuditLog(models.Model):
    """Trilha de auditoria imutável."""

    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    action = models.CharField(max_length=80, db_index=True)
    entity = models.CharField(max_length=60, db_index=True)
    entity_id = models.CharField(max_length=64, blank=True, db_index=True)
    changes = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["entity", "entity_id"])]

    def save(self, *args, **kwargs):
        if self.pk:
            raise RuntimeError("Registros de auditoria são imutáveis.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise RuntimeError("Registros de auditoria não podem ser excluídos.")


class ContactMessage(TimeStamped):
    class Status(models.TextChoices):
        OPEN = "open", "Aberto"
        ANSWERED = "answered", "Respondido"
        CLOSED = "closed", "Fechado"

    name = models.CharField(max_length=120)
    email = models.EmailField()
    phone = models.CharField(max_length=30, blank=True)
    subject = models.CharField(max_length=150)
    message = models.TextField(max_length=4000)
    invoice_number = models.CharField(max_length=30, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN, db_index=True)

    class Meta:
        ordering = ["-created_at"]
