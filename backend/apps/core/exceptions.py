import logging

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import ProtectedError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger("skytechpay")


class BusinessError(Exception):
    """Erro de regra de negócio, exibido ao usuário."""

    def __init__(self, message, code="business_error", http_status=400):
        super().__init__(message)
        self.message = message
        self.code = code
        self.http_status = http_status


def api_exception_handler(exc, context):
    if isinstance(exc, BusinessError):
        return Response({"detail": exc.message, "code": exc.code}, status=exc.http_status)
    if isinstance(exc, ProtectedError):
        return Response(
            {"detail": "Registro vinculado a dados financeiros; desative em vez de excluir.", "code": "protected"},
            status=status.HTTP_409_CONFLICT,
        )
    if isinstance(exc, DjangoValidationError):
        return Response({"detail": exc.messages, "code": "invalid"}, status=status.HTTP_400_BAD_REQUEST)
    response = exception_handler(exc, context)
    if response is None:
        logger.exception("Erro não tratado na API")
        return Response({"detail": "Erro interno. Tente novamente.", "code": "server_error"}, status=500)
    return response
