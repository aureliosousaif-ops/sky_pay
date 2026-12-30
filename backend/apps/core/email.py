"""Envio de e-mail por API HTTP (Resend). Necessário em hospedagens que bloqueiam SMTP, como a Cube."""

import logging

import requests
from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend

logger = logging.getLogger(__name__)


class ResendEmailBackend(BaseEmailBackend):
    endpoint = "https://api.resend.com/emails"

    def send_messages(self, email_messages):
        api_key = getattr(settings, "RESEND_API_KEY", "")
        if not api_key:
            if not self.fail_silently:
                raise RuntimeError("RESEND_API_KEY não configurada.")
            return 0
        sent = 0
        for message in email_messages:
            payload = {
                "from": message.from_email or settings.DEFAULT_FROM_EMAIL,
                "to": list(message.to),
                "subject": message.subject,
                "text": message.body,
            }
            if message.cc:
                payload["cc"] = list(message.cc)
            if message.bcc:
                payload["bcc"] = list(message.bcc)
            if message.reply_to:
                payload["reply_to"] = list(message.reply_to)
            for alt, mimetype in getattr(message, "alternatives", []):
                if mimetype == "text/html":
                    payload["html"] = alt
            try:
                resp = requests.post(
                    self.endpoint,
                    json=payload,
                    headers={"Authorization": f"Bearer {api_key}"},
                    timeout=15,
                )
                resp.raise_for_status()
                sent += 1
            except requests.RequestException as exc:
                status = getattr(exc.response, "status_code", None)
                logger.error("Falha ao enviar e-mail via Resend", extra={"status": status})
                if not self.fail_silently:
                    raise
        return sent
