"""Cliente HTTP da API oficial do Mercado Pago. Nunca registra tokens em logs."""

import logging
import time
import uuid
from decimal import Decimal

import requests
from django.conf import settings

from .config import MPCredentials, get_credentials

logger = logging.getLogger("skytechpay")


class MercadoPagoError(Exception):
    def __init__(self, status: int, message: str, code: str = "", errors=None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code
        self.errors = errors or []


class MercadoPagoClient:
    def __init__(self, credentials: MPCredentials | None = None, session: requests.Session | None = None):
        self.credentials = credentials or get_credentials()
        if not self.credentials.is_configured:
            raise MercadoPagoError(503, "Mercado Pago não configurado.", "not_configured")
        self.base = settings.MERCADOPAGO["API_BASE"].rstrip("/")
        self.timeout = settings.MERCADOPAGO["TIMEOUT"]
        self.session = session or requests.Session()

    def request(self, method: str, path: str, json=None, params=None, idempotency_key: str | None = None):
        headers = {
            "Authorization": f"Bearer {self.credentials.access_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        if method.upper() in ("POST", "PUT") or idempotency_key:
            headers["X-Idempotency-Key"] = idempotency_key or uuid.uuid4().hex
        url = f"{self.base}{path}"
        retries = 3 if method.upper() == "GET" else 1
        last_exc = None
        for attempt in range(retries):
            try:
                response = self.session.request(method, url, json=json, params=params, headers=headers, timeout=self.timeout)
            except requests.RequestException as exc:
                last_exc = exc
                logger.warning("Falha de rede com Mercado Pago (%s %s), tentativa %s", method, path, attempt + 1)
                time.sleep(0.5 * (attempt + 1))
                continue
            if response.status_code in (429, 500, 502, 503, 504) and attempt < retries - 1:
                time.sleep(float(response.headers.get("Retry-After", 0.5 * (attempt + 1))))
                continue
            return self._handle(response, method, path)
        raise MercadoPagoError(503, "Mercado Pago indisponível no momento.", "network_error") from last_exc

    @staticmethod
    def _handle(response, method, path):
        try:
            # Números do gateway viram Decimal já na leitura: nenhum float circula no sistema.
            body = response.json(parse_float=Decimal) if response.content else {}
        except ValueError:
            body = {}
        if response.status_code >= 400:
            errors = body.get("errors") if isinstance(body, dict) else None
            code = ""
            message = "Erro ao comunicar com o Mercado Pago."
            if isinstance(body, dict):
                code = str(body.get("error") or (errors[0].get("code") if errors else "") or "")
                message = str(body.get("message") or (errors[0].get("message") if errors else message))
            logger.warning(
                "Mercado Pago respondeu %s em %s %s (code=%s, x-request-id=%s)",
                response.status_code,
                method,
                path,
                code,
                response.headers.get("x-request-id", ""),
            )
            raise MercadoPagoError(response.status_code, message, code, errors)
        return body

    def get(self, path, params=None):
        return self.request("GET", path, params=params)

    def post(self, path, json=None, idempotency_key=None):
        return self.request("POST", path, json=json, idempotency_key=idempotency_key)

    def put(self, path, json=None):
        return self.request("PUT", path, json=json)
