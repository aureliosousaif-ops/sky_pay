import hashlib
import hmac
import json as jsonlib
import time
from contextlib import contextmanager
from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.billing.models import Customer, Invoice, Service
from apps.gateway.mercadopago.client import MercadoPagoClient, MercadoPagoError

WEBHOOK_SECRET = "test-webhook-secret"


def make_staff(role_code="admin", email=None):
    role = Role.objects.get(code=role_code)
    return User.objects.create_user(email=email or f"{role_code}@sky.test", password="Senha!Forte123", role=role)


def make_customer_user(email="cliente@sky.test"):
    user = User.objects.create_user(email=email, password="Senha!Forte123", role=Role.objects.get(code="customer"))
    customer = Customer.objects.create(user=user, name="Cliente Teste", email=email, document="12345678909")
    return user, customer


def make_service(**kw):
    defaults = {"name": "Site institucional", "price": Decimal("1500.00"), "max_installments": 6}
    defaults.update(kw)
    return Service.objects.create(**defaults)


def make_invoice(customer, **kw):
    defaults = {
        "description": "Desenvolvimento de site",
        "amount": Decimal("1000.00"),
        "discount": Decimal("100.00"),
        "due_date": timezone.localdate() + timedelta(days=5),
        "max_installments": 6,
    }
    defaults.update(kw)
    invoice = Invoice(customer=customer, **defaults)
    invoice.save()
    return invoice


def api(user=None):
    client = APIClient()
    if user:
        client.force_authenticate(user)
    return client


def sign(data_id: str, request_id: str = "req-1", secret: str = WEBHOOK_SECRET, ts: str | None = None):
    ts = ts or str(int(time.time() * 1000))
    manifest = f"id:{data_id.lower()};request-id:{request_id};ts:{ts};"
    v1 = hmac.new(secret.encode(), manifest.encode(), hashlib.sha256).hexdigest()
    return {"HTTP_X_SIGNATURE": f"ts={ts},v1={v1}", "HTTP_X_REQUEST_ID": request_id}


def order_response(
    invoice, *, order_id="ORD01TEST", status="processed", detail="accredited", method="pix", amount=None, paid=None
):
    amount = f"{(amount if amount is not None else invoice.total):.2f}"
    pm = {"id": "pix", "type": "bank_transfer"} if method == "pix" else {"id": "master", "type": "credit_card", "installments": 3}
    if method == "pix":
        pm.update({"qr_code": "00020126PIXCOPIAECOLA", "qr_code_base64": "iVBORw0KGgo=", "ticket_url": "https://mp.test/ticket"})
    return {
        "id": order_id,
        "status": status,
        "status_detail": detail,
        "external_reference": invoice.external_reference,
        "total_amount": amount,
        "total_paid_amount": paid if paid is not None else (amount if status == "processed" else "0.00"),
        "transactions": {
            "payments": [
                {
                    "id": "PAY01TEST",
                    "amount": amount,
                    "paid_amount": paid if paid is not None else (amount if status == "processed" else "0.00"),
                    "status": status,
                    "status_detail": detail,
                    "payment_method": pm,
                }
            ]
        },
    }


class FakeMP:
    """Substitui as chamadas HTTP ao Mercado Pago com respostas controladas por rota."""

    def __init__(self):
        self.routes = {}
        self.calls = []

    def on(self, method, path, response=None, error=None):
        self.routes[(method.upper(), path)] = (response, error)

    def __call__(self, client_self, method, path, json=None, params=None, idempotency_key=None):
        self.calls.append({"method": method.upper(), "path": path, "json": json, "idempotency_key": idempotency_key})
        key = (method.upper(), path)
        if key not in self.routes:
            raise AssertionError(f"Chamada inesperada ao Mercado Pago: {key}")
        response, error = self.routes[key]
        if error:
            raise error
        result = response(json) if callable(response) else response
        # Simula o parse real do cliente: JSON com números -> Decimal.
        return jsonlib.loads(jsonlib.dumps(result, default=str), parse_float=Decimal)


@contextmanager
def fake_mp():
    fake = FakeMP()
    with mock.patch.object(MercadoPagoClient, "request", autospec=True, side_effect=fake):
        yield fake


__all__ = ["MercadoPagoError"]
