from rest_framework import serializers

from apps.core.models import ContactMessage

from .models import (
    CancellationRequest,
    Contract,
    Customer,
    FinancialTransaction,
    Invoice,
    Notification,
    Payment,
    PaymentMethod,
    PaymentStatusHistory,
    Refund,
    Service,
    Subscription,
    SubscriptionInvoice,
)
from .services.pricing import compute_invoice_total


class CustomerSerializer(serializers.ModelSerializer):
    has_account = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = [
            "id",
            "name",
            "email",
            "document",
            "phone",
            "zip_code",
            "address",
            "city",
            "state",
            "notes",
            "is_active",
            "has_account",
            "created_at",
        ]
        read_only_fields = ["id", "created_at", "has_account"]

    def get_has_account(self, obj):
        return obj.user_id is not None

    def validate_email(self, value):
        return value.lower()


class CustomerProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = ["name", "email", "document", "phone", "zip_code", "address", "city", "state"]
        read_only_fields = ["email"]


class ServiceSerializer(serializers.ModelSerializer):
    billing_type_display = serializers.CharField(source="get_billing_type_display", read_only=True)

    class Meta:
        model = Service
        fields = [
            "id",
            "name",
            "description",
            "image",
            "category",
            "price",
            "billing_type",
            "billing_type_display",
            "frequency",
            "frequency_type",
            "max_installments",
            "status",
            "commercial_terms",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class ContractSerializer(serializers.ModelSerializer):
    service_name = serializers.CharField(source="service.name", read_only=True)
    customer_name = serializers.CharField(source="customer.name", read_only=True)

    class Meta:
        model = Contract
        fields = [
            "id",
            "customer",
            "customer_name",
            "service",
            "service_name",
            "price",
            "status",
            "start_date",
            "end_date",
            "notes",
        ]
        read_only_fields = ["id"]


class PaymentHistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentStatusHistory
        fields = ["from_status", "to_status", "status_detail", "source", "created_at"]


class PaymentSerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source="invoice.number", read_only=True)
    customer_name = serializers.CharField(source="invoice.customer.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    refundable_amount = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = Payment
        fields = [
            "id",
            "invoice",
            "invoice_number",
            "customer_name",
            "gateway",
            "environment",
            "gateway_order_id",
            "gateway_payment_id",
            "method",
            "status",
            "status_display",
            "status_detail",
            "amount",
            "paid_amount",
            "refunded_amount",
            "refundable_amount",
            "fee_amount",
            "net_amount",
            "installments",
            "card_brand",
            "approved_at",
            "created_at",
            "last_synced_at",
        ]
        read_only_fields = fields


class PaymentDetailSerializer(PaymentSerializer):
    history = PaymentHistorySerializer(many=True, read_only=True)

    class Meta(PaymentSerializer.Meta):
        fields = PaymentSerializer.Meta.fields + ["history"]
        read_only_fields = fields


class InvoiceSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source="customer.name", read_only=True)
    service_name = serializers.CharField(source="service.name", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    public_url = serializers.CharField(read_only=True)

    class Meta:
        model = Invoice
        fields = [
            "id",
            "number",
            "customer",
            "customer_name",
            "service",
            "service_name",
            "contract",
            "subscription",
            "description",
            "amount",
            "discount",
            "total",
            "due_date",
            "payment_conditions",
            "max_installments",
            "allow_pix",
            "allow_card",
            "notes",
            "status",
            "status_display",
            "paid_at",
            "public_url",
            "created_at",
        ]
        read_only_fields = ["id", "number", "total", "status", "paid_at", "public_url", "created_at", "subscription", "contract"]

    def validate(self, attrs):
        amount = attrs.get("amount", getattr(self.instance, "amount", None))
        discount = attrs.get("discount", getattr(self.instance, "discount", 0))
        compute_invoice_total(amount, discount)
        allow_pix = attrs.get("allow_pix", getattr(self.instance, "allow_pix", True))
        allow_card = attrs.get("allow_card", getattr(self.instance, "allow_card", True))
        if not (allow_pix or allow_card):
            raise serializers.ValidationError("Habilite ao menos um meio de pagamento.")
        if self.instance and not self.instance.is_payable:
            raise serializers.ValidationError("Cobranças pagas, estornadas ou canceladas não podem ser alteradas.")
        if self.instance and self.instance.payments.exclude(status__in=["error", "rejected", "cancelled", "expired"]).exists():
            if "amount" in attrs or "discount" in attrs:
                raise serializers.ValidationError("Valor não pode ser alterado após iniciar um pagamento.")
        return attrs


class InvoiceDetailSerializer(InvoiceSerializer):
    payments = PaymentSerializer(many=True, read_only=True)

    class Meta(InvoiceSerializer.Meta):
        fields = InvoiceSerializer.Meta.fields + ["payments"]


class PublicInvoiceSerializer(serializers.ModelSerializer):
    """Dados mínimos expostos no link público: nada de documento, e-mail completo ou endereço."""

    customer_first_name = serializers.CharField(source="customer.first_name")
    service_name = serializers.CharField(source="service.name", default=None)
    status_display = serializers.CharField(source="get_status_display")
    is_payable = serializers.BooleanField()

    class Meta:
        model = Invoice
        fields = [
            "number",
            "customer_first_name",
            "service_name",
            "description",
            "amount",
            "discount",
            "total",
            "due_date",
            "payment_conditions",
            "max_installments",
            "allow_pix",
            "allow_card",
            "status",
            "status_display",
            "is_payable",
            "paid_at",
        ]


class PublicPaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = [
            "id",
            "method",
            "status",
            "status_detail",
            "amount",
            "installments",
            "pix_qr_code",
            "pix_qr_code_base64",
            "ticket_url",
            "created_at",
            "approved_at",
        ]


class PayerSerializer(serializers.Serializer):
    email = serializers.EmailField()
    first_name = serializers.CharField(max_length=60, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=60, required=False, allow_blank=True)
    identification_type = serializers.ChoiceField(choices=["CPF", "CNPJ"], required=False)
    identification_number = serializers.RegexField(r"^\d{11}$|^\d{14}$", required=False)

    def to_payer(self):
        data = self.validated_data
        payer = {"email": data["email"], "first_name": data.get("first_name"), "last_name": data.get("last_name")}
        if data.get("identification_number"):
            payer["identification"] = {
                "type": data.get("identification_type") or ("CPF" if len(data["identification_number"]) == 11 else "CNPJ"),
                "number": data["identification_number"],
            }
        return payer


class CardSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=200)
    payment_method_id = serializers.CharField(max_length=40)
    installments = serializers.IntegerField(min_value=1, max_value=12)


