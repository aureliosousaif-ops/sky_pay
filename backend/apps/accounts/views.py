from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from apps.core.audit import log_action

from .models import PERMISSIONS, Role, User
from .permissions import PanelPermission
from .serializers import (
    ChangePasswordSerializer,
    MeSerializer,
    PanelUserSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    RoleSerializer,
)


def _set_refresh_cookie(response, refresh: str):
    response.set_cookie(
        settings.REFRESH_COOKIE_NAME,
        refresh,
        max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
        httponly=True,
        secure=settings.REFRESH_COOKIE_SECURE,
        samesite="Lax",
        path="/api/auth/",
    )


class AuthThrottleMixin:
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


class LoginView(AuthThrottleMixin, APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        data = {"email": str(request.data.get("email", "")).lower(), "password": request.data.get("password", "")}
        serializer = TokenObtainPairSerializer(data=data)
        try:
            serializer.is_valid(raise_exception=True)
        except Exception:  # noqa: BLE001
            return Response({"detail": "E-mail ou senha inválidos."}, status=status.HTTP_401_UNAUTHORIZED)
        user = serializer.user
        response = Response({"access": serializer.validated_data["access"], "user": MeSerializer(user).data})
        _set_refresh_cookie(response, serializer.validated_data["refresh"])
        log_action("auth.login", "user", user.pk, request=request, actor=user)
        return response


class RefreshView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        raw = request.COOKIES.get(settings.REFRESH_COOKIE_NAME)
        if not raw:
            return Response({"detail": "Sessão expirada."}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            old = RefreshToken(raw)
            user = User.objects.get(pk=old["user_id"], is_active=True)
            old.blacklist()
            new = RefreshToken.for_user(user)
        except (TokenError, User.DoesNotExist):
            response = Response({"detail": "Sessão expirada."}, status=status.HTTP_401_UNAUTHORIZED)
            response.delete_cookie(settings.REFRESH_COOKIE_NAME, path="/api/auth/")
            return response
        response = Response({"access": str(new.access_token), "user": MeSerializer(user).data})
        _set_refresh_cookie(response, str(new))
        return response


class LogoutView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        raw = request.COOKIES.get(settings.REFRESH_COOKIE_NAME)
        if raw:
            try:
                RefreshToken(raw).blacklist()
            except TokenError:
                pass
        response = Response(status=status.HTTP_204_NO_CONTENT)
        response.delete_cookie(settings.REFRESH_COOKIE_NAME, path="/api/auth/")
        return response


class RegisterView(AuthThrottleMixin, APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        log_action("auth.register", "user", user.pk, request=request, actor=user)
        refresh = RefreshToken.for_user(user)
        response = Response({"access": str(refresh.access_token), "user": MeSerializer(user).data}, status=201)
        _set_refresh_cookie(response, str(refresh))
        return response


class MeView(APIView):
    def get(self, request):
        return Response(MeSerializer(request.user).data)

    def patch(self, request):
        serializer = MeSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ChangePasswordView(APIView):
    def post(self, request):
        from django.contrib.auth import password_validation

        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(serializer.validated_data["current_password"]):
            return Response({"detail": "Senha atual incorreta."}, status=400)
        password_validation.validate_password(serializer.validated_data["new_password"], user)
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password"])
        log_action("auth.password_changed", "user", user.pk, request=request)
        return Response({"detail": "Senha alterada."})


class PasswordResetRequestView(AuthThrottleMixin, APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.filter(email__iexact=serializer.validated_data["email"], is_active=True).first()
        if user:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            link = f"{settings.FRONTEND_URL}/redefinir-senha?uid={uid}&token={token}"
            send_mail(
                "SKY TECH PAY - Redefinição de senha",
                f"Para redefinir sua senha acesse: {link}\nSe você não solicitou, ignore este e-mail.",
                settings.DEFAULT_FROM_EMAIL,
                [user.email],
                fail_silently=True,
            )
            log_action("auth.password_reset_requested", "user", user.pk, request=request, actor=user)
        # Resposta idêntica para não revelar quais e-mails existem.
        return Response({"detail": "Se o e-mail estiver cadastrado, você receberá as instruções."})


class PasswordResetConfirmView(AuthThrottleMixin, APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        from django.contrib.auth import password_validation

        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            uid = force_str(urlsafe_base64_decode(serializer.validated_data["uid"]))
            user = User.objects.get(pk=uid, is_active=True)
        except (User.DoesNotExist, ValueError, TypeError, OverflowError):
            user = None
        if not user or not default_token_generator.check_token(user, serializer.validated_data["token"]):
            return Response({"detail": "Link inválido ou expirado."}, status=400)
        password_validation.validate_password(serializer.validated_data["password"], user)
        user.set_password(serializer.validated_data["password"])
        user.save(update_fields=["password"])
        log_action("auth.password_reset", "user", user.pk, request=request, actor=user)
        return Response({"detail": "Senha redefinida."})


class PanelUserViewSet(viewsets.ModelViewSet):
    serializer_class = PanelUserSerializer
    permission_classes = [PanelPermission]
    required_perm = "users.manage"
    search_fields = ["email", "full_name"]
    filterset_fields = ["is_active", "role__code"]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        return User.objects.filter(role__is_staff_role=True).select_related("role")

    def perform_create(self, serializer):
        user = serializer.save()
        log_action("user.created", "user", user.pk, {"email": user.email, "role": user.role.code}, request=self.request)

    def perform_update(self, serializer):
        if serializer.instance == self.request.user and serializer.validated_data.get("is_active") is False:
            from apps.core.exceptions import BusinessError

            raise BusinessError("Você não pode desativar o próprio usuário.")
        user = serializer.save()
        log_action("user.updated", "user", user.pk, dict(serializer.validated_data), request=self.request)


class RoleViewSet(mixins.ListModelMixin, mixins.UpdateModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    serializer_class = RoleSerializer
    permission_classes = [PanelPermission]
    required_perm = "users.manage"
    queryset = Role.objects.all()
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]

    def perform_update(self, serializer):
        if serializer.instance.code == Role.ADMIN:
            from apps.core.exceptions import BusinessError

            raise BusinessError("O papel administrador não pode ser alterado.")
        role = serializer.save()
        log_action("role.updated", "role", role.pk, dict(serializer.validated_data), request=self.request)

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        return Response({"roles": response.data, "available_permissions": PERMISSIONS})
