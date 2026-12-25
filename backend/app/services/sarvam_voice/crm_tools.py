"""Live In-Call CRM Tools for Sarvam Voice Agent.

Provides fast, read-safe verified property lookup and lead lookup directly
against the backend database so Priya (the voice agent) only speaks verified
Propira inventory during live phone calls.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional

from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.leads import Lead
from app.models.properties import TblProperty

logger = logging.getLogger(__name__)

_BUDGET_LAKH_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:lakh|lac|lacs|lakhs)\b", re.IGNORECASE)
_BUDGET_CRORE_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:crore|cr|crores)\b", re.IGNORECASE)
_BHK_RE = re.compile(r"\b(\d)\s*bhk\b", re.IGNORECASE)


def _extract_max_budget_rupees(text: str) -> Optional[float]:
    cr_matches = _BUDGET_CRORE_RE.findall(text or "")
    if cr_matches:
        return max(float(v) for v in cr_matches) * 10_000_000
    lakh_matches = _BUDGET_LAKH_RE.findall(text or "")
    if lakh_matches:
        return max(float(v) for v in lakh_matches) * 100_000
    return None


def _format_indian_price(price: Optional[float]) -> str:
    if not price or price <= 0:
        return "price on request"
    if price >= 10_000_000:
        return f"{price / 10_000_000:.2f} Crore"
    if price >= 100_000:
        return f"{price / 100_000:.0f} Lakh"
    return f"{int(price)} rupees"


async def search_verified_properties_for_voice(
    db: AsyncSession,
    query_text: str,
    limit: int = 2,
) -> List[Dict[str, Any]]:
    """Query live verified properties (verified_status = 1, is_active = 1) matching spoken query."""
    try:
        stmt = (
            select(TblProperty)
            .where(
                TblProperty.verified_status == 1,
                TblProperty.is_active == 1,
                TblProperty.deleted_at.is_(None),
            )
            .order_by(desc(TblProperty.created_at))
        )

        max_budget = _extract_max_budget_rupees(query_text)
        if max_budget:
            stmt = stmt.where(
                or_(TblProperty.price.is_(None), TblProperty.price <= max_budget * 1.1)
            )

        bhk_match = _BHK_RE.search(query_text or "")
        if bhk_match:
            bhk_val = int(bhk_match.group(1))
            if hasattr(TblProperty, "bedrooms"):
                stmt = stmt.where(
                    or_(TblProperty.bedrooms.is_(None), TblProperty.bedrooms == bhk_val)
                )

        rows = (await db.execute(stmt.limit(limit))).scalars().all()
        results: List[Dict[str, Any]] = []
        for prop in rows:
            title = getattr(prop, "title", None) or getattr(prop, "property_title", None) or "Verified Property"
            locality = getattr(prop, "locality", None) or getattr(prop, "city", None) or "Alwar"
            price_val = getattr(prop, "price", None)
            results.append(
                {
                    "id": str(getattr(prop, "id", "")),
                    "title": str(title),
                    "locality": str(locality),
                    "price_display": _format_indian_price(float(price_val) if price_val else None),
                }
            )
        return results
    except Exception as exc:
        logger.debug("Voice property lookup skipped/fallback: %s", exc)
        try:
            await db.rollback()
        except Exception:
            pass
        return []


async def format_properties_for_voice_context(db: AsyncSession, query_text: str) -> str:
    """Return a concise spoken-friendly CRM context string for matched verified properties."""
    props = await search_verified_properties_for_voice(db, query_text, limit=2)
    if not props:
        return ""
    spoken_items = [
        f"{p['title']} in {p['locality']} ({p['price_display']})" for p in props
    ]
    return "MATCHED_PROPERTIES: " + " aur ".join(spoken_items)


async def find_lead_by_mobile(db: AsyncSession, mobile: str) -> Optional[Lead]:
    """Look up an existing CRM lead by last 10 digits of mobile number (for inbound calls)."""
    digits = re.sub(r"\D", "", mobile or "")
    last10 = digits[-10:] if len(digits) >= 10 else digits
    if not last10:
        return None
    stmt = (
        select(Lead)
        .where(Lead.deleted_at.is_(None), Lead.mobile.ilike(f"%{last10}"))
        .order_by(desc(Lead.created_at))
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()
