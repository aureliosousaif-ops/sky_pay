import base64
from unittest import mock

from django.core import mail
from django.core.mail import EmailMessage
from django.test import SimpleTestCase, override_settings

from apps.billing.management.commands.run_billing_jobs import seconds_until
from apps.core.dbssl import ca_file
from apps.core.email import ResendEmailBackend

PEM = "-----BEGIN CERTIFICATE-----\nMIIBfake\n-----END CERTIFICATE-----\n"


class DbSslTests(SimpleTestCase):
    def test_sem_pem_usa_certifi(self):
        import certifi

        self.assertEqual(ca_file(""), certifi.where())

    def test_pem_em_uma_linha_e_base64(self):
        one_line = PEM.replace("\n", "\\n")
        p1 = ca_file(one_line)
        p2 = ca_file(base64.b64encode(PEM.encode()).decode())
        self.assertEqual(p1, p2)
        with open(p1, encoding="ascii") as fh:
            self.assertEqual(fh.read(), PEM)

    def test_pem_invalido(self):
        with self.assertRaises(ValueError):
            ca_file("isso-nao-e-certificado!!")


@override_settings(RESEND_API_KEY="re_test", DEFAULT_FROM_EMAIL="SKY <no@sky.test>")
class ResendBackendTests(SimpleTestCase):
    def test_envia_por_api_sem_vazar_chave_no_corpo(self):
        with mock.patch("apps.core.email.requests.post") as post:
            post.return_value.raise_for_status.return_value = None
            sent = ResendEmailBackend().send_messages([EmailMessage("Assunto", "Corpo", None, ["a@b.com"])])
        self.assertEqual(sent, 1)
        kwargs = post.call_args.kwargs
        self.assertEqual(kwargs["json"]["to"], ["a@b.com"])
        self.assertEqual(kwargs["json"]["from"], "SKY <no@sky.test>")
        self.assertNotIn("re_test", str(kwargs["json"]))
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer re_test")

    @override_settings(RESEND_API_KEY="")
    def test_sem_chave_falha_ou_silencia(self):
        with self.assertRaises(RuntimeError):
            ResendEmailBackend().send_messages([EmailMessage("a", "b", None, ["a@b.com"])])
        self.assertEqual(ResendEmailBackend(fail_silently=True).send_messages([EmailMessage("a", "b", None, ["x@y.z"])]), 0)
        self.assertEqual(len(mail.outbox), 0)


class LoopScheduleTests(SimpleTestCase):
    def test_proxima_execucao(self):
        from datetime import datetime

        self.assertEqual(seconds_until(7, datetime(2026, 1, 1, 6, 0)), 3600)
        self.assertEqual(seconds_until(7, datetime(2026, 1, 1, 7, 0)), 86400)
        self.assertEqual(seconds_until(7, datetime(2026, 1, 1, 8, 0)), 23 * 3600)
