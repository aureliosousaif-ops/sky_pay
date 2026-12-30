"""Resolve credenciais do Mercado Pago. Produção só com trava explícita ligada."""

from dataclasses import dataclass

from django.conf import settings

from apps.core.exceptions import BusinessError
from apps.core.models import SystemSettings


@dataclass(frozen=True)
class MPCredentials:
    environment: str
    access_token: str
    public_key: str
    webhook_secret: str

    @property
    def is_configured(self) -> bool:
        return bool(self.access_token)


def active_environment(system: SystemSettings | None = None) -> str:
    system = system or SystemSettings.load()
    if system.mp_environment == SystemSettings.MPEnvironment.PRODUCTION and system.mp_production_enabled:
        return "production"
    return "sandbox"


def get_credentials(environment: str | None = None) -> MPCredentials:
    system = SystemSettings.load()
    env = environment or active_environment(system)
    if env == "production" and not system.mp_production_enabled:
        raise BusinessError("Ambiente de produção não habilitado.", code="production_disabled", http_status=409)
    prefix = f"mp_{env}"
    fallback = settings.MERCADOPAGO
    upper = env.upper()
    return MPCredentials(
        environment=env,
        access_token=system.get_secret(f"{prefix}_access_token") or fallback.get(f"{upper}_ACCESS_TOKEN", ""),
        public_key=getattr(system, f"{prefix}_public_key") or fallback.get(f"{upper}_PUBLIC_KEY", ""),
        webhook_secret=system.get_secret(f"{prefix}_webhook_secret") or fallback.get(f"{upper}_WEBHOOK_SECRET", ""),
    )
