from django.core import mail
from django.test import TestCase

from apps.accounts.models import User
from apps.billing.models import Customer

from .helpers import api, make_customer_user, make_invoice, make_service, make_staff


class AuthTests(TestCase):
    def test_register_creates_customer_and_sets_refresh_cookie(self):
        resp = api().post(
            "/api/auth/register/",
            {"full_name": "Maria Souza", "email": "Maria@Example.com", "password": "Senha!Forte123"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertIn("access", resp.data)
        self.assertIn("stp_refresh", resp.cookies)
        self.assertTrue(resp.cookies["stp_refresh"]["httponly"])
        user = User.objects.get(email="maria@example.com")
        self.assertTrue(Customer.objects.filter(user=user).exists())

    def test_register_links_existing_customer_by_email(self):
        existing = Customer.objects.create(name="Joao", email="joao@example.com")
        api().post(
            "/api/auth/register/", {"full_name": "João", "email": "joao@example.com", "password": "Senha!Forte123"}, format="json"
        )
        existing.refresh_from_db()
        self.assertIsNotNone(existing.user_id)

    def test_login_refresh_logout_flow(self):
        make_staff("admin", "adm@sky.test")
        client = api()
        resp = client.post("/api/auth/login/", {"email": "adm@sky.test", "password": "Senha!Forte123"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["user"]["is_panel_user"])
        refresh = client.post("/api/auth/refresh/")
        self.assertEqual(refresh.status_code, 200)
        self.assertIn("access", refresh.data)
        old_cookie = resp.cookies["stp_refresh"].value
        client.cookies["stp_refresh"] = old_cookie  # token antigo foi rotacionado e invalidado
        self.assertEqual(client.post("/api/auth/refresh/").status_code, 401)

    def test_login_wrong_password(self):
        make_staff("admin", "adm@sky.test")
        resp = api().post("/api/auth/login/", {"email": "adm@sky.test", "password": "errada"}, format="json")
        self.assertEqual(resp.status_code, 401)

    def test_password_reset_does_not_reveal_email_and_works(self):
        user, _ = make_customer_user()
        resp = api().post("/api/auth/password-reset/", {"email": "naoexiste@x.com"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(mail.outbox), 0)
        api().post("/api/auth/password-reset/", {"email": user.email}, format="json")
        self.assertEqual(len(mail.outbox), 1)
        link = [line for line in mail.outbox[0].body.split() if "redefinir-senha" in line][0]
        query = dict(p.split("=", 1) for p in link.split("?")[1].split("&"))
        resp = api().post("/api/auth/password-reset/confirm/", {**query, "password": "NovaSenha!987"}, format="json")
        self.assertEqual(resp.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.check_password("NovaSenha!987"))


class PermissionTests(TestCase):
    def test_customer_cannot_access_admin(self):
        user, _ = make_customer_user()
        self.assertEqual(api(user).get("/api/admin/dashboard/").status_code, 403)
        self.assertEqual(api(user).get("/api/admin/customers/").status_code, 403)

    def test_anonymous_cannot_access_admin(self):
        self.assertEqual(api().get("/api/admin/invoices/").status_code, 401)

    def test_support_role_can_view_but_not_manage(self):
        support = make_staff("support")
        self.assertEqual(api(support).get("/api/admin/customers/").status_code, 200)
        resp = api(support).post("/api/admin/customers/", {"name": "X", "email": "x@x.com"}, format="json")
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(api(support).get("/api/admin/integration/mercadopago/").status_code, 403)
        self.assertEqual(api(support).get("/api/admin/users/").status_code, 403)

    def test_finance_cannot_change_integration(self):
        finance = make_staff("finance")
        self.assertEqual(api(finance).patch("/api/admin/integration/mercadopago/", {}, format="json").status_code, 403)

    def test_staff_without_customer_profile_cannot_use_customer_area(self):
        admin = make_staff("admin")
        self.assertEqual(api(admin).get("/api/me/invoices/").status_code, 403)


class CustomerIsolationTests(TestCase):
    def setUp(self):
        self.user_a, self.cust_a = make_customer_user("a@sky.test")
        self.user_b, self.cust_b = make_customer_user("b@sky.test")
        self.inv_a = make_invoice(self.cust_a)
        self.inv_b = make_invoice(self.cust_b)

    def test_lists_only_own_invoices(self):
        resp = api(self.user_a).get("/api/me/invoices/")
        numbers = [i["number"] for i in resp.data["results"]]
        self.assertEqual(numbers, [self.inv_a.number])

    def test_cannot_read_other_customer_invoice(self):
        self.assertEqual(api(self.user_a).get(f"/api/me/invoices/{self.inv_b.pk}/").status_code, 404)

    def test_cannot_request_cancellation_for_other_customer(self):
        from apps.billing.models import Contract

        contract_b = Contract.objects.create(customer=self.cust_b, service=make_service(), price=10)
        resp = api(self.user_a).post("/api/me/cancellation-requests/", {"contract": contract_b.pk, "reason": "x"}, format="json")
        self.assertEqual(resp.status_code, 404)

    def test_profile_update_only_own(self):
        resp = api(self.user_a).patch("/api/me/profile/", {"phone": "63999999999", "email": "hack@x.com"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.cust_a.refresh_from_db()
        self.assertEqual(self.cust_a.phone, "63999999999")
        self.assertEqual(self.cust_a.email, "a@sky.test")
