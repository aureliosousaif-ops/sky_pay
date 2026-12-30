from django.contrib import admin

from .models import WebhookEvent


@admin.register(WebhookEvent)
class WebhookEventAdmin(admin.ModelAdmin):
    list_display = ("received_at", "topic", "action", "resource_id", "status", "signature_valid")
    list_filter = ("topic", "status", "signature_valid")
    readonly_fields = [f.name for f in WebhookEvent._meta.fields]
