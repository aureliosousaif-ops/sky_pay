from decimal import Decimal

from apps.core.exceptions import BusinessError
from apps.core.money import ZERO, to_money

MAX_INSTALLMENTS = 12


def compute_invoice_total(amount, discount) -> Decimal:
    amount = to_money(amount or 0)
    discount = to_money(discount or 0)
    if amount <= ZERO:
        raise BusinessError("O valor da cobrança deve ser maior que zero.")
    if discount < ZERO or discount > amount:
        raise BusinessError("Desconto inválido: deve estar entre zero e o valor da cobrança.")
    total = amount - discount
    if total <= ZERO:
        raise BusinessError("O total da cobrança deve ser maior que zero.")
    return total


def validate_installments(requested: int, allowed: int) -> int:
    try:
        requested = int(requested)
    except (TypeError, ValueError) as exc:
        raise BusinessError("Número de parcelas inválido.") from exc
    limit = min(int(allowed or 1), MAX_INSTALLMENTS)
    if requested < 1 or requested > limit:
        raise BusinessError(f"Parcelamento permitido: de 1 a {limit}x.", code="invalid_installments")
    return requested


def estimate_fee(method: str, amount, system) -> Decimal:
    """Taxa estimada do gateway com base nas porcentagens configuradas no painel."""
    amount = to_money(amount)
    percent = system.fee_pix_percent if method == "pix" else system.fee_card_percent
    fee = to_money(amount * Decimal(percent) / Decimal("100")) + to_money(system.fee_fixed_amount)
    return min(fee, amount)
