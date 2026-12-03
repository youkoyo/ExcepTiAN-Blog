"""Apply account status changes under the same authorization at every entry point."""

from django.contrib.auth.models import AnonymousUser, Group
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.shortcuts import get_object_or_404

from .models import User


def is_site_owner(actor: User | AnonymousUser) -> bool:
    """The infrastructure controls require an active staff superuser."""
    return actor.is_active and actor.is_staff and actor.is_superuser


def account_role_state(
    account: User,
) -> tuple[bool, bool, frozenset[int], frozenset[int]]:
    """Snapshot the flags and relations relevant to account authority."""
    # 比较主键集合而不是选项顺序，避免保存时选择顺序不同被记为角色变更。
    return (
        account.is_staff,
        account.is_superuser,
        frozenset(account.groups.values_list("pk", flat=True)),
        frozenset(account.user_permissions.values_list("pk", flat=True)),
    )


def group_role_state(group: Group) -> tuple[str, frozenset[int]]:
    """Snapshot a role's name and permission membership before an admin edit."""
    return group.name, frozenset(group.permissions.values_list("pk", flat=True))


def can_manage_account_status(actor: User, user_id: int) -> bool:
    """Only active superusers may change another account's status."""
    return actor.is_active and actor.is_superuser and actor.pk != user_id


@transaction.atomic
def set_account_status(actor: User, user_id: int, *, active: bool) -> User | None:
    """Set an explicit status. A retry at the same status has no side effects."""
    if not can_manage_account_status(actor, user_id):
        raise PermissionDenied
    # 行锁将同一账号的状态写入排队。重复确认不会重复写入或生成审计。
    user = get_object_or_404(User.objects.select_for_update(), pk=user_id)
    if user.is_active == active:
        return None
    user.is_active = active
    user.save(update_fields=["is_active"])
    return user
