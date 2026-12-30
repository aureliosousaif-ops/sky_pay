"""Orders API (Checkout Transparente): PIX e cartão de crédito com parcelamento."""

from decimal import Decimal

from apps.core.money import money_str

from .client import MercadoPagoClient

# Mapeamento de status da Orders API para o status interno do pagamento.
ORDER_STATUS_MAP = {
    ("processed", "accredited"): "approved",
    ("processed", None): "approved",
    ("action_required", None): "pending",
    ("processing", None): "in_process",
    ("created", None): "pending",
    ("failed", None): "rejected",
    ("rejected", None): "rejected",
    ("canceled", None): "cancelled",
    ("cancelled", None): "cancelled",
    ("expired", None): "expired",
    ("refunded", None): "refunded",
    ("partially_refunded", None): "partially_refunded",
    ("charged_back", None): "refunded",
}


def map_status(status: str, status_detail: str = "") -> str:
    status = (status or "").lower()
    detail = (status_detail or "").lower()
    if detail in ("expired",):
        return "expired"
    if detail in ("partially_refunded",):
        return "partially_refunded"
    if (status, detail) in ORDER_STATUS_MAP:
        return ORDER_STATUS_MAP[(status, detail)]
    return ORDER_STATUS_MAP.get((status, None), "pending")


def build_order_payload(
    *,
    external_reference: str,
    amount: Decimal,
    description: str,
    payer: dict,
    method: str,
    card: dict | None = None,
) -> dict:
    total = money_str(amount)
    if method == "pix":
        payment_method = {"id": "pix", "type": "bank_transfer"}
    elif method == "credit_card":
        payment_method = {
            "id": card["payment_method_id"],
            "type": "credit_card",
            "token": card["token"],
            "installments": int(card["installments"]),
        }
    else:
        raise ValueError("Método de pagamento não suportado")
    payment = {"amount": total, "payment_method": payment_method}
    body = {
        "type": "online",
        "processing_mode": "automatic",
        "external_reference": external_reference,
        "total_amount": total,
        "description": description[:150],
        "payer": {k: v for k, v in payer.items() if v},
        "transactions": {"payments": [payment]},
    }
    return body


def create_order(client: MercadoPagoClient, payload: dict, idempotency_key: str) -> dict:
    return client.post("/v1/orders", json=payload, idempotency_key=idempotency_key)


def get_order(client: MercadoPagoClient, order_id: str) -> dict:
    return client.get(f"/v1/orders/{order_id}")


def cancel_order(client: MercadoPagoClient, order_id: str, idempotency_key: str) -> dict:
    return client.post(f"/v1/orders/{order_id}/cancel", idempotency_key=idempotency_key)


def refund_order(
    client: MercadoPagoClient, order_id: str, idempotency_key: str, amount: Decimal | None = None, transaction_id: str = ""
) -> dict:
    """Reembolso total (body vazio) ou parcial (valor + id da transação)."""
    body = None
    if amount is not None:
        body = {"transactions": [{"id": transaction_id, "amount": money_str(amount)}]}
    return client.post(f"/v1/orders/{order_id}/refund", json=body, idempotency_key=idempotency_key)


def first_payment(order: dict) -> dict:
    payments = ((order or {}).get("transactions") or {}).get("payments") or []
    return payments[0] if payments else {}
