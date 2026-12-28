"""Live In-Call CRM Tools for Sarvam Voice Agent.

Provides fast, read-safe verified property lookup and lead lookup directly
against the backend database so Priya (the voice agent) only speaks verified
Propira inventory during live phone calls.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional

from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.leads import Lead
from app.models.properties import Property, TblProperty

logger = logging.getLogger(__name__)

_BUDGET_LAKH_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:lakh|lac|lacs|lakhs)\b", re.IGNORECASE)
_BUDGET_CRORE_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:crore|cr|crores)\b", re.IGNORECASE)
_BHK_RE = re.compile(r"\b(\d)\s*bhk\b", re.IGNORECASE)

# Patterns matching internal CRM/listing codes that must NEVER be spoken aloud to customers
_PROPERTY_CODE_TOKEN_RE = re.compile(
    r"\b(?:OP-\d{4}-\d+|OB-\d{4}-\d+|PROP[-_]?\d+|PR[-_]?\d+|P-\d{2,}|ID[-_]?\d+)\b",
    re.IGNORECASE,
)
_BARE_CODE_RE = re.compile(
    r"^\s*(?:(?:OP|OB|PROP|PR|P|ID)[-_]?\d[\w-]*|\d{1,10})\s*$",
    re.IGNORECASE,
)
_UTM_TAG_RE = re.compile(r"\[[^\]]*utm_[^\]]*\]", re.IGNORECASE)

_VOICE_SUBCAT_LABELS: Dict[int, str] = {
    1: "Flat",
    2: "House / Villa",
    3: "Plot",
    4: "Builder Floor",
    5: "Commercial Office",
    6: "Shop",
    7: "Commercial Plot",
    8: "Agricultural Land",
    9: "Farmhouse",
    10: "Warehouse",
    11: "Industrial Plot",
    12: "Cold Storage",
    13: "Factory",
}

_VOICE_AREA_UNIT_LABELS: Dict[int, str] = {
    0: "Sq.Ft.",
    1: "Sq.Ft.",
    2: "Gaj",
    3: "Gaj",
    4: "Sq.Meter",
    5: "Acre",
    6: "Bigha",
}


def is_raw_property_code(value: Optional[str]) -> bool:
    """Return True if value looks like an internal listing/property code or raw numeric ID."""
    text = (value or "").strip()
    if not text:
        return False
    return bool(_BARE_CODE_RE.match(text))


def strip_raw_property_codes(value: Optional[str]) -> str:
    """Remove UTM tags and internal property codes from free-form text."""
    text = _UTM_TAG_RE.sub("", value or "")
    text = _PROPERTY_CODE_TOKEN_RE.sub("", text)
    text = re.sub(r"\b(?:interested\s+in|inquiry\s+for|property\s+id|property\s+code|ref(?:erence)?)\s*[:#-]?\s*$", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s{2,}", " ", text).strip(" ,.-:;")
    if is_raw_property_code(text):
        return ""
    return text


def _extract_property_code_candidate(value: Optional[str]) -> Optional[str]:
    text = (value or "").strip()
    if not text:
        return None
    if is_raw_property_code(text):
        return text
    match = _PROPERTY_CODE_TOKEN_RE.search(text)
    return match.group(0) if match else None


def _trim_num(val: float, decimals: int = 2) -> str:
    formatted = f"{val:.{decimals}f}".rstrip("0").rstrip(".")
    return formatted or "0"


def format_spoken_indian_price(price: Optional[float], *, is_rent: bool = False) -> str:
    """Format INR amount naturally for Hindi/Hinglish voice speech (e.g. '85 Lakh', '1.25 Crore', '15 Hazaar')."""
    if not price or price <= 0:
        return ""
    if price >= 10_000_000:
        amount = f"{_trim_num(price / 10_000_000, 2)} Crore"
    elif price >= 100_000:
        amount = f"{_trim_num(price / 100_000, 2)} Lakh"
    elif price >= 1_000:
        amount = f"{_trim_num(price / 1_000, 1)} Hazaar"
    else:
        amount = f"{int(round(price))} rupaye"
    return f"rent {amount}" if is_rent else f"price {amount}"


def format_tbl_property_for_voice(prop: TblProperty) -> Dict[str, str]:
    """Build a natural spoken description (location, type/BHK/size, price) with ZERO internal property IDs."""
    is_pg = int(getattr(prop, "property_type", 0) or 0) == 3
    is_rent = int(getattr(prop, "property_type", 0) or 0) == 1
    subcat_id = int(getattr(prop, "looking_subcat_type", 0) or 0)
    subcat_label = "PG" if is_pg else _VOICE_SUBCAT_LABELS.get(subcat_id, "Property")
    is_plot_or_land = subcat_id in (3, 7, 8, 11)

    bhk = int(getattr(prop, "noof_bhk", 0) or 0)
    bhk_str = f"{bhk} BHK" if (not is_plot_or_land and not is_pg and bhk > 0) else ""

    area_raw = str(getattr(prop, "area", "") or "").replace(",", "").strip()
    size_str = ""
    try:
        area_val = float(area_raw) if area_raw else 0.0
    except ValueError:
        area_val = 0.0
    if area_val > 0:
        unit_id = int(getattr(prop, "area_unit", 1) or 1)
        unit_label = _VOICE_AREA_UNIT_LABELS.get(unit_id, "Sq.Ft.")
        size_str = f"{_trim_num(area_val, 1)} {unit_label}"

    raw_project = (getattr(prop, "project_name", None) or "").strip()
    project_name = "" if is_raw_property_code(raw_project) else strip_raw_property_codes(raw_project)

    # Compose concise property descriptor (e.g. "3 BHK House / Villa", "150 Gaj Plot", "Green Valley 3 BHK Villa")
    if project_name and any(
        kw in project_name.lower()
        for kw in ("villa", "flat", "plot", "house", "shop", "office", "farmhouse", "land", "warehouse", "factory", "pg", "floor", "bhk")
    ):
        type_desc = project_name
        if is_plot_or_land and size_str and size_str.split()[0] not in type_desc:
            type_desc = f"{size_str} {type_desc}"
    else:
        parts = []
        if project_name:
            parts.append(project_name)
        if bhk_str:
            parts.append(bhk_str)
        elif size_str:
            parts.append(size_str)
        parts.append(subcat_label)
        type_desc = " ".join(parts).strip()

    raw_loc = (
        (getattr(prop, "sublocality_address", None) or "").strip()
        or (getattr(prop, "location", None) or "").strip()
        or (getattr(prop, "nearby_area", None) or "").strip()
    )
    clean_loc = strip_raw_property_codes(raw_loc)
    if clean_loc:
        location_str = clean_loc if "alwar" in clean_loc.lower() else f"{clean_loc}, Alwar"
    else:
        location_str = "Alwar"

    try:
        price_num = float(getattr(prop, "expected_price", 0) or 0)
    except (TypeError, ValueError):
        price_num = 0.0
    price_str = format_spoken_indian_price(price_num, is_rent=is_rent)

    summary = f"{location_str} mein {type_desc}"
    if size_str and not is_plot_or_land and size_str not in summary and not bhk_str:
        summary += f", size {size_str}"
    if price_str:
        summary += f", {price_str}"

    return {
        "summary": summary.strip(),
        "property_type": type_desc,
        "location": location_str,
        "price": price_str,
        "size": size_str,
    }


def format_modern_property_for_voice(prop: Property) -> Dict[str, str]:
    """Build a natural spoken description from modern `properties` table with ZERO internal IDs."""
    is_pg = int(getattr(prop, "listing_type", 0) or 0) == 3
    is_rent = int(getattr(prop, "listing_type", 0) or 0) == 1
    subcat_id = int(getattr(prop, "sub_category_code", 0) or 0)
    subcat_label = "PG" if is_pg else _VOICE_SUBCAT_LABELS.get(subcat_id, "Property")

    raw_title = strip_raw_property_codes(getattr(prop, "title", None) or "")
    bhk = 0
    if getattr(prop, "flat_details", None) and getattr(prop.flat_details, "bhk", 0):
        bhk = int(prop.flat_details.bhk)
    elif getattr(prop, "house_details", None) and getattr(prop.house_details, "bhk", 0):
        bhk = int(prop.house_details.bhk)

    if raw_title:
        type_desc = raw_title
    elif bhk > 0:
        type_desc = f"{bhk} BHK {subcat_label}"
    else:
        type_desc = subcat_label

    locality = strip_raw_property_codes(getattr(prop, "locality", None) or "")
    city = strip_raw_property_codes(getattr(prop, "city", None) or "Alwar") or "Alwar"
    if locality:
        location_str = locality if city.lower() in locality.lower() else f"{locality}, {city}"
    else:
        location_str = city

    try:
        price_num = float(getattr(prop, "expected_price", 0) or 0)
    except (TypeError, ValueError):
        price_num = 0.0
    price_str = format_spoken_indian_price(price_num, is_rent=is_rent)

    summary = f"{location_str} mein {type_desc}"
    if price_str:
        summary += f", {price_str}"

    return {
        "summary": summary.strip(),
        "property_type": type_desc,
        "location": location_str,
        "price": price_str,
        "size": "",
    }


async def _lookup_property_for_voice(
    db: AsyncSession,
    *,
    property_id: Optional[int] = None,
    property_code: Optional[str] = None,
) -> Optional[Dict[str, str]]:
    """Resolve property details by numeric ID or property code from TblProperty (or modern Property)."""
    clean_code = (property_code or "").strip()
    numeric_id = int(property_id) if property_id and int(property_id) > 0 else None
    if numeric_id is None and clean_code.isdigit():
        numeric_id = int(clean_code)

    try:
        # 1. Legacy/primary tbl_property lookup
        conditions = []
        if numeric_id is not None:
            conditions.append(TblProperty.property_id == numeric_id)
        if clean_code:
            conditions.append(func.upper(TblProperty.propertyid_no) == clean_code.upper())
        if conditions:
            stmt = (
                select(TblProperty)
                .where(TblProperty.deleted_at.is_(None), or_(*conditions))
                .order_by(desc(TblProperty.property_id))
                .limit(1)
            )
            tbl_prop = (await db.execute(stmt)).scalar_one_or_none()
            if tbl_prop is not None:
                return format_tbl_property_for_voice(tbl_prop)

        # 2. Fallback: modern properties table
        mod_conditions = []
        if clean_code:
            mod_conditions.append(func.upper(Property.property_id) == clean_code.upper())
        if numeric_id is not None:
            mod_conditions.append(Property.id == numeric_id)
        if mod_conditions:
            stmt_m = (
                select(Property)
                .where(Property.deleted_at.is_(None), or_(*mod_conditions))
                .order_by(desc(Property.id))
                .limit(1)
            )
            mod_prop = (await db.execute(stmt_m)).scalar_one_or_none()
            if mod_prop is not None:
                return format_modern_property_for_voice(mod_prop)
    except Exception as exc:
        logger.debug("Voice property detail lookup skipped/fallback: %s", exc)
    return None


async def resolve_spoken_property_details(
    db: Optional[AsyncSession],
    *,
    property_interest: Optional[str] = None,
    property_id: Optional[int] = None,
    property_code: Optional[str] = None,
    lead: Optional[Lead] = None,
    callback_id: Optional[int] = None,
    inquiry_id: Optional[int] = None,
) -> Dict[str, str]:
    """Resolve human-friendly spoken property details (type, location, price) for outbound voice calls.

    Guarantees that internal listing codes like `OP-2026-00123` or bare numeric IDs are
    replaced with real property details (e.g. 'Lajpat Nagar, Alwar mein 3 BHK House / Villa, price 85 Lakh')
    or cleanly omitted if no listing record exists.
    """
    cand_id = int(property_id) if property_id and int(property_id) > 0 else None
    cand_code = (property_code or "").strip() or None

    if not cand_code and property_interest:
        cand_code = _extract_property_code_candidate(property_interest)

    if not cand_code and lead is not None and getattr(lead, "related_listing_id", None):
        cand_code = str(lead.related_listing_id).strip()

    # Backfill property reference from TblCallback or WebsiteInquiry if needed
    inquiry_details: Dict[str, Any] = {}
    if db is not None and not (cand_id or cand_code):
        try:
            if callback_id is not None:
                from app.models.callbacks import TblCallback

                cb = (
                    await db.execute(
                        select(TblCallback).where(TblCallback.callback_id == callback_id).limit(1)
                    )
                ).scalar_one_or_none()
                if cb is not None:
                    if getattr(cb, "property_id", None):
                        cand_id = int(cb.property_id)
                    if getattr(cb, "property_code", None):
                        cand_code = str(cb.property_code).strip()
            if not (cand_id or cand_code) and inquiry_id is not None:
                from app.models.inquiries import WebsiteInquiry

                inq = (
                    await db.execute(
                        select(WebsiteInquiry).where(WebsiteInquiry.id == inquiry_id).limit(1)
                    )
                ).scalar_one_or_none()
                if inq is not None:
                    if getattr(inq, "related_property_code", None):
                        cand_code = str(inq.related_property_code).strip()
                    if isinstance(getattr(inq, "details", None), dict):
                        inquiry_details = inq.details
                        if not cand_code and inquiry_details.get("property_code"):
                            cand_code = str(inquiry_details["property_code"]).strip()
                        if not cand_id and inquiry_details.get("property_id"):
                            try:
                                cand_id = int(inquiry_details["property_id"])
                            except (TypeError, ValueError):
                                pass
        except Exception as exc:
            logger.debug("Voice callback/inquiry property backfill skipped: %s", exc)

    if db is not None and (cand_id or cand_code):
        resolved = await _lookup_property_for_voice(db, property_id=cand_id, property_code=cand_code)
        if resolved and resolved.get("summary"):
            return resolved

    # Fallback 1: structured inquiry details (e.g. owner listing / contact inquiry)
    if inquiry_details:
        parts = []
        loc = strip_raw_property_codes(str(inquiry_details.get("locality") or ""))
        cat = strip_raw_property_codes(str(inquiry_details.get("property_title") or inquiry_details.get("property_category") or ""))
        exp_price = strip_raw_property_codes(str(inquiry_details.get("expected_price") or ""))
        if loc:
            parts.append(f"{loc}, Alwar mein" if "alwar" not in loc.lower() else f"{loc} mein")
        if cat:
            parts.append(cat)
        summary = " ".join(parts).strip()
        if exp_price:
            summary = f"{summary}, price {exp_price}" if summary else f"price {exp_price}"
        if summary:
            return {
                "summary": summary,
                "property_type": cat,
                "location": loc,
                "price": exp_price,
                "size": "",
            }

    # Fallback 2: already human-readable property_interest (stripped of any raw codes / UTM tags)
    cleaned_interest = strip_raw_property_codes(property_interest)
    if cleaned_interest and len(cleaned_interest) >= 3:
        return {
            "summary": cleaned_interest,
            "property_type": "",
            "location": "",
            "price": "",
            "size": "",
        }

    # Fallback 3: lead preferred locality
    if lead is not None:
        loc = strip_raw_property_codes(getattr(lead, "preferred_locality", None) or "")
        city = strip_raw_property_codes(getattr(lead, "preferred_city", None) or "Alwar") or "Alwar"
        if loc:
            full_loc = loc if city.lower() in loc.lower() else f"{loc}, {city}"
            return {
                "summary": f"{full_loc} mein property",
                "property_type": "",
                "location": full_loc,
                "price": "",
                "size": "",
            }

    return {}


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
