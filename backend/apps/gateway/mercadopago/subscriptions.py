"""API de Assinaturas (preapproval) para recorrência automática no cartão."""

from datetime import date, datetime, time

from django.utils import timezone

from apps.core.money import money_str

from .client import MercadoPagoClient

PREAPPROVAL_STATUS_MAP = {
    "pending": "pending",
    "authorized": "active",
    "paused": "paused",
    "cancelled": "cancelled",
}


def _iso(d: date) -> str:
    dt = timezone.make_aware(datetime.combine(d, time(12, 0)))
    return dt.isoformat(timespec="milliseconds")


def create_preapproval(
    client: MercadoPagoClient,
    *,
    reason: str,
    external_reference: str,
    payer_email: str,
    amount,
    frequency: int,
    frequency_type: str,
    start_date: date,
    back_url: str,
    card_token_id: str | None = None,
) -> dict:
    body = {
        "reason": reason[:255],
        "external_reference": external_reference,
        "payer_email": payer_email,
        "back_url": back_url,
        "auto_recurring": {
            "frequency": frequency,
            "frequency_type": frequency_type,
            # A API de assinaturas espera número; o valor já vem quantizado em 2 casas a partir de Decimal.
            "transaction_amount": float(money_str(amount)),
            "currency_id": "BRL",
        },
    }
    if start_date > timezone.localdate():
        body["auto_recurring"]["start_date"] = _iso(start_date)
    if card_token_id:
        body["card_token_id"] = card_token_id
        body["status"] = "authorized"
    else:
        body["status"] = "pending"
    return client.post("/preapproval", json=body)


def get_preapproval(client: MercadoPagoClient, preapproval_id: str) -> dict:
    return client.get(f"/preapproval/{preapproval_id}")


def cancel_preapproval(client: MercadoPagoClient, preapproval_id: str) -> dict:
    return client.put(f"/preapproval/{preapproval_id}", json={"status": "cancelled"})


def get_authorized_payment(client: MercadoPagoClient, authorized_payment_id: str) -> dict:
    return client.get(f"/authorized_payments/{authorized_payment_id}")
