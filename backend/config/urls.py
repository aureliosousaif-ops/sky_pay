from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path, re_path
from django.views.static import serve
from rest_framework.routers import DefaultRouter

from apps.accounts import views as auth_views
from apps.billing import views_admin as adm
from apps.billing import views_customer as cust
from apps.billing import views_public as pub
from apps.gateway import views_admin as gw_adm
from apps.gateway.views import MercadoPagoWebhookView
from apps.reports.views import ReportListView, ReportView

admin_router = DefaultRouter()
admin_router.register("customers", adm.CustomerViewSet, basename="admin-customers")
admin_router.register("services", adm.ServiceViewSet, basename="admin-services")
admin_router.register("contracts", adm.ContractViewSet, basename="admin-contracts")
admin_router.register("invoices", adm.InvoiceViewSet, basename="admin-invoices")
admin_router.register("payments", adm.PaymentViewSet, basename="admin-payments")
admin_router.register("refunds", adm.RefundViewSet, basename="admin-refunds")
admin_router.register("subscriptions", adm.SubscriptionViewSet, basename="admin-subscriptions")
admin_router.register("cancellation-requests", adm.CancellationRequestViewSet, basename="admin-cancellations")
admin_router.register("transactions", adm.FinancialTransactionViewSet, basename="admin-transactions")
admin_router.register("notifications", adm.NotificationViewSet, basename="admin-notifications")
admin_router.register("payment-methods", adm.PaymentMethodViewSet, basename="admin-payment-methods")
admin_router.register("contact-messages", adm.ContactMessageViewSet, basename="admin-contact")
admin_router.register("audit-logs", adm.AuditLogViewSet, basename="admin-audit")
admin_router.register("webhook-events", gw_adm.WebhookEventViewSet, basename="admin-webhooks")
admin_router.register("users", auth_views.PanelUserViewSet, basename="admin-users")
admin_router.register("roles", auth_views.RoleViewSet, basename="admin-roles")

customer_router = DefaultRouter()
customer_router.register("invoices", cust.CustomerInvoiceViewSet, basename="me-invoices")
customer_router.register("payments", cust.CustomerPaymentViewSet, basename="me-payments")
customer_router.register("contracts", cust.CustomerContractViewSet, basename="me-contracts")
customer_router.register("subscriptions", cust.CustomerSubscriptionViewSet, basename="me-subscriptions")
customer_router.register("cancellation-requests", cust.CustomerCancellationRequestViewSet, basename="me-cancellations")


def health(request):
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/health/", health),
    # Autenticação
    path("api/auth/login/", auth_views.LoginView.as_view()),
    path("api/auth/refresh/", auth_views.RefreshView.as_view()),
    path("api/auth/logout/", auth_views.LogoutView.as_view()),
    path("api/auth/register/", auth_views.RegisterView.as_view()),
    path("api/auth/me/", auth_views.MeView.as_view()),
    path("api/auth/change-password/", auth_views.ChangePasswordView.as_view()),
    path("api/auth/password-reset/", auth_views.PasswordResetRequestView.as_view()),
    path("api/auth/password-reset/confirm/", auth_views.PasswordResetConfirmView.as_view()),
    # Público
    path("api/public/config/", pub.PublicConfigView.as_view()),
    path("api/public/contact/", pub.ContactView.as_view()),
    path("api/public/invoices/lookup/", pub.InvoiceLookupView.as_view()),
    path("api/public/invoices/<str:token>/", pub.PublicInvoiceView.as_view()),
    path("api/public/invoices/<str:token>/pay/", pub.PublicCheckoutView.as_view()),
    path("api/public/invoices/<str:token>/payments/<int:payment_id>/", pub.PublicPaymentStatusView.as_view()),
    # Webhooks
    path("api/webhooks/mercadopago/", MercadoPagoWebhookView.as_view()),
    # Área do cliente
    path("api/me/dashboard/", cust.CustomerDashboardView.as_view()),
    path("api/me/profile/", cust.CustomerProfileView.as_view()),
    path("api/me/catalog/", cust.CustomerCatalogView.as_view()),
    path("api/me/", include(customer_router.urls)),
    # Painel administrativo
    path("api/admin/dashboard/", adm.DashboardView.as_view()),
    path("api/admin/settings/", gw_adm.SystemSettingsView.as_view()),
    path("api/admin/integration/mercadopago/", gw_adm.MercadoPagoSettingsView.as_view()),
    path("api/admin/integration/mercadopago/test/", gw_adm.MercadoPagoTestView.as_view()),
    path("api/admin/reports/", ReportListView.as_view()),
    path("api/admin/reports/<slug:slug>/", ReportView.as_view()),
    path("api/admin/", include(admin_router.urls)),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

if getattr(settings, "SERVE_MEDIA", False):
    # Uploads (imagens de serviços). Na Cube um novo .zip substitui a pasta: faça backup de media/.
    urlpatterns += [re_path(r"^media/(?P<path>.*)$", serve, {"document_root": settings.MEDIA_ROOT})]

if getattr(settings, "SERVE_SPA", False):
    from django.http import FileResponse, Http404

    def spa_index(request, *args, **kwargs):
        index = settings.FRONTEND_DIST / "index.html"
        if not index.exists():
            raise Http404
        response = FileResponse(index.open("rb"), content_type="text/html; charset=utf-8")
        response["Cache-Control"] = "no-cache"
        return response

    # Qualquer rota que não seja API/admin/estáticos abre o React (BrowserRouter).
    urlpatterns += [re_path(r"^(?!api/|django-admin/|static/|media/).*$", spa_index)]
