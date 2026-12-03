"""Append minimal audit events inside the transaction that changed the target."""

from uuid import UUID

from accounts.models import User

from .models import AuditRecord


def audit(actor: User, event: str, target_id: UUID | int | str) -> None:
    """Store the actor, operation code and target identifier without request data."""
    AuditRecord.objects.create(actor=actor, event=event, target_id=str(target_id))
