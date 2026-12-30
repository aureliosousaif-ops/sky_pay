"""Recepção e processamento de webhooks do Mercado Pago.

1. Valida a assinatura x-signature (HMAC) com o segredo do ambiente.
2. Registra o evento (dedupe por request-id/recurso/ação).
3. Consulta o recurso na API oficial — o corpo da notificação nunca é usado para aprovar.
4. Concilia de forma idempotente.
"""

import logging
import uuid

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.billing.models import Payment
from apps.billing.services import payments as payment_service
from apps.billing.services import subscriptions as subscription_service
from apps.core.exceptions import BusinessError

from .mercadopago import orders as mp_orders
from .mercadopago import payments as mp_payments
from .mercadopago import subscriptions as mp_subs
from .mercadopago.client import MercadoPagoClient, MercadoPagoError
from .mercadopago.config import active_environment, get_credentials
from .mercadopago.signature import verify_signature
from .models import WebhookEvent

logger = logging.getLogger("skytechpay")

SUPPORTED_TOPICS = {"order", "payment", "subscription_preapproval", "subscription_authorized_payment"}


def _topic_and_id(request):
    body = request.data if isinstance(request.data, dict) else {}
    topic = request.query_params.get("type") or request.query_params.get("topic") or body.get("type") or ""
    data_id = (
        request.query_params.get("data.id") or request.query_params.get("id") or str((body.get("data") or {}).get("id") or "")
    )
    return topic, data_id, body


def _environments_to_try(body):
    """Escolhe o segredo pelo live_mode da notificação, restrito ao que está habilitado."""
    live = body.get("live_mode")
    current = active_environment()
    if live is True:
        return ["production"] if current == "production" else []
    if live is False:
        return ["sandbox"]
    return [current]


def receive_webhook(request) -> tuple[int, WebhookEvent | None]:
    topic, data_id, body = _topic_and_id(request)
    x_signature = request.headers.get("x-signature", "")
    x_request_id = request.headers.get("x-request-id", "")
    if not topic or not data_id:
        return 400, None

    valid_env = None
    for env in _environments_to_try(body):
        try:
            secret = get_credentials(env).webhook_secret
        except BusinessError:
            continue
        if verify_signature(
            x_signature=x_signature,
            x_request_id=x_request_id,
            data_id=data_id,
            secret=secret,
            tolerance_seconds=settings.MERCADOPAGO["WEBHOOK_TOLERANCE_SECONDS"],
        ):
            valid_env = env
            break

    action = str(body.get("action", ""))[:60]
    dedupe_key = f"{topic}:{data_id}:{action}:{x_request_id or timezone.now().timestamp()}"[:200]
    safe_payload = {k: body.get(k) for k in ("action", "type", "api_version", "live_mode", "date_created") if k in body}
    safe_payload["data_id"] = data_id

    if valid_env is None:
        WebhookEvent.objects.create(
            topic=topic[:60],
            action=action,
            resource_id=data_id[:80],
            request_id=x_request_id[:80],
            dedupe_key=f"invalid:{uuid.uuid4().hex}",
            signature_valid=False,
            payload=safe_payload,
            status=WebhookEvent.Status.INVALID_SIGNATURE,
        )
        logger.warning("Webhook com assinatura inválida (topic=%s)", topic)
        return 401, None

    try:
        with transaction.atomic():
            event = WebhookEvent.objects.create(
                topic=topic[:60],
                action=action,
                resource_id=data_id[:80],
                request_id=x_request_id[:80],
                dedupe_key=dedupe_key,
                signature_valid=True,
                live_mode=valid_env == "production",
                payload={**safe_payload, "environment": valid_env},
            )
    except IntegrityError:
        logger.info("Webhook duplicado ignorado (%s)", dedupe_key)
        return 200, None

    if topic not in SUPPORTED_TOPICS:
        event.status = WebhookEvent.Status.IGNORED
        event.save(update_fields=["status"])
        return 200, event

    if settings.CELERY_ENABLED:
        from .tasks import process_webhook_event_task

        process_webhook_event_task.delay(event.pk)
        return 200, event

    ok = process_event(event)
    return (200 if ok else 500), event


def process_event(event: WebhookEvent) -> bool:
    event.attempts += 1
    env = (event.payload or {}).get("environment") or "sandbox"
    try:
        client = MercadoPagoClient(get_credentials(env))
        topic, resource_id = event.topic, event.resource_id
        handled = True
        if topic == "order":
            order = mp_orders.get_order(client, resource_id)
            if Payment.objects.filter(gateway_order_id=order.get("id")).exists():
                payment_service.apply_order(order, source="webhook")
            else:
                handled = False
        elif topic == "subscription_preapproval":
            handled = subscription_service.sync_preapproval(mp_subs.get_preapproval(client, resource_id)) is not None
        elif topic == "subscription_authorized_payment":
            data = mp_subs.get_authorized_payment(client, resource_id)
            handled = subscription_service.handle_authorized_payment(data, client) is not None
        elif topic == "payment":
            handled = _handle_payment_topic(client, resource_id)
        event.status = WebhookEvent.Status.PROCESSED if handled else WebhookEvent.Status.IGNORED
        event.error = ""
        event.processed_at = timezone.now()
        event.save(update_fields=["status", "error", "processed_at", "attempts"])
        return True
    except (MercadoPagoError, payment_service.ReconciliationError, BusinessError) as exc:
        logger.error("Falha ao processar webhook %s: %s", event.pk, exc)
        event.status = WebhookEvent.Status.FAILED
        event.error = str(exc)[:500]
        event.save(update_fields=["status", "error", "attempts"])
        return False
    except Exception as exc:  # noqa: BLE001 - registra qualquer falha inesperada para reprocessamento
        logger.exception("Erro inesperado ao processar webhook %s", event.pk)
        event.status = WebhookEvent.Status.FAILED
        event.error = f"{exc.__class__.__name__}"[:500]
        event.save(update_fields=["status", "error", "attempts"])
        return False


def _handle_payment_topic(client, payment_id) -> bool:
    """Pagamentos de assinaturas chegam pela Payments API; pagamentos de orders são tratados pelo tópico order."""
    from apps.billing.models import SubscriptionInvoice

    cycle = SubscriptionInvoice.objects.filter(gateway_payment_id=str(payment_id)).select_related("subscription").first()
    if not cycle:
        return False
    data = mp_payments.get_payment(client, payment_id)
    subscription_service.record_subscription_payment(cycle, data, client.credentials.environment)
    return True
