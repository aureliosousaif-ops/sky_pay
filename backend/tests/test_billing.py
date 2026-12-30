from datetime import timedelta
from decimal import Decimal

from django.core import mail
from django.test import TestCase
from django.utils import timezone

from apps.billing.models import FinancialTransaction, Invoice, Payment
from apps.billing.services.pricing import compute_invoice_total, estimate_fee, validate_installments
from apps.core.exceptions import BusinessError
from apps.core.models import SystemSettings
from apps.core.money import to_money

from .helpers import MercadoPagoError, api, fake_mp, make_customer_user, make_invoice, make_service, make_staff, order_response


class FinancialCalculationTests(TestCase):
    def test_total_uses_decimal_and_discount(self):
        self.assertEqual(compute_invoice_total(Decimal("1000.00"), Decimal("100.005")), Decimal("899.99"))

    def test_float_is_rejected(self):
        with self.assertRaises(TypeError):
            to_money(10.5)

    def test_invalid_discount(self):
        with self.assertRaises(BusinessError):
            compute_invoice_total(Decimal("100"), Decimal("100"))
        with self.assertRaises(BusinessError):
            compute_invoice_total(Decimal("100"), Decimal("-1"))

    def test_fee_estimate(self):
        system = SystemSettings.load()
        self.assertEqual(estimate_fee("pix", Decimal("100.00"), system), Decimal("0.99"))
        self.assertEqual(estimate_fee("credit_card", Decimal("100.00"), system), Decimal("4.98"))

    def test_installments_limits(self):
        self.assertEqual(validate_installments(3, 6), 3)
        for bad in (0, 7, 13, "x"):
            with self.assertRaises(BusinessError):
                validate_installments(bad, 6)
        with self.assertRaises(BusinessError):
            validate_installments(13, 20)  # teto absoluto 12