class CheckoutSerializer(serializers.Serializer):
    """Nenhum campo de valor é aceito: o total vem do banco."""

    method = serializers.ChoiceField(choices=[PaymentMethod.PIX, PaymentMethod.CREDIT_CARD])
    payer = PayerSerializer()
    card = CardSerializer(required=False)
    idempotency_key = serializers.RegexField(r"^[A-Za-z0-9\-]{16,64}$", required=False)

    def validate(self, attrs):
        if attrs["method"] == PaymentMethod.CREDIT_CARD and not attrs.get("card"):
            raise serializers.ValidationError({"card": "Obrigatório para cartão."})
        return attrs


class InvoiceLookupSerializer(serializers.Serializer):
    number = serializers.CharField(max_length=20)
    document = serializers.CharField(max_length=18, required=False, allow_blank=True)
    email = serializers.EmailField(required=False)

    def validate(self, attrs):
        if not attrs.get("document") and not attrs.get("email"):
            raise serializers.ValidationError("Informe o CPF/CNPJ ou o e-mail do titular.")
        return attrs


class RefundSerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source="payment.invoice.number", read_only=True)
    requested_by_email = serializers.CharField(source="requested_by.email", read_only=True, default=None)

    class Meta:
        model = Refund
        fields = [
            "id",
            "payment",
            "invoice_number",
            "amount",
            "reason",
            "status",
            "gateway_refund_id",
            "error_message",
            "requested_by_email",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "status",
            "gateway_refund_id",
            "error_message",
            "requested_by_email",
            "created_at",
            "invoice_number",
        ]
        extra_kwargs = {"amount": {"required": False}}


class SubscriptionCycleSerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source="invoice.number", read_only=True, default=None)
    invoice_token = serializers.SerializerMethodField()

    class Meta:
        model = SubscriptionInvoice
        fields = [
            "id",
            "cycle_number",
            "period_start",
            "period_end",
            "amount",
            "status",
            "attempts",
            "last_attempt_at",
            "paid_at",
            "invoice",
            "invoice_number",
            "invoice_token",
        ]

    def get_invoice_token(self, obj):
        return obj.invoice.public_token if obj.invoice and obj.invoice.is_payable else None


class SubscriptionSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source="customer.name", read_only=True)
    service_name = serializers.CharField(source="service.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Subscription
        fields = [
            "id",
            "customer",
            "customer_name",
            "service",
            "service_name",
            "amount",
            "frequency",
            "frequency_type",
            "method",
            "status",
            "status_display",
            "start_date",
            "next_billing_date",
            "gateway_preapproval_id",
            "gateway_init_point",
            "cancelled_at",
            "cancel_reason",
            "created_at",
        ]
        read_only_fields = fields


class SubscriptionDetailSerializer(SubscriptionSerializer):
    cycles = SubscriptionCycleSerializer(many=True, read_only=True)

    class Meta(SubscriptionSerializer.Meta):
        fields = SubscriptionSerializer.Meta.fields + ["cycles"]
        read_only_fields = fields


class SubscriptionCreateSerializer(serializers.Serializer):
    customer = serializers.PrimaryKeyRelatedField(queryset=Customer.objects.filter(is_active=True), required=False)
    service = serializers.PrimaryKeyRelatedField(queryset=Service.objects.filter(status="active"))
    method = serializers.ChoiceField(choices=Subscription.Method.choices)
    card_token = serializers.CharField(max_length=200, required=False, allow_blank=True)
    payer_email = serializers.EmailField(required=False)
    start_date = serializers.DateField(required=False)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, min_value=0)


class CancellationRequestSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source="customer.name", read_only=True)
    subscription_service = serializers.CharField(source="subscription.service.name", read_only=True, default=None)

    class Meta:
        model = CancellationRequest
        fields = [
            "id",
            "customer",
            "customer_name",
            "subscription",
            "subscription_service",
            "contract",
            "reason",
            "status",
            "response",
            "handled_at",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "customer",
            "customer_name",
            "status",
            "response",
            "handled_at",
            "created_at",
            "subscription_service",
        ]


class FinancialTransactionSerializer(serializers.ModelSerializer):
    invoice_number = serializers.CharField(source="invoice.number", read_only=True, default=None)

    class Meta:
        model = FinancialTransaction
        fields = ["id", "kind", "direction", "amount", "invoice_number", "method", "description", "occurred_at"]


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "customer", "event", "channel", "recipient", "subject", "status", "error", "sent_at", "created_at"]


class PaymentMethodSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentMethod
        fields = ["id", "code", "name", "enabled", "max_installments"]
        read_only_fields = ["id", "code"]


class ContactMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContactMessage
        fields = ["id", "name", "email", "phone", "subject", "message", "invoice_number", "status", "created_at"]
        read_only_fields = ["id", "created_at"]
