from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.franchise import PartnerPayout
from app.models.identity import Employee, WebsiteUser
from app.models.leads import Lead, LeadActivity
from app.models.properties import TblProperty
from app.models.settings import AuditLog, ExportLog, SystemSetting

ADMIN_EXPORT_ROLES = {"SUPER_ADMIN", "ADMIN"}


def is_admin_actor(actor: Optional[Employee]) -> bool:
    if not actor or not getattr(actor, "role", None):
        return False
    return (actor.role.code or "").strip().upper() in ADMIN_EXPORT_ROLES


async def require_admin_and_log_export(
    db: AsyncSession,
    actor: Optional[Employee],
    module: str,
    filter_summary: str = "",
    row_count: int = 0,
) -> None:
    """Enforce Admin-only export rule and record every export in AuditLog and ExportLog."""
    if not is_admin_actor(actor):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Export power is restricted to Admin only.",
        )

    now = datetime.now(timezone.utc)
    role_code = actor.role.code if actor and actor.role else "ADMIN"
    actor_id = actor.employee_id if actor else "ADMIN"
    mod_upper = module.strip().upper()
    audit = AuditLog(
        entity_name=f"EXPORT_{mod_upper}",
        entity_id=mod_upper,
        action="EXPORT",
        old_state=None,
        new_state={
            "module": module,
            "actor_id": actor_id,
            "actor_name": actor.name if actor else "Admin",
            "role": role_code,
            "filter": filter_summary,
            "row_count": row_count,
            "exported_at": now.isoformat(),
        },
        performed_by=actor_id,
        actor_role=role_code,
        timestamp=now,
    )
    export_row = ExportLog(
        admin_id=actor_id,
        module=mod_upper,
        filters_json={"summary": filter_summary},
        row_count=row_count,
        ts=now,
    )
    db.add(audit)
    db.add(export_row)
    await db.commit()


