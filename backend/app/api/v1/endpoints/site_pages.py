"""API endpoints for Admin 'Information -> Website Pages' CMS & Public Website fetch."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import asc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import get_current_employee
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.site_pages import TblWebsiteFaq, TblWebsitePage

router = APIRouter(tags=["website-pages"])
security = HTTPBearer(auto_error=False)


class WebsitePageUpsertRequest(BaseModel):
    badge: str = Field("Information", min_length=1, max_length=120)
    title: str = Field(..., min_length=1, max_length=200)
    highlight: Optional[str] = Field(None, max_length=120)
    subtitle: Optional[str] = None
    meta_line: Optional[str] = Field(None, max_length=255)
    content_html: str = Field(..., min_length=1)
    is_active: int = Field(1, ge=0, le=1)


def _get_actor(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)) -> str:
    if credentials and credentials.credentials:
        try:
            payload = decode_access_token(credentials.credentials)
            sub = payload.get("sub")
            if sub:
                return str(sub)
        except Exception:
            pass
    return "ADMIN"


def _serialize(p: TblWebsitePage) -> Dict[str, Any]:
    return {
        "id": p.id,
        "slug": p.slug,
        "badge": p.badge,
        "title": p.title,
        "highlight": p.highlight or "",
        "subtitle": p.subtitle or "",
        "meta_line": p.meta_line or "",
        "content_html": p.content_html,
        "is_active": p.is_active,
        "updated_by": p.updated_by or "",
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


@router.get("/public/pages", status_code=status.HTTP_200_OK)
async def list_public_pages(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    stmt = (
        select(TblWebsitePage)
        .where(TblWebsitePage.is_active == 1)
        .order_by(asc(TblWebsitePage.id))
    )
    rows: List[TblWebsitePage] = list((await db.execute(stmt)).scalars().all())
    return {"total": len(rows), "items": [_serialize(r) for r in rows]}


@router.get("/public/pages/{slug}", status_code=status.HTTP_200_OK)
async def get_public_page(slug: str, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    stmt = select(TblWebsitePage).where(
        TblWebsitePage.slug == slug.strip().lower(),
        TblWebsitePage.is_active == 1,
    )
    row = (await db.execute(stmt)).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page not found")
    return _serialize(row)


@router.get("/admin/pages", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def list_admin_pages(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    stmt = select(TblWebsitePage).order_by(asc(TblWebsitePage.id))
    rows: List[TblWebsitePage] = list((await db.execute(stmt)).scalars().all())
    return {"total": len(rows), "items": [_serialize(r) for r in rows]}


@router.put("/admin/pages/{slug}", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def upsert_admin_page(
    slug: str,
    payload: WebsitePageUpsertRequest,
    db: AsyncSession = Depends(get_db),
    actor: str = Depends(_get_actor),
) -> Dict[str, Any]:
    clean_slug = slug.strip().lower()
    stmt = select(TblWebsitePage).where(TblWebsitePage.slug == clean_slug)
    row = (await db.execute(stmt)).scalar_one_or_none()

    if row is None:
        row = TblWebsitePage(
            slug=clean_slug,
            badge=payload.badge.strip(),
            title=payload.title.strip(),
            highlight=(payload.highlight or "").strip() or None,
            subtitle=(payload.subtitle or "").strip() or None,
            meta_line=(payload.meta_line or "").strip() or None,
            content_html=payload.content_html,
            is_active=payload.is_active,
            updated_by=actor,
            updated_at=datetime.now(timezone.utc),
        )
        db.add(row)
    else:
        row.badge = payload.badge.strip()
        row.title = payload.title.strip()
        row.highlight = (payload.highlight or "").strip() or None
        row.subtitle = (payload.subtitle or "").strip() or None
        row.meta_line = (payload.meta_line or "").strip() or None
        row.content_html = payload.content_html
        row.is_active = payload.is_active
        row.updated_by = actor
        row.updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(row)
    return _serialize(row)


class WebsiteFaqCreateRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=400)
    answer: str = Field(..., min_length=3)
    category: str = Field("General", min_length=1, max_length=80)
    sort_order: int = Field(0, ge=0, le=9999)
    is_active: int = Field(1, ge=0, le=1)


class WebsiteFaqPatchRequest(BaseModel):
    question: Optional[str] = Field(None, min_length=3, max_length=400)
    answer: Optional[str] = Field(None, min_length=3)
    category: Optional[str] = Field(None, min_length=1, max_length=80)
    sort_order: Optional[int] = Field(None, ge=0, le=9999)
    is_active: Optional[int] = Field(None, ge=0, le=1)


def _serialize_faq(f: TblWebsiteFaq) -> Dict[str, Any]:
    return {
        "id": f.id,
        "question": f.question,
        "answer": f.answer,
        "category": f.category,
        "sort_order": f.sort_order,
        "is_active": f.is_active,
        "updated_at": f.updated_at.isoformat() if f.updated_at else None,
    }


@router.get("/admin/faqs", status_code=status.HTTP_200_OK)
async def list_admin_faqs(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    rows = list(
        (
            await db.execute(
                select(TblWebsiteFaq).order_by(asc(TblWebsiteFaq.sort_order), asc(TblWebsiteFaq.id))
            )
        )
        .scalars()
        .all()
    )
    return {"total": len(rows), "items": [_serialize_faq(r) for r in rows]}


@router.post("/admin/faqs", status_code=status.HTTP_201_CREATED)
async def create_admin_faq(
    payload: WebsiteFaqCreateRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    row = TblWebsiteFaq(
        question=payload.question.strip(),
        answer=payload.answer.strip(),
        category=payload.category.strip() or "General",
        sort_order=payload.sort_order,
        is_active=payload.is_active,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _serialize_faq(row)


@router.patch("/admin/faqs/{faq_id}", status_code=status.HTTP_200_OK)
async def update_admin_faq(
    faq_id: int,
    payload: WebsiteFaqPatchRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    row = (await db.execute(select(TblWebsiteFaq).where(TblWebsiteFaq.id == faq_id))).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="FAQ not found")
    if payload.question is not None:
        row.question = payload.question.strip()
    if payload.answer is not None:
        row.answer = payload.answer.strip()
    if payload.category is not None:
        row.category = payload.category.strip() or "General"
    if payload.sort_order is not None:
        row.sort_order = payload.sort_order
    if payload.is_active is not None:
        row.is_active = payload.is_active
    row.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(row)
    return _serialize_faq(row)


@router.delete("/admin/faqs/{faq_id}", status_code=status.HTTP_200_OK)
async def delete_admin_faq(
    faq_id: int,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    row = (await db.execute(select(TblWebsiteFaq).where(TblWebsiteFaq.id == faq_id))).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="FAQ not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True, "id": faq_id}
