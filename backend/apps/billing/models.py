import secrets
import uuid
from decimal import Decimal

from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from apps.core.models import TimeStamped

MONEY = {"max_digits": 12, "decimal_places": 2}
POSITIVE = [MinValueValidator(Decimal("0.00"))]


def new_public_token() -> str:
    return secrets.token_urlsafe(32)


class Customer(TimeStamped):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="customer"
    )
    name = models.CharField(max_length=150)
    email = models.EmailField(db_index=True)
    document = models.CharField("CPF/CNPJ", max_length=18, blank=True, db_index=True)
    phone = models.CharField(max_length=30, blank=True)
    zip_code = models.CharField(max_length=9, blank=True)
    address = models.CharField(max_length=200, blank=True)
    city = models.CharField(max_length=80, blank=True)
    state = models.CharField(max_length=2, blank=True)
    notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    @property
    def first_name(self):
        return (self.name or "").split(" ")[0]


class Service(TimeStamped):
    class BillingType(models.TextChoices):
        ONE_TIME = "one_time", "Pagamento único"
        MONTHLY = "monthly", "Mensalidade"
        SUBSCRIPTION = "subscription", "Assinatura recorrente"

    class Status(models.TextChoices):
        ACTIVE = "active", "Ativo"
        INACTIVE = "inactive", "Inativo"

    class FrequencyType(models.TextChoices):
        DAYS = "days", "Dias"
        MONTHS = "months", "Meses"

    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    image = models.ImageField(upload_to="services/", blank=True)
    category = models.CharField(max_length=80, blank=True, db_index=True)
    price = models.DecimalField(**MONEY, validators=POSITIVE)
    billing_type = models.CharField(max_length=15, choices=BillingType.choices, default=BillingType.ONE_TIME)
    frequency = models.PositiveSmallIntegerField(default=1, validators=[MinValueValidator(1)])
    frequency_type = models.CharField(max_length=6, choices=FrequencyType.choices, default=FrequencyType.MONTHS)
    max_installments = models.PositiveSmallIntegerField(default=1, validators=[MinValueValidator(1), MaxValueValidator(12)])
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    commercial_terms = models.TextField(blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    @property
    def is_recurring(self):
        return self.billing_type in (self.BillingType.MONTHLY, self.BillingType.SUBSCRIPTION)


class Contract(TimeStamped):
    class Status(models.TextChoices):
        ACTIVE = "active", "Ativo"
        CANCELLED = "cancelled", "Cancelado"
        FINISHED = "finished", "Encerrado"

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="contracts")
    service = models.ForeignKey(Service, on_delete=models.PROTECT, related_name="contracts")
    price = models.DecimalField(**MONEY, validators=POSITIVE)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    start_date = models.DateField(default=timezone.localdate)
    end_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]


class PaymentMethod(models.Model):
    PIX = "pix"
    CREDIT_CARD = "credit_card"

    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=60)
    enabled = models.BooleanField(default=True)
    max_installments = models.PositiveSmallIntegerField(default=1)

    def __str__(self):
        return self.name