async def get_super_admin_governance_summary(db: AsyncSession) -> Dict[str, Any]:
    """Aggregate all 8 non-negotiable governance & tracking metrics for Super Admin."""
    # 1. Lead Source Coverage (Rule 1)
    total_leads = int(
        (await db.execute(select(func.count(Lead.id)).where(Lead.deleted_at.is_(None)))).scalar()
        or 0
    )
    unknown_source_leads = int(
        (
            await db.execute(
                select(func.count(Lead.id)).where(
                    Lead.deleted_at.is_(None),
                    func.upper(Lead.source) == "UNKNOWN",
                )
            )
        ).scalar()
        or 0
    )
    source_rows = (
        await db.execute(
            select(Lead.source, func.count(Lead.id))
            .where(Lead.deleted_at.is_(None))
            .group_by(Lead.source)
            .order_by(desc(func.count(Lead.id)))
            .limit(10)
        )
    ).all()
    source_breakdown = [
        {"source": src or "UNKNOWN", "count": int(cnt)} for src, cnt in source_rows
    ]

    # 2. First-Recorded Wins & Attribution (Rule 5)
    locked_owner_leads = int(
        (
            await db.execute(
                select(func.count(Lead.id)).where(
                    Lead.deleted_at.is_(None),
                    Lead.is_duplicate.is_(False),
                    Lead.locked.is_(True),
                    (Lead.assigned_to.is_not(None)) | (Lead.partner_id.is_not(None)),
                )
            )
        ).scalar()
        or 0
    )
    duplicate_attempts = int(
        (
            await db.execute(
                select(func.count(LeadActivity.id)).where(
                    LeadActivity.action_type == "REPEAT_INQUIRY"
                )
            )
        ).scalar()
        or 0
    )

    # 3. Movement & Audit Logs (Rule 2)
    recent_movements_rows = (
        await db.execute(
            select(LeadActivity)
            .order_by(desc(LeadActivity.created_at), desc(LeadActivity.id))
            .limit(12)
        )
    ).scalars().all()
    recent_movements = [
        {
            "id": a.id,
            "lead_id": a.lead_id,
            "action_type": a.action_type,
            "outcome": a.outcome,
            "note": a.note,
            "who": a.logged_by or "SYSTEM",
            "when": a.created_at.isoformat() if a.created_at else None,
        }
        for a in recent_movements_rows
    ]

    recent_audit_rows = (
        await db.execute(
            select(AuditLog)
            .order_by(desc(AuditLog.timestamp), desc(AuditLog.id))
            .limit(12)
        )
    ).scalars().all()
    recent_audit_logs = [
        {
            "id": log.id,
            "key": log.entity_name,
            "who": log.performed_by,
            "reason": (log.new_state or {}).get("filter") if isinstance(log.new_state, dict) else log.action,
            "when": log.timestamp.isoformat() if log.timestamp else None,
        }
        for log in recent_audit_rows
    ]

    # 4. Export Audit Log (Rule 4)
    total_exports = int(
        (
            await db.execute(
                select(func.count(AuditLog.id)).where(
                    AuditLog.action == "EXPORT"
                )
            )
        ).scalar()
        or 0
    )
    recent_export_rows = (
        await db.execute(
            select(AuditLog)
            .where(AuditLog.action == "EXPORT")
            .order_by(desc(AuditLog.timestamp), desc(AuditLog.id))
            .limit(8)
        )
    ).scalars().all()
    recent_exports = [
        {
            "id": ex.id,
            "module": ex.entity_name.replace("EXPORT_", ""),
            "who": ex.performed_by,
            "filter": (ex.new_state or {}).get("filter") if isinstance(ex.new_state, dict) else "",
            "when": ex.timestamp.isoformat() if ex.timestamp else None,
        }
        for ex in recent_export_rows
    ]

    # 5. Payout & Registry Gate (Rules 6 & 7)
    settled_payouts_count = int(
        (
            await db.execute(
                select(func.count(PartnerPayout.id)).where(
                    PartnerPayout.status == "SETTLED"
                )
            )
        ).scalar()
        or 0
    )
    settled_payouts_amount = float(
        (
            await db.execute(
                select(func.coalesce(func.sum(PartnerPayout.commission_amount), 0)).where(
                    PartnerPayout.status == "SETTLED"
                )
            )
        ).scalar()
        or 0
    )
    pending_payouts_count = int(
        (
            await db.execute(
                select(func.count(PartnerPayout.id)).where(
                    PartnerPayout.status != "SETTLED"
                )
            )
        ).scalar()
        or 0
    )
    unknown_creator_leads = int(
        (
            await db.execute(
                select(func.count(Lead.id)).where(
                    Lead.deleted_at.is_(None),
                    Lead.partner_id.is_(None),
                    Lead.referral_code.is_(None),
                )
            )
        ).scalar()
        or 0
    )

    # 6. Data Security, Recovery & Dynamic Admin Settings (Rules 3 & 8)
    deleted_leads_recoverable = int(
        (
            await db.execute(
                select(func.count(Lead.id)).where(Lead.deleted_at.is_not(None))
            )
        ).scalar()
        or 0
    )
    deleted_props_recoverable = int(
        (
            await db.execute(
                select(func.count(TblProperty.property_id)).where(
                    TblProperty.recyclebin_status == 1
                )
            )
        ).scalar()
        or 0
    )
    deleted_users_recoverable = int(
        (
            await db.execute(
                select(func.count(WebsiteUser.id)).where(
                    WebsiteUser.deleted_at.is_not(None)
                )
            )
        ).scalar()
        or 0
    )
    dynamic_settings_count = int(
        (await db.execute(select(func.count(SystemSetting.key)))).scalar() or 0
    )

    return {
        "lead_sources": {
            "total_leads": total_leads,
            "unknown_source_count": unknown_source_leads,
            "breakdown": source_breakdown,
        },
        "attribution": {
            "first_recorded_locked_count": locked_owner_leads,
            "repeat_inquiry_blocked_overwrites": duplicate_attempts,
        },
        "movements": recent_movements,
        "audit_logs": recent_audit_logs,
        "exports": {
            "total_exports": total_exports,
            "recent": recent_exports,
        },
        "payouts": {
            "settled_count": settled_payouts_count,
            "settled_amount": settled_payouts_amount,
            "pending_count": pending_payouts_count,
            "unknown_creator_no_payout_leads": unknown_creator_leads,
        },
        "security_and_settings": {
            "recoverable_leads": deleted_leads_recoverable,
            "recoverable_properties": deleted_props_recoverable,
            "soft_deleted_users": deleted_users_recoverable,
            "dynamic_settings_count": dynamic_settings_count,
        },
    }
