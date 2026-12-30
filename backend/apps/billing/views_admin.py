"""Painel administrativo. Cada view exige uma permissão de papel (RBAC)."""

from datetime import timedelta

from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import PanelPermission
from apps.core.audit import log_action
from apps.core.exceptions import BusinessError
from apps.core.models import AuditLog, ContactMessage
from apps.core.money import ZERO
from apps.core.serializers import AuditLogSerializer
from apps.gateway.mercadopago.client import MercadoPagoError

from .models import (
    CancellationRequest,
    Contract,
    Customer,
    FinancialTransaction,
    Invoice,
    Notification,
    Payment,
    PaymentMethod,
    Refund,
    Service,
    Subscription,
)
from .serializers import (
    CancellationRequestSerializer,
    ContactMessageSerializer,
    ContractSerializer,
    CustomerSerializer,
    FinancialTransactionSerializer,
    InvoiceDetailSerializer,
    InvoiceSerializer,
    NotificationSerializer,
    PaymentDetailSerializer,
    PaymentMethodSerializer,
    PaymentSerializer,
    RefundSerializer,
    ServiceSerializer,
    SubscriptionCreateSerializer,
    SubscriptionDetailSerializer,
    SubscriptionSerializer,
)
from .services import invoices as invoice_service
from .services.notifications import notify
from .services.payments import ReconciliationError, sync_payment
from .services.refunds import request_refund
from .services.subscriptions import cancel_subscription, create_subscription, sync_preapproval


class AuditedModelViewSet(viewsets.ModelViewSet):
    entity = ""
    permission_classes = [PanelPermission]

    def perform_create(self, serializer):
        obj = serializer.save()
        log_action(f"{self.entity}.created", self.entity, obj.pk, dict(serializer.validated_data), request=self.request)

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(f"{self.entity}.updated", self.entity, obj.pk, dict(serializer.validated_data), request=self.request)

    def perform_destroy(self, instance):
        pk = instance.pk
        instance.delete()
        log_action(f"{self.entity}.deleted", self.entity, pk, request=self.request)


class DashboardView(APIView):
    permission_classes = [PanelPermission]
    required_perm = "dashboard.view"

    def get(self, request):
        ledger = FinancialTransaction.objects.all()
        received = ledger.filter(kind="payment").aggregate(s=Sum("amount"))["s"] or ZERO
        fees = ledger.filter(kind="fee").aggregate(s=Sum("amount"))["s"] or ZERO
        refunds = ledger.filter(kind="refund").aggregate(s=Sum("amount"))["s"] or ZERO
        pending = Invoice.objects.filter(status__in=Invoice.PAYABLE_STATUSES).aggregate(s=Sum("total"), c=Count("id"))
        since = timezone.now() - timedelta(days=365)
        monthly = (
            ledger.filter(occurred_at__gte=since)
            .annotate(month=TruncMonth("occurred_at"))
            .values("month")
            .annotate(
                received=Sum("amount", filter=Q(kind="payment")),
                fees=Sum("amount", filter=Q(kind="fee")),
                refunds=Sum("amount", filter=Q(kind="refund")),
            )
            .order_by("month")
        )
        by_method = Payment.objects.filter(status="approved").values("method").annotate(total=Sum("amount"), count=Count("id"))
        return Response(
            {
                "received_total": str(received),
                "net_revenue_estimated": str(received - fees - refunds),
                "fees_estimated": str(fees),
                "refunds_total": str(refunds),
                "pending_total": str(pending["s"] or ZERO),
                "pending_count": pending["c"],
                "approved_count": Payment.objects.filter(status__in=["approved", "partially_refunded"]).count(),
                "rejected_count": Payment.objects.filter(status="rejected").count(),
                "active_subscriptions": Subscription.objects.filter(status="active").count(),
                "customers_count": Customer.objects.filter(is_active=True).count(),
                "monthly": [
                    {
                        "month": row["month"].strftime("%Y-%m"),
                        "received": str(row["received"] or ZERO),
                        "fees": str(row["fees"] or ZERO),
                        "refunds": str(row["refunds"] or ZERO),
                        "net": str((row["received"] or ZERO) - (row["fees"] or ZERO) - (row["refunds"] or ZERO)),
                    }
                    for row in monthly
                ],
                "by_method": [{"method": r["method"], "total": str(r["total"]), "count": r["count"]} for r in by_method],
                "recent_transactions": FinancialTransactionSerializer(ledger.select_related("invoice")[:10], many=True).data,
            }
        )


class CustomerViewSet(AuditedModelViewSet):
    serializer_class = CustomerSerializer
    entity = "customer"
    perm_map = {"list": "customers.view", "retrieve": "customers.view", "*": "customers.manage"}
    search_fields = ["name", "email", "document", "phone"]
    filterset_fields = ["is_active", "state"]
    ordering_fields = ["name", "created_at"]

    def get_queryset(self):
        return Customer.objects.all()

    @action(detail=True, methods=["get"])
    def summary(self, request, pk=None):
        customer = self.get_object()
        return Response(
            {
                "customer": CustomerSerializer(customer).data,
                "invoices": InvoiceSerializer(customer.invoices.select_related("service", "customer")[:50], many=True).data,
                "subscriptions": SubscriptionSerializer(
                    customer.subscriptions.select_related("service", "customer"), many=True
                ).data,
                "contracts": ContractSerializer(customer.contracts.select_related("service", "customer"), many=True).data,
            }
        )


