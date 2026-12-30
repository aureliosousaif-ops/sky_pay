"""Área do cliente: todo queryset é filtrado pelo cliente autenticado."""

from django.db.models import Sum
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsCustomer
from apps.core.audit import log_action
from apps.core.exceptions import BusinessError

from .models import CancellationRequest, Contract, Invoice, Payment, Service, Subscription
from .serializers import (
    CancellationRequestSerializer,
    ContractSerializer,
    CustomerProfileSerializer,
    InvoiceSerializer,
    PaymentSerializer,
    ServiceSerializer,
    SubscriptionCreateSerializer,
    SubscriptionDetailSerializer,
    SubscriptionSerializer,
)
from .services.receipts import render_receipt_pdf
from .services.subscriptions import create_subscription


class CustomerScopedMixin:
    permission_classes = [IsCustomer]

    @property
    def customer(self):
        return self.request.user.customer


class CustomerDashboardView(CustomerScopedMixin, APIView):
    def get(self, request):
        c = self.customer
        open_invoices = c.invoices.filter(status__in=Invoice.PAYABLE_STATUSES)
        return Response(
            {
                "customer": {"name": c.name, "email": c.email},
                "pending_count": open_invoices.count(),
                "pending_total": str(open_invoices.aggregate(s=Sum("total"))["s"] or "0.00"),
                "paid_total": str(c.invoices.filter(status=Invoice.Status.PAID).aggregate(s=Sum("total"))["s"] or "0.00"),
                "active_subscriptions": c.subscriptions.filter(status=Subscription.Status.ACTIVE).count(),
                "active_contracts": c.contracts.filter(status=Contract.Status.ACTIVE).count(),
                "upcoming": InvoiceSerializer(
                    open_invoices.filter(due_date__gte=timezone.localdate()).order_by("due_date")[:5], many=True
                ).data,
            }
        )


class CustomerProfileView(CustomerScopedMixin, APIView):
    def get(self, request):
        return Response(CustomerProfileSerializer(self.customer).data)

    def patch(self, request):
        serializer = CustomerProfileSerializer(self.customer, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_action("customer.profile_updated", "customer", self.customer.pk, dict(serializer.validated_data), request=request)
        return Response(serializer.data)


class CustomerInvoiceViewSet(CustomerScopedMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = InvoiceSerializer
    filterset_fields = ["status"]
    ordering_fields = ["due_date", "created_at", "total"]

    def get_queryset(self):
        return self.customer.invoices.select_related("customer", "service")

    def retrieve(self, request, *args, **kwargs):
        invoice = self.get_object()
        data = InvoiceSerializer(invoice).data
        data["public_token"] = invoice.public_token if invoice.is_payable else None
        return Response(data)


class CustomerPaymentViewSet(CustomerScopedMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = PaymentSerializer
    filterset_fields = ["status", "method"]

    def get_queryset(self):
        return Payment.objects.filter(invoice__customer=self.customer).select_related("invoice", "invoice__customer")

    @action(detail=True, methods=["get"])
    def receipt(self, request, pk=None):
        payment = self.get_object()
        if payment.status not in (Payment.Status.APPROVED, Payment.Status.PARTIALLY_REFUNDED, Payment.Status.REFUNDED):
            raise BusinessError("Comprovante disponível apenas para pagamentos aprovados.")
        response = HttpResponse(render_receipt_pdf(payment), content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="comprovante-{payment.invoice.number}.pdf"'
        return response


class CustomerContractViewSet(CustomerScopedMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = ContractSerializer

    def get_queryset(self):
        return self.customer.contracts.select_related("service", "customer")


class CustomerSubscriptionViewSet(CustomerScopedMixin, mixins.CreateModelMixin, viewsets.ReadOnlyModelViewSet):
    def get_queryset(self):
        return self.customer.subscriptions.select_related("service", "customer").prefetch_related("cycles__invoice")

    def get_serializer_class(self):
        if self.action == "retrieve":
            return SubscriptionDetailSerializer
        if self.action == "create":
            return SubscriptionCreateSerializer
        return SubscriptionSerializer

    def create(self, request, *args, **kwargs):
        serializer = SubscriptionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data["method"] == Subscription.Method.CARD and not data.get("card_token"):
            raise BusinessError("Token do cartão obrigatório para assinatura no cartão.")
        sub = create_subscription(
            customer=self.customer,
            service=data["service"],
            method=data["method"],
            card_token=data.get("card_token") or None,
            payer_email=data.get("payer_email") or self.customer.email,
        )
        log_action("subscription.created_by_customer", "subscription", sub.pk, {"method": sub.method}, request=request)
        return Response(SubscriptionSerializer(sub).data, status=201)


class CustomerCancellationRequestViewSet(CustomerScopedMixin, mixins.CreateModelMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = CancellationRequestSerializer

    def get_queryset(self):
        return self.customer.cancellation_requests.select_related("subscription__service", "customer")

    def perform_create(self, serializer):
        sub = serializer.validated_data.get("subscription")
        contract = serializer.validated_data.get("contract")
        if not sub and not contract:
            raise BusinessError("Selecione a assinatura ou o serviço a cancelar.")
        if sub and sub.customer_id != self.customer.pk or contract and contract.customer_id != self.customer.pk:
            raise BusinessError("Item não pertence à sua conta.", http_status=404)
        if CancellationRequest.objects.filter(
            customer=self.customer, subscription=sub, contract=contract, status="open"
        ).exists():
            raise BusinessError("Já existe uma solicitação em análise para este item.", http_status=409)
        obj = serializer.save(customer=self.customer)
        log_action("cancellation.requested", "cancellation_request", obj.pk, request=self.request)


class CustomerCatalogView(CustomerScopedMixin, APIView):
    """Planos recorrentes disponíveis para contratação pelo cliente."""

    def get(self, request):
        qs = Service.objects.filter(status="active", billing_type__in=["monthly", "subscription"])
        return Response(ServiceSerializer(qs, many=True, context={"request": request}).data)
