from celery import shared_task

from .models import WebhookEvent
from .services import process_event


@shared_task(bind=True, max_retries=5, default_retry_delay=60)
def process_webhook_event_task(self, event_id: int):
    event = WebhookEvent.objects.get(pk=event_id)
    if event.status == WebhookEvent.Status.PROCESSED:
        return
    if not process_event(event):
        raise self.retry()
