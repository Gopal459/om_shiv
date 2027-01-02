import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_

from app.models.properties import Property, TblProperty
from app.models.property_verification import (
    PropertyVerificationAssignment,
    PropertyVerificationCall,
    PropertyDocument,
)
from app.services.notifications.staff_notification_service import (
    notify_staff,
    resolve_tbl_property_id,
)

logger = logging.getLogger(__name__)


async def get_property_by_id_or_code(property_id_or_code: str, db: AsyncSession) -> Property:
    """Finds a property by string OP-YYYY-NNNNN or integer PK."""
    stmt = select(Property).where(
        or_(
            Property.property_id == property_id_or_code,
            Property.id == (int(property_id_or_code) if property_id_or_code.isdigit() else -1),
        )
    )
    res = await db.execute(stmt)
    prop = res.scalar_one_or_none()
    if not prop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Property {property_id_or_code} not found.",
        )
    return prop


async def assign_verifier(
    property_id_or_code: str,
    verifier_emp_id: str,
    assigned_by: str,
    db: AsyncSession,
) -> PropertyVerificationAssignment:
    prop = await get_property_by_id_or_code(property_id_or_code, db)
    assignment = PropertyVerificationAssignment(
        property_id=prop.id,
        assigned_to=verifier_emp_id,
        assigned_by=assigned_by,
        status="ASSIGNED",
    )
    db.add(assignment)
    await db.commit()
    await db.refresh(assignment)

    try:
        resolved_tbl_id = await resolve_tbl_property_id(db, prop)
        await notify_staff(
            db,
            category="PROPERTY",
            event_type="PROPERTY_VERIFICATION_ASSIGNED",
            title=f"Verification Assigned ({prop.property_id})",
            body=(
                f"You have been assigned to verify {prop.title or prop.property_id} "
                f"in {prop.locality or prop.city or 'Alwar'}."
            ),
            target_screen="PropertyVerification",
            target_id=str(resolved_tbl_id) if resolved_tbl_id is not None else str(prop.property_id),
            payload={"propertyId": resolved_tbl_id} if resolved_tbl_id is not None else None,
            channel_id="propira_assignments",
            employee_ids=[verifier_emp_id],
        )
        if db.in_transaction():
            await db.commit()
    except Exception as exc:
        logger.warning("Verification assignment notification failed for %s: %s", prop.property_id, exc)

    return assignment


async def log_verification_call(
    property_id_or_code: str,
    caller_emp_id: str,
    call_outcome: str,
    notes: Optional[str],
    confirmed_price: Optional[float],
    scheduled_visit_date: Optional[datetime],
    db: AsyncSession,
) -> PropertyVerificationCall:
    prop = await get_property_by_id_or_code(property_id_or_code, db)
    call = PropertyVerificationCall(
        property_id=prop.id,
        caller_emp_id=caller_emp_id,
        call_outcome=call_outcome,
        notes=notes,
        confirmed_price=confirmed_price,
        scheduled_visit_date=scheduled_visit_date,
    )
    db.add(call)
    await db.commit()
    await db.refresh(call)
    return call


async def upload_document(
    property_id_or_code: str,
    doc_type: str,
    file_url: str,
    uploaded_by: str,
    db: AsyncSession,
) -> PropertyDocument:
    prop = await get_property_by_id_or_code(property_id_or_code, db)
    doc = PropertyDocument(
        property_id=prop.id,
        doc_type=doc_type,
        file_url=file_url,
        uploaded_by=uploaded_by,
        is_verified=True,
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)
    return doc


async def verify_and_approve(
    property_id_or_code: str,
    area_confirmed: bool,
    photos_genuine_confirmed: bool,
    ownership_confirmed: bool,
    approver_emp_id: str,
    db: AsyncSession,
) -> Property:
    if not (area_confirmed and photos_genuine_confirmed and ownership_confirmed):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot approve listing: all verification checklist items must be confirmed.",
        )

    prop = await get_property_by_id_or_code(property_id_or_code, db)
    now = datetime.now(timezone.utc)

    prop.verified_status = 1  # 1=Verified
    prop.is_live = True

    # 90 days validity for Sale, 30 days for Rent
    validity_days = 30 if prop.listing_type == 1 else 90
    prop.expires_at = now + timedelta(days=validity_days)

    await db.commit()
    await db.refresh(prop)

    try:
        tbl_prop_id = await resolve_tbl_property_id(db, prop)
        if tbl_prop_id is not None:
            tbl_prop = await db.get(TblProperty, tbl_prop_id)
            assigned_pk = int(tbl_prop.assigned_user_id or 0) if tbl_prop else 0
            if assigned_pk > 0:
                await notify_staff(
                    db,
                    category="PROPERTY",
                    event_type="PROPERTY_STATUS_CHANGED",
                    title=f"Property Approved & Live ({prop.property_id})",
                    body=(
                        f"{prop.title or prop.property_id} in "
                        f"{prop.locality or prop.city or 'Alwar'} has been verified and approved."
                    ),
                    target_screen="PropertyForm",
                    target_id=str(tbl_prop_id),
                    payload={"propertyId": int(tbl_prop_id), "mode": "edit"},
                    channel_id="propira_alerts",
                    employee_pks=[assigned_pk],
                    exclude_employee_id=approver_emp_id,
                    dedup_key=f"prop_status:{tbl_prop_id}:APPROVED",
                    dedup_window_seconds=60,
                )
        if db.in_transaction():
            await db.commit()
    except Exception as exc:
        logger.warning("Verify-and-approve notification failed for %s: %s", prop.property_id, exc)

    return prop
