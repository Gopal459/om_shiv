from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.documents import AIDocument, AIDocumentChunk
from app.services.ai.ocr_service import extract_text_with_hindi_ocr
from app.services.ai.vector_store import (
    chunk_text,
    embed_texts,
    search_document_chunks,
)

logger = logging.getLogger(__name__)

_TABLES_READY = False


async def _ensure_document_tables(db: AsyncSession) -> None:
    global _TABLES_READY
    if _TABLES_READY:
        return
    conn = await db.connection()
    await conn.run_sync(
        lambda sync_conn: AIDocument.__table__.create(sync_conn, checkfirst=True)
    )
    await conn.run_sync(
        lambda sync_conn: AIDocumentChunk.__table__.create(sync_conn, checkfirst=True)
    )
    _TABLES_READY = True


router = APIRouter()

ALLOWED_EXTENSIONS = {"pdf", "txt", "md", "csv", "json", "png", "jpg", "jpeg", "webp"}


class DocumentSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=500)
    top_k: int = Field(default=5, ge=1, le=20)


def _serialize_doc(doc: AIDocument) -> Dict[str, Any]:
    return {
        "id": doc.id,
        "title": doc.title,
        "filename": doc.filename,
        "file_type": doc.file_type,
        "file_size": doc.file_size,
        "category": doc.category,
        "chunk_count": doc.chunk_count,
        "vector_store": doc.vector_store,
        "status": doc.status,
        "ocr_used": bool(getattr(doc, "ocr_used", False)),
        "created_at": doc.created_at.isoformat() if doc.created_at else None,
    }


async def _ingest_single_document(
    file: UploadFile,
    title: Optional[str],
    category: str,
    db: AsyncSession,
) -> AIDocument:
    filename = (file.filename or "document.txt").strip()
    ext = (filename.rsplit(".", 1)[-1] if "." in filename else "txt").lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported file type '.{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Uploaded file '{filename}' is empty.",
        )

    try:
        text, ocr_used = await extract_text_with_hindi_ocr(raw_bytes, filename)
    except Exception as exc:
        logger.warning("Text extraction failed for %s: %s", filename, exc)
        raise HTTPException(
            status_code=422,
            detail=f"Could not read '{filename}': {exc}",
        )

    chunks = chunk_text(text)
    if not chunks:
        raise HTTPException(
            status_code=422,
            detail=f"Could not extract readable text from '{filename}'.",
        )

    vectors, store_name = await embed_texts(chunks)

    clean_title = (title or "").strip() or filename
    doc = AIDocument(
        title=clean_title[:255],
        filename=filename[:255],
        file_type=ext,
        file_size=len(raw_bytes),
        category=(category or "General").strip()[:64],
        chunk_count=len(chunks),
        vector_store=store_name,
        status="INDEXED",
        rule_status="ACTIVE",
        ocr_used=ocr_used,
        raw_extracted_text=text[:50000],
    )
    db.add(doc)
    await db.flush()

    for idx, (chunk_str, vec) in enumerate(zip(chunks, vectors)):
        db.add(
            AIDocumentChunk(
                document_id=doc.id,
                chunk_index=idx,
                content=chunk_str,
                embedding=vec,
            )
        )

    await db.commit()
    await db.refresh(doc)
    return doc


@router.get("", status_code=status.HTTP_200_OK)
async def list_documents(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    await _ensure_document_tables(db)
    stmt = select(AIDocument).order_by(desc(AIDocument.id))
    docs: List[AIDocument] = list((await db.execute(stmt)).scalars().all())
    return {"items": [_serialize_doc(d) for d in docs], "total": len(docs)}


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    title: Optional[str] = Form(default=None),
    category: str = Form(default="General"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    await _ensure_document_tables(db)
    doc = await _ingest_single_document(file=file, title=title, category=category, db=db)
    return {"success": True, "document": _serialize_doc(doc)}


@router.post("/upload-batch", status_code=status.HTTP_201_CREATED)
async def upload_documents_batch(
    files: List[UploadFile] = File(...),
    title: Optional[str] = Form(default=None),
    category: str = Form(default="General"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    await _ensure_document_tables(db)
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please attach at least one file to upload.",
        )

    uploaded: List[Dict[str, Any]] = []
    failed: List[Dict[str, str]] = []
    title_prefix = (title or "").strip()

    for f in files:
        fname = (f.filename or "document").strip()
        base_name = fname.rsplit(".", 1)[0] if "." in fname else fname
        doc_title = (
            f"{title_prefix} — {base_name}"
            if title_prefix and len(files) > 1
            else (title_prefix or fname)
        )
        try:
            doc = await _ingest_single_document(
                file=f,
                title=doc_title,
                category=category,
                db=db,
            )
            uploaded.append(_serialize_doc(doc))
        except HTTPException as exc:
            await db.rollback()
            failed.append({"filename": fname, "error": str(exc.detail)})
        except Exception as exc:
            await db.rollback()
            logger.exception("Batch upload failed for %s", fname)
            failed.append({"filename": fname, "error": str(exc)})

    if not uploaded and failed:
        raise HTTPException(
            status_code=422,
            detail="; ".join(f"{item['filename']}: {item['error']}" for item in failed),
        )

    return {
        "success": True,
        "uploaded": uploaded,
        "failed": failed,
        "total_uploaded": len(uploaded),
        "total_failed": len(failed),
    }


@router.post("/search", status_code=status.HTTP_200_OK)
async def search_documents(
    payload: DocumentSearchRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    await _ensure_document_tables(db)
    matches = await search_document_chunks(db, payload.query, top_k=payload.top_k)
    return {"query": payload.query, "matches": matches, "total": len(matches)}


@router.delete("/{doc_id}", status_code=status.HTTP_200_OK)
async def delete_document(doc_id: int, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    doc = (await db.execute(select(AIDocument).where(AIDocument.id == doc_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    await db.delete(doc)
    await db.commit()
    return {"deleted": True, "id": doc_id}
