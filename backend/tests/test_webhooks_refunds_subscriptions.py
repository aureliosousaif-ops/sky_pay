import os
import time
import unittest
from datetime import timedelta
from decimal import Decimal

from django.test import TestCase
from django.utils import timezone

from apps.billing.models import FinancialTransaction, Invoice, Notification, Payment, Subscription, SubscriptionInvoice
from apps.billing.services.subscriptions import add_period, generate_due_pix_cycles
from apps.gateway.mercadopago.signature import build_manifest, verify_signature
from apps.gateway.models import WebhookEvent

from .helpers import (
    WEBHOOK_SECRET,
    MercadoPagoError,
    api,
    fake_mp,
    make_customer_user,
    make_invoice,
    make_service,
    make_staff,
    order_response,
    sign,
)


class SignatureTests(TestCase):
    def test_manifest_format(self):
        self.assertEqual(build_manifest("ORD01ABC", "req", "123"), "id:ord01abc;request-id:req;ts:123;")

    def test_valid_and_invalid(self):
        headers = sign("ORD01ABC")
        args = {"x_signature": headers["HTTP_X_SIGNATURE"], "x_request_id": "req-1", "data_id": "ORD01ABC"}
        self.assertTrue(verify_signature(secret=WEBHOOK_SECRET, **args))
        self.assertFalse(verify_signature(secret="outro", **args))
        self.assertFalse(verify_signature(secret=WEBHOOK_SECRET, **{**args, "data_id": "ORD01XYZ"}))
        self.assertFalse(verify_signature(secret=WEBHOOK_SECRET, **{**args, "x_signature": ""}))

    def test_tolerance_rejects_old_timestamp(self):
        old_ts = str(int((time.time() - 3600) * 1000))
        headers = sign("1", ts=old_ts)
        self.assertFalse(
            verify_signature(
                x_signature=headers["HTTP_X_SIGNATURE"],
                x_request_id="req-1",
                data_id="1",
                secret=WEBHOOK_SECRET,
                tolerance_seconds=600,
            )
        )