class ServiceViewSet(AuditedModelViewSet):
    serializer_class = ServiceSerializer
    entity = "service"
    perm_map = {"list": "invoices.view", "retrieve": "invoices.view", "*": "services.manage"}
    search_fields = ["name", "category", "description"]
    filterset_fields = ["status", "billing_type", "category"]

    def get_queryset(self):
        return Service.objects.all()

    def perform_destroy(self, instance):
        # Integridade financeira: serviço com histórico não é excluído, apenas desativado.
        if instance.invoices.exists() or instance.contracts.exists() or instance.subscriptions.exists():
            raise BusinessError("Serviço possui histórico financeiro. Desative-o em vez de excluir.", http_status=409)
        super().perform_destroy(instance)


class ContractViewSet(AuditedModelViewSet):
    serializer_class = ContractSerializer
    entity = "contract"
    perm_map = {"list": "customers.view", "retrieve": "customers.view", "*": "customers.manage"}
    filterset_fields = ["status", "customer", "service"]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        return Contract.objects.select_related("customer", "service")


class InvoiceViewSet(AuditedModelViewSet):
    entity = "invoice"
    perm_map = {"list": "invoices.view", "retrieve": "invoices.view", "*": "invoices.manage"}
    search_fields = ["number", "description", "customer__name", "customer__email"]
    filterset_fields = ["status", "customer", "service", "subscription"]
    ordering_fields = ["due_date", "created_at", "total"]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        qs = Invoice.objects.select_related("customer", "service").prefetch_related("payments")
        flag = self.request.query_params.get("has_subscription")
        if flag in ("true", "false"):
            qs = qs.filter(subscription__isnull=flag == "false")
        return qs

    def get_serializer_class(self):
        return InvoiceDetailSerializer if self.action == "retrieve" else InvoiceSerializer

    def perform_create(self, serializer):
        notify_flag = str(self.request.data.get("send_notification", "true")).lower() != "false"
        invoice = invoice_service.create_invoice(
            data=dict(serializer.validated_data), user=self.request.user, send_notification=notify_flag
        )
        serializer.instance = invoice
        log_action(
            "invoice.created",
            "invoice",
            invoice.pk,
            {"number": invoice.number, "total": str(invoice.total)},
            request=self.request,
        )

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        invoice = invoice_service.cancel_invoice(self.get_object())
        log_action("invoice.cancelled", "invoice", invoice.pk, request=request)
        return Response(InvoiceSerializer(invoice).data)

    @action(detail=True, methods=["post"])
    def resend(self, request, pk=None):
        invoice = self.get_object()
        if not invoice.is_payable:
            raise BusinessError("Cobrança não está pendente.")
        notification = notify(Notification.Event.INVOICE_CREATED, invoice.customer, invoice=invoice)
        log_action("invoice.resent", "invoice", invoice.pk, request=request)
        return Response({"status": notification.status if notification else "skipped"})


class PaymentViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [PanelPermission]
    perm_map = {"refund": "refunds.manage", "*": "payments.view"}
    search_fields = ["invoice__number", "gateway_order_id", "gateway_payment_id", "invoice__customer__name"]
    filterset_fields = ["status", "method", "environment", "invoice"]
    ordering_fields = ["created_at", "amount"]

    def get_queryset(self):
        return Payment.objects.select_related("invoice", "invoice__customer").prefetch_related("history")

    def get_serializer_class(self):
        return PaymentDetailSerializer if self.action == "retrieve" else PaymentSerializer

    @action(detail=True, methods=["post"])
    def sync(self, request, pk=None):
        payment = self.get_object()
        try:
            payment = sync_payment(payment)
        except MercadoPagoError as exc:
            raise BusinessError(f"Mercado Pago: {exc.message}", http_status=502) from exc
        except ReconciliationError as exc:
            raise BusinessError(f"Divergência na conciliação: {exc}", http_status=409) from exc
        log_action("payment.synced", "payment", payment.pk, {"status": payment.status}, request=request)
        return Response(PaymentDetailSerializer(payment).data)

    @action(detail=True, methods=["post"])
    def refund(self, request, pk=None):
        payment = self.get_object()
        reason = str(request.data.get("reason", "")).strip()
        if not reason:
            raise BusinessError("Informe o motivo do estorno.")
        refund = request_refund(payment_id=payment.pk, amount=request.data.get("amount"), reason=reason, user=request.user)
        log_action("refund.created", "refund", refund.pk, {"payment": payment.pk, "amount": str(refund.amount)}, request=request)
        return Response(RefundSerializer(refund).data, status=201)


class RefundViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = RefundSerializer
    permission_classes = [PanelPermission]
    required_perm = "payments.view"
    filterset_fields = ["status", "payment"]

    def get_queryset(self):
        return Refund.objects.select_related("payment__invoice", "requested_by")


