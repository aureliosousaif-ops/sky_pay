"""Logs estruturados em JSON com remoção de segredos."""

import json
import logging
import re
from datetime import UTC, datetime

SECRET_PATTERNS = [
    (re.compile(r"APP_USR-[A-Za-z0-9\-]{8,}"), "[REDACTED]"),
    (re.compile(r"TEST-[A-Za-z0-9\-]{16,}"), "[REDACTED]"),
    (re.compile(r"(Bearer\s+)[A-Za-z0-9\-\._~\+/]+=*", re.IGNORECASE), r"\1[REDACTED]"),
    (
        re.compile(r"(\"?(?:access_token|password|secret|token|card_token_id)\"?\s*[:=]\s*\"?)[^\",\s}]+", re.IGNORECASE),
        r"\1[REDACTED]",
    ),
]


def redact(text: str) -> str:
    for pattern, replacement in SECRET_PATTERNS:
        text = pattern.sub(replacement, text)
    return text


class RedactSecretsFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:  # noqa: BLE001
            return True
        record.msg = redact(message)
        record.args = ()
        return True


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "ts": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key in ("request_id", "invoice_id", "payment_id", "event_id"):
            if hasattr(record, key):
                payload[key] = getattr(record, key)
        if record.exc_info:
            payload["exc"] = redact(self.formatException(record.exc_info))
        return json.dumps(payload, ensure_ascii=False)
