from django.db import migrations


def seed(apps, schema_editor):
    PaymentMethod = apps.get_model("billing", "PaymentMethod")
    PaymentMethod.objects.update_or_create(code="pix", defaults={"name": "PIX", "enabled": True, "max_installments": 1})
    PaymentMethod.objects.update_or_create(
        code="credit_card", defaults={"name": "Cartão de crédito", "enabled": True, "max_installments": 12}
    )


class Migration(migrations.Migration):
    dependencies = [("billing", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
