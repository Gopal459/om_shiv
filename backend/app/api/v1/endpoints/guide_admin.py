"""Admin REST API for Propira Guide AI Agent (Sources, Crawler, HITL Approvals, Morning Digest, Escalations)."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.documents import AIDocument, AIDocumentChunk
from app.models.guide_agent import GuideCrawlRun, GuideSource, GuideUnansweredQuery
from app.services.ai.agents.propira_guide_crawler import (
    PropiraGuideCrawlerAgent,
    generate_morning_digest,
)
from app.services.ai.guide_source_seed import seed_guide_sources
from app.services.ai.vector_store import chunk_text, embed_texts

router = APIRouter(prefix="/v1/admin/guide", tags=["propira-guide-admin"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class SourceUpdateRequest(BaseModel):
    is_active: Optional[bool] = None
    url: Optional[str] = None
    frequency: Optional[str] = None
    health_status: Optional[str] = None
    keywords_filter: Optional[List[str]] = None
    description_for_user: Optional[str] = None


class CrawlRunRequest(BaseModel):
    source_codes: Optional[List[str]] = None
    force: bool = True
    mode_override: Optional[str] = None


class ApproveDocumentRequest(BaseModel):
    title: Optional[str] = None
    department: Optional[str] = None
    subject: Optional[str] = None
    issue_date: Optional[date] = None
    effective_date: Optional[date] = None
    source_url: Optional[str] = None
    supersedes_document_id: Optional[int] = None
    edited_text: Optional[str] = None


class ResolveUnansweredRequest(BaseModel):
    status: str = Field(..., pattern="^(OPEN|ANSWERED|DISMISSED)$")
    team_notes: Optional[str] = None
    resolved_document_id: Optional[int] = None


# ---------------------------------------------------------------------------
# Serializers
# ---------------------------------------------------------------------------

def _serialize_source(s: GuideSource) -> Dict[str, Any]:
    return {
        "id": s.id,
        "code": s.code,
        "category_no": s.category_no,
        "category_name": s.category_name,
        "name": s.name,
        "department": s.department,
        "url": s.url,
        "mode": s.mode,
        "frequency": s.frequency,
        "parser_type": s.parser_type,
        "keywords_filter": s.keywords_filter or [],
        "description_for_user": s.description_for_user,
        "is_priority_phase1": bool(s.is_priority_phase1),
        "is_active": bool(s.is_active),
        "health_status": s.health_status,
        "last_checked_at": s.last_checked_at.isoformat() if s.last_checked_at else None,
        "last_success_at": s.last_success_at.isoformat() if s.last_success_at else None,
        "last_error": s.last_error,
    }


def _serialize_guide_doc(d: AIDocument, include_text: bool = False) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "id": d.id,
        "title": d.title,
        "filename": d.filename,
        "file_type": d.file_type,
        "file_size": d.file_size,
        "category": d.category,
        "department": d.department,
        "subject": d.subject,
        "issue_date": d.issue_date.isoformat() if d.issue_date else None,
        "effective_date": d.effective_date.isoformat() if d.effective_date else None,
        "source_url": d.source_url,
        "source_id": d.source_id,
        "rule_status": d.rule_status,
        "superseded_by_id": d.superseded_by_id,
        "ocr_used": bool(d.ocr_used),
        "language": d.language,
        "chunk_count": d.chunk_count,
        "status": d.status,
        "raw_file_path": d.raw_file_path,
        "approved_at": d.approved_at.isoformat() if d.approved_at else None,
        "created_at": d.created_at.isoformat() if d.created_at else None,
    }
    if include_text:
        data["raw_extracted_text"] = (d.raw_extracted_text or "")[:12000]
    return data


# ---------------------------------------------------------------------------
# 1. Sources Registry Endpoints
# ---------------------------------------------------------------------------

@router.get("/sources", status_code=status.HTTP_200_OK)
async def list_guide_sources(
    mode: Optional[str] = Query(default=None),
    category_no: Optional[int] = Query(default=None),
    health_status: Optional[str] = Query(default=None),
    only_active: Optional[bool] = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    # Ensure all 58 sources are seeded idempotently
    total_existing = (await db.execute(select(func.count(GuideSource.id)))).scalar_one() or 0
    if total_existing == 0:
        await seed_guide_sources(db)
        await db.commit()

    stmt = select(GuideSource)
    if mode:
        stmt = stmt.where(GuideSource.mode == mode.upper())
    if category_no is not None:
        stmt = stmt.where(GuideSource.category_no == category_no)
    if health_status:
        stmt = stmt.where(GuideSource.health_status == health_status.upper())
    if only_active is not None:
        stmt = stmt.where(GuideSource.is_active.is_(only_active))

    sources = list(
        (await db.execute(stmt.order_by(GuideSource.category_no, GuideSource.id))).scalars().all()
    )
    return {
        "total": len(sources),
        "items": [_serialize_source(s) for s in sources],
    }


@router.patch("/sources/{source_id}", status_code=status.HTTP_200_OK)
async def update_guide_source(
    source_id: int,
    payload: SourceUpdateRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    src = (await db.execute(select(GuideSource).where(GuideSource.id == source_id))).scalar_one_or_none()
    if not src:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Guide source not found.")

    if payload.is_active is not None:
        src.is_active = payload.is_active
    if payload.url is not None and payload.url.strip():
        src.url = payload.url.strip()
    if payload.frequency is not None:
        src.frequency = payload.frequency.upper()
    if payload.health_status is not None:
        src.health_status = payload.health_status.upper()
        if src.health_status == "OK":
            src.last_error = None
    if payload.keywords_filter is not None:
        src.keywords_filter = payload.keywords_filter
    if payload.description_for_user is not None:
        src.description_for_user = payload.description_for_user

    src.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(src)
    return _serialize_source(src)


# ---------------------------------------------------------------------------
# 2. Manual Crawl Trigger & Run History
# ---------------------------------------------------------------------------

@router.post("/crawl/run", status_code=status.HTTP_200_OK)
async def trigger_guide_crawl(
    payload: CrawlRunRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    agent = PropiraGuideCrawlerAgent(db=db, crawl_delay_seconds=1.5, max_items_per_source=5)
    result = await agent.run_monitor_cycle(
        source_codes=payload.source_codes,
        force=payload.force,
        run_type="MANUAL",
        mode_override=payload.mode_override,
    )
    await db.commit()
    return result


@router.get("/crawl/runs", status_code=status.HTTP_200_OK)
async def list_crawl_runs(
    limit: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    runs = list(
        (await db.execute(select(GuideCrawlRun).order_by(desc(GuideCrawlRun.id)).limit(limit))).scalars().all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "run_type": r.run_type,
                "mode": r.mode,
                "sources_checked": r.sources_checked,
                "new_items_found": r.new_items_found,
                "skipped_duplicates": r.skipped_duplicates,
                "errors_count": r.errors_count,
                "morning_digest_text": r.morning_digest_text,
                "details": r.details_json,
                "started_at": r.started_at.isoformat() if r.started_at else None,
                "finished_at": r.finished_at.isoformat() if r.finished_at else None,
            }
            for r in runs
        ]
    }


# ---------------------------------------------------------------------------
# 3. HITL Approvals Queue (Deepak ji's Team) & Rule Versioning
# ---------------------------------------------------------------------------

@router.get("/approvals", status_code=status.HTTP_200_OK)
async def list_guide_approvals(
    rule_status: Optional[str] = Query(default="PENDING_APPROVAL"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    stmt = select(AIDocument).order_by(desc(AIDocument.id))
    if rule_status and rule_status.upper() != "ALL":
        stmt = stmt.where(AIDocument.rule_status == rule_status.upper())

    docs = list((await db.execute(stmt)).scalars().all())

    # Summary counts across statuses
    counts_rows = (
        await db.execute(
            select(AIDocument.rule_status, func.count(AIDocument.id)).group_by(AIDocument.rule_status)
        )
    ).all()
    counts = {str(st): int(cnt) for st, cnt in counts_rows}

    return {
        "counts": {
            "PENDING_APPROVAL": counts.get("PENDING_APPROVAL", 0),
            "ACTIVE": counts.get("ACTIVE", 0),
            "SUPERSEDED": counts.get("SUPERSEDED", 0),
            "REJECTED": counts.get("REJECTED", 0),
        },
        "items": [_serialize_guide_doc(d, include_text=True) for d in docs],
    }


@router.post("/approvals/{doc_id}/approve", status_code=status.HTTP_200_OK)
async def approve_guide_document(
    doc_id: int,
    payload: ApproveDocumentRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Approve a staged document -> chunk & embed -> mark ACTIVE (and optionally supersede an older rule)."""
    doc = (await db.execute(select(AIDocument).where(AIDocument.id == doc_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    if payload.title is not None and payload.title.strip():
        doc.title = payload.title.strip()[:255]
    if payload.department is not None:
        doc.department = payload.department.strip()[:128] or doc.department
    if payload.subject is not None:
        doc.subject = payload.subject.strip()[:500] or doc.subject
    if payload.issue_date is not None:
        doc.issue_date = payload.issue_date
    if payload.effective_date is not None:
        doc.effective_date = payload.effective_date
    if payload.source_url is not None:
        doc.source_url = payload.source_url.strip() or doc.source_url

    text_to_index = (payload.edited_text if payload.edited_text is not None else doc.raw_extracted_text) or ""
    if not text_to_index.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Document has no extracted text to index. Please paste or edit text before approving.",
        )

    doc.raw_extracted_text = text_to_index

    # Clear existing chunks if re-approving
    old_chunks = list(
        (await db.execute(select(AIDocumentChunk).where(AIDocumentChunk.document_id == doc.id))).scalars().all()
    )
    for c in old_chunks:
        await db.delete(c)
    await db.flush()

    # Prefix metadata header into chunks so semantic + keyword search picks up department/dates/subject
    meta_header = (
        f"Department: {doc.department or doc.category} | "
        f"Subject: {doc.subject or doc.title} | "
        f"Issue Date: {doc.issue_date.isoformat() if doc.issue_date else 'N/A'}\n"
    )
    chunks = chunk_text(f"{meta_header}{text_to_index}")
    vectors, store_name = await embed_texts(chunks)

    for idx, (chunk_str, vec) in enumerate(zip(chunks, vectors)):
        db.add(
            AIDocumentChunk(
                document_id=doc.id,
                chunk_index=idx,
                content=chunk_str,
                embedding=vec,
            )
        )

    doc.chunk_count = len(chunks)
    doc.vector_store = store_name
    doc.status = "INDEXED"
    doc.rule_status = "ACTIVE"
    doc.approved_at = datetime.now(timezone.utc)

    # Rule #2: Never delete old rule — mark it SUPERSEDED (पुराना)
    superseded_doc_id: Optional[int] = None
    if payload.supersedes_document_id and payload.supersedes_document_id != doc.id:
        old_doc = (
            await db.execute(select(AIDocument).where(AIDocument.id == payload.supersedes_document_id))
        ).scalar_one_or_none()
        if old_doc:
            old_doc.rule_status = "SUPERSEDED"
            old_doc.superseded_by_id = doc.id
            superseded_doc_id = old_doc.id

    await db.commit()
    await db.refresh(doc)
    return {
        "approved": True,
        "document": _serialize_guide_doc(doc),
        "superseded_document_id": superseded_doc_id,
    }


@router.post("/approvals/{doc_id}/reject", status_code=status.HTTP_200_OK)
async def reject_guide_document(
    doc_id: int,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    doc = (await db.execute(select(AIDocument).where(AIDocument.id == doc_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    doc.rule_status = "REJECTED"
    doc.status = "REJECTED"
    await db.commit()
    return {"rejected": True, "document_id": doc.id}


@router.post("/documents/{doc_id}/supersede", status_code=status.HTTP_200_OK)
async def mark_document_superseded(
    doc_id: int,
    superseded_by_id: Optional[int] = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Mark an existing rule as SUPERSEDED (पुराना) without deleting it."""
    doc = (await db.execute(select(AIDocument).where(AIDocument.id == doc_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    doc.rule_status = "SUPERSEDED"
    if superseded_by_id:
        doc.superseded_by_id = superseded_by_id
    await db.commit()
    return {"superseded": True, "document_id": doc.id, "rule_status": doc.rule_status}


# ---------------------------------------------------------------------------
# 4. Daily Morning Summary (Rule #8)
# ---------------------------------------------------------------------------

@router.get("/digest/latest", status_code=status.HTTP_200_OK)
async def get_latest_morning_digest(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    latest = (
        await db.execute(
            select(GuideCrawlRun)
            .where(GuideCrawlRun.run_type == "DIGEST")
            .order_by(desc(GuideCrawlRun.id))
            .limit(1)
        )
    ).scalar_one_or_none()
    if not latest:
        digest = await generate_morning_digest(db)
        await db.commit()
        return digest

    return {
        "digest_id": latest.id,
        "generated_at": latest.started_at.isoformat() if latest.started_at else None,
        "morning_digest_text": latest.morning_digest_text,
        **(latest.details_json or {}),
    }


@router.post("/digest/generate", status_code=status.HTTP_200_OK)
async def create_morning_digest_now(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    digest = await generate_morning_digest(db)
    await db.commit()
    return digest


# ---------------------------------------------------------------------------
# 5. Unanswered / Escalated User Queries Queue (Rule #5)
# ---------------------------------------------------------------------------

@router.get("/unanswered", status_code=status.HTTP_200_OK)
async def list_unanswered_queries(
    status_filter: Optional[str] = Query(default="OPEN", alias="status"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    stmt = select(GuideUnansweredQuery).order_by(desc(GuideUnansweredQuery.id))
    if status_filter and status_filter.upper() != "ALL":
        stmt = stmt.where(GuideUnansweredQuery.status == status_filter.upper())
    rows = list((await db.execute(stmt.limit(100))).scalars().all())
    return {
        "total": len(rows),
        "items": [
            {
                "id": q.id,
                "query_text": q.query_text,
                "detected_language": q.detected_language,
                "reason": q.reason,
                "user_name": q.user_name,
                "user_phone": q.user_phone,
                "status": q.status,
                "team_notes": q.team_notes,
                "resolved_document_id": q.resolved_document_id,
                "created_at": q.created_at.isoformat() if q.created_at else None,
                "resolved_at": q.resolved_at.isoformat() if q.resolved_at else None,
            }
            for q in rows
        ],
    }


@router.patch("/unanswered/{query_id}", status_code=status.HTTP_200_OK)
async def resolve_unanswered_query(
    query_id: int,
    payload: ResolveUnansweredRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    q = (
        await db.execute(select(GuideUnansweredQuery).where(GuideUnansweredQuery.id == query_id))
    ).scalar_one_or_none()
    if not q:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Query not found.")
    q.status = payload.status
    if payload.team_notes is not None:
        q.team_notes = payload.team_notes
    if payload.resolved_document_id is not None:
        q.resolved_document_id = payload.resolved_document_id
    if payload.status in ("ANSWERED", "DISMISSED"):
        q.resolved_at = datetime.now(timezone.utc)
    await db.commit()
    return {"updated": True, "id": q.id, "status": q.status}
