"""API endpoints for Admin Advertising Banners CRUD & Public Website fetch."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import asc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models.ad_banners import TblAdBanner
from app.services.media_service import optimize_and_store_property_image

public_router = APIRouter(tags=["ad-banners-public"])
router = APIRouter(tags=["ad-banners"])


class AdBannerUpsertRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=180)
    image_url: str = Field(..., min_length=1, max_length=500)
    redirect_url: Optional[str] = Field(None, max_length=500)
    open_in_new_tab: int = Field(1, ge=0, le=1)
    is_active: int = Field(1, ge=0, le=1)
    sort_order: int = 0


class AdBannerStatusPatch(BaseModel):
    is_active: int = Field(..., ge=0, le=1)


def _serialize(b: TblAdBanner) -> Dict[str, Any]:
    return {
        "id": b.id,
        "title": b.title,
        "image_url": b.image_url or "",
        "imageUrl": b.image_url or "",
        "redirect_url": b.redirect_url or "",
        "open_in_new_tab": b.open_in_new_tab,
        "is_active": b.is_active,
        "sort_order": b.sort_order,
        "created_at": b.created_at.isoformat() if b.created_at else None,
        "updated_at": b.updated_at.isoformat() if b.updated_at else None,
    }


@public_router.get("/public/ad-banners", status_code=status.HTTP_200_OK)
async def list_public_ad_banners(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    stmt = (
        select(TblAdBanner)
        .where(TblAdBanner.is_active == 1)
        .order_by(asc(TblAdBanner.sort_order), asc(TblAdBanner.id))
    )
    rows: List[TblAdBanner] = list((await db.execute(stmt)).scalars().all())
    return {"total": len(rows), "items": [_serialize(r) for r in rows]}


@router.get("/admin/ad-banners", status_code=status.HTTP_200_OK)
async def list_admin_ad_banners(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    stmt = select(TblAdBanner).order_by(asc(TblAdBanner.sort_order), asc(TblAdBanner.id))
    rows: List[TblAdBanner] = list((await db.execute(stmt)).scalars().all())
    return {"total": len(rows), "items": [_serialize(r) for r in rows]}


@router.post("/admin/ad-banners", status_code=status.HTTP_201_CREATED)
async def create_ad_banner(
    payload: AdBannerUpsertRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    row = TblAdBanner(
        title=payload.title.strip(),
        image_url=payload.image_url.strip(),
        redirect_url=payload.redirect_url.strip() if payload.redirect_url and payload.redirect_url.strip() else None,
        open_in_new_tab=payload.open_in_new_tab,
        is_active=payload.is_active,
        sort_order=payload.sort_order,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _serialize(row)


@router.put("/admin/ad-banners/{banner_id}", status_code=status.HTTP_200_OK)
async def update_ad_banner(
    banner_id: int, payload: AdBannerUpsertRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    row = (
        await db.execute(select(TblAdBanner).where(TblAdBanner.id == banner_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Ad banner not found.")

    row.title = payload.title.strip()
    row.image_url = payload.image_url.strip()
    row.redirect_url = payload.redirect_url.strip() if payload.redirect_url and payload.redirect_url.strip() else None
    row.open_in_new_tab = payload.open_in_new_tab
    row.is_active = payload.is_active
    row.sort_order = payload.sort_order
    row.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(row)
    return _serialize(row)


@router.patch("/admin/ad-banners/{banner_id}/status", status_code=status.HTTP_200_OK)
async def toggle_ad_banner_status(
    banner_id: int, payload: AdBannerStatusPatch, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    row = (
        await db.execute(select(TblAdBanner).where(TblAdBanner.id == banner_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Ad banner not found.")
    row.is_active = payload.is_active
    row.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return {"id": row.id, "is_active": row.is_active}


@router.delete("/admin/ad-banners/{banner_id}", status_code=status.HTTP_200_OK)
async def delete_ad_banner(banner_id: int, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    row = (
        await db.execute(select(TblAdBanner).where(TblAdBanner.id == banner_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Ad banner not found.")
    await db.delete(row)
    await db.commit()
    return {"deleted": True, "id": banner_id}


@router.post("/admin/ad-banners/upload-image", status_code=status.HTTP_200_OK)
async def upload_ad_banner_image(file: UploadFile = File(...)) -> Dict[str, Any]:
    """Uploads and optimizes advertising banner image to WebP/R2."""
    return await optimize_and_store_property_image(file)