class WebhookTests(TestCase):
    def setUp(self):
        _, self.customer = make_customer_user()
        self.invoice = make_invoice(self.customer)
        self.payment = Payment.objects.create(
            invoice=self.invoice,
            method="pix",
            amount=self.invoice.total,
            idempotency_key="k1",
            gateway_order_id="ORD01TEST",
            status="pending",
        )
        self.url = "/api/webhooks/mercadopago/?data.id=ORD01TEST&type=order"
        self.body = {"action": "order.processed", "type": "order", "live_mode": False, "data": {"id": "ORD01TEST"}}

    def post(self, request_id="req-1", headers=None, body=None):
        return api().post(self.url, body or self.body, format="json", **(headers or sign("ORD01TEST", request_id)))

    def test_invalid_signature_rejected_and_logged(self):
        resp = self.post(headers=sign("ORD01TEST", secret="errado"))
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(WebhookEvent.objects.get().status, WebhookEvent.Status.INVALID_SIGNATURE)
        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, Invoice.Status.PENDING)

    def test_body_is_not_trusted_resource_is_fetched(self):
        """O corpo diz 'processed', mas a API oficial diz 'action_required': nada é aprovado."""
        with fake_mp() as mp:
            mp.on(
                "GET", "/v1/orders/ORD01TEST", order_response(self.invoice, status="action_required", detail="waiting_transfer")
            )
            resp = self.post()
        self.assertEqual(resp.status_code, 200)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, "pending")
        self.assertEqual(mp.calls[0]["path"], "/v1/orders/ORD01TEST")

    def test_approval_via_webhook_is_idempotent(self):
        with fake_mp() as mp:
            mp.on("GET", "/v1/orders/ORD01TEST", order_response(self.invoice))
            self.assertEqual(self.post("req-1").status_code, 200)
            self.assertEqual(self.post("req-1").status_code, 200)  # mesmo request-id: duplicado
            self.assertEqual(self.post("req-2").status_code, 200)  # reenvio com novo request-id
        self.invoice.refresh_from_db()
        self.payment.refresh_from_db()
        self.assertEqual(self.invoice.status, Invoice.Status.PAID)
        self.assertEqual(self.payment.status, "approved")
        self.assertEqual(FinancialTransaction.objects.filter(kind="payment").count(), 1)
        self.assertEqual(Notification.objects.filter(event="payment_approved").count(), 1)
        self.assertEqual(WebhookEvent.objects.count(), 2)
        self.assertEqual(self.payment.history.filter(to_status="approved").count(), 1)

    def test_wrong_reference_is_not_applied(self):
        other = make_invoice(self.customer)
        with fake_mp() as mp:
            mp.on("GET", "/v1/orders/ORD01TEST", order_response(other, order_id="ORD01TEST"))
            resp = self.post()
        self.assertEqual(resp.status_code, 500)  # falha -> Mercado Pago reenvia
        self.assertEqual(WebhookEvent.objects.get().status, WebhookEvent.Status.FAILED)
        self.invoice.refresh_from_db()
        self.assertEqual(self.invoice.status, Invoice.Status.PENDING)

    def test_status_does_not_regress(self):
        with fake_mp() as mp:
            mp.on("GET", "/v1/orders/ORD01TEST", order_response(self.invoice))
            self.post("req-1")
            mp.on(
                "GET", "/v1/orders/ORD01TEST", order_response(self.invoice, status="action_required", detail="waiting_transfer")
            )
            self.post("req-2")
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, "approved")

    def test_duplicate_payment_is_flagged_not_settled_twice(self):
        second = Payment.objects.create(
            invoice=self.invoice,
            method="pix",
            amount=self.invoice.total,
            idempotency_key="k2",
            gateway_order_id="ORD02TEST",
            status="pending",
        )
        with fake_mp() as mp:
            mp.on("GET", "/v1/orders/ORD01TEST", order_response(self.invoice))
            mp.on("GET", "/v1/orders/ORD02TEST", order_response(self.invoice, order_id="ORD02TEST"))
            self.post("req-1")
            api().post(
                "/api/webhooks/mercadopago/?data.id=ORD02TEST&type=order",
                {**self.body, "data": {"id": "ORD02TEST"}},
                format="json",
                **sign("ORD02TEST", "req-9"),
            )
        second.refresh_from_db()
        self.assertEqual(second.status_detail, "duplicate_needs_refund")
        self.assertEqual(Notification.objects.filter(event="payment_approved").count(), 1)

    def test_unsupported_topic_ignored(self):
        resp = api().post("/api/webhooks/mercadopago/?data.id=1&type=merchant_order", {}, format="json", **sign("1"))
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(WebhookEvent.objects.get().status, WebhookEvent.Status.IGNORED)

    def test_production_notification_rejected_when_production_disabled(self):
        resp = self.post(body={**self.body, "live_mode": True})
        self.assertEqual(resp.status_code, 401)


