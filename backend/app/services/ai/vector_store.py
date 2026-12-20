from __future__ import annotations

import hashlib
import io
import logging
import math
import re
from typing import Any, Dict, List, Sequence, Tuple

from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.documents import AIDocument, AIDocumentChunk
from app.services.ai.llm_client import _get_http_client

logger = logging.getLogger(__name__)


def extract_text_from_upload(filename: str, raw_bytes: bytes) -> str:
    """Extract plain text from PDF, TXT, MD, CSV, or JSON uploads."""
    ext = (filename.rsplit(".", 1)[-1] if "." in filename else "txt").lower()
    if ext == "pdf":
        reader = PdfReader(io.BytesIO(raw_bytes))
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n\n".join(p.strip() for p in pages if p and p.strip())
    return raw_bytes.decode("utf-8", errors="ignore").strip()


def chunk_text(text: str, chunk_size: int = 800, overlap: int = 120) -> List[str]:
    """Split text into overlapping chunks for vector indexing."""
    cleaned = re.sub(r"\s+", " ", (text or "")).strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: List[str] = []
    start = 0
    while start < len(cleaned):
        end = min(len(cleaned), start + chunk_size)
        chunks.append(cleaned[start:end].strip())
        if end >= len(cleaned):
            break
        start = max(start + 1, end - overlap)
    return chunks


def _deterministic_embedding(text: str, dims: int = 128) -> List[float]:
    """Fallback normalized hash embedding for offline/test environments."""
    vec = [0.0] * dims
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    if not tokens:
        return vec
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % dims
        sign = 1.0 if (digest[2] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


async def embed_texts(texts: List[str]) -> Tuple[List[List[float]], str]:
    """Generate OpenAI text-embedding-3-small vectors, with deterministic fallback."""
    if not texts:
        return [], "none"

    api_key = (settings.OPENAI_API_KEY or "").strip()
    base_url = (settings.OPENAI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
    if api_key:
        try:
            client = _get_http_client(15.0)
            res = await client.post(
                f"{base_url}/embeddings",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "text-embedding-3-small",
                    "input": texts,
                },
                timeout=15.0,
            )
            if res.status_code == 200:
                data = res.json().get("data", [])
                ordered = sorted(data, key=lambda x: x.get("index", 0))
                if len(ordered) == len(texts):
                    store_name = (
                        "pgvector"
                        if not settings.DATABASE_URL.startswith("sqlite")
                        else "pgvector-compat (sqlite)"
                    )
                    return [item["embedding"] for item in ordered], store_name
            else:
                logger.warning("OpenAI embeddings error (%s): %s", res.status_code, res.text[:200])
        except Exception as exc:
            logger.warning("OpenAI embeddings fallback triggered: %s", exc)

    store_name = "pgvector" if not settings.DATABASE_URL.startswith("sqlite") else "pgvector-compat (sqlite)"
    return [_deterministic_embedding(t) for t in texts], store_name


def _cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


async def search_document_chunks(
    db: AsyncSession, query: str, top_k: int = 5
) -> List[Dict[str, Any]]:
    """Hybrid semantic + keyword search strictly across ACTIVE (चालू) indexed vector chunks."""
    q_vecs, _ = await embed_texts([query])
    if not q_vecs:
        return []
    q_vec = q_vecs[0]

    stmt = (
        select(
            AIDocumentChunk,
            AIDocument.title,
            AIDocument.category,
            AIDocument.filename,
            AIDocument.department,
            AIDocument.subject,
            AIDocument.issue_date,
            AIDocument.effective_date,
            AIDocument.source_url,
            AIDocument.rule_status,
        )
        .join(AIDocument, AIDocument.id == AIDocumentChunk.document_id)
        .where(AIDocument.rule_status == "ACTIVE")
    )
    rows = (await db.execute(stmt)).all()

    query_tokens = [
        tok
        for tok in re.findall(r"[a-z0-9\u0900-\u097F\-]+", (query or "").lower())
        if len(tok) >= 2
    ]

    scored: List[Tuple[float, Dict[str, Any]]] = []
    for (
        chunk,
        title,
        category,
        filename,
        department,
        subject,
        issue_date,
        effective_date,
        source_url,
        rule_status,
    ) in rows:
        t_low = (title or "").strip().lower()
        f_low = (filename or "").strip().lower()
        if (
            t_low in ("test", "test doc", "sample", "dummy")
            or t_low.startswith("test ")
            or t_low.startswith("test_")
            or f_low in ("test.txt", "test.pdf", "test.md")
        ):
            continue

        vec_score = _cosine_similarity(q_vec, chunk.embedding or [])
        haystack = f"{title or ''} {department or ''} {subject or ''} {chunk.content or ''}".lower()
        kw_hits = sum(1 for tok in query_tokens if tok in haystack)
        kw_ratio = (kw_hits / len(query_tokens)) if query_tokens else 0.0
        combined_score = (0.65 * vec_score) + (0.35 * kw_ratio)

        # Require minimal relevance so unrelated queries don't hallucinate
        if combined_score < 0.08 and kw_hits == 0:
            continue

        scored.append(
            (
                combined_score,
                {
                    "chunk_id": chunk.id,
                    "document_id": chunk.document_id,
                    "document_title": title,
                    "filename": filename,
                    "category": category,
                    "department": department or category,
                    "subject": subject or title,
                    "issue_date": issue_date.isoformat() if issue_date else None,
                    "effective_date": effective_date.isoformat() if effective_date else None,
                    "source_url": source_url,
                    "rule_status": rule_status or "ACTIVE",
                    "chunk_index": chunk.chunk_index,
                    "score": round(combined_score, 4),
                    "content": chunk.content,
                },
            )
        )
    scored.sort(key=lambda item: item[0], reverse=True)
    return [item[1] for item in scored[:top_k]]
