from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models

# Catálogo de permissões do painel. O papel "admin" possui todas.
PERMISSIONS = {
    "dashboard.view": "Ver dashboard",
    "customers.view": "Ver clientes",
    "customers.manage": "Gerenciar clientes",
    "services.manage": "Gerenciar serviços",
    "invoices.view": "Ver cobranças",
    "invoices.manage": "Gerenciar cobranças",
    "payments.view": "Ver pagamentos",
    "refunds.manage": "Realizar estornos",
    "subscriptions.manage": "Gerenciar assinaturas",
    "reports.view": "Ver relatórios",
    "integration.manage": "Configurar Mercado Pago",
    "settings.manage": "Configurações do sistema",
    "users.manage": "Usuários e permissões",
    "audit.view": "Ver auditoria",
    "support.manage": "Atendimento e solicitações",
}


class Role(models.Model):
    ADMIN = "admin"
    FINANCE = "finance"
    SUPPORT = "support"
    CUSTOMER = "customer"

    code = models.SlugField(max_length=40, unique=True)
    name = models.CharField(max_length=80)
    description = models.CharField(max_length=255, blank=True)
    permissions = models.JSONField(default=list, blank=True)
    is_staff_role = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    def has_perm(self, perm: str) -> bool:
        return self.code == self.ADMIN or perm in (self.permissions or [])


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, email, password, **extra):
        if not email:
            raise ValueError("E-mail é obrigatório")
        email = self.normalize_email(email).lower()
        user = self.model(email=email, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, **extra):
        extra.setdefault("is_staff", False)
        extra.setdefault("is_superuser", False)
        return self._create_user(email, password, **extra)

    def create_superuser(self, email, password=None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        extra.setdefault("role", Role.objects.filter(code=Role.ADMIN).first())
        return self._create_user(email, password, **extra)


class User(AbstractUser):
    username = None
    email = models.EmailField("e-mail", unique=True)
    full_name = models.CharField(max_length=150, blank=True)
    role = models.ForeignKey(Role, null=True, blank=True, on_delete=models.PROTECT, related_name="users")

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []
    objects = UserManager()

    class Meta:
        ordering = ["email"]

    def __str__(self):
        return self.email

    @property
    def is_panel_user(self) -> bool:
        return self.is_active and (self.is_superuser or bool(self.role and self.role.is_staff_role))

    def has_panel_perm(self, perm: str) -> bool:
        if not self.is_active:
            return False
        if self.is_superuser:
            return True
        return bool(self.role and self.role.is_staff_role and self.role.has_perm(perm))

    @property
    def panel_permissions(self) -> list[str]:
        if self.is_superuser or (self.role and self.role.code == Role.ADMIN):
            return list(PERMISSIONS.keys())
        return list(self.role.permissions) if self.role and self.role.is_staff_role else []
