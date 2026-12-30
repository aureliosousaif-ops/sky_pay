"""Validação da assinatura x-signature (HMAC-SHA256) das notificações do Mercado Pago."""

import hashlib
import hmac
import time


def parse_signature(header: str) -> tuple[str, str]:
    ts, v1 = "", ""
    for part in (header or "").split(","):
        key, _, value = part.strip().partition("=")
        if key == "ts":
            ts = value.strip()
        elif key == "v1":
            v1 = value.strip()
    return ts, v1


def build_manifest(data_id: str, request_id: str, ts: str) -> str:
    parts = []
    if data_id:
        # IDs alfanuméricos devem ser usados em minúsculas no manifest.
        parts.append(f"id:{data_id.lower()};")
    if request_id:
        parts.append(f"request-id:{request_id};")
    if ts:
        parts.append(f"ts:{ts};")
    return "".join(parts)


def verify_signature(
    *, x_signature: str, x_request_id: str, data_id: str, secret: str, tolerance_seconds: int = 0, now: float | None = None
) -> bool:
    if not (x_signature and secret):
        return False
    ts, v1 = parse_signature(x_signature)
    if not (ts and v1):
        return False
    if tolerance_seconds:
        try:
            ts_seconds = int(ts) / 1000 if len(ts) > 10 else int(ts)
        except ValueError:
            return False
        if abs((now or time.time()) - ts_seconds) > tolerance_seconds:
            return False
    manifest = build_manifest(data_id, x_request_id, ts)
    expected = hmac.new(secret.encode(), manifest.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, v1)
