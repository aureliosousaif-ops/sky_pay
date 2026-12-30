import logging

from celery import shared_task

from .services.invoices import mark_overdue, send_due_reminders
from .services.subscriptions import generate_due_pix_cycles

logger = logging.getLogger("skytechpay")


def run_daily_jobs():
    result = {
        "overdue": mark_overdue(),
        "pix_cycles": generate_due_pix_cycles(),
        "reminders": send_due_reminders(),
    }
    logger.info("Rotina diária de cobrança: %s", result)
    return result


@shared_task
def run_daily_billing_jobs():
    return run_daily_jobs()
