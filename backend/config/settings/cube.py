"""Produção em projeto único na Cube Hosting.

O Django serve a API e também o site React já compilado (pasta frontend_dist) com WhiteNoise.
HTTPS é terminado pela Cube (*.cubehost.dev / domínio próprio).
"""

from .base import BASE_DIR, MIDDLEWARE, env, env_bool
from .prod import *  # noqa: F401,F403

SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", False)

FRONTEND_DIST = BASE_DIR / "frontend_dist"
MIDDLEWARE = [MIDDLEWARE[0], "whitenoise.middleware.WhiteNoiseMiddleware", *MIDDLEWARE[1:]]
# Arquivos do site na raiz (/assets/*, /favicon.svg, /logo-*.webp) servidos com cache longo.
WHITENOISE_ROOT = FRONTEND_DIST
WHITENOISE_MAX_AGE = 3600
WHITENOISE_IMMUTABLE_FILE_TEST = r"^/assets/"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}
SERVE_SPA = True
SERVE_MEDIA = True

# A Cube bloqueia SMTP (25/465/587): e-mails saem pela API do Resend.
EMAIL_BACKEND = env("EMAIL_BACKEND", "apps.core.email.ResendEmailBackend")
