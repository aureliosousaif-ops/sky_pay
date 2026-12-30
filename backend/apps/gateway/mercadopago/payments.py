"""Payments API: consulta e estorno de pagamentos gerados pelas assinaturas."""

from decimal import Decimal

from apps.core.money import money_str

from .client import MercadoPagoClient

PAYMENT_STATUS_MAP = {
    "approved": "approved",
    "authorized": "in_process",
    "in_process": "in_process",
    "in_mediation": "in_process",
    "pending": "pending",
    "rejected": "rejected",
    "cancelled": "cancelled",
    "refunded": "refunded",
    "charged_back": "refunded",
}


def get_payment(client: MercadoPagoClient, payment_id: str) -> dict:
    return client.get(f"/v1/payments/{payment_id}")


def refund_payment(client: MercadoPagoClient, payment_id: str, idempotency_key: str, amount: Decimal | None = None) -> dict:
    body = {"amount": float(money_str(amount))} if amount is not None else None
    return client.post(f"/v1/payments/{payment_id}/refunds", json=body, idempotency_key=idempotency_key)
