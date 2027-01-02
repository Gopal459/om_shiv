"""Central staff notification dispatcher (DB inbox persistence + async FCM push + token pruning)."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import Employee, Role
from app.models.notifications import StaffDeviceToken, StaffNotification
from app.models.properties import Property, TblProperty
from app.services.notifications.fcm_gateway import fcm_gateway

logger = logging.getLogger(__name__)

_CAMEL_TO_SNAKE_NAV_KEYS = (
    ("propertyId", "property_id"),
    ("leadId", "lead_id"),
    ("opportunityId", "opportunity_id"),
    ("initialTab", "initial_tab"),
)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


async def resolve_tbl_property_id(db: AsyncSession, prop_or_code: Any) -> Optional[int]:
    """Resolve an int, numeric string, TblProperty, Property, or OP-YYYY-NNNNN code to TblProperty.property_id."""
    if prop_or_code is None or isinstance(prop_or_code, bool):
        return None

    try:
        if isinstance(prop_or_code, TblProperty):
            tbl_pk = getattr(prop_or_code, "property_id", None)
            if isinstance(tbl_pk, int) and tbl_pk > 0:
                return int(tbl_pk)
            code = str(getattr(prop_or_code, "propertyid_no", "") or "").strip()
            if not code:
                return None
            found = await db.scalar(
                select(TblProperty.property_id)
                .where(TblProperty.propertyid_no == code)
                .order_by(TblProperty.property_id.desc())
                .limit(1)
            )
            return int(found) if found is not None else None

        if isinstance(prop_or_code, Property):
            code = str(getattr(prop_or_code, "property_id", "") or "").strip()
            if not code:
                return None
            found = await db.scalar(
                select(TblProperty.property_id)
                .where(TblProperty.propertyid_no == code)
                .order_by(TblProperty.property_id.desc())
                .limit(1)
            )
            return int(found) if found is not None else None

        numeric_candidate: Optional[int] = None
        if isinstance(prop_or_code, int):
            if prop_or_code <= 0:
                return None
            numeric_candidate = int(prop_or_code)
        else:
            raw_str = str(prop_or_code).strip()
            if not raw_str:
                return None
            if raw_str.isdigit():
                val = int(raw_str)
                if val <= 0:
                    return None
                numeric_candidate = val
            else:
                found_by_code = await db.scalar(
                    select(TblProperty.property_id)
                    .where(TblProperty.propertyid_no == raw_str)
                    .order_by(TblProperty.property_id.desc())
                    .limit(1)
                )
                return int(found_by_code) if found_by_code is not None else None

        # Numeric candidate: prefer matching TblProperty.property_id, then legacy Property.id -> propertyid_no
        found_tbl = await db.scalar(
            select(TblProperty.property_id)
            .where(TblProperty.property_id == numeric_candidate)
            .limit(1)
        )
        if found_tbl is not None:
            return int(found_tbl)

        legacy_code = await db.scalar(
            select(Property.property_id).where(Property.id == numeric_candidate).limit(1)
        )
        if legacy_code:
            mapped_tbl = await db.scalar(
                select(TblProperty.property_id)
                .where(TblProperty.propertyid_no == str(legacy_code).strip())
                .order_by(TblProperty.property_id.desc())
                .limit(1)
            )
            return int(mapped_tbl) if mapped_tbl is not None else None

        return numeric_candidate
    except Exception as exc:
        logger.warning("Failed to resolve TblProperty.property_id for %r: %s", prop_or_code, exc)
        return None


async def _resolve_recipient_employee_ids(
    db: AsyncSession,
    *,
    employee_ids: Optional[Sequence[str]],
    employee_pks: Optional[Sequence[int]],
    role_codes: Optional[Sequence[str]],
    exclude_employee_id: Optional[str],
    allow_self: bool,
) -> List[str]:
    """Resolve active, non-deleted employee_id strings without duplicates."""
    resolved: List[str] = []
    seen: set[str] = set()

    def _add(emp_code: Optional[str]) -> None:
        cleaned = str(emp_code or "").strip()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            resolved.append(cleaned)

    clean_codes = [
        str(c).strip()
        for c in (employee_ids or [])
        if c is not None and str(c).strip()
    ]
    if clean_codes:
        rows = (
            await db.scalars(
                select(Employee.employee_id)
                .where(
                    Employee.employee_id.in_(clean_codes),
                    Employee.is_active == True,
                    Employee.deleted_at.is_(None),
                )
                .order_by(Employee.id.asc())
            )
        ).all()
        active_set = set(rows)
        for req_code in clean_codes:
            if req_code in active_set:
                _add(req_code)

    clean_pks: List[int] = []
    for pk in employee_pks or []:
        if pk is None or isinstance(pk, bool):
            continue
        try:
            int_pk = int(pk)
            if int_pk > 0:
                clean_pks.append(int_pk)
        except (TypeError, ValueError):
            continue
    if clean_pks:
        pk_rows = (
            await db.execute(
                select(Employee.id, Employee.employee_id)
                .where(
                    Employee.id.in_(clean_pks),
                    Employee.is_active == True,
                    Employee.deleted_at.is_(None),
                )
                .order_by(Employee.id.asc())
            )
        ).all()
        pk_map = {int(r[0]): str(r[1]) for r in pk_rows}
        for req_pk in clean_pks:
            if req_pk in pk_map:
                _add(pk_map[req_pk])

    clean_roles = [
        str(r).strip().upper()
        for r in (role_codes or [])
        if r is not None and str(r).strip()
    ]
    if clean_roles:
        role_emp_codes = (
            await db.scalars(
                select(Employee.employee_id)
                .join(Role, Employee.role_id == Role.id)
                .where(
                    Employee.is_active == True,
                    Employee.deleted_at.is_(None),
                    Role.is_active == True,
                    Role.deleted_at.is_(None),
                    func.upper(Role.code).in_(clean_roles),
                )
                .order_by(Employee.id.asc())
            )
        ).all()
        for emp_code in role_emp_codes:
            _add(emp_code)

    excluded = str(exclude_employee_id or "").strip()
    if excluded and not allow_self:
        resolved = [emp_id for emp_id in resolved if emp_id != excluded]

    return resolved


def _build_fcm_data(
    *,
    notif: StaffNotification,
    category: str,
    event_type: str,
    target_screen: str,
    target_id: Optional[str],
    channel_id: str,
    payload: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """Build standardized FCM data dictionary carrying all mobile deep-link keys."""
    fcm_data: Dict[str, Any] = {}
    if payload:
        for k, v in payload.items():
            if k is not None and v is not None:
                fcm_data[str(k)] = v
        for camel_k, snake_k in _CAMEL_TO_SNAKE_NAV_KEYS:
            if camel_k in payload and payload[camel_k] is not None and snake_k not in fcm_data:
                fcm_data[snake_k] = payload[camel_k]

    fcm_data["notification_id"] = str(notif.id)
    fcm_data["category"] = category
    fcm_data["event_type"] = event_type
    fcm_data["target_screen"] = target_screen
    fcm_data["screen"] = target_screen
    if target_id is not None:
        fcm_data["target_id"] = str(target_id)
    fcm_data["channel_id"] = channel_id
    return fcm_data


async def notify_staff(
    db: AsyncSession,
    *,
    category: str,
    event_type: str,
    title: str,
    body: str,
    target_screen: str,
    target_id: Optional[str] = None,
    payload: Optional[Dict[str, Any]] = None,
    channel_id: str = "propira_assignments",
    employee_ids: Optional[Sequence[str]] = None,
    employee_pks: Optional[Sequence[int]] = None,
    role_codes: Optional[Sequence[str]] = None,
    exclude_employee_id: Optional[str] = None,
    allow_self: bool = False,
    dedup_key: Optional[str] = None,
    dedup_window_seconds: Optional[int] = None,
    dedup_unread_only: bool = False,
) -> List[StaffNotification]:
    """Persist staff notifications and dispatch FCM pushes without ever breaking caller transactions."""
    persisted_notifications: List[StaffNotification] = []
    notifications_to_push: List[StaffNotification] = []
    tokens_by_employee: Dict[str, List[str]] = {}

    clean_category = str(category or "SYSTEM").strip()[:32]
    clean_event_type = str(event_type or "GENERIC_ALERT").strip()[:64]
    clean_title = str(title or "").strip()[:200]
    clean_body = str(body or "").strip()
    clean_screen = str(target_screen or "Notifications").strip()[:64] or "Notifications"
    clean_target_id = str(target_id).strip()[:64] if target_id is not None and str(target_id).strip() else None
    clean_channel_id = str(channel_id or "propira_assignments").strip() or "propira_assignments"
    clean_dedup_key = str(dedup_key).strip()[:160] if dedup_key and str(dedup_key).strip() else None

    stored_payload: Dict[str, Any] = dict(payload) if payload else {}
    stored_payload.setdefault("channelId", clean_channel_id)

    was_in_transaction = False
    try:
        was_in_transaction = bool(db.in_transaction())
    except Exception:
        was_in_transaction = False

    now = datetime.now(timezone.utc)

    # Phase 1: Resolve recipients, apply permanent/windowed dedup, and persist rows inside a savepoint
    try:
        async with db.begin_nested():
            recipients = await _resolve_recipient_employee_ids(
                db,
                employee_ids=employee_ids,
                employee_pks=employee_pks,
                role_codes=role_codes,
                exclude_employee_id=exclude_employee_id,
                allow_self=allow_self,
            )
            if not recipients:
                return []

            for emp_id in recipients:
                if clean_dedup_key:
                    is_windowed = (
                        dedup_window_seconds is not None and int(dedup_window_seconds) > 0
                    )
                    dedup_stmt = select(StaffNotification).where(
                        StaffNotification.employee_id == emp_id,
                        StaffNotification.dedup_key == clean_dedup_key,
                    )
                    if is_windowed and dedup_unread_only:
                        dedup_stmt = dedup_stmt.where(StaffNotification.is_read == False)

                    existing = await db.scalar(
                        dedup_stmt.order_by(
                            StaffNotification.created_at.desc(),
                            StaffNotification.id.desc(),
                        ).limit(1)
                    )
                    if existing is not None:
                        if not is_windowed:
                            # Permanent deduplication: skip forever
                            continue

                        cutoff = now - timedelta(seconds=int(dedup_window_seconds))
                        existing_ts = _as_utc(existing.created_at)
                        if existing_ts is not None and existing_ts >= cutoff:
                            # Windowed deduplication: coalesce unread row body without re-pushing
                            if not existing.is_read:
                                existing.title = clean_title
                                existing.body = clean_body
                                existing.payload_json = dict(stored_payload)
                                existing.created_at = now
                                persisted_notifications.append(existing)
                            continue

                notif = StaffNotification(
                    employee_id=emp_id,
                    category=clean_category,
                    event_type=clean_event_type,
                    title=clean_title,
                    body=clean_body,
                    target_screen=clean_screen,
                    target_id=clean_target_id,
                    payload_json=dict(stored_payload),
                    dedup_key=clean_dedup_key,
                    is_read=False,
                    push_sent=False,
                    created_at=now,
                )
                db.add(notif)
                persisted_notifications.append(notif)
                notifications_to_push.append(notif)

            await db.flush()

            if notifications_to_push:
                push_emp_ids = [n.employee_id for n in notifications_to_push]
                token_rows = (
                    await db.execute(
                        select(StaffDeviceToken.employee_id, StaffDeviceToken.fcm_token).where(
                            StaffDeviceToken.employee_id.in_(push_emp_ids),
                            StaffDeviceToken.is_active == True,
                        )
                    )
                ).all()
                for row_emp_id, row_token in token_rows:
                    if row_token:
                        tokens_by_employee.setdefault(str(row_emp_id), []).append(str(row_token))
    except Exception as exc:
        logger.warning("Failed to persist staff notifications (%s/%s): %s", clean_category, clean_event_type, exc)
        return []

    # Phase 2: Dispatch FCM HTTP v1 pushes per recipient (isolated from Phase 1 persistence)
    sent_notifications: List[StaffNotification] = []
    dead_tokens: set[str] = set()
    recipient_semaphore = asyncio.Semaphore(8)

    async def _push_recipient(notif: StaffNotification) -> Tuple[StaffNotification, bool, List[str]]:
        emp_tokens = tokens_by_employee.get(notif.employee_id) or []
        if not emp_tokens:
            return notif, False, []

        fcm_data = _build_fcm_data(
            notif=notif,
            category=clean_category,
            event_type=clean_event_type,
            target_screen=clean_screen,
            target_id=clean_target_id,
            channel_id=clean_channel_id,
            payload=payload,
        )
        async with recipient_semaphore:
            try:
                res = await fcm_gateway.send_to_tokens(
                    emp_tokens,
                    title=clean_title,
                    body=clean_body,
                    data=fcm_data,
                    channel_id=clean_channel_id,
                )
                if isinstance(res, dict):
                    did_send = int(res.get("sent", 0) or 0) > 0
                    unreg = [str(tok) for tok in (res.get("unregistered_tokens") or []) if tok]
                    return notif, did_send, unreg
            except Exception as exc:
                logger.warning(
                    "FCM push dispatch failed for employee %s (%s): %s",
                    notif.employee_id,
                    clean_event_type,
                    exc,
                )
        return notif, False, []

    if notifications_to_push:
        push_results = await asyncio.gather(*(_push_recipient(n) for n in notifications_to_push))
        for notif, did_send, unreg_list in push_results:
            if did_send:
                sent_notifications.append(notif)
            for dead_tok in unreg_list:
                dead_tokens.add(dead_tok)

    # Phase 3: Persist push_sent flags and deactivate unregistered tokens inside a savepoint
    if sent_notifications or dead_tokens:
        try:
            async with db.begin_nested():
                for notif in sent_notifications:
                    notif.push_sent = True

                if dead_tokens:
                    stale_rows = (
                        await db.scalars(
                            select(StaffDeviceToken).where(
                                StaffDeviceToken.fcm_token.in_(list(dead_tokens)),
                                StaffDeviceToken.is_active == True,
                            )
                        )
                    ).all()
                    prune_ts = datetime.now(timezone.utc)
                    for stale_tok in stale_rows:
                        stale_tok.is_active = False
                        stale_tok.updated_at = prune_ts

                await db.flush()
        except Exception as exc:
            logger.warning("Failed to update push_sent / deactivate stale tokens: %s", exc)

    if not was_in_transaction:
        try:
            if db.in_transaction():
                await db.commit()
        except Exception as exc:
            logger.warning("Failed to commit standalone staff notification transaction: %s", exc)

    return persisted_notifications
