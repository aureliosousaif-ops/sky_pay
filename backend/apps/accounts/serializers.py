from django.contrib.auth import password_validation
from django.db import transaction
from rest_framework import serializers

from .models import PERMISSIONS, Role, User


class RoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Role
        fields = ["id", "code", "name", "description", "permissions", "is_staff_role"]
        read_only_fields = ["id"]

    def validate_permissions(self, value):
        invalid = [p for p in value if p not in PERMISSIONS]
        if invalid:
            raise serializers.ValidationError(f"Permissões inválidas: {', '.join(invalid)}")
        return value


class MeSerializer(serializers.ModelSerializer):
    role = serializers.CharField(source="role.code", default=None, read_only=True)
    permissions = serializers.ListField(source="panel_permissions", read_only=True)
    is_panel_user = serializers.BooleanField(read_only=True)
    is_customer = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "role", "permissions", "is_panel_user", "is_customer"]
        read_only_fields = ["id", "email"]

    def get_is_customer(self, obj):
        return hasattr(obj, "customer")


class RegisterSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    document = serializers.CharField(max_length=18, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)

    def validate_email(self, value):
        value = value.lower()
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("Já existe uma conta com este e-mail.")
        return value

    def validate(self, attrs):
        password_validation.validate_password(attrs["password"], User(email=attrs["email"], full_name=attrs["full_name"]))
        return attrs

    @transaction.atomic
    def create(self, data):
        from apps.billing.models import Customer

        role = Role.objects.filter(code=Role.CUSTOMER).first()
        user = User.objects.create_user(email=data["email"], password=data["password"], full_name=data["full_name"], role=role)
        # Vincula a um cadastro de cliente existente com o mesmo e-mail (criado pelo admin) ou cria um novo.
        customer = Customer.objects.filter(email__iexact=data["email"], user__isnull=True).first()
        if customer:
            customer.user = user
            customer.save(update_fields=["user", "updated_at"])
        else:
            Customer.objects.create(
                user=user,
                name=data["full_name"],
                email=data["email"],
                document=data.get("document", ""),
                phone=data.get("phone", ""),
            )
        return user


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    password = serializers.CharField(min_length=8, write_only=True)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)


class PanelUserSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, min_length=8)
    role_code = serializers.SlugRelatedField(source="role", slug_field="code", queryset=Role.objects.all())

    class Meta:
        model = User
        fields = ["id", "email", "full_name", "role_code", "is_active", "last_login", "date_joined", "password"]
        read_only_fields = ["id", "last_login", "date_joined"]

    def validate_email(self, value):
        return value.lower()

    def create(self, data):
        password = data.pop("password", None)
        if not password:
            raise serializers.ValidationError({"password": "Senha obrigatória para novo usuário."})
        password_validation.validate_password(password)
        return User.objects.create_user(password=password, is_staff=False, **data)

    def update(self, instance, data):
        password = data.pop("password", None)
        for k, v in data.items():
            setattr(instance, k, v)
        if password:
            password_validation.validate_password(password, instance)
            instance.set_password(password)
        instance.save()
        return instance
