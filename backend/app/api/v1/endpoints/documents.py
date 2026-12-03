from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.documents import AIDocument, AIDocumentChunk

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
from app.services.ai.vector_store import (
    chunk_text,
    embed_texts,
    extract_text_from_upload,
    search_document_chunks,
)

router = APIRouter()

ALLOWED_EXTENSIONS = {"pdf", "txt", "md", "csv", "json"}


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
        "created_at": doc.created_at.isoformat() if doc.created_at else None,
    }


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
    filename = (file.filename or "document.txt").strip()
    ext = (filename.rsplit(".", 1)[-1] if "." in filename else "txt").lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Unsupported file type '.{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    text = extract_text_from_upload(filename, raw_bytes)
    chunks = chunk_text(text)
    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Could not extract readable text from the uploaded document.",
        )

    vectors, store_name = await embed_texts(chunks)

    doc = AIDocument(
        title=(title or filename).strip()[:255],
        filename=filename[:255],
        file_type=ext,
        file_size=len(raw_bytes),
        category=(category or "General").strip()[:64],
        chunk_count=len(chunks),
        vector_store=store_name,
        status="INDEXED",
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
    return {"success": True, "document": _serialize_doc(doc)}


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
