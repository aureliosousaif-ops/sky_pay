import logging
import time
from datetime import datetime, timedelta

from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.utils import timezone

from apps.billing.tasks import run_daily_jobs

logger = logging.getLogger(__name__)


def seconds_until(hour: int, now: datetime) -> float:
    target = now.replace(hour=hour, minute=0, second=0, microsecond=0)
    if target <= now:
        target += timedelta(days=1)
    return (target - now).total_seconds()


class Command(BaseCommand):
    help = "Executa a rotina diária: marca vencidas, gera ciclos PIX de assinaturas e envia lembretes."

    def add_arguments(self, parser):
        parser.add_argument(
            "--loop",
            action="store_true",
            help="Fica rodando e executa a rotina todo dia no horário de --hour (para hospedagens sem cron).",
        )
        parser.add_argument("--hour", type=int, default=7, help="Hora local (America/Sao_Paulo) da execução diária.")

    def handle(self, *args, **options):
        if not options["loop"]:
            self.stdout.write(str(run_daily_jobs()))
            return
        hour = options["hour"]
        logger.info("Rotina diária em modo contínuo", extra={"hour": hour})
        # Roda uma vez ao subir (as tarefas são idempotentes) e depois todo dia no horário.
        while True:
            try:
                close_old_connections()
                result = run_daily_jobs()
                logger.info("Rotina diária executada", extra={"result": str(result)})
            except Exception:
                logger.exception("Falha na rotina diária")
            finally:
                close_old_connections()
            time.sleep(seconds_until(hour, timezone.localtime()))