class SubscriptionViewSet(mixins.CreateModelMixin, viewsets.ReadOnlyModelViewSet):
    permission_classes = [PanelPermission]
    perm_map = {"list": "invoices.view", "retrieve": "invoices.view", "*": "subscriptions.manage"}
    search_fields = ["customer__name", "service__name", "gateway_preapproval_id"]
    filterset_fields = ["status", "method", "customer", "service"]

    def get_queryset(self):
        return Subscription.objects.select_related("customer", "service").prefetch_related("cycles__invoice")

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
        if not data.get("customer"):
            raise BusinessError("Selecione o cliente.")
        # No painel, assinatura no cartão é criada pendente: o cliente autoriza pelo link (init_point) do Mercado Pago.
        sub = create_subscription(
            customer=data["customer"],
            service=data["service"],
            method=data["method"],
            card_token=None,
            payer_email=data.get("payer_email"),
            start_date=data.get("start_date"),
            amount=data.get("amount"),
        )
        log_action("subscription.created", "subscription", sub.pk, {"method": sub.method}, request=request)
        return Response(SubscriptionDetailSerializer(sub).data, status=201)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        sub = cancel_subscription(self.get_object(), reason=str(request.data.get("reason", ""))[:255])
        log_action("subscription.cancelled", "subscription", sub.pk, request=request)
        return Response(SubscriptionSerializer(sub).data)

    @action(detail=True, methods=["post"])
    def sync(self, request, pk=None):
        from apps.gateway.mercadopago import subscriptions as mp_subs
        from apps.gateway.mercadopago.client import MercadoPagoClient

        sub = self.get_object()
        if not sub.gateway_preapproval_id:
            raise BusinessError("Assinatura sem vínculo no Mercado Pago (PIX é gerida localmente).")
        try:
            sync_preapproval(mp_subs.get_preapproval(MercadoPagoClient(), sub.gateway_preapproval_id))
        except MercadoPagoError as exc:
            raise BusinessError(f"Mercado Pago: {exc.message}", http_status=502) from exc
        sub.refresh_from_db()
        return Response(SubscriptionDetailSerializer(sub).data)


class CancellationRequestViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = CancellationRequestSerializer
    permission_classes = [PanelPermission]
    required_perm = "support.manage"
    filterset_fields = ["status"]

    def get_queryset(self):
        return CancellationRequest.objects.select_related("customer", "subscription__service")

    def _handle(self, request, approve):
        obj = self.get_object()
        if obj.status != CancellationRequest.Status.OPEN:
            raise BusinessError("Solicitação já analisada.", http_status=409)
        if approve:
            if obj.subscription:
                if not request.user.has_panel_perm("subscriptions.manage"):
                    raise BusinessError("Sem permissão para cancelar assinaturas.", http_status=403)
                cancel_subscription(obj.subscription, reason=f"Solicitação #{obj.pk}")
            if obj.contract and obj.contract.status == Contract.Status.ACTIVE:
                obj.contract.status = Contract.Status.CANCELLED
                obj.contract.end_date = timezone.localdate()
                obj.contract.save(update_fields=["status", "end_date", "updated_at"])
        obj.status = CancellationRequest.Status.APPROVED if approve else CancellationRequest.Status.REJECTED
        obj.response = str(request.data.get("response", ""))[:2000]
        obj.handled_by = request.user
        obj.handled_at = timezone.now()
        obj.save()
        log_action(f"cancellation.{obj.status}", "cancellation_request", obj.pk, request=request)
        return Response(CancellationRequestSerializer(obj).data)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._handle(request, True)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        return self._handle(request, False)


class FinancialTransactionViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = FinancialTransactionSerializer
    permission_classes = [PanelPermission]
    required_perm = "reports.view"
    filterset_fields = ["kind", "method"]

    def get_queryset(self):
        return FinancialTransaction.objects.select_related("invoice")


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = NotificationSerializer
    permission_classes = [PanelPermission]
    required_perm = "support.manage"
    filterset_fields = ["status", "event", "channel"]

    def get_queryset(self):
        return Notification.objects.all()


class PaymentMethodViewSet(mixins.ListModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    serializer_class = PaymentMethodSerializer
    permission_classes = [PanelPermission]
    required_perm = "settings.manage"
    queryset = PaymentMethod.objects.all()
    pagination_class = None
    http_method_names = ["get", "patch", "head", "options"]

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action("payment_method.updated", "payment_method", obj.pk, dict(serializer.validated_data), request=self.request)


class ContactMessageViewSet(mixins.UpdateModelMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = ContactMessageSerializer
    permission_classes = [PanelPermission]
    required_perm = "support.manage"
    filterset_fields = ["status"]
    http_method_names = ["get", "patch", "head", "options"]
    queryset = ContactMessage.objects.all()


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [PanelPermission]
    required_perm = "audit.view"
    filterset_fields = ["entity", "action", "actor"]
    search_fields = ["action", "entity", "entity_id"]

    def get_queryset(self):
        return AuditLog.objects.select_related("actor")

    serializer_class = AuditLogSerializer
