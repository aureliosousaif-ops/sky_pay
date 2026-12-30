"""Endpoints públicos: link de pagamento sem login."""

from django.db.models import Q
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.core.exceptions import BusinessError
from apps.core.models import SystemSettings
from apps.gateway.mercadopago.client import MercadoPagoError
from apps.gateway.mercadopago.config import active_environment, get_credentials

from .models import Invoice, Payment
from .serializers import (
    CheckoutSerializer,
    ContactMessageSerializer,
    InvoiceLookupSerializer,
    PayerSerializer,
    PublicInvoiceSerializer,
    PublicPaymentSerializer,
)
from .services.payments import ReconciliationError, start_payment, sync_payment


class PublicView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []


class PublicConfigView(PublicView):
    def get(self, request):
        system = SystemSettings.load()
        env = active_environment(system)
        try:
            public_key = get_credentials(env).public_key
        except BusinessError:
            public_key = ""
        return Response(
            {
                "company_name": system.company_name,
                "support_email": system.support_email,
                "support_whatsapp": system.support_whatsapp,
                "instagram": system.instagram,
                "mp_public_key": public_key,
                "environment": env,
            }
        )


def _get_invoice(token):
    invoice = Invoice.objects.select_related("customer", "service").filter(public_token=token).first()
    if not invoice:
        raise BusinessError("Cobrança não encontrada.", code="not_found", http_status=404)
    return invoice


class PublicInvoiceView(PublicView):
    def get(self, request, token):
        invoice = _get_invoice(token)
        data = PublicInvoiceSerializer(invoice).data
        pending = invoice.payments.filter(status__in=[Payment.Status.PENDING, Payment.Status.IN_PROCESS]).first()
        data["open_payment"] = PublicPaymentSerializer(pending).data if pending else None
        return Response(data)


class PublicCheckoutView(PublicView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "checkout"

    def post(self, request, token):
        serializer = CheckoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        payer = PayerSerializer(data=request.data.get("payer"))
        payer.is_valid(raise_exception=True)
        payment = start_payment(
            token=token,
            method=data["method"],
            payer=payer.to_payer(),
            card=dict(data["card"]) if data.get("card") else None,
            idempotency_key=data.get("idempotency_key"),
        )
        return Response(PublicPaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class PublicPaymentStatusView(PublicView):
    """Status do pagamento. Com ?refresh=1 consulta a API oficial antes de responder."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "checkout"

    def get(self, request, token, payment_id):
        invoice = _get_invoice(token)
        payment = invoice.payments.filter(pk=payment_id).first()
        if not payment:
            raise BusinessError("Pagamento não encontrado.", http_status=404)
        if request.query_params.get("refresh") and payment.status in (Payment.Status.PENDING, Payment.Status.IN_PROCESS):
            try:
                payment = sync_payment(payment)
            except (MercadoPagoError, ReconciliationError, BusinessError):
                pass  # mantém o status local; o webhook continua sendo a fonte de confirmação
        invoice.refresh_from_db()
        return Response({"payment": PublicPaymentSerializer(payment).data, "invoice_status": invoice.status})


class InvoiceLookupView(PublicView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "lookup"

    def post(self, request):
        serializer = InvoiceLookupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        cond = Q()
        if data.get("document"):
            digits = "".join(c for c in data["document"] if c.isdigit())
            cond |= Q(customer__document__in=[data["document"], digits])
        if data.get("email"):
            cond |= Q(customer__email__iexact=data["email"])
        invoice = Invoice.objects.filter(cond, number__iexact=data["number"].strip()).first()
        if not invoice:
            return Response({"detail": "Nenhuma cobrança encontrada com esses dados."}, status=404)
        return Response({"token": invoice.public_token, "status": invoice.status})


class ContactView(PublicView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "lookup"

    def post(self, request):
        serializer = ContactMessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(status="open")
        return Response({"detail": "Mensagem recebida. Retornaremos em breve."}, status=201)
