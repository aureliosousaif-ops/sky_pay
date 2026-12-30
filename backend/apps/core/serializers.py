from rest_framework import serializers

from .crypto import mask
from .models import AuditLog, SystemSettings


class AuditLogSerializer(serializers.ModelSerializer):
    actor_email = serializers.CharField(source="actor.email", default=None)

    class Meta:
        model = AuditLog
        fields = ["id", "actor_email", "action", "entity", "entity_id", "changes", "ip_address", "created_at"]


class SystemSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemSettings
        fields = [
            "company_name",
            "support_email",
            "support_whatsapp",
            "instagram",
            "fee_pix_percent",
            "fee_card_percent",
            "fee_fixed_amount",
            "reminder_days_before_due",
            "default_max_installments",
        ]

    def validate_default_max_installments(self, value):
        if not 1 <= value <= 12:
            raise serializers.ValidationError("Entre 1 e 12.")
        return value


SECRET_FIELDS = (
    "mp_sandbox_access_token",
    "mp_sandbox_webhook_secret",
    "mp_production_access_token",
    "mp_production_webhook_secret",
)


class MercadoPagoSettingsSerializer(serializers.Serializer):
    """Segredos são somente escrita; a leitura devolve apenas máscara e indicador de configurado."""

    mp_environment = serializers.ChoiceField(choices=SystemSettings.MPEnvironment.choices, required=False)
    mp_production_enabled = serializers.BooleanField(required=False)
    mp_sandbox_public_key = serializers.CharField(max_length=120, required=False, allow_blank=True)
    mp_production_public_key = serializers.CharField(max_length=120, required=False, allow_blank=True)
    mp_sandbox_access_token = serializers.CharField(write_only=True, required=False, allow_blank=True)
    mp_sandbox_webhook_secret = serializers.CharField(write_only=True, required=False, allow_blank=True)
    mp_production_access_token = serializers.CharField(write_only=True, required=False, allow_blank=True)
    mp_production_webhook_secret = serializers.CharField(write_only=True, required=False, allow_blank=True)
    confirm_production = serializers.CharField(write_only=True, required=False, allow_blank=True)

    def validate(self, attrs):
        token = attrs.get("mp_production_access_token")
        if token and not token.startswith("APP_USR-"):
            raise serializers.ValidationError(
                {"mp_production_access_token": "Access Token de produção deve começar com APP_USR-."}
            )
        enabling = attrs.get("mp_production_enabled") is True or attrs.get("mp_environment") == "production"
        if enabling and attrs.get("confirm_production") != "HABILITAR PRODUCAO":
            raise serializers.ValidationError(
                {"confirm_production": "Para habilitar produção digite exatamente: HABILITAR PRODUCAO"}
            )
        return attrs

    @staticmethod
    def represent(system: SystemSettings) -> dict:
        data = {
            "mp_environment": system.mp_environment,
            "mp_production_enabled": system.mp_production_enabled,
            "mp_sandbox_public_key": system.mp_sandbox_public_key,
            "mp_production_public_key": system.mp_production_public_key,
        }
        for field in SECRET_FIELDS:
            value = system.get_secret(field)
            data[f"{field}_configured"] = bool(value)
            data[f"{field}_masked"] = mask(value)
        return data

    def save_to(self, system: SystemSettings) -> list[str]:
        changed = []
        for key, value in self.validated_data.items():
            if key == "confirm_production":
                continue
            if key in SECRET_FIELDS:
                if value:
                    system.set_secret(key, value.strip())
                    changed.append(key)
                continue
            setattr(system, key, value)
            changed.append(key)
        system.save()
        return changed