class Subscription(TimeStamped):
    class Status(models.TextChoices):
        PENDING = "pending", "Aguardando autorização"
        ACTIVE = "active", "Ativa"
        PAUSED = "paused", "Pausada"
        CANCELLED = "cancelled", "Cancelada"

    class Method(models.TextChoices):
        CARD = "credit_card", "Cartão (recorrência automática)"
        PIX = "pix", "PIX (fatura por ciclo)"

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="subscriptions")
    service = models.ForeignKey(Service, on_delete=models.PROTECT, related_name="subscriptions")
    contract = models.OneToOneField(Contract, null=True, blank=True, on_delete=models.SET_NULL, related_name="subscription")
    amount = models.DecimalField(**MONEY, validators=POSITIVE)
    frequency = models.PositiveSmallIntegerField(default=1)
    frequency_type = models.CharField(max_length=6, choices=Service.FrequencyType.choices, default="months")
    method = models.CharField(max_length=15, choices=Method.choices)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    start_date = models.DateField(default=timezone.localdate)
    next_billing_date = models.DateField(null=True, blank=True, db_index=True)
    gateway_preapproval_id = models.CharField(max_length=64, blank=True, db_index=True)
    gateway_init_point = models.URLField(max_length=500, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancel_reason = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def reference(self):
        return f"STP-SUB-{self.pk:06d}"


class Invoice(TimeStamped):
    """Cobrança. O valor total é sempre calculado no backend."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pendente"
        PAID = "paid", "Paga"
        OVERDUE = "overdue", "Vencida"
        CANCELLED = "cancelled", "Cancelada"
        REFUNDED = "refunded", "Estornada"
        PARTIALLY_REFUNDED = "partially_refunded", "Estornada parcialmente"

    PAYABLE_STATUSES = (Status.PENDING, Status.OVERDUE)

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    public_token = models.CharField(max_length=64, unique=True, default=new_public_token, editable=False)
    number = models.CharField(max_length=20, unique=True, editable=False)
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="invoices")
    service = models.ForeignKey(Service, null=True, blank=True, on_delete=models.PROTECT, related_name="invoices")
    contract = models.ForeignKey(Contract, null=True, blank=True, on_delete=models.PROTECT, related_name="invoices")
    subscription = models.ForeignKey(Subscription, null=True, blank=True, on_delete=models.PROTECT, related_name="invoices")
    description = models.CharField(max_length=255)
    amount = models.DecimalField(**MONEY, validators=[MinValueValidator(Decimal("0.01"))])
    discount = models.DecimalField(**MONEY, default=Decimal("0.00"), validators=POSITIVE)
    total = models.DecimalField(**MONEY, editable=False)
    due_date = models.DateField(db_index=True)
    payment_conditions = models.TextField(blank=True)
    max_installments = models.PositiveSmallIntegerField(default=1, validators=[MinValueValidator(1), MaxValueValidator(12)])
    allow_pix = models.BooleanField(default=True)
    allow_card = models.BooleanField(default=True)
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    reminder_sent_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "due_date"]), models.Index(fields=["customer", "status"])]
        constraints = [
            models.CheckConstraint(condition=models.Q(discount__lte=models.F("amount")), name="invoice_discount_lte_amount"),
        ]

    def __str__(self):
        return self.number

    @property
    def external_reference(self) -> str:
        return f"STP-INV-{self.public_id.hex}"

    @property
    def is_payable(self) -> bool:
        return self.status in self.PAYABLE_STATUSES

    @property
    def public_url(self) -> str:
        return f"{settings.FRONTEND_URL}/pagar/{self.public_token}"

    def save(self, *args, **kwargs):
        from .services.pricing import compute_invoice_total

        self.total = compute_invoice_total(self.amount, self.discount)
        if not self.number:
            self.number = _next_invoice_number()
        super().save(*args, **kwargs)


def _next_invoice_number() -> str:
    last = Invoice.objects.order_by("-id").values_list("id", flat=True).first() or 0
    candidate = last + 1
    while Invoice.objects.filter(number=f"STP-{candidate:06d}").exists():
        candidate += 1
    return f"STP-{candidate:06d}"


class SubscriptionInvoice(TimeStamped):
    """Ciclo de cobrança de uma assinatura (renovação). PIX gera Invoice; cartão é cobrado pelo Mercado Pago."""

    class Status(models.TextChoices):
        SCHEDULED = "scheduled", "Agendada"
        PENDING = "pending", "Aguardando pagamento"
        PAID = "paid", "Paga"
        FAILED = "failed", "Falhou"
        CANCELLED = "cancelled", "Cancelada"

    subscription = models.ForeignKey(Subscription, on_delete=models.PROTECT, related_name="cycles")
    invoice = models.OneToOneField(Invoice, null=True, blank=True, on_delete=models.PROTECT, related_name="subscription_cycle")
    cycle_number = models.PositiveIntegerField()
    period_start = models.DateField()
    period_end = models.DateField()
    amount = models.DecimalField(**MONEY)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    gateway_authorized_payment_id = models.CharField(max_length=64, blank=True, db_index=True)
    gateway_payment_id = models.CharField(max_length=64, blank=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    last_attempt_at = models.DateTimeField(null=True, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-period_start"]
        constraints = [models.UniqueConstraint(fields=["subscription", "cycle_number"], name="uniq_subscription_cycle")]


class Payment(TimeStamped):
    class Status(models.TextChoices):
        CREATED = "created", "Criado"
        PENDING = "pending", "Pendente"
        IN_PROCESS = "in_process", "Em análise"
        APPROVED = "approved", "Aprovado"
        REJECTED = "rejected", "Recusado"
        CANCELLED = "cancelled", "Cancelado"
        EXPIRED = "expired", "Expirado"
        REFUNDED = "refunded", "Estornado"
        PARTIALLY_REFUNDED = "partially_refunded", "Estornado parcialmente"
        ERROR = "error", "Erro"

    FINAL_STATUSES = (Status.APPROVED, Status.REJECTED, Status.CANCELLED, Status.EXPIRED, Status.REFUNDED)

    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="payments")
    subscription_cycle = models.ForeignKey(
        SubscriptionInvoice, null=True, blank=True, on_delete=models.PROTECT, related_name="payments"
    )
    gateway = models.CharField(max_length=20, default="mercadopago")
    environment = models.CharField(max_length=12, default="sandbox")
    gateway_order_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    gateway_payment_id = models.CharField(max_length=64, blank=True, db_index=True)
    method = models.CharField(max_length=20)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.CREATED, db_index=True)
    status_detail = models.CharField(max_length=80, blank=True)
    amount = models.DecimalField(**MONEY)
    paid_amount = models.DecimalField(**MONEY, default=Decimal("0.00"))
    refunded_amount = models.DecimalField(**MONEY, default=Decimal("0.00"))
    fee_amount = models.DecimalField(**MONEY, default=Decimal("0.00"))
    net_amount = models.DecimalField(**MONEY, default=Decimal("0.00"))
    installments = models.PositiveSmallIntegerField(default=1)
    card_brand = models.CharField(max_length=30, blank=True)
    payer_email = models.EmailField(blank=True)
    idempotency_key = models.CharField(max_length=64, unique=True)
    pix_qr_code = models.TextField(blank=True)
    pix_qr_code_base64 = models.TextField(blank=True)
    ticket_url = models.URLField(max_length=600, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    gateway_response = models.JSONField(default=dict, blank=True, encoder=DjangoJSONEncoder)
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "method"]), models.Index(fields=["invoice", "status"])]

    @property
    def refundable_amount(self):
        return self.paid_amount - self.refunded_amount


class PaymentStatusHistory(models.Model):
    payment = models.ForeignKey(Payment, on_delete=models.CASCADE, related_name="history")
    from_status = models.CharField(max_length=20, blank=True)
    to_status = models.CharField(max_length=20)
    status_detail = models.CharField(max_length=80, blank=True)
    source = models.CharField(max_length=20)  # checkout, webhook, sync, admin
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class Refund(TimeStamped):
    class Status(models.TextChoices):
        PENDING = "pending", "Processando"
        APPROVED = "approved", "Aprovado"
        REJECTED = "rejected", "Recusado"

    payment = models.ForeignKey(Payment, on_delete=models.PROTECT, related_name="refunds")
    amount = models.DecimalField(**MONEY, validators=[MinValueValidator(Decimal("0.01"))])
    reason = models.CharField(max_length=255)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    gateway_refund_id = models.CharField(max_length=64, blank=True)
    idempotency_key = models.CharField(max_length=64, unique=True, default=uuid.uuid4)
    error_message = models.CharField(max_length=255, blank=True)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ["-created_at"]


class FinancialTransaction(models.Model):
    """Livro-razão: cada movimento financeiro confirmado gera uma linha imutável."""

    class Kind(models.TextChoices):
        PAYMENT = "payment", "Recebimento"
        FEE = "fee", "Taxa do gateway (estimada)"
        REFUND = "refund", "Estorno"

    class Direction(models.TextChoices):
        CREDIT = "credit", "Crédito"
        DEBIT = "debit", "Débito"

    kind = models.CharField(max_length=10, choices=Kind.choices, db_index=True)
    direction = models.CharField(max_length=6, choices=Direction.choices)
    amount = models.DecimalField(**MONEY, validators=POSITIVE)
    invoice = models.ForeignKey(Invoice, null=True, on_delete=models.PROTECT, related_name="transactions")
    payment = models.ForeignKey(Payment, null=True, on_delete=models.PROTECT, related_name="transactions")
    refund = models.ForeignKey(Refund, null=True, blank=True, on_delete=models.PROTECT, related_name="transactions")
    method = models.CharField(max_length=20, blank=True, db_index=True)
    service = models.ForeignKey(Service, null=True, blank=True, on_delete=models.PROTECT)
    description = models.CharField(max_length=255)
    occurred_at = models.DateTimeField(default=timezone.now, db_index=True)
    # Chave única por lançamento (ex.: "payment:12", "fee:12", "refund:7"): impede duplicidade no banco.
    entry_key = models.CharField(max_length=60, unique=True)

    class Meta:
        ordering = ["-occurred_at"]

    @property
    def signed_amount(self) -> Decimal:
        return self.amount if self.direction == self.Direction.CREDIT else -self.amount


class CancellationRequest(TimeStamped):
    class Status(models.TextChoices):
        OPEN = "open", "Em análise"
        APPROVED = "approved", "Aprovada"
        REJECTED = "rejected", "Recusada"

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="cancellation_requests")
    subscription = models.ForeignKey(Subscription, null=True, blank=True, on_delete=models.PROTECT)
    contract = models.ForeignKey(Contract, null=True, blank=True, on_delete=models.PROTECT)
    reason = models.TextField(max_length=2000)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN, db_index=True)
    response = models.TextField(blank=True)
    handled_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    handled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]


class Notification(TimeStamped):
    class Event(models.TextChoices):
        INVOICE_CREATED = "invoice_created", "Cobrança criada"
        PAYMENT_APPROVED = "payment_approved", "Pagamento aprovado"
        PAYMENT_REJECTED = "payment_rejected", "Pagamento recusado"
        INVOICE_DUE_SOON = "invoice_due_soon", "Fatura próxima do vencimento"
        SUBSCRIPTION_RENEWED = "subscription_renewed", "Assinatura renovada"
        SUBSCRIPTION_CANCELLED = "subscription_cancelled", "Assinatura cancelada"

    class Channel(models.TextChoices):
        EMAIL = "email", "E-mail"
        WHATSAPP = "whatsapp", "WhatsApp (futuro)"

    class Status(models.TextChoices):
        PENDING = "pending", "Pendente"
        SENT = "sent", "Enviada"
        FAILED = "failed", "Falhou"
        SKIPPED = "skipped", "Ignorada"

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name="notifications")
    event = models.CharField(max_length=30, choices=Event.choices, db_index=True)
    channel = models.CharField(max_length=10, choices=Channel.choices, default=Channel.EMAIL)
    recipient = models.CharField(max_length=150)
    subject = models.CharField(max_length=200)
    body = models.TextField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    error = models.CharField(max_length=255, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    invoice = models.ForeignKey(Invoice, null=True, blank=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ["-created_at"]