class RefundTests(TestCase):
    def setUp(self):
        self.admin = make_staff("finance")
        _, self.customer = make_customer_user()
        self.invoice = make_invoice(self.customer)
        self.invoice.status = Invoice.Status.PAID
        self.invoice.save()
        self.payment = Payment.objects.create(
            invoice=self.invoice,
            method="credit_card",
            amount=Decimal("900.00"),
            paid_amount=Decimal("900.00"),
            idempotency_key="k1",
            gateway_order_id="ORD01TEST",
            gateway_payment_id="PAY01TEST",
            status="approved",
        )
        self.url = f"/api/admin/payments/{self.payment.pk}/refund/"

    def test_partial_then_total_refund(self):
        with fake_mp() as mp:
            mp.on("POST", "/v1/orders/ORD01TEST/refund", {"id": "ORD01TEST", "transactions": {"refunds": [{"id": "REF1"}]}})
            r1 = api(self.admin).post(self.url, {"amount": "300.00", "reason": "Ajuste"}, format="json")
            self.assertEqual(r1.status_code, 201, r1.content)
            self.assertEqual(mp.calls[0]["json"], {"transactions": [{"id": "PAY01TEST", "amount": "300.00"}]})
            r2 = api(self.admin).post(self.url, {"reason": "Cancelamento"}, format="json")
            self.assertEqual(r2.status_code, 201)
            self.assertEqual(r2.data["amount"], "600.00")
        self.payment.refresh_from_db()
        self.invoice.refresh_from_db()
        self.assertEqual(self.payment.status, "refunded")
        self.assertEqual(self.invoice.status, Invoice.Status.REFUNDED)
        self.assertEqual(sum(t.amount for t in FinancialTransaction.objects.filter(kind="refund")), Decimal("900.00"))
        self.assertNotEqual(mp.calls[0]["idempotency_key"], mp.calls[1]["idempotency_key"])

    def test_refund_above_available_rejected(self):
        with fake_mp() as mp:
            resp = api(self.admin).post(self.url, {"amount": "901.00", "reason": "x"}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(mp.calls, [])

    def test_refund_requires_permission(self):
        support = make_staff("support")
        self.assertEqual(api(support).post(self.url, {"reason": "x"}, format="json").status_code, 403)

    def test_gateway_refusal_keeps_payment(self):
        with fake_mp() as mp:
            mp.on("POST", "/v1/orders/ORD01TEST/refund", error=MercadoPagoError(409, "Saldo insuficiente", "cannot_refund_order"))
            resp = api(self.admin).post(self.url, {"reason": "x"}, format="json")
        self.assertEqual(resp.status_code, 502)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, "approved")
        self.assertEqual(self.payment.refunds.get().status, "rejected")


