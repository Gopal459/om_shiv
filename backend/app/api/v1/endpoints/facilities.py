"""API endpoints for Admin 'Facilities for Property' CRUD & Public Website fetch."""

import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import asc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.facilities import TblPropertyFacility
from app.services.media_service import optimize_and_store_property_image

public_router = APIRouter(tags=["facilities-public"])
router = APIRouter(tags=["facilities"])


class FacilityUpsertRequest(BaseModel):
    label: str = Field(..., min_length=2, max_length=120)
    image_url: Optional[str] = None
    icon_key: str = Field("sparkles", max_length=64)
    is_active: int = Field(1, ge=0, le=1)
    sort_order: int = 0


class FacilityStatusPatch(BaseModel):
    is_active: int = Field(..., ge=0, le=1)


def _slugify(val: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", val.lower().strip()).strip("-")
    return s or f"facility-{uuid.uuid4().hex[:6]}"


def _serialize(f: TblPropertyFacility) -> Dict[str, Any]:
    return {
        "id": f.id,
        "slug": f.slug,
        "label": f.label,
        "image_url": f.image_url or "",
        "imageUrl": f.image_url or "",
        "icon_key": f.icon_key,
        "is_active": f.is_active,
        "sort_order": f.sort_order,
    }


@public_router.get("/public/facilities", status_code=status.HTTP_200_OK)
async def list_public_facilities(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    from app.models.settings import SystemSetting

    stmt = (
        select(TblPropertyFacility)
        .where(TblPropertyFacility.is_active == 1)
        .order_by(asc(TblPropertyFacility.sort_order), asc(TblPropertyFacility.id))
    )
    rows: List[TblPropertyFacility] = list((await db.execute(stmt)).scalars().all())

    phone_visibility = "FREE"
    try:
        srow = (
            await db.execute(select(SystemSetting).where(SystemSetting.key == "number_policy"))
        ).scalar_one_or_none()
        if srow and isinstance(srow.value, dict):
            raw_v = str(srow.value.get("facilities_phone_visibility") or "FREE").strip().upper()
            if raw_v in ("FREE", "PAID", "HIDDEN"):
                phone_visibility = raw_v
    except Exception:
        pass

    return {
        "total": len(rows),
        "phone_visibility": phone_visibility,
        "items": [_serialize(r) for r in rows],
    }


@router.get("/admin/facilities", status_code=status.HTTP_200_OK)
async def list_admin_facilities(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    stmt = select(TblPropertyFacility).order_by(asc(TblPropertyFacility.sort_order), asc(TblPropertyFacility.id))
    rows: List[TblPropertyFacility] = list((await db.execute(stmt)).scalars().all())
    return {"total": len(rows), "items": [_serialize(r) for r in rows]}


@router.post("/admin/facilities", status_code=status.HTTP_201_CREATED)
async def create_facility(
    payload: FacilityUpsertRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    base_slug = _slugify(payload.label)
    slug = base_slug
    if (
        await db.execute(select(TblPropertyFacility).where(TblPropertyFacility.slug == slug))
    ).scalar_one_or_none():
        slug = f"{base_slug}-{uuid.uuid4().hex[:4]}"

    row = TblPropertyFacility(
        slug=slug,
        label=payload.label.strip(),
        image_url=payload.image_url.strip() if payload.image_url else None,
        icon_key=payload.icon_key.strip() or "sparkles",
        is_active=payload.is_active,
        sort_order=payload.sort_order,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _serialize(row)


@router.put("/admin/facilities/{facility_id}", status_code=status.HTTP_200_OK)
async def update_facility(
    facility_id: int, payload: FacilityUpsertRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    row = (
        await db.execute(select(TblPropertyFacility).where(TblPropertyFacility.id == facility_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Facility not found.")

    row.label = payload.label.strip()
    row.image_url = payload.image_url.strip() if payload.image_url else None
    row.icon_key = payload.icon_key.strip() or "sparkles"
    row.is_active = payload.is_active
    row.sort_order = payload.sort_order
    row.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(row)
    return _serialize(row)


@router.patch("/admin/facilities/{facility_id}/status", status_code=status.HTTP_200_OK)
async def toggle_facility_status(
    facility_id: int, payload: FacilityStatusPatch, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    row = (
        await db.execute(select(TblPropertyFacility).where(TblPropertyFacility.id == facility_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Facility not found.")
    row.is_active = payload.is_active
    row.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return {"id": row.id, "is_active": row.is_active}


@router.delete("/admin/facilities/{facility_id}", status_code=status.HTTP_200_OK)
async def delete_facility(facility_id: int, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    row = (
        await db.execute(select(TblPropertyFacility).where(TblPropertyFacility.id == facility_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Facility not found.")
    await db.delete(row)
    await db.commit()
    return {"deleted": True, "id": facility_id}


@router.post("/admin/facilities/upload-image", status_code=status.HTTP_200_OK)
async def upload_facility_image(file: UploadFile = File(...)) -> Dict[str, Any]:
    """Uploads and optimizes facility icon/image to WebP/R2."""
    return await optimize_and_store_property_image(file)
