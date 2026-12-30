from django.contrib import admin

from . import models

for model in (
    models.Customer,
    models.Service,
    models.Contract,
    models.Invoice,
    models.Subscription,
    models.SubscriptionInvoice,
    models.Refund,
    models.CancellationRequest,
    models.Notification,
    models.PaymentMethod,
):
    admin.site.register(model)


@admin.register(models.Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("id", "invoice", "method", "status", "amount", "created_at")
    list_filter = ("status", "method", "environment")
    readonly_fields = [f.name for f in models.Payment._meta.fields]


@admin.register(models.FinancialTransaction)
class FinancialTransactionAdmin(admin.ModelAdmin):
    list_display = ("occurred_at", "kind", "direction", "amount", "invoice")

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
