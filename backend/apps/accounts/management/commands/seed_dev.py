"""Cria um usuário administrador local para testes. Só roda com DEBUG=True.

A senha é gerada aleatoriamente e gravada em backend/.dev-credentials.txt (ignorado pelo git),
nunca impressa no terminal.
"""

import secrets
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import Role, User

EMAIL = "admin@skytech.local"


class Command(BaseCommand):
    help = "Cria o administrador local de desenvolvimento (DEBUG apenas)."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_dev só pode ser usado em desenvolvimento (DEBUG=True).")
        path = Path(settings.BASE_DIR) / ".dev-credentials.txt"
        if User.objects.filter(email=EMAIL).exists() and path.exists():
            self.stdout.write(f"Admin local já existe. Credenciais em {path}")
            return
        password = secrets.token_urlsafe(12)
        user, _ = User.objects.get_or_create(email=EMAIL, defaults={"full_name": "Administrador Local"})
        user.role = Role.objects.get(code="admin")
        user.is_staff = True
        user.is_superuser = True
        user.is_active = True
        user.set_password(password)
        user.save()
        path.write_text(f"Painel: http://localhost:5173/entrar\nE-mail: {EMAIL}\nSenha: {password}\n", encoding="utf-8")
        self.stdout.write(self.style.SUCCESS(f"Admin local criado. Credenciais gravadas em {path}"))
