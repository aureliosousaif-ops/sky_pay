"""Notificações. E-mail ativo; WhatsApp preparado como canal futuro."""

import logging

from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone

from apps.billing.models import Notification

logger = logging.getLogger("skytechpay")

TEMPLATES = {
    Notification.Event.INVOICE_CREATED: (
        "Nova cobrança {number} - SKY TECH PAY",
        "Olá, {name}!\n\nUma cobrança foi gerada para você.\nDescrição: {description}\nValor: R$ {total}\n"
        "Vencimento: {due_date}\n\nPague com segurança em: {url}\n",
    ),
    Notification.Event.PAYMENT_APPROVED: (
        "Pagamento aprovado - {number}",
        "Olá, {name}!\n\nConfirmamos o pagamento da cobrança {number} no valor de R$ {total}.\nObrigado!\n",
    ),
    Notification.Event.PAYMENT_REJECTED: (
        "Pagamento não aprovado - {number}",
        "Olá, {name}!\n\nO pagamento da cobrança {number} não foi aprovado. Você pode tentar novamente em: {url}\n",
    ),
    Notification.Event.INVOICE_DUE_SOON: (
        "Sua fatura {number} vence em breve",
        "Olá, {name}!\n\nA cobrança {number} (R$ {total}) vence em {due_date}.\nPague em: {url}\n",
    ),
    Notification.Event.SUBSCRIPTION_RENEWED: (
        "Assinatura renovada - {service}",
        "Olá, {name}!\n\nSua assinatura de {service} foi renovada com sucesso.\n",
    ),
    Notification.Event.SUBSCRIPTION_CANCELLED: (
        "Assinatura cancelada - {service}",
        "Olá, {name}!\n\nSua assinatura de {service} foi cancelada.\n",
    ),
}


class EmailChannel:
    def send(self, notification: Notification):
        send_mail(notification.subject, notification.body, settings.DEFAULT_FROM_EMAIL, [notification.recipient])


class WhatsAppChannel:
    """Módulo futuro: integrar a um provedor oficial (WhatsApp Business Platform)."""

    def send(self, notification: Notification):
        raise NotImplementedError("Canal WhatsApp ainda não habilitado.")


CHANNELS = {Notification.Channel.EMAIL: EmailChannel(), Notification.Channel.WHATSAPP: WhatsAppChannel()}


def notify(event, customer, *, invoice=None, subscription=None, once=False, channel=Notification.Channel.EMAIL):
    if once and invoice is not None and Notification.objects.filter(event=event, invoice=invoice, channel=channel).exists():
        return None
    subject_tpl, body_tpl = TEMPLATES[event]
    ctx = {
        "name": customer.first_name,
        "number": getattr(invoice, "number", ""),
        "description": getattr(invoice, "description", ""),
        "total": f"{invoice.total:.2f}".replace(".", ",") if invoice else "",
        "due_date": invoice.due_date.strftime("%d/%m/%Y") if invoice else "",
        "url": invoice.public_url if invoice else settings.FRONTEND_URL,
        "service": subscription.service.name if subscription else "",
    }
    notification = Notification.objects.create(
        customer=customer,
        event=event,
        channel=channel,
        recipient=customer.email if channel == Notification.Channel.EMAIL else customer.phone,
        subject=subject_tpl.format(**ctx),
        body=body_tpl.format(**ctx),
        invoice=invoice,
    )
    if not notification.recipient:
        notification.status = Notification.Status.SKIPPED
        notification.error = "Destinatário ausente"
        notification.save(update_fields=["status", "error", "updated_at"])
        return notification
    try:
        CHANNELS[channel].send(notification)
        notification.status = Notification.Status.SENT
        notification.sent_at = timezone.now()
    except NotImplementedError as exc:
        notification.status = Notification.Status.SKIPPED
        notification.error = str(exc)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Falha ao enviar notificação %s: %s", notification.pk, exc.__class__.__name__)
        notification.status = Notification.Status.FAILED
        notification.error = str(exc)[:255]
    notification.save(update_fields=["status", "sent_at", "error", "updated_at"])
    return notification
