from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from .services import receive_webhook


class MercadoPagoWebhookView(APIView):
    """Endpoint público; a autenticidade é garantida pela assinatura HMAC."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = []

    def post(self, request):
        status_code, _ = receive_webhook(request)
        return Response(status=status_code)
