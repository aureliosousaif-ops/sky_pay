from rest_framework.permissions import BasePermission


class IsPanelUser(BasePermission):
    message = "Acesso restrito à equipe SKY TECH."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_panel_user)


class PanelPermission(BasePermission):
    """Exige a permissão do painel declarada na view (`required_perm` ou `perm_map` por ação)."""

    message = "Você não tem permissão para esta operação."

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated and user.is_panel_user):
            return False
        perm = None
        perm_map = getattr(view, "perm_map", None)
        if perm_map:
            action = getattr(view, "action", None) or request.method.lower()
            perm = perm_map.get(action, perm_map.get("*"))
        perm = perm or getattr(view, "required_perm", None)
        return perm is None or user.has_panel_perm(perm)


class IsCustomer(BasePermission):
    message = "Área exclusiva para clientes."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and hasattr(user, "customer"))