class SubscriptionTests(TestCase):
    def setUp(self):
        self.admin = make_staff("finance")
        self.user, self.customer = make_customer_user()
        self.plan = make_service(name="Agente WhatsApp", billing_type="subscription", price=Decimal("199.90"))

    def test_add_period_month_end(self):
        from datetime import date

        self.assertEqual(add_period(date(2026, 1, 31), 1, "months"), date(2026, 2, 28))
        self.assertEqual(add_period(date(2026, 12, 15), 1, "months"), date(2027, 1, 15))
        self.assertEqual(add_period(date(2026, 1, 1), 15, "days"), date(2026, 1, 16))

    def test_pix_subscription_generates_cycle_invoices(self):
        resp = api(self.admin).post(
            "/api/admin/subscriptions/", {"customer": self.customer.pk, "service": self.plan.pk, "method": "pix"}, format="json"
        )
        self.assertEqual(resp.status_code, 201, resp.content)
        sub = Subscription.objects.get()
        self.assertEqual(sub.status, "active")
        cycle = sub.cycles.get()
        self.assertEqual(cycle.invoice.total, Decimal("199.90"))
        self.assertFalse(cycle.invoice.allow_card)
        # Próximo ciclo só é gerado perto do vencimento e uma única vez.
        self.assertEqual(generate_due_pix_cycles(timezone.localdate()), 0)
        future = sub.next_billing_date
        self.assertEqual(generate_due_pix_cycles(future), 1)
        self.assertEqual(generate_due_pix_cycles(future), 0)
        self.assertEqual(sub.cycles.count(), 2)

    def test_card_subscription_by_customer_uses_preapproval(self):
        with fake_mp() as mp:
            mp.on(
                "POST",
                "/preapproval",
                {"id": "PRE1", "status": "authorized", "next_payment_date": "2027-01-29T12:00:00.000-03:00"},
            )
            resp = api(self.user).post(
                "/api/me/subscriptions/", {"service": self.plan.pk, "method": "credit_card", "card_token": "ctok"}, format="json"
            )
        self.assertEqual(resp.status_code, 201, resp.content)
        body = mp.calls[0]["json"]
        self.assertEqual(body["status"], "authorized")
        self.assertEqual(body["card_token_id"], "ctok")
        self.assertEqual(body["auto_recurring"]["transaction_amount"], 199.9)
        self.assertEqual(body["auto_recurring"]["currency_id"], "BRL")
        sub = Subscription.objects.get()
        self.assertEqual(sub.status, "active")
        self.assertEqual(sub.gateway_preapproval_id, "PRE1")

    def test_renewal_via_authorized_payment_webhook(self):
        Subscription.objects.create(
            customer=self.customer,
            service=self.plan,
            amount=Decimal("199.90"),
            method="credit_card",
            status="active",
            gateway_preapproval_id="PRE1",
        )
        with fake_mp() as mp:
            mp.on(
                "GET",
                "/authorized_payments/AP1",
                {
                    "id": "AP1",
                    "preapproval_id": "PRE1",
                    "transaction_amount": 199.9,
                    "status": "processed",
                    "debit_date": "2026-12-29T10:00:00.000-03:00",
                    "retry_attempt": 0,
                    "payment": {"id": 555, "status": "approved"},
                },
            )
            mp.on(
                "GET",
                "/v1/payments/555",
                {
                    "id": 555,
                    "status": "approved",
                    "status_detail": "accredited",
                    "transaction_amount": 199.9,
                    "payment_method_id": "master",
                },
            )
            for rid in ("r1", "r2"):
                resp = api().post(
                    "/api/webhooks/mercadopago/?data.id=AP1&type=subscription_authorized_payment",
                    {"type": "subscription_authorized_payment", "live_mode": False},
                    format="json",
                    **sign("AP1", rid),
                )
                self.assertEqual(resp.status_code, 200)
        cycle = SubscriptionInvoice.objects.get()
        self.assertEqual(cycle.status, "paid")
        self.assertEqual(cycle.invoice.status, Invoice.Status.PAID)
        self.assertEqual(Payment.objects.filter(status="approved").count(), 1)
        self.assertEqual(FinancialTransaction.objects.filter(kind="payment").count(), 1)

    def test_cancel_card_subscription(self):
        sub = Subscription.objects.create(
            customer=self.customer,
            service=self.plan,
            amount=Decimal("199.90"),
            method="credit_card",
            status="active",
            gateway_preapproval_id="PRE1",
        )
        with fake_mp() as mp:
            mp.on("PUT", "/preapproval/PRE1", {"id": "PRE1", "status": "cancelled"})
            resp = api(self.admin).post(
                f"/api/admin/subscriptions/{sub.pk}/cancel/", {"reason": "Pedido do cliente"}, format="json"
            )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(mp.calls[0]["json"], {"status": "cancelled"})
        sub.refresh_from_db()
        self.assertEqual(sub.status, "cancelled")
        self.assertTrue(Notification.objects.filter(event="subscription_cancelled").exists())

    def test_cancel_pix_subscription_cancels_open_invoice(self):
        api(self.admin).post(
            "/api/admin/subscriptions/", {"customer": self.customer.pk, "service": self.plan.pk, "method": "pix"}, format="json"
        )
        sub = Subscription.objects.get()
        api(self.admin).post(f"/api/admin/subscriptions/{sub.pk}/cancel/", {}, format="json")
        invoice = sub.cycles.get().invoice
        invoice.refresh_from_db()
        self.assertEqual(invoice.status, Invoice.Status.CANCELLED)

    def test_daily_jobs_mark_overdue_and_remind(self):
        from apps.billing.tasks import run_daily_jobs

        overdue = make_invoice(self.customer)
        Invoice.objects.filter(pk=overdue.pk).update(due_date=timezone.localdate() - timedelta(days=1))
        make_invoice(self.customer, due_date=timezone.localdate() + timedelta(days=2))
        result = run_daily_jobs()
        self.assertEqual(result["overdue"], 1)
        self.assertEqual(result["reminders"], 1)
        self.assertEqual(run_daily_jobs()["reminders"], 0)


