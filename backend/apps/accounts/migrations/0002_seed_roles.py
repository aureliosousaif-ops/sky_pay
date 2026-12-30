from django.db import migrations

ROLES = [
    ("admin", "Administrador", "Acesso total", [], True),
    (
        "finance",
        "Financeiro",
        "Cobranças, pagamentos, estornos e relatórios",
        [
            "dashboard.view", "customers.view", "customers.manage", "services.manage", "invoices.view",
            "invoices.manage", "payments.view", "refunds.manage", "subscriptions.manage", "reports.view",
        ],
        True,
    ),
    (
        "support",
        "Atendimento",
        "Consulta e atendimento a clientes",
        ["dashboard.view", "customers.view", "invoices.view", "payments.view", "support.manage"],
        True,
    ),
    ("customer", "Cliente", "Área do cliente", [], False),
]


def seed(apps, schema_editor):
    Role = apps.get_model("accounts", "Role")
    for code, name, desc, perms, staff in ROLES:
        Role.objects.update_or_create(
            code=code, defaults={"name": name, "description": desc, "permissions": perms, "is_staff_role": staff}
        )


class Migration(migrations.Migration):
    dependencies = [("accounts", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
