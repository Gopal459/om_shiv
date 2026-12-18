"""API endpoints for Admin Testimonials CRUD & Public Website Testimonials."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import asc, desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import get_current_employee
from app.db.session import get_db
from app.models.testimonials import TblTestimonial
from app.services.media_service import optimize_and_store_property_image

router = APIRouter(tags=["testimonials"])


class TestimonialUpsertRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    role: str = Field("Home Buyer", min_length=2, max_length=120)
    location: str = Field("Alwar", min_length=2, max_length=120)
    quote: str = Field(..., min_length=5)
    rating: int = Field(5, ge=1, le=5)
    avatar_url: Optional[str] = None
    is_active: int = Field(1, ge=0, le=1)
    sort_order: int = 0


class TestimonialStatusPatch(BaseModel):
    is_active: int = Field(..., ge=0, le=1)


def _clean_brand(text: Optional[str]) -> str:
    if not text:
        return ""
    import re
    cleaned = re.sub(r"alwarmap\.com", "Propira.com", text, flags=re.IGNORECASE)
    cleaned = re.sub(r"alwarmap", "Propira", cleaned, flags=re.IGNORECASE)
    return cleaned


def _serialize(t: TblTestimonial) -> Dict[str, Any]:
    return {
        "id": t.id,
        "name": t.name,
        "role": _clean_brand(t.role),
        "location": t.location,
        "quote": _clean_brand(t.quote),
        "rating": t.rating,
        "avatar_url": t.avatar_url or "",
        "avatarUrl": t.avatar_url or "",
        "is_active": t.is_active,
        "sort_order": t.sort_order,
        "created_at": t.created_at.isoformat() if t.created_at else None,
        "updated_at": t.updated_at.isoformat() if t.updated_at else None,
    }


@router.get("/public/testimonials", status_code=status.HTTP_200_OK)
async def list_public_testimonials(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    """Returns active testimonials for the public website."""
    stmt = (
        select(TblTestimonial)
        .where(TblTestimonial.is_active == 1)
        .order_by(asc(TblTestimonial.sort_order), desc(TblTestimonial.id))
    )
    rows: List[TblTestimonial] = list((await db.execute(stmt)).scalars().all())
    return {"total": len(rows), "items": [_serialize(r) for r in rows]}


@router.get("/admin/testimonials", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def list_admin_testimonials(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    """Returns all testimonials for Admin CRM management."""
    stmt = select(TblTestimonial).order_by(asc(TblTestimonial.sort_order), desc(TblTestimonial.id))
    rows: List[TblTestimonial] = list((await db.execute(stmt)).scalars().all())
    return {"total": len(rows), "items": [_serialize(r) for r in rows]}


@router.post("/admin/testimonials", status_code=status.HTTP_201_CREATED, dependencies=[Depends(get_current_employee)])
async def create_testimonial(
    payload: TestimonialUpsertRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    row = TblTestimonial(
        name=payload.name.strip(),
        role=payload.role.strip(),
        location=payload.location.strip(),
        quote=payload.quote.strip(),
        rating=payload.rating,
        avatar_url=payload.avatar_url.strip() if payload.avatar_url else None,
        is_active=payload.is_active,
        sort_order=payload.sort_order,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _serialize(row)


@router.put("/admin/testimonials/{testimonial_id}", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def update_testimonial(
    testimonial_id: int, payload: TestimonialUpsertRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    row = (
        await db.execute(select(TblTestimonial).where(TblTestimonial.id == testimonial_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Testimonial not found.")

    row.name = payload.name.strip()
    row.role = payload.role.strip()
    row.location = payload.location.strip()
    row.quote = payload.quote.strip()
    row.rating = payload.rating
    row.avatar_url = payload.avatar_url.strip() if payload.avatar_url else None
    row.is_active = payload.is_active
    row.sort_order = payload.sort_order
    row.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(row)
    return _serialize(row)


@router.patch("/admin/testimonials/{testimonial_id}/status", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def toggle_testimonial_status(
    testimonial_id: int, payload: TestimonialStatusPatch, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    row = (
        await db.execute(select(TblTestimonial).where(TblTestimonial.id == testimonial_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Testimonial not found.")
    row.is_active = payload.is_active
    row.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return {"id": row.id, "is_active": row.is_active}


@router.delete("/admin/testimonials/{testimonial_id}", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def delete_testimonial(testimonial_id: int, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    row = (
        await db.execute(select(TblTestimonial).where(TblTestimonial.id == testimonial_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Testimonial not found.")
    await db.delete(row)
    await db.commit()
    return {"deleted": True, "id": testimonial_id}


@router.post("/admin/testimonials/upload-avatar", status_code=status.HTTP_200_OK)
async def upload_testimonial_avatar(file: UploadFile = File(...)) -> Dict[str, Any]:
    """Uploads and optimizes testimonial avatar image to WebP/R2."""
    return await optimize_and_store_property_image(file)
