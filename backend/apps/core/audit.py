from .models import AuditLog

SENSITIVE_KEYS = {"password", "access_token", "webhook_secret", "token", "card_token", "card_token_id"}


def _clean(data):
    if isinstance(data, dict):
        return {k: ("[REDACTED]" if any(s in k.lower() for s in SENSITIVE_KEYS) else _clean(v)) for k, v in data.items()}
    if isinstance(data, list):
        return [_clean(v) for v in data]
    if isinstance(data, (str, int, bool)) or data is None:
        return data
    return str(data)


def client_ip(request):
    if request is None:
        return None
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    return (forwarded.split(",")[0].strip() if forwarded else request.META.get("REMOTE_ADDR")) or None


def log_action(action, entity, entity_id="", changes=None, request=None, actor=None):
    user = actor
    if user is None and request is not None and getattr(request, "user", None) and request.user.is_authenticated:
        user = request.user
    return AuditLog.objects.create(
        actor=user,
        action=action,
        entity=entity,
        entity_id=str(entity_id or ""),
        changes=_clean(changes or {}),
        ip_address=client_ip(request),
        user_agent=(request.META.get("HTTP_USER_AGENT", "")[:255] if request else ""),
    )