class InvoiceAdminTests(TestCase):
    def setUp(self):
        self.admin = make_staff("finance")
        _, self.customer = make_customer_user()
        self.service = make_service()

    def test_create_invoice_computes_total_and_ignores_client_total(self):
        resp = api(self.admin).post(
            "/api/admin/invoices/",
            {
                "customer": self.customer.pk,
                "service": self.service.pk,
                "description": "Site",
                "amount": "1500.00",
                "discount": "150.00",
                "total": "1.00",
                "due_date": str(timezone.localdate() + timedelta(days=3)),
                "max_installments": 6,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(resp.data["total"], "1350.00")
        invoice = Invoice.objects.get(pk=resp.data["id"])
        self.assertGreaterEqual(len(invoice.public_token), 40)
        self.assertTrue(resp.data["public_url"].endswith(invoice.public_token))
        self.assertEqual(len(mail.outbox), 1)

    def test_past_due_date_rejected(self):
        resp = api(self.admin).post(
            "/api/admin/invoices/",
            {
                "customer": self.customer.pk,
                "description": "x",
                "amount": "10",
                "due_date": str(timezone.localdate() - timedelta(days=1)),
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_cannot_change_amount_of_paid_invoice(self):
        invoice = make_invoice(self.customer)
        invoice.status = Invoice.Status.PAID
        invoice.save()
        resp = api(self.admin).patch(f"/api/admin/invoices/{invoice.pk}/", {"amount": "1.00"}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_service_with_history_cannot_be_deleted(self):
        make_invoice(self.customer, service=self.service)
        admin = make_staff("admin", "root@sky.test")
        resp = api(admin).delete(f"/api/admin/services/{self.service.pk}/")
        self.assertEqual(resp.status_code, 409)
        unused = make_service(name="Novo")
        self.assertEqual(api(admin).delete(f"/api/admin/services/{unused.pk}/").status_code, 204)


class PublicCheckoutTests(TestCase):
    def setUp(self):
        _, self.customer = make_customer_user()
        self.invoice = make_invoice(self.customer)  # total 900.00
        self.url = f"/api/public/invoices/{self.invoice.public_token}/pay/"
        self.payer = {"email": "pagador@example.com", "first_name": "Ana"}

    def test_public_invoice_hides_personal_data(self):
        resp = api().get(f"/api/public/invoices/{self.invoice.public_token}/")
        self.assertEqual(resp.status_code, 200)
        self.assertNotIn("document", str(resp.data))
        self.assertNotIn(self.customer.email, str(resp.data))
        self.assertEqual(resp.data["customer_first_name"], "Cliente")

    def test_unknown_token_404(self):
        self.assertEqual(api().get("/api/public/invoices/abc/").status_code, 404)

    def test_pix_payment_uses_backend_amount(self):
        with fake_mp() as mp:
            mp.on(
                "POST",
                "/v1/orders",
                lambda body: order_response(self.invoice, status="action_required", detail="waiting_transfer"),
            )
            resp = api().post(self.url, {"method": "pix", "payer": self.payer, "amount": "0.01"}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(resp.data["status"], "pending")
        self.assertTrue(resp.data["pix_qr_code"])
        sent = mp.calls[0]["json"]
        self.assertEqual(sent["total_amount"], "900.00")
        self.assertEqual(sent["transactions"]["payments"][0]["amount"], "900.00")
        self.assertEqual(sent["external_reference"], self.invoice.external_reference)
        self.assertTrue(mp.calls[0]["idempotency_key"])
        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, Invoice.Status.PENDING)  # não aprova na criação PIX

    def test_pending_pix_is_reused(self):
        with fake_mp() as mp:
            mp.on(
                "POST",
                "/v1/orders",
                lambda body: order_response(self.invoice, status="action_required", detail="waiting_transfer"),
            )
            first = api().post(self.url, {"method": "pix", "payer": self.payer}, format="json")
            second = api().post(self.url, {"method": "pix", "payer": self.payer}, format="json")
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual(len(mp.calls), 1)

    def test_card_with_installments_approved(self):
        card = {"token": "tok_123", "payment_method_id": "master", "installments": 3}
        with fake_mp() as mp:
            mp.on("POST", "/v1/orders", lambda body: order_response(self.invoice, method="card"))
            resp = api().post(self.url, {"method": "credit_card", "payer": self.payer, "card": card}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(resp.data["status"], "approved")
        self.assertEqual(mp.calls[0]["json"]["transactions"]["payments"][0]["payment_method"]["installments"], 3)
        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, Invoice.Status.PAID)
        kinds = set(FinancialTransaction.objects.values_list("kind", flat=True))
        self.assertEqual(kinds, {"payment", "fee"})
        payment = Payment.objects.get()
        self.assertEqual(payment.fee_amount, Decimal("44.82"))
        self.assertEqual(payment.net_amount, Decimal("855.18"))

    def test_installments_above_invoice_limit_rejected(self):
        card = {"token": "tok", "payment_method_id": "visa", "installments": 7}
        with fake_mp():
            resp = api().post(self.url, {"method": "credit_card", "payer": self.payer, "card": card}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(Payment.objects.count(), 0)

    def test_card_rejected_by_gateway(self):
        card = {"token": "tok", "payment_method_id": "visa", "installments": 1}
        with fake_mp() as mp:
            mp.on("POST", "/v1/orders", error=MercadoPagoError(402, "failed", "failed"))
            resp = api().post(self.url, {"method": "credit_card", "payer": self.payer, "card": card}, format="json")
        self.assertEqual(resp.status_code, 402)
        self.assertEqual(Payment.objects.get().status, "rejected")
        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, Invoice.Status.PENDING)

    def test_cannot_pay_twice(self):
        card = {"token": "tok", "payment_method_id": "master", "installments": 1}
        with fake_mp() as mp:
            mp.on("POST", "/v1/orders", lambda body: order_response(self.invoice, method="card"))
            api().post(self.url, {"method": "credit_card", "payer": self.payer, "card": card}, format="json")
            resp = api().post(self.url, {"method": "pix", "payer": self.payer}, format="json")
        self.assertEqual(resp.status_code, 409)
        self.assertEqual(len(mp.calls), 1)

    def test_client_idempotency_key_returns_same_payment(self):
        key = "a1b2c3d4e5f6a7b8c9d0"
        card = {"token": "tok", "payment_method_id": "master", "installments": 1}
        with fake_mp() as mp:
            mp.on(
                "POST",
                "/v1/orders",
                lambda body: order_response(self.invoice, method="card", status="processing", detail="in_process"),
            )
            r1 = api().post(
                self.url, {"method": "credit_card", "payer": self.payer, "card": card, "idempotency_key": key}, format="json"
            )
            r2 = api().post(
                self.url, {"method": "credit_card", "payer": self.payer, "card": card, "idempotency_key": key}, format="json"
            )
        self.assertEqual(r1.data["id"], r2.data["id"])
        self.assertEqual(len(mp.calls), 1)
        self.assertEqual(mp.calls[0]["idempotency_key"], key)

    def test_mismatched_amount_from_gateway_is_not_approved(self):
        card = {"token": "tok", "payment_method_id": "master", "installments": 1}
        with fake_mp() as mp:
            mp.on("POST", "/v1/orders", lambda body: order_response(self.invoice, method="card", amount=Decimal("1.00")))
            resp = api().post(self.url, {"method": "credit_card", "payer": self.payer, "card": card}, format="json")
        self.assertEqual(resp.status_code, 502)
        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, Invoice.Status.PENDING)
        self.assertEqual(Payment.objects.get().status, "error")

    def test_method_not_allowed(self):
        self.invoice.allow_card = False
        self.invoice.save()
        card = {"token": "tok", "payment_method_id": "master", "installments": 1}
        with fake_mp():
            resp = api().post(self.url, {"method": "credit_card", "payer": self.payer, "card": card}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_lookup_requires_matching_document(self):
        masked = api().post(
            "/api/public/invoices/lookup/", {"number": self.invoice.number, "document": "123.456.789-09"}, format="json"
        )
        self.assertEqual(masked.status_code, 200)
        self.assertEqual(masked.data["token"], self.invoice.public_token)
        bad = api().post("/api/public/invoices/lookup/", {"number": self.invoice.number, "document": "000"}, format="json")
        self.assertEqual(bad.status_code, 404)
        missing = api().post("/api/public/invoices/lookup/", {"number": self.invoice.number}, format="json")
        self.assertEqual(missing.status_code, 400)