class IntegrationSettingsTests(TestCase):
    def setUp(self):
        self.admin = make_staff("admin")

    def test_secrets_are_encrypted_and_never_returned(self):
        from apps.core.models import SystemSettings

        resp = api(self.admin).patch(
            "/api/admin/integration/mercadopago/",
            {"mp_sandbox_access_token": "APP_USR-123456789-SECRET", "mp_sandbox_public_key": "APP_USR-pk"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertNotIn("APP_USR-123456789-SECRET", str(resp.data))
        self.assertTrue(resp.data["mp_sandbox_access_token_configured"])
        raw = SystemSettings.load().mp_sandbox_access_token_enc
        self.assertNotIn("SECRET", raw)
        self.assertEqual(SystemSettings.load().get_secret("mp_sandbox_access_token"), "APP_USR-123456789-SECRET")
        from apps.core.models import AuditLog

        self.assertNotIn("SECRET", str(AuditLog.objects.filter(action="integration.mercadopago_updated").get().changes))

    def test_production_requires_explicit_confirmation(self):
        resp = api(self.admin).patch("/api/admin/integration/mercadopago/", {"mp_production_enabled": True}, format="json")
        self.assertEqual(resp.status_code, 400)
        resp = api(self.admin).patch(
            "/api/admin/integration/mercadopago/",
            {"mp_production_enabled": True, "mp_environment": "production", "confirm_production": "HABILITAR PRODUCAO"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["active_environment"], "production")

    def test_public_config_exposes_only_public_key(self):
        api(self.admin).patch(
            "/api/admin/integration/mercadopago/",
            {"mp_sandbox_access_token": "APP_USR-secret-token", "mp_sandbox_public_key": "APP_USR-public"},
            format="json",
        )
        resp = api().get("/api/public/config/")
        self.assertEqual(resp.data["mp_public_key"], "APP_USR-public")
        self.assertNotIn("secret-token", str(resp.data))


class ReportTests(TestCase):
    def test_reports_json_csv_pdf(self):
        admin = make_staff("finance")
        for slug in ("revenue", "by-service", "by-method", "pending", "subscriptions", "fees", "refunds", "net"):
            self.assertEqual(api(admin).get(f"/api/admin/reports/{slug}/").status_code, 200, slug)
        csv = api(admin).get("/api/admin/reports/net/?export=csv")
        self.assertEqual(csv["Content-Type"], "text/csv; charset=utf-8")
        pdf = api(admin).get("/api/admin/reports/net/?export=pdf")
        self.assertTrue(pdf.content.startswith(b"%PDF"))
        self.assertEqual(api(admin).get("/api/admin/dashboard/").status_code, 200)


@unittest.skipUnless(
    os.environ.get("MP_SANDBOX_ACCESS_TOKEN_LIVE"), "Defina MP_SANDBOX_ACCESS_TOKEN_LIVE para rodar contra o sandbox real"
)
class SandboxIntegrationTests(TestCase):
    """Teste real contra a API do Mercado Pago com credenciais de teste. Não roda por padrão."""

    def test_create_pix_order_in_sandbox(self):
        from apps.core.models import SystemSettings

        system = SystemSettings.load()
        system.set_secret("mp_sandbox_access_token", os.environ["MP_SANDBOX_ACCESS_TOKEN_LIVE"])
        system.save()
        _, customer = make_customer_user()
        invoice = make_invoice(customer, amount=Decimal("10.00"), discount=Decimal("0"))
        resp = api().post(
            f"/api/public/invoices/{invoice.public_token}/pay/",
            {"method": "pix", "payer": {"email": "test_payer@testuser.com", "first_name": "APRO"}},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertTrue(resp.data["pix_qr_code"])
