from __future__ import annotations

from datetime import datetime, timedelta, timezone
import asyncio
import base64
import hashlib
import hmac
import json
import os
import secrets
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode, urlparse

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.redis_client import cache_delete_prefix, cache_get_json, cache_set_json
from app.models.callbacks import CALLBACK_STATUSES, TblCallback
from app.models.identity import WebsiteUser
from app.models.inquiries import WebsiteInquiry
from app.models.leads import Lead
from app.models.properties import TblPayingGuest, TblProperty
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.media_service import optimize_and_store_property_image

router = APIRouter()

# In-memory OTP store (TTL 5 minutes) for WhatsApp mobile verification
_OTP_STORE: Dict[str, Dict[str, Any]] = {}


class WhatsAppOtpSendRequest(BaseModel):
    mobile: str = Field(..., min_length=10, max_length=15)
    mode: str = Field(default="login", description="login or signup")
    full_name: Optional[str] = None
    user_role: Optional[str] = Field(default="BUYER", description="BUYER, OWNER, AGENT, or BUILDER")
    terms_accepted: bool = False
    marketing_consent: bool = False


class WhatsAppOtpVerifyRequest(BaseModel):
    mobile: str = Field(..., min_length=10, max_length=15)
    otp: str = Field(..., min_length=4, max_length=8)
    full_name: Optional[str] = None
    email: Optional[str] = None
    user_role: Optional[str] = Field(default="BUYER", description="BUYER, OWNER, AGENT, or BUILDER")
    terms_accepted: bool = False
    marketing_consent: bool = False


class SocialAuthRequest(BaseModel):
    provider: str = Field(..., description="google or facebook")
    full_name: Optional[str] = None
    email: Optional[str] = None


class AccountDeleteRequest(BaseModel):
    mobile: Optional[str] = None
    email: Optional[str] = None
    reason: Optional[str] = None


class PublicPropertySubmitRequest(BaseModel):
    property_type: int = Field(..., ge=1, le=3, description="1=Rent, 2=Sale, 3=PG")
    looking_type: int = Field(default=1, ge=1, le=4)
    looking_subcat_type: int = Field(default=1, ge=0, le=20)
    sub_category_label: Optional[str] = None
    is_exclusive: bool = False
    hide_owner_phone: bool = False
    is_associate_listing: bool = False
    whatsapp_opt_in: bool = False
    terms_accepted: bool = False
    owner_name: str = Field(..., min_length=2)
    owner_mobile: Optional[str] = Field(default=None, max_length=15)
    owner_email: Optional[str] = None
    project_name: Optional[str] = None
    city: str = Field(default="Alwar")
    locality: str = Field(..., min_length=2)
    state: Optional[str] = None
    pincode: Optional[str] = None
    location_lat: Optional[str] = None
    location_long: Optional[str] = None
    noof_bhk: int = 0
    baathroom: int = 0
    balcony: int = 0
    room: int = 0
    kitchen: int = 0
    total_floors: int = 0
    floor_no: Optional[str] = None
    area: str = "0"
    carpet_area: str = "0"
    area_unit: int = 1
    furnishing: Optional[str] = None
    flooring: int = 0
    facing: int = 0
    corner: int = 0
    ownership: int = 0
    transaction_type: int = 0
    possession_status: int = 1
    boundary: int = 0
    road_width: Optional[str] = None
    dimensions: Optional[str] = None
    shed: Optional[str] = None
    storage_capacity_mt: Optional[str] = None
    amenities: Optional[str] = None
    images: Optional[List[str]] = None
    expected_price: float = Field(default=0, ge=0, le=100_000_000_000)
    quick_submit: bool = False
    draft_property_id: Optional[int] = None
    description: Optional[str] = None
    source_type: int = Field(default=2, ge=1, le=3, description="1=Agent, 2=Owner, 3=Builder")
    security_deposit: Optional[str] = None
    maintenance_per_month: Optional[str] = None
    available_from: Optional[str] = None
    preferred_tenants: Optional[str] = None
    pets_allowed: Optional[str] = None
    non_veg_allowed: Optional[str] = None
    pg_sharing: Optional[str] = None
    # PG specific
    pg_name: Optional[str] = None
    pg_gender: int = 3
    pg_room_type: int = 3
    pg_food_option: int = 1


def _normalize_indian_mobile(raw: str) -> str:
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10 or digits[0] not in ("6", "7", "8", "9"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.",
        )
    return digits


def _normalize_website_user_role(raw: Optional[str]) -> str:
    val = (raw or "BUYER").strip().upper()
    return val if val in ("BUYER", "TENANT", "OWNER", "AGENT", "BUILDER") else "BUYER"

AREA_UNIT_LABELS: Dict[int, str] = {
    0: "Sq.Ft.",
    1: "Sq.Ft.",
    2: "Gaj (Sq.Yd.)",
    3: "Gaj",
    4: "Sq.Meter",
    5: "Acre",
    6: "Bigha",
}

SUBCAT_LABELS: Dict[int, str] = {
    1: "Apartment / Flat",
    2: "House / Villa",
    3: "Residential Plot",
    4: "Builder Floor",
    5: "Commercial Office / Space",
    6: "Commercial Shop / Showroom",
    7: "Commercial Plot / Land",
    8: "Agricultural Land",
    9: "Farmhouse",
    10: "Industrial Warehouse / Shed",
    11: "Industrial Plot",
    12: "Cold Storage",
    13: "Factory",
}


def _live_filters(now_utc: datetime):
    return [
        TblProperty.is_active == 1,
        TblProperty.verified_status == 1,
        TblProperty.sold_status == 0,
        TblProperty.recyclebin_status == 0,
        TblProperty.deleted_at.is_(None),
        TblProperty.area.is_not(None),
        TblProperty.area != "",
        TblProperty.area != "0",
        or_(TblProperty.expiarydate.is_(None), TblProperty.expiarydate >= now_utc),
    ]


def _sanitize_public_slug(prop: TblProperty, title: str) -> str:
    """Return a clean public URL slug that never exposes the seller/owner name."""
    import re as _slug_re

    code_slug = (prop.propertyid_no or f"prop-{prop.property_id}").strip().lower()
    raw_slug = (prop.slug or "").strip().lower()
    owner_name = (getattr(prop, "source_owner_name", None) or "").strip().lower()
    owner_slug = _slug_re.sub(r"[^a-z0-9]+", "-", owner_name).strip("-") if owner_name else ""
    owner_tokens = [tok for tok in owner_slug.split("-") if len(tok) >= 3]

    slug_leaks_owner = False
    if raw_slug and owner_slug:
        if owner_slug in raw_slug or (owner_tokens and all(tok in raw_slug.split("-") for tok in owner_tokens)):
            slug_leaks_owner = True

    if raw_slug and not slug_leaks_owner:
        return raw_slug

    base_source = (title or prop.sublocality_address or "property").strip().lower()
    clean_base = _slug_re.sub(r"[^a-z0-9]+", "-", base_source).strip("-") or "property"
    return f"{clean_base}-{code_slug}"


def _safe_float(val: Any, default: float = 0.0) -> float:
    if val is None:
        return default
    try:
        cleaned = str(val).replace(",", "").strip()
        return float(cleaned) if cleaned else default
    except (TypeError, ValueError):
        return default


def _safe_int(val: Any, default: int = 0) -> int:
    if val is None:
        return default
    try:
        return int(float(str(val).replace(",", "").strip()))
    except (TypeError, ValueError):
        return default


def _safe_iso(val: Any) -> Optional[str]:
    if val is None:
        return None
    if hasattr(val, "isoformat"):
        try:
            return val.isoformat()
        except Exception:
            return str(val)
    return str(val) or None


def _serialize_public_property(prop: TblProperty, include_description: bool = False) -> Dict[str, Any]:
    """Serialize a verified property for public website consumption without exposing PII."""
    is_pg = prop.property_type == 3
    subcat_name = "PG / Co-Living" if is_pg else SUBCAT_LABELS.get(prop.looking_subcat_type, "Property")
    is_plot_or_land = prop.looking_subcat_type in (3, 7, 8, 11)
    bhk_prefix = f"{prop.noof_bhk} BHK " if not is_plot_or_land and not is_pg and prop.noof_bhk and prop.noof_bhk > 0 else ""
    title = prop.project_name or f"{bhk_prefix}{subcat_name}".strip()
    slug = _sanitize_public_slug(prop, title)

    hide_images = bool(getattr(prop, "hide_images", 0))
    looking_type_labels = {
        1: "Residential",
        2: "Commercial",
        3: "Agricultural",
        4: "Industrial",
    }

    data: Dict[str, Any] = {
        "property_id": prop.property_id,
        "propertyid_no": prop.propertyid_no,
        "slug": slug,
        "title": title,
        "property_type": prop.property_type,
        "looking_type": prop.looking_type,
        "looking_type_label": looking_type_labels.get(prop.looking_type, "Property"),
        "looking_subcat_type": prop.looking_subcat_type,
        "subcat_label": subcat_name,
        "project_name": prop.project_name,
        "location": prop.location,
        "sublocality_address": prop.sublocality_address,
        "nearby_area": prop.nearby_area,
        "location_lat": getattr(prop, "location_lat", None),
        "location_long": getattr(prop, "location_long", None),
        "noof_bhk": 0 if (is_plot_or_land or is_pg) else prop.noof_bhk,
        "baathroom": 0 if is_plot_or_land else prop.baathroom,
        "balcony": 0 if is_plot_or_land else prop.balcony,
        "area": prop.area,
        "area_unit": _safe_int(prop.area_unit, 1),
        "area_unit_label": AREA_UNIT_LABELS.get(_safe_int(prop.area_unit, 1), "Sq.Ft."),
        "expected_price": _safe_float(prop.expected_price, 0.0),
        "price_per_sqft": None,
        "price_per_gaj": None,
        "price_per_bigha": None,
        "price_negociable": prop.price_negociable,
        "possession_status": prop.possession_status,
        "is_exclusive": prop.is_exclusive,
        "placement": getattr(prop, "placement", "NORMAL") or "NORMAL",
        "hide_owner_phone": bool(getattr(prop, "hide_owner_phone", 0)),
        "hide_images": hide_images,
        "is_associate_listing": bool(getattr(prop, "is_associate_listing", 0)),
        "verified_status": _safe_int(getattr(prop, "verified_status", 0), 0),
        "document_submit": _safe_int(getattr(prop, "document_submit", 0), 0),
        "document_approve_date": _safe_iso(getattr(prop, "document_approve_date", None)),
        "images": None if hide_images else prop.images,
        "amenities": prop.amenities,
        "rentalallow_forid": prop.rentalallow_forid,
        "created_date": _safe_iso(getattr(prop, "created_date", None)),
        "modified_date": _safe_iso(getattr(prop, "modified_date", None)),
    }
    if prop.property_type == 2 and _safe_float(prop.expected_price, 0.0) > 0:
        try:
            area_num = float(str(prop.area or "0").replace(",", "").strip())
            unit_to_sqft = {0: 1.0, 1: 1.0, 2: 9.0, 3: 9.0, 4: 10.7639, 5: 43560.0, 6: 27225.0}
            sqft = area_num * unit_to_sqft.get(int(prop.area_unit or 1), 1.0)
            if sqft > 0:
                exact_ppsqft = float(prop.expected_price) / sqft
                data["price_per_sqft"] = round(exact_ppsqft)
                if prop.looking_subcat_type == 8:
                    data["price_per_bigha"] = round(exact_ppsqft * 27225)
                    data["price_per_gaj"] = None
                else:
                    data["price_per_gaj"] = round(exact_ppsqft * 9)
        except (ValueError, TypeError):
            pass
    if prop.property_type in (1, 3):
        import re as _rent_re
        desc_txt = prop.description or ""
        def _extract_meta(label: str) -> Optional[str]:
            m = _rent_re.search(rf"{label}:\s*([^|]+)", desc_txt, _rent_re.IGNORECASE)
            return m.group(1).strip() if m else None
        data["security_deposit"] = _extract_meta(r"Security Deposit")
        data["maintenance_per_month"] = _extract_meta(r"Maintenance")
        data["available_from"] = _extract_meta(r"Available From")
        data["pets_allowed"] = _extract_meta(r"Pets Allowed")
        data["non_veg_allowed"] = _extract_meta(r"Non-Veg Allowed")
        raw_allow = str(prop.rentalallow_forid or "").strip()
        allow_map = {
            "1": "Family",
            "2": "Bachelors",
            "3": "Family / Bachelors",
            "4": "Girls / Boys",
        }
        if raw_allow in allow_map:
            data["rentalallow_forid"] = allow_map[raw_allow]
    if include_description:
        data["description"] = prop.description
        data["facing"] = prop.facing
        data["property_ownership"] = prop.property_ownership
        data["transaction_type"] = prop.transaction_type
        data["source_type"] = prop.source_type
        data["pincode"] = prop.pincode
        data["street_no"] = prop.street_no
        data["super_area"] = prop.super_area
        data["carpet_area"] = prop.carpet_area
        data["constructed_area"] = prop.constructed_area
        data["plot_front"] = getattr(prop, "plot_front", None)
        data["plot_depth"] = getattr(prop, "plot_depth", None)
        data["plot_size"] = getattr(prop, "plot_size", None)
        data["noof_floors"] = 0 if is_plot_or_land else prop.noof_floors
        data["constructed_floors"] = 0 if is_plot_or_land else prop.constructed_floors
        data["property_which_floors"] = "0" if is_plot_or_land else prop.property_which_floors
        data["construction_age"] = prop.construction_age
        data["garage_parking"] = prop.garage_parking
        data["flooring"] = prop.flooring
        data["corner"] = prop.corner
        data["boundary"] = prop.boundary
        data["clu"] = prop.clu
        data["room"] = prop.room
        data["kitchen"] = prop.kitchen
        data["office"] = prop.office
        data["toilet"] = prop.toilet
        data["shade"] = prop.shade
        data["machinery_plant"] = prop.machinery_plant
        data["priceper_unitvalue"] = _safe_float(prop.priceper_unitvalue, 0.0)
        data["extra_charge_apply"] = prop.extra_charge_apply
        data["whichpart_torent"] = prop.whichpart_torent
        data["floor_torent"] = prop.floor_torent
        data["rentalallow_forid"] = prop.rentalallow_forid
        data["width_facing_road"] = prop.width_facing_road
        data["feature_furnished"] = prop.feature_furnished
        data["furnished_type"] = prop.furnished_type
        data["featurepowerbackup"] = prop.featurepowerbackup
        data["feature_watersupply"] = prop.feature_watersupply
        data["feature_lift"] = prop.feature_lift
        data["feature_park"] = prop.feature_park
        data["feature_ownparking"] = prop.feature_ownparking
        data["feature_visitparking"] = prop.feature_visitparking
        data["feature_intercomfac"] = prop.feature_intercomfac
        data["feature_clubhosue"] = prop.feature_clubhosue
        data["feature_swimming"] = prop.feature_swimming
        data["feature_fitness"] = prop.feature_fitness
        data["feature_gatedcomm"] = prop.feature_gatedcomm
        data["feature_security"] = prop.feature_security
        data["feature_electricityconnection"] = prop.feature_electricityconnection
        data["nearby_atm"] = prop.nearby_atm
        data["nearby_shoppingmall"] = prop.nearby_shoppingmall
        data["nearby_hospital"] = prop.nearby_hospital
        data["nearby_school"] = prop.nearby_school
        data["nearby_multiplex"] = prop.nearby_multiplex
        data["nearby_departmental"] = prop.nearby_departmental
        data["video"] = prop.video
    return data


class PublicAISearchRequest(BaseModel):
    query: str = Field(..., max_length=250)
    tab: Optional[str] = Field(default=None, description="buy | rent | pg")
    previous_filters: Optional[Dict[str, Any]] = None
    search_state: Optional[Dict[str, Any]] = None
    history: Optional[List[Dict[str, str]]] = None
    language: str = Field(default="en")


@router.post("/ai-search", status_code=status.HTTP_200_OK)
async def public_ai_property_search(
    payload: PublicAISearchRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """AI-powered conversational property search with fast-path, cache, timeout fallback, fuzzy locality, ambiguity & relaxation."""
    from app.services.ai.agents.property_search_agent import PropertySearchAgent

    client_ip = request.client.host if request.client else "anon"
    agent = PropertySearchAgent(db=db)
    result = await agent.smart_search_tbl_properties(
        query=payload.query,
        tab=payload.tab,
        previous_filters=payload.previous_filters,
        client_key=client_ip,
        language=payload.language,
        history=payload.history,
        search_state=payload.search_state,
    )
    rows = result.pop("rows", [])
    items = [_serialize_public_property(r, include_description=False) for r in rows]
    result["items"] = items
    result["total_found"] = len(items)
    return result


@router.post("/ai-search/stream", status_code=status.HTTP_200_OK)
async def public_ai_property_search_stream(
    payload: PublicAISearchRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Real-time SSE streaming version of AI conversational property search."""
    from app.services.ai.agents.property_search_agent import PropertySearchAgent

    client_ip = request.client.host if request.client else "anon"
    agent = PropertySearchAgent(db=db)

    async def event_stream():
        try:
            result = await agent.smart_search_tbl_properties(
                query=payload.query,
                tab=payload.tab,
                previous_filters=payload.previous_filters,
                client_key=client_ip,
                language=payload.language,
                history=payload.history,
                search_state=payload.search_state,
            )
            rows = result.pop("rows", [])
            items = [_serialize_public_property(r, include_description=False) for r in rows]
            result["items"] = items
            result["total_found"] = len(items)

            # 1. Immediately emit structured metadata & property items so cards update right away
            meta_evt = {
                "type": "meta",
                "understood": result.get("understood"),
                "parsed_filters": result.get("parsed_filters"),
                "items": items,
                "total_found": len(items),
                "ready_for_search": result.get("ready_for_search"),
                "intent": result.get("intent"),
                "redirect_url": result.get("redirect_url"),
                "action_label": result.get("action_label"),
            }
            yield f"data: {json.dumps(meta_evt, ensure_ascii=False, default=str)}\n\n"

            # 2. Stream assistant text smoothly word-by-word
            full_text = str(result.get("assistant_message") or result.get("response_text") or "").strip()
            if full_text:
                tokens = re.findall(r"\S+\s*", full_text)
                for idx in range(0, len(tokens), 2):
                    chunk = "".join(tokens[idx : idx + 2])
                    yield f"data: {json.dumps({'type': 'delta', 'content': chunk}, ensure_ascii=False)}\n\n"
                    await asyncio.sleep(0.018)

            # 3. Emit final complete payload
            done_evt = {"type": "done", "result": result}
            yield f"data: {json.dumps(done_evt, ensure_ascii=False, default=str)}\n\n"
        except Exception as exc:
            err_evt = {
                "type": "done",
                "error": str(exc)[:200],
                "result": None,
            }
            yield f"data: {json.dumps(err_evt, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


class PublicTTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1500)
    lang: Optional[str] = Field(default="en-IN")
    gender: Optional[str] = Field(default="male")


_HINGLISH_WORDS = {
    "aap", "aapke", "mein", "me", "chahiye", "ghar", "kitne", "kya", "bata", "sakte",
    "hain", "hai", "hota", "hoti", "hote", "ke", "liye", "rupaye", "rupees", "lakh",
    "crore", "kharidne", "kiraye", "dikhao", "bataye", "bataiye", "kaunsa", "kahan",
    "mujhe", "hum", "isme", "sirf", "nahi", "yani", "matlab", "se", "ko", "ki", "ka",
    "zameen", "makan", "andar", "shamil", "pata", "chalta", "milega",
}
_TTS_MEMORY_CACHE: Dict[str, bytes] = {}


def _prepare_tts_params(raw_text: str, lang: Optional[str], gender: Optional[str]) -> tuple[str, str, bool]:
    import re

    cleaned = re.sub(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]", "", raw_text)
    cleaned = cleaned.replace("₹", "Rupees ")
    cleaned = re.sub(r"[*_`#>-]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty text.")

    has_devanagari = bool(re.search(r"[\u0900-\u097F]", cleaned))
    words = set(re.findall(r"[a-z]+", cleaned.lower()))
    is_hinglish = (not has_devanagari) and (len(words & _HINGLISH_WORDS) >= 2)
    use_hindi = has_devanagari or is_hinglish or (lang or "").lower().startswith("hi")
    use_female = (gender or "male").lower() == "female"

    if use_hindi:
        voice = "hi-IN-SwaraNeural" if use_female else "hi-IN-MadhurNeural"
    else:
        voice = "en-IN-NeerjaExpressiveNeural" if use_female else "en-IN-PrabhatNeural"
    return cleaned, voice, is_hinglish


async def _transliterate_hinglish_to_devanagari(text: str) -> str:
    """Convert Roman-script Hinglish into natural Devanagari so hi-IN-MadhurNeural speaks with 100% Indian accent."""
    from app.core.config import settings
    from app.services.ai.llm_client import _get_http_client

    api_key = (settings.OPENAI_API_KEY or "").strip()
    if not api_key:
        return text
    base_url = (settings.OPENAI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
    try:
        client = _get_http_client(8.0)
        res = await client.post(
            f"{base_url}/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": getattr(settings, "OPENAI_MODEL", None) or "gpt-4o-mini",
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "Convert the following Roman-script Hinglish real-estate text into natural Devanagari script "
                            "for Indian Hindi speech synthesis. Keep common English property terms written phonetically in Devanagari "
                            "(e.g., Carpet area -> कार्पेट एरिया, RERA -> रेरा, Flat -> फ्लैट). Return ONLY the converted Devanagari text."
                        ),
                    },
                    {"role": "user", "content": text},
                ],
                "temperature": 0.0,
            },
            timeout=8.0,
        )
        if res.status_code == 200:
            out = res.json().get("choices", [{}])[0].get("message", {}).get("content", "").strip()
            if out:
                return out
    except Exception:
        pass
    return text


async def _synthesize_openai_indian_fallback_tts(spoken_text: str, gender: str = "male") -> Optional[bytes]:
    """Reliable backend fallback when Microsoft edge_tts drops websocket connections."""
    from app.core.config import settings
    from app.services.ai.llm_client import _get_http_client

    api_key = (settings.OPENAI_API_KEY or "").strip()
    if not api_key:
        return None
    base_url = (settings.OPENAI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
    use_female = (gender or "male").lower() == "female"
    client = _get_http_client(25.0)
    try:
        res = await client.post(
            f"{base_url}/audio/speech",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": "gpt-4o-mini-tts",
                "voice": "coral" if use_female else "echo",
                "input": spoken_text,
                "response_format": "mp3",
                "instructions": (
                    "Speak with a natural, authentic Indian male accent (like a polite real-estate advisor from Delhi/Rajasthan, India). "
                    "Do NOT use an American accent. Speak clearly at a calm, natural human pace."
                ),
            },
            timeout=25.0,
        )
        if res.status_code == 200 and res.content:
            return res.content
    except Exception:
        pass
    return None


async def _synthesize_indian_tts_bytes(
    cleaned: str,
    voice: str,
    gender: str = "male",
    is_hinglish: bool = False,
) -> bytes:
    """Synthesize clean, native-pitch Indian Neural TTS MP3 bytes with automatic fallback."""
    import edge_tts

    cache_key = hashlib.sha256(f"in-clean-v4:{gender}:{voice}:{cleaned}".encode("utf-8")).hexdigest()[:24]
    cached_audio = _TTS_MEMORY_CACHE.get(cache_key)
    if cached_audio:
        return cached_audio

    spoken_text = cleaned
    if is_hinglish and voice.startswith("hi-IN"):
        spoken_text = await _transliterate_hinglish_to_devanagari(cleaned)

    # 1. Primary: Microsoft Edge Indian Male Neural voice (hi-IN-MadhurNeural / en-IN-PrabhatNeural)
    # Use native pitch/speed (no artificial pitch shift) with 1 retry for transient socket closes
    audio_bytes = b""
    for _ in range(2):
        try:
            chunks: List[bytes] = []
            communicate = edge_tts.Communicate(spoken_text, voice)
            async for chunk in communicate.stream():
                if chunk["type"] == "audio":
                    chunks.append(chunk["data"])
            if chunks:
                audio_bytes = b"".join(chunks)
                break
        except Exception:
            continue

    # 2. Automatic resilient fallback if edge_tts websocket is rate-limited/closed
    if not audio_bytes:
        fallback_audio = await _synthesize_openai_indian_fallback_tts(spoken_text, gender=gender)
        if fallback_audio:
            audio_bytes = fallback_audio

    if not audio_bytes:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="TTS service temporarily unavailable.")

    if len(_TTS_MEMORY_CACHE) < 120:
        _TTS_MEMORY_CACHE[cache_key] = audio_bytes
    return audio_bytes


async def _prewarm_tts_task(raw_text: str, lang: Optional[str], gender: Optional[str]) -> None:
    """Background task to pre-synthesize and cache TTS audio for faster playback."""
    try:
        cleaned, voice, is_hinglish = _prepare_tts_params(raw_text[:1500], lang, gender)
        await _synthesize_indian_tts_bytes(cleaned, voice, gender=gender or "male", is_hinglish=is_hinglish)
    except Exception:
        pass


@router.get("/tts", status_code=status.HTTP_200_OK)
async def public_text_to_speech_stream(
    text: str = Query(..., min_length=1, max_length=1500),
    lang: Optional[str] = Query("en-IN"),
    gender: Optional[str] = Query("male"),
):
    """Return clean buffered Indian male/female Neural TTS MP3 with Content-Length."""
    cleaned, voice, is_hinglish = _prepare_tts_params(text, lang, gender)
    audio_bytes = await _synthesize_indian_tts_bytes(
        cleaned, voice, gender=gender or "male", is_hinglish=is_hinglish
    )
    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.post("/tts", status_code=status.HTTP_200_OK)
async def public_text_to_speech(payload: PublicTTSRequest):
    """Return clean buffered Indian male/female Neural TTS MP3 with Content-Length."""
    cleaned, voice, is_hinglish = _prepare_tts_params(payload.text, payload.lang, payload.gender)
    audio_bytes = await _synthesize_indian_tts_bytes(
        cleaned, voice, gender=payload.gender or "male", is_hinglish=is_hinglish
    )
    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={"Cache-Control": "public, max-age=3600"},
    )


class PublicAIDocsRequest(BaseModel):
    query: str = Field(..., max_length=300)
    history: Optional[List[Dict[str, str]]] = None
    top_k: int = Field(default=5, ge=1, le=10)


@router.post("/ai-docs-chat", status_code=status.HTTP_200_OK)
async def public_ai_docs_chat(
    payload: PublicAIDocsRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """RAG Q&A over admin-uploaded PGVector/Vector DB documents (RERA rules, brochures, policies)."""
    from app.services.ai.agents.customer_support_agent import CustomerSupportAgent

    agent = CustomerSupportAgent(db=db)
    result = await agent.answer_from_knowledge_base(
        query=payload.query,
        history=payload.history,
        top_k=payload.top_k,
    )
    answer_text = result.get("answer") or ""
    # Only attach live Propira listings when the user is actually asking to buy/rent/find a property
    # (never pollute RERA / registry / 90-A / land-law explanations with unrelated listings)
    try:
        q_lower = (payload.query or "").lower()
        is_property_search_intent = bool(
            re.search(
                r"\b(buy|rent|lease|flat|flats|villa|villas|plot|plots|bhk|pg|hostel|shop|office|warehouse|"
                r"find\s+(?:a\s+)?property|show\s+properties|kharidna|khareedna|kiraye|kiraya|makan|ghar\s+chahiye)\b",
                q_lower,
            )
        )
        if not is_property_search_intent:
            matched_props = []
            live_props = []
        else:
            prop_stmt = (
                select(TblProperty)
                .where(
                    TblProperty.is_active == 1,
                    TblProperty.verified_status == 1,
                    TblProperty.sold_status == 0,
                    TblProperty.recyclebin_status == 0,
                    TblProperty.deleted_at.is_(None),
                )
                .order_by(TblProperty.property_id.desc())
                .limit(30)
            )
            live_props = (await db.execute(prop_stmt)).scalars().all()
            matched_props = []
            for p in live_props:
                hay = f"{p.project_name or ''} {p.location or ''} {p.sublocality_address or ''}".lower()
                if any(tok in hay for tok in q_lower.split() if len(tok) >= 3):
                    matched_props.append(p)
                if len(matched_props) >= 3:
                    break
            if not matched_props:
                matched_props = live_props[:3]
        if matched_props:
            rec_list = []
            link_lines = []
            for p in matched_props:
                ser = _serialize_public_property(p, include_description=False)
                slug = ser.get("slug")
                title = ser.get("title") or "Verified Alwar Property"
                loc = ser.get("location") or "Alwar"
                url = f"/properties/{slug}"
                rec_list.append({"title": title, "location": loc, "url": url, "slug": slug})
                link_lines.append(f"- {title} ({loc}): https://propira.com{url}")
            result["recommended_listings"] = rec_list
            if "propira.com/properties/" not in answer_text:
                answer_text = (
                    f"{answer_text}\n\nExplore verified Propira listings in Alwar:\n"
                    + "\n".join(link_lines)
                ).strip()
                result["answer"] = answer_text
    except Exception:
        pass
    if result.get("unanswered_query_id"):
        try:
            await db.commit()
        except Exception:
            pass
    return result


@router.post("/ai-docs-chat/stream", status_code=status.HTTP_200_OK)
async def public_ai_docs_chat_stream(
    payload: PublicAIDocsRequest,
    db: AsyncSession = Depends(get_db),
):
    """Real-time SSE token-by-token streaming endpoint for Propira Property Guide."""
    from app.services.ai.agents.customer_support_agent import CustomerSupportAgent

    agent = CustomerSupportAgent(db=db)

    async def event_stream():
        try:
            async for event in agent.stream_answer_from_knowledge_base(
                query=payload.query,
                history=payload.history,
                top_k=payload.top_k,
            ):
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        except Exception as exc:
            err_evt = {
                "type": "done",
                "success": False,
                "answer": "Sorry, I could not reach Propira Property Guide right now. Please try again.",
                "error": str(exc)[:200],
            }
            yield f"data: {json.dumps(err_evt, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


class PublicGuideEscalateRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=1000)
    unanswered_query_id: Optional[int] = None
    user_name: Optional[str] = Field(default=None, max_length=120)
    user_phone: Optional[str] = Field(default=None, max_length=32)


@router.post("/guide-escalate", status_code=status.HTTP_201_CREATED)
async def public_guide_escalate(
    payload: PublicGuideEscalateRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Attach optional user contact info or log an unanswered Propira Property Guide question for the team."""
    from app.models.guide_agent import GuideUnansweredQuery

    if payload.unanswered_query_id:
        existing = (
            await db.execute(
                select(GuideUnansweredQuery).where(
                    GuideUnansweredQuery.id == payload.unanswered_query_id
                )
            )
        ).scalar_one_or_none()
        if existing:
            if payload.user_name:
                existing.user_name = payload.user_name.strip()[:120]
            if payload.user_phone:
                existing.user_phone = payload.user_phone.strip()[:32]
            await db.commit()
            return {"status": "submitted", "id": existing.id}

    uq = GuideUnansweredQuery(
        query_text=payload.query.strip()[:1000],
        detected_language="hi" if any("\u0900" <= c <= "\u097f" for c in payload.query) else "en",
        reason="USER_ESCALATED",
        user_name=(payload.user_name or "").strip()[:120] or None,
        user_phone=(payload.user_phone or "").strip()[:32] or None,
        status="OPEN",
    )
    db.add(uq)
    await db.commit()
    await db.refresh(uq)
    return {"status": "submitted", "id": uq.id}


@router.get("/properties", status_code=status.HTTP_200_OK)
async def list_public_properties(
    property_type: Optional[int] = Query(None, description="1=Rent, 2=Buy/Sell, 3=PG"),
    looking_type: Optional[int] = Query(None, description="1=Residential, 2=Commercial, 3=Agri, 4=Industrial"),
    looking_types: Optional[str] = Query(None, description="Comma-separated looking_type values"),
    looking_subcat_type: Optional[int] = Query(None),
    looking_subcat_types: Optional[str] = Query(None, description="Comma-separated looking_subcat_type values"),
    transaction_type: Optional[int] = Query(None, description="1=Resale, 2=New Property"),
    source_type: Optional[int] = Query(None, description="1=Agent, 2=Owner, 3=Builder"),
    bhk: Optional[int] = Query(None, description="1, 2, 3, or 4 (4+ BHK)"),
    furnished_type: Optional[str] = Query(None, description="Furnished, Semi-Furnished, Unfurnished"),
    pg_gender: Optional[int] = Query(None, description="1=Boys, 2=Girls, 3=Both"),
    pg_room_type: Optional[int] = Query(None, description="1=Private, 2=Sharing, 3=Both"),
    pg_food_option: Optional[int] = Query(None, description="1=With Food, 2=Without Food"),
    pg_audience: Optional[str] = Query(None, description="boys_girls | working_professionals"),
    min_price: Optional[float] = Query(None),
    max_price: Optional[float] = Query(None),
    city: Optional[str] = Query(None),
    featured: Optional[bool] = Query(None),
    search: Optional[str] = Query(None),
    sort: Optional[str] = Query("featured", description="featured | newest | price_asc | price_desc"),
    ids: Optional[str] = Query(None, description="Comma-separated property_ids for shortlisted lookup"),
    limit: int = Query(12, ge=1, le=50),
    offset: int = Query(0, ge=0),
    response: Response = None,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return live, verified, non-PII properties for the public Propira.com website."""
    if response is not None:
        response.headers["Cache-Control"] = "public, s-maxage=60, stale-while-revalidate=300"

    cache_params = {
        "property_type": property_type,
        "looking_type": looking_type,
        "looking_types": looking_types,
        "looking_subcat_type": looking_subcat_type,
        "looking_subcat_types": looking_subcat_types,
        "transaction_type": transaction_type,
        "source_type": source_type,
        "bhk": bhk,
        "furnished_type": furnished_type,
        "pg_gender": pg_gender,
        "pg_room_type": pg_room_type,
        "pg_food_option": pg_food_option,
        "pg_audience": pg_audience,
        "min_price": min_price,
        "max_price": max_price,
        "city": city,
        "featured": featured,
        "search": search,
        "sort": sort,
        "ids": ids,
        "limit": limit,
        "offset": offset,
    }
    cache_key = f"pub:props:{hashlib.sha256(json.dumps(cache_params, sort_keys=True, default=str).encode('utf-8')).hexdigest()[:32]}"
    cached = await cache_get_json(cache_key)
    if cached is not None:
        return cached

    now_utc = datetime.now(timezone.utc)
    conditions = _live_filters(now_utc)

    if ids is not None:
        parsed_ids = [int(x.strip()) for x in ids.split(",") if x.strip().isdigit()]
        if not parsed_ids:
            return {"total": 0, "items": []}
        conditions.append(TblProperty.property_id.in_(parsed_ids))

    if property_type is not None:
        conditions.append(TblProperty.property_type == property_type)
    if looking_types:
        lt_ids = [int(x.strip()) for x in looking_types.split(",") if x.strip().isdigit()]
        if lt_ids:
            conditions.append(TblProperty.looking_type.in_(lt_ids))
    elif looking_type is not None:
        conditions.append(TblProperty.looking_type == looking_type)
    if looking_subcat_types:
        sc_ids = [int(x.strip()) for x in looking_subcat_types.split(",") if x.strip().isdigit()]
        if sc_ids:
            conditions.append(TblProperty.looking_subcat_type.in_(sc_ids))
    elif looking_subcat_type is not None:
        conditions.append(TblProperty.looking_subcat_type == looking_subcat_type)
    if transaction_type is not None:
        conditions.append(TblProperty.transaction_type == transaction_type)
    if source_type is not None:
        conditions.append(TblProperty.source_type == source_type)
    if bhk is not None:
        if bhk >= 4:
            conditions.append(TblProperty.noof_bhk >= 4)
        else:
            conditions.append(TblProperty.noof_bhk == bhk)
    if furnished_type and furnished_type.strip():
        conditions.append(TblProperty.furnished_type.ilike(f"%{furnished_type.strip()}%"))
    if pg_gender is not None or pg_room_type is not None or pg_food_option is not None:
        all_pg_ids = select(TblPayingGuest.property_id)
        pg_sub = select(TblPayingGuest.property_id)
        if pg_gender is not None:
            if pg_gender in (1, 2):
                pg_sub = pg_sub.where(TblPayingGuest.gender.in_([pg_gender, 3]))
            else:
                pg_sub = pg_sub.where(TblPayingGuest.gender == pg_gender)
        if pg_room_type is not None:
            if pg_room_type in (1, 2):
                pg_sub = pg_sub.where(TblPayingGuest.room_type.in_([pg_room_type, 3]))
            else:
                pg_sub = pg_sub.where(TblPayingGuest.room_type == pg_room_type)
        if pg_food_option is not None:
            pg_sub = pg_sub.where(TblPayingGuest.food_option == pg_food_option)

        if pg_gender == 1 and pg_room_type is None and pg_food_option is None:
            conditions.append(
                or_(
                    TblProperty.property_id.in_(pg_sub),
                    and_(
                        ~TblProperty.property_id.in_(all_pg_ids),
                        or_(
                            TblProperty.project_name.ilike("%boy%"),
                            TblProperty.description.ilike("%boy%"),
                            TblProperty.rentalallow_forid.ilike("%boy%"),
                        ),
                    ),
                )
            )
        elif pg_gender == 2 and pg_room_type is None and pg_food_option is None:
            conditions.append(
                or_(
                    TblProperty.property_id.in_(pg_sub),
                    and_(
                        ~TblProperty.property_id.in_(all_pg_ids),
                        or_(
                            TblProperty.project_name.ilike("%girl%"),
                            TblProperty.description.ilike("%girl%"),
                            TblProperty.rentalallow_forid.ilike("%girl%"),
                        ),
                    ),
                )
            )
        else:
            conditions.append(TblProperty.property_id.in_(pg_sub))

    if pg_audience == "working_professionals":
        wp_pg_ids = select(TblPayingGuest.property_id).where(TblPayingGuest.room_type == 1)
        conditions.append(
            or_(
                TblProperty.rentalallow_forid.ilike("%working%"),
                TblProperty.rentalallow_forid.ilike("%professional%"),
                TblProperty.project_name.ilike("%working%"),
                TblProperty.project_name.ilike("%professional%"),
                TblProperty.project_name.ilike("%co-living%"),
                TblProperty.description.ilike("%working%"),
                TblProperty.description.ilike("%professional%"),
                TblProperty.property_id.in_(wp_pg_ids),
            )
        )
    elif pg_audience == "boys_girls":
        bg_pg_ids = select(TblPayingGuest.property_id).where(TblPayingGuest.gender.in_([1, 2]))
        conditions.append(
            or_(
                TblProperty.project_name.ilike("%boy%"),
                TblProperty.project_name.ilike("%girl%"),
                TblProperty.project_name.ilike("%student%"),
                TblProperty.rentalallow_forid.ilike("%student%"),
                TblProperty.description.ilike("%boy%"),
                TblProperty.description.ilike("%girl%"),
                TblProperty.property_id.in_(bg_pg_ids),
            )
        )
    if min_price is not None:
        conditions.append(TblProperty.expected_price >= min_price)
    if max_price is not None:
        conditions.append(TblProperty.expected_price <= max_price)
    if city and city.strip() and city.strip().lower() != "all":
        cq = f"%{city.strip()}%"
        conditions.append(
            or_(
                TblProperty.location.ilike(cq),
                TblProperty.sublocality_address.ilike(cq),
                TblProperty.nearby_area.ilike(cq),
            )
        )
    if featured is True:
        conditions.append(
            or_(
                TblProperty.placement.in_(["ALWAYSTOP", "TOP"]),
                TblProperty.is_exclusive == 1,
            )
        )
    if search and search.strip():
        import re as _re
        raw_q = search.strip()
        typo_map = {
            "alwr": "alwar",
            "alvr": "alwar",
            "alwar": "alwar",
            "tijra": "tijara",
            "tijara": "tijara",
            "bhwadi": "bhiwadi",
            "bhiwdi": "bhiwadi",
            "tapukra": "tapukara",
            "neemrna": "neemrana",
            "aravli": "aravali",
            "skeme": "scheme",
            "vaishli": "vaishali",
            "kalakuan": "kala kuan",
            "ricco": "riico",
        }
        tokens = [typo_map.get(tok.lower(), tok) for tok in raw_q.split()]
        normalized_q = " ".join(tokens)
        bhk_match = _re.search(r"\b([1-9])\s*bhk\b", normalized_q, _re.IGNORECASE)
        if bhk_match and bhk is None:
            bhk_num = int(bhk_match.group(1))
            conditions.append(TblProperty.noof_bhk >= 4 if bhk_num >= 4 else TblProperty.noof_bhk == bhk_num)
            normalized_q = _re.sub(r"\b[1-9]\s*bhk\b", "", normalized_q, flags=_re.IGNORECASE).strip()

        if normalized_q:
            q = f"%{normalized_q}%"
            conditions.append(
                or_(
                    TblProperty.project_name.ilike(q),
                    TblProperty.location.ilike(q),
                    TblProperty.sublocality_address.ilike(q),
                    TblProperty.nearby_area.ilike(q),
                    TblProperty.propertyid_no.ilike(q),
                    TblProperty.description.ilike(q),
                )
            )

    total_stmt = select(func.count(TblProperty.property_id)).where(*conditions)
    total = (await db.execute(total_stmt)).scalar_one() or 0

    placement_rank = case(
        (TblProperty.placement == "ALWAYSTOP", 0),
        (TblProperty.placement == "TOP", 1),
        else_=2,
    )
    order_clauses = [placement_rank.asc(), TblProperty.property_id.desc()]
    if sort == "newest":
        order_clauses = [placement_rank.asc(), TblProperty.property_id.desc()]
    elif sort == "price_asc":
        order_clauses = [TblProperty.expected_price.asc(), placement_rank.asc(), TblProperty.property_id.desc()]
    elif sort == "price_desc":
        order_clauses = [TblProperty.expected_price.desc(), placement_rank.asc(), TblProperty.property_id.desc()]

    stmt = (
        select(TblProperty)
        .where(*conditions)
        .order_by(*order_clauses)
        .offset(offset)
        .limit(limit)
    )
    rows: List[TblProperty] = list((await db.execute(stmt)).scalars().all())
    payload_out = {
        "total": total,
        "items": [_serialize_public_property(r, include_description=False) for r in rows],
    }
    await cache_set_json(cache_key, payload_out, ttl_seconds=90)
    return payload_out


async def _get_public_number_policy(db: AsyncSession) -> Dict[str, str]:
    """Read CRM number_policy visibility switches (FREE / PAID / HIDDEN)."""
    from app.models.settings import SystemSetting

    defaults = {
        "rent_pg_phone_visibility": "FREE",
        "sale_phone_visibility": "HIDDEN",
        "facilities_phone_visibility": "FREE",
    }
    try:
        row = (
            await db.execute(select(SystemSetting).where(SystemSetting.key == "number_policy"))
        ).scalar_one_or_none()
        val = row.value if row and isinstance(row.value, dict) else {}
        for k, default_v in defaults.items():
            raw = str(val.get(k) or default_v).strip().upper()
            defaults[k] = raw if raw in ("FREE", "PAID", "HIDDEN") else default_v
    except Exception:
        pass
    return defaults


def _mask_public_phone(phone: Optional[str]) -> Optional[str]:
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    if len(digits) < 10:
        return None
    last10 = digits[-10:]
    return f"+91 {last10[:2]}••••••{last10[-2:]}"


def _format_public_phone(phone: Optional[str]) -> Optional[str]:
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    if len(digits) < 10:
        return None
    last10 = digits[-10:]
    return f"+91 {last10[:5]} {last10[5:]}"


@router.get("/properties/{id_or_slug}", status_code=status.HTTP_200_OK)
async def get_public_property_detail(
    id_or_slug: str,
    response: Response = None,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return full public detail for a single live, verified property by ID, code, or slug."""
    if response is not None:
        response.headers["Cache-Control"] = "public, s-maxage=60, stale-while-revalidate=120"

    num_policy = await _get_public_number_policy(db)
    policy_tag = f"{num_policy['rent_pg_phone_visibility']}_{num_policy['sale_phone_visibility']}"
    detail_key = f"pub:prop:{id_or_slug.strip().lower()}:{policy_tag}"
    cached = await cache_get_json(detail_key)
    if cached is not None:
        return cached

    now_utc = datetime.now(timezone.utc)
    conditions = _live_filters(now_utc)

    match_clauses = [
        TblProperty.slug == id_or_slug,
        TblProperty.propertyid_no == id_or_slug,
    ]
    import re as _code_re
    code_match = _code_re.search(r"(op-\d{4}-\d+)", id_or_slug, _code_re.IGNORECASE)
    if code_match:
        match_clauses.append(func.upper(TblProperty.propertyid_no) == code_match.group(1).upper())
    if id_or_slug.isdigit():
        match_clauses.append(TblProperty.property_id == int(id_or_slug))

    stmt = select(TblProperty).where(*conditions, or_(*match_clauses)).limit(1)
    prop = (await db.execute(stmt)).scalars().first()
    if not prop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found.")

    serialized = _serialize_public_property(prop, include_description=True)

    # Apply CRM Free / Paid / Hidden owner phone visibility policy
    is_rent_or_pg = int(prop.property_type or 2) in (1, 3)
    raw_mode = (
        num_policy["rent_pg_phone_visibility"]
        if is_rent_or_pg
        else num_policy["sale_phone_visibility"]
    )
    if bool(getattr(prop, "hide_owner_phone", 0)):
        effective_mode = "HIDDEN"
    else:
        effective_mode = raw_mode

    serialized["owner_phone_visibility"] = effective_mode
    if effective_mode == "FREE" and prop.source_owner_mobile:
        serialized["owner_phone"] = _format_public_phone(prop.source_owner_mobile)
        serialized["owner_phone_masked"] = _mask_public_phone(prop.source_owner_mobile)
    elif effective_mode == "PAID" and prop.source_owner_mobile:
        serialized["owner_phone"] = None
        serialized["owner_phone_masked"] = _mask_public_phone(prop.source_owner_mobile)
    else:
        serialized["owner_phone"] = None
        serialized["owner_phone_masked"] = None

    await cache_set_json(detail_key, serialized, ttl_seconds=180)
    return serialized


def _is_demo_otp_host_allowed() -> bool:
    """Strictly allow fixed demo test OTP ONLY on demo.* or localhost hosts, NEVER on live production domains."""
    enabled_env = os.environ.get("DEMO_TEST_OTP_ENABLED")
    enabled = (
        enabled_env.strip().lower() in ("true", "1", "yes")
        if enabled_env is not None
        else bool(getattr(settings, "DEMO_TEST_OTP_ENABLED", False))
    )
    if not enabled:
        return False
    site_url = (os.environ.get("PUBLIC_WEBSITE_URL") or settings.PUBLIC_WEBSITE_URL or "").strip().lower()
    parsed = urlparse(site_url if "://" in site_url else f"https://{site_url}") if site_url else None
    host = (parsed.hostname or "").strip().lower() if parsed else ""
    return host.startswith("demo.") or host in ("localhost", "127.0.0.1")


def _get_demo_test_otp_numbers() -> set[str]:
    raw = os.environ.get("DEMO_TEST_OTP_NUMBERS")
    if raw is None:
        raw = getattr(settings, "DEMO_TEST_OTP_NUMBERS", "") or ""
    nums: set[str] = set()
    for part in raw.split(","):
        digits = "".join(ch for ch in part.strip() if ch.isdigit())
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        elif len(digits) == 11 and digits.startswith("0"):
            digits = digits[1:]
        if len(digits) == 10:
            nums.add(digits)
    return nums


def _get_demo_test_otp_code() -> str:
    code = (os.environ.get("DEMO_TEST_OTP_CODE") or getattr(settings, "DEMO_TEST_OTP_CODE", "123456") or "123456").strip()
    return code if (4 <= len(code) <= 8 and code.isdigit()) else "123456"


def _is_demo_test_otp_number(mobile: str) -> bool:
    return _is_demo_otp_host_allowed() and mobile in _get_demo_test_otp_numbers()


@router.post("/auth/whatsapp-otp/send", status_code=status.HTTP_200_OK)
async def send_whatsapp_otp(payload: WhatsAppOtpSendRequest) -> Dict[str, Any]:
    """Generate a 6-digit OTP and dispatch via WhatsApp Cloud -> DoubleTick -> SMS fallback (plus demo-only test OTP whitelist)."""
    mobile = _normalize_indian_mobile(payload.mobile)
    is_demo_test_num = _is_demo_test_otp_number(mobile)
    otp_code = _get_demo_test_otp_code() if is_demo_test_num else f"{secrets.randbelow(900000) + 100000}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)

    record = {
        "otp": otp_code,
        "expires_at": expires_at.isoformat(),
        "full_name": (payload.full_name or "").strip(),
        "user_role": _normalize_website_user_role(payload.user_role),
    }
    _OTP_STORE[mobile] = {
        **record,
        "expires_at": expires_at,
    }
    await cache_set_json(f"public_otp:{mobile}", record, ttl_seconds=300)

    if is_demo_test_num:
        return {
            "sent": True,
            "mobile": mobile,
            "channel": "demo_test_otp",
            "message": f"Demo test OTP ready for +91 {mobile}.",
        }

    # 1. Primary: Direct Meta WhatsApp Cloud API Gateway
    wa_token = (os.environ.get("WHATSAPP_CLOUD_TOKEN") or settings.WHATSAPP_CLOUD_TOKEN or "").strip()
    wa_phone_id = (os.environ.get("WHATSAPP_PHONE_NUMBER_ID") or settings.WHATSAPP_PHONE_NUMBER_ID or "").strip()
    wa_template = (os.environ.get("WHATSAPP_OTP_TEMPLATE") or settings.WHATSAPP_OTP_TEMPLATE or "auth_otp").strip()
    channel = "whatsapp_dev_preview"

    if wa_token and wa_phone_id:
        try:
            from app.services.notifications.whatsapp_gateway import WhatsAppGateway
            gw = WhatsAppGateway(
                access_token=wa_token,
                phone_number_id=wa_phone_id,
                otp_template=wa_template,
            )
            if await gw.send_otp(mobile, otp_code):
                channel = "whatsapp_cloud"
        except Exception as exc:
            logger.error("WhatsApp Cloud OTP delivery failed for %s: %s", mobile, exc)

    # 2. Secondary: SMS Fallback Gateway (Fast2SMS / MSG91 when configured)
    if channel == "whatsapp_dev_preview":
        f2s_key = (os.environ.get("FAST2SMS_API_KEY") or settings.FAST2SMS_API_KEY or "").strip()
        msg91_key = (os.environ.get("MSG91_AUTH_KEY") or settings.MSG91_AUTH_KEY or "").strip()
        if f2s_key or msg91_key:
            try:
                from app.services.notifications.sms_gateway import SMSGateway
                sgw = SMSGateway(fast2sms_key=f2s_key, msg91_key=msg91_key)
                if await sgw.send_otp(mobile, otp_code):
                    channel = "sms_fallback"
            except Exception as exc:
                logger.error("SMS fallback OTP delivery failed for %s: %s", mobile, exc)

    is_dev_env = (settings.ENVIRONMENT or "development").strip().lower() in ("development", "dev", "local", "test")
    delivered_live = channel in ("whatsapp_cloud", "sms_fallback")
    if not delivered_live and not is_dev_env:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not deliver OTP right now. Please tap Resend in a moment or contact support.",
        )

    channel_msg = (
        f"OTP sent to +91 {mobile} via SMS."
        if channel == "sms_fallback"
        else f"OTP sent to +91 {mobile} on WhatsApp."
        if delivered_live
        else f"Dev preview OTP ready for +91 {mobile}."
    )
    resp: Dict[str, Any] = {
        "sent": True,
        "mobile": mobile,
        "channel": channel,
        "message": channel_msg,
    }
    if not delivered_live and is_dev_env:
        resp["dev_otp"] = otp_code
    return resp


@router.post("/auth/whatsapp-otp/verify", status_code=status.HTTP_200_OK)
async def verify_whatsapp_otp(
    payload: WhatsAppOtpVerifyRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Verify a WhatsApp/SMS OTP (or demo-only fixed test OTP on demo host) and return an authenticated website member profile."""
    mobile = _normalize_indian_mobile(payload.mobile)
    record = _OTP_STORE.get(mobile)
    if not record:
        cached = await cache_get_json(f"public_otp:{mobile}")
        if isinstance(cached, dict) and cached.get("otp"):
            try:
                exp_dt = datetime.fromisoformat(str(cached["expires_at"]))
                if exp_dt.tzinfo is None:
                    exp_dt = exp_dt.replace(tzinfo=timezone.utc)
                record = {**cached, "expires_at": exp_dt}
            except Exception:
                record = None

    demo_bypass_ok = (
        _is_demo_test_otp_number(mobile)
        and payload.otp.strip() == _get_demo_test_otp_code()
    )

    if not record or datetime.now(timezone.utc) > record["expires_at"]:
        if not demo_bypass_ok:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="OTP expired or not requested. Please resend OTP on WhatsApp.",
            )
        record = {"otp": _get_demo_test_otp_code(), "full_name": (payload.full_name or "").strip(), "user_role": _normalize_website_user_role(payload.user_role)}
    elif payload.otp.strip() != record["otp"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP. Please check your WhatsApp message and try again.",
        )

    _OTP_STORE.pop(mobile, None)
    await cache_delete_prefix(f"public_otp:{mobile}")
    if payload.marketing_consent:
        await SafetyGuardrailsService(db).register_consent(
            mobile=mobile,
            channel="WHATSAPP",
            is_opted_in=True,
            source="WEBSITE_SIGNUP",
        )
    explicit_name = (payload.full_name or record.get("full_name") or "").strip()
    explicit_email = (payload.email or "").strip()
    resolved_role = _normalize_website_user_role(payload.user_role or record.get("user_role"))

    existing_user = (
        await db.execute(
            select(WebsiteUser).where(WebsiteUser.mobile == mobile).limit(1)
        )
    ).scalar_one_or_none()
    if existing_user:
        if explicit_name and not explicit_name.lower().startswith("propira user "):
            existing_user.name = explicit_name
        existing_user.mobile = mobile
        if explicit_email:
            existing_user.email = explicit_email
        if payload.user_role or record.get("user_role"):
            existing_user.user_role = resolved_role
        existing_user.is_active = True
        existing_user.deleted_at = None
        user_uid = existing_user.user_uid
        final_name = existing_user.name or explicit_name or "Propira Member"
        final_email = existing_user.email or explicit_email or ""
        final_city = existing_user.city or "Alwar, Rajasthan"
        final_gender = existing_user.gender or "Not Specified"
        final_role = existing_user.user_role or resolved_role
    else:
        user_uid = f"USR-{secrets.token_hex(4).upper()}"
        final_name = explicit_name or "Propira Member"
        final_email = explicit_email or ""
        final_city = "Alwar, Rajasthan"
        final_gender = "Not Specified"
        final_role = resolved_role
        db.add(
            WebsiteUser(
                user_uid=user_uid,
                name=final_name,
                mobile=mobile,
                email=final_email or None,
                city=final_city,
                gender=final_gender,
                user_role=final_role,
                provider="whatsapp",
                is_active=True,
                deleted_at=None,
            )
        )
    await db.commit()

    return {
        "authenticated": True,
        "token": _sign_website_token({
            "uid": user_uid,
            "mobile": mobile,
            "email": final_email,
            "exp": int((datetime.now(timezone.utc) + timedelta(days=30)).timestamp()),
        }),
        "user": {
            "id": user_uid,
            "name": final_name,
            "mobile": mobile,
            "email": final_email,
            "city": final_city,
            "gender": final_gender,
            "user_role": final_role,
            "provider": "whatsapp",
            "whatsapp_verified": True,
        },
    }


class OAuthExchangeRequest(BaseModel):
    code: str = Field(..., min_length=1)
    state: str = Field(..., min_length=1)
    redirect_uri: str = Field(..., min_length=5)


def _sign_website_token(payload_dict: Dict[str, Any]) -> str:
    return f"am_usr_{_sign_oauth_state(payload_dict)}"


def _verify_website_token(credentials: Optional[HTTPAuthorizationCredentials] = Depends(HTTPBearer(auto_error=False))) -> Dict[str, Any]:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    raw_token = credentials.credentials.strip()
    if raw_token.startswith("am_usr_"):
        raw_token = raw_token[len("am_usr_"):]
    if "." not in raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or legacy session token. Please sign in again.")
    b64, sig = raw_token.rsplit(".", 1)
    expected_sig = hmac.new(settings.SECRET_KEY.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session token.")
    padded = b64 + "=" * (-len(b64) % 4)
    try:
        data = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed session token.")
    if int(datetime.now(timezone.utc).timestamp()) > int(data.get("exp", 0)):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired. Please sign in again.")
    return data


def _sign_oauth_state(payload_dict: Dict[str, Any]) -> str:
    raw = json.dumps(payload_dict, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(settings.SECRET_KEY.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def _verify_oauth_state(state_token: str, expected_provider: str) -> Dict[str, Any]:
    if "." not in state_token:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid OAuth state format.")
    b64, sig = state_token.rsplit(".", 1)
    expected_sig = hmac.new(settings.SECRET_KEY.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid OAuth state signature.")
    padded = b64 + "=" * (-len(b64) % 4)
    try:
        data = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed OAuth state.")
    if data.get("provider") != expected_provider:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OAuth provider mismatch.")
    if int(datetime.now(timezone.utc).timestamp()) > int(data.get("exp", 0)):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OAuth session expired. Please try again.")
    return data


async def _upsert_social_website_user(
    db: AsyncSession,
    provider: str,
    name: str,
    email: str,
) -> Dict[str, Any]:
    user_uid = f"USR-{provider[:2].upper()}-{secrets.randbelow(9000) + 1000}"
    existing_user = (
        await db.execute(
            select(WebsiteUser).where(func.lower(WebsiteUser.email) == email.lower()).limit(1)
        )
    ).scalar_one_or_none()
    if existing_user:
        if not existing_user.name or existing_user.name.lower().startswith("propira user "):
            existing_user.name = name
        existing_user.is_active = True
        existing_user.deleted_at = None
        user_uid = existing_user.user_uid
        final_name = existing_user.name
        final_mobile = existing_user.mobile or ""
        final_city = existing_user.city or "Alwar, Rajasthan"
        final_gender = existing_user.gender or "Not Specified"
    else:
        final_name = name
        final_mobile = ""
        final_city = "Alwar, Rajasthan"
        final_gender = "Not Specified"
        db.add(
            WebsiteUser(
                user_uid=user_uid,
                name=name,
                mobile=None,
                email=email,
                city=final_city,
                gender=final_gender,
                provider=provider,
                is_active=True,
                deleted_at=None,
            )
        )
    await db.commit()

    return {
        "authenticated": True,
        "token": _sign_website_token({
            "uid": user_uid,
            "mobile": final_mobile,
            "email": email,
            "exp": int((datetime.now(timezone.utc) + timedelta(days=30)).timestamp()),
        }),
        "user": {
            "id": user_uid,
            "name": final_name,
            "mobile": final_mobile,
            "email": email,
            "city": final_city,
            "gender": final_gender,
            "provider": provider,
            "whatsapp_verified": bool(final_mobile),
        },
    }


@router.get("/auth/oauth/{provider}/start", status_code=status.HTTP_200_OK)
async def oauth_start(
    provider: str,
    redirect_uri: Optional[str] = Query(None),
) -> Dict[str, Any]:
    """Generate Google or Facebook OAuth 2.0 authorization URL with signed state."""
    prov = provider.strip().lower()
    if prov not in {"google", "facebook"}:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Unsupported OAuth provider.")

    cb_uri = (redirect_uri or f"{settings.PUBLIC_WEBSITE_URL.rstrip('/')}/auth/callback").strip()
    state_token = _sign_oauth_state(
        {
            "provider": prov,
            "redirect_uri": cb_uri,
            "nonce": secrets.token_hex(8),
            "exp": int((datetime.now(timezone.utc) + timedelta(minutes=10)).timestamp()),
        }
    )

    if prov == "google":
        client_id = (getattr(settings, "GOOGLE_CLIENT_ID", "") or os.environ.get("GOOGLE_CLIENT_ID", "")).strip()
        if not client_id:
            return {
                "configured": False,
                "provider": prov,
                "detail": "Google OAuth is not configured yet. Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.",
            }
        qs = urlencode(
            {
                "client_id": client_id,
                "redirect_uri": cb_uri,
                "response_type": "code",
                "scope": "openid email profile",
                "access_type": "online",
                "prompt": "select_account",
                "state": state_token,
            }
        )
        return {"configured": True, "provider": prov, "state": state_token, "auth_url": f"https://accounts.google.com/o/oauth2/v2/auth?{qs}"}

    fb_app_id = (getattr(settings, "FACEBOOK_APP_ID", "") or os.environ.get("FACEBOOK_APP_ID", "")).strip()
    if not fb_app_id:
        return {
            "configured": False,
            "provider": prov,
            "detail": "Facebook OAuth is not configured yet. Please set FACEBOOK_APP_ID and FACEBOOK_APP_SECRET in backend/.env.",
        }
    qs = urlencode(
        {
            "client_id": fb_app_id,
            "redirect_uri": cb_uri,
            "response_type": "code",
            "scope": "email,public_profile",
            "state": state_token,
        }
    )
    return {"configured": True, "provider": prov, "state": state_token, "auth_url": f"https://www.facebook.com/v21.0/dialog/oauth?{qs}"}


@router.post("/auth/oauth/{provider}/exchange", status_code=status.HTTP_200_OK)
async def oauth_exchange(
    provider: str,
    payload: OAuthExchangeRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Exchange OAuth authorization code for verified Google/Facebook user profile & login session."""
    prov = provider.strip().lower()
    if prov not in {"google", "facebook"}:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Unsupported OAuth provider.")

    _verify_oauth_state(payload.state, prov)

    async with httpx.AsyncClient(timeout=15.0) as client:
        if prov == "google":
            client_id = (getattr(settings, "GOOGLE_CLIENT_ID", "") or os.environ.get("GOOGLE_CLIENT_ID", "")).strip()
            client_secret = (getattr(settings, "GOOGLE_CLIENT_SECRET", "") or os.environ.get("GOOGLE_CLIENT_SECRET", "")).strip()
            if not client_id or not client_secret:
                raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google OAuth credentials missing.")
            token_res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": payload.code,
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": payload.redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            if token_res.status_code != 200:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Google token exchange failed.")
            access_token = token_res.json().get("access_token")
            profile_res = await client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if profile_res.status_code != 200:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Could not fetch Google profile.")
            profile = profile_res.json()
            name = (profile.get("name") or "Google User").strip()
            email = (profile.get("email") or f"google_{profile.get('sub', 'user')}@propira.com").strip()
            return await _upsert_social_website_user(db, prov, name, email)

        fb_app_id = (getattr(settings, "FACEBOOK_APP_ID", "") or os.environ.get("FACEBOOK_APP_ID", "")).strip()
        fb_secret = (getattr(settings, "FACEBOOK_APP_SECRET", "") or os.environ.get("FACEBOOK_APP_SECRET", "")).strip()
        if not fb_app_id or not fb_secret:
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Facebook OAuth credentials missing.")
        token_res = await client.get(
            "https://graph.facebook.com/v21.0/oauth/access_token",
            params={
                "client_id": fb_app_id,
                "client_secret": fb_secret,
                "redirect_uri": payload.redirect_uri,
                "code": payload.code,
            },
        )
        if token_res.status_code != 200:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Facebook token exchange failed.")
        access_token = token_res.json().get("access_token")
        profile_res = await client.get(
            "https://graph.facebook.com/v21.0/me",
            params={"fields": "id,name,email", "access_token": access_token},
        )
        if profile_res.status_code != 200:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Could not fetch Facebook profile.")
        profile = profile_res.json()
        name = (profile.get("name") or "Facebook User").strip()
        email = (profile.get("email") or f"fb_{profile.get('id', 'user')}@propira.com").strip()
        return await _upsert_social_website_user(db, prov, name, email)


@router.post("/auth/social", status_code=status.HTTP_200_OK)
async def social_auth_login(
    payload: SocialAuthRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Authenticate a website member via Google or Facebook."""
    provider = payload.provider.strip().lower()
    if provider not in {"google", "facebook"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Unsupported provider. Use google or facebook.",
        )
    default_name = "Google User" if provider == "google" else "Facebook User"
    name = (payload.full_name or default_name).strip()
    email = (payload.email or f"{provider}.member@Propira.com").strip()
    return await _upsert_social_website_user(db, provider, name, email)


@router.post("/auth/delete-account", status_code=status.HTTP_200_OK)
async def delete_public_account(
    payload: AccountDeleteRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Soft-delete ONLY the user record in website_users by setting deleted_at.
    Does not remove or modify any data from leads, inquiries, properties, or consents.
    """
    digits = "".join(ch for ch in (payload.mobile or "") if ch.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    email_clean = (payload.email or "").strip().lower()

    if not digits and not email_clean:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Mobile number or email is required to delete account.",
        )

    clauses = []
    if digits:
        clauses.append(WebsiteUser.mobile == digits)
    if email_clean:
        clauses.append(func.lower(WebsiteUser.email) == email_clean)

    now = datetime.now(timezone.utc)
    users = (await db.execute(select(WebsiteUser).where(or_(*clauses)))).scalars().all()
    if users:
        for u in users:
            u.deleted_at = now
            u.is_active = False
    else:
        user_uid = f"USR-{digits[-6:]}" if digits else f"USR-{secrets.token_hex(4).upper()}"
        db.add(
            WebsiteUser(
                user_uid=user_uid,
                name="Website User",
                mobile=digits or None,
                email=email_clean or None,
                provider="whatsapp" if digits else "email",
                is_active=False,
                deleted_at=now,
            )
        )

    if digits:
        _OTP_STORE.pop(digits, None)

    await db.commit()
    return {
        "deleted": True,
        "deleted_at": now.isoformat(),
        "message": "Your account has been deleted.",
    }


@router.post("/properties/upload-image", status_code=status.HTTP_201_CREATED)
async def public_upload_property_image(
    file: UploadFile = File(...),
) -> Dict[str, Any]:
    """Upload and optimize a property image to WebP in R2 object storage (shared logic with Admin)."""
    return await optimize_and_store_property_image(file)


@router.get("/geocode/autocomplete", status_code=status.HTTP_200_OK)
async def public_geocode_autocomplete(
    q: str = Query(..., min_length=2, description="Address or locality search query"),
    city: Optional[str] = Query(None, description="Optional city bias (e.g. Alwar, Bhiwadi)"),
) -> Dict[str, Any]:
    """Public Google Places API (New v1) address & landmark autocomplete for website HeroSearch."""
    from app.api.v1.endpoints.properties import geocode_address_autocomplete

    return await geocode_address_autocomplete(q=q, city=city)


@router.get("/geocode/resolve", status_code=status.HTTP_200_OK)
async def public_geocode_resolve(
    place_id: Optional[str] = Query(None, description="Google Place ID"),
    address: Optional[str] = Query(None, description="Address string to geocode"),
) -> Dict[str, Any]:
    """Public Google Places / Geocoding resolver for website map & property search."""
    from app.api.v1.endpoints.properties import geocode_resolve_address

    return await geocode_resolve_address(place_id=place_id, address=address)


def _validate_expected_price_for_purpose(expected_price: float, purpose: int) -> None:
    """Enforce realistic minimum/maximum property price per purpose (Sale vs Rent/PG)."""
    min_price = 50_000 if purpose == 2 else 1_000
    purpose_label = "Sale" if purpose == 2 else ("PG" if purpose == 3 else "Rent")
    if expected_price < min_price:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Please enter a realistic expected price for {purpose_label} (minimum ₹{min_price:,}).",
        )
    if expected_price > 10_000_000_000:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Expected price exceeds the maximum allowed limit (₹1,000 Cr).",
        )


@router.post("/properties/submit", status_code=status.HTTP_201_CREATED)
async def submit_public_property(
    payload: PublicPropertySubmitRequest,
    db: AsyncSession = Depends(get_db),
    token_data: Dict[str, Any] = Depends(_verify_website_token),
) -> Dict[str, Any]:
    """Save a public owner property submission into tbl_property (and tbl_payingguest for PG) for admin verification."""
    token_mobile = str(token_data.get("mobile") or "").strip()
    if not token_mobile:
        verified_user = await _resolve_website_user_from_token(token_data, db)
        token_mobile = str(verified_user.mobile or "").strip()
    if not token_mobile:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your mobile number via OTP before submitting a property.",
        )
    mobile = _normalize_indian_mobile(token_mobile)

    _validate_expected_price_for_purpose(payload.expected_price, payload.property_type)

    if not (payload.locality or "").strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Please enter property locality / address.",
        )

    if not payload.quick_submit and payload.property_type != 3:
        try:
            area_num = float(payload.area or 0)
        except ValueError:
            area_num = 0.0
        if area_num <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Please enter property area (greater than 0).",
            )

    valid_images = [u.strip() for u in (payload.images or []) if u and u.strip()]
    if not payload.quick_submit and len(valid_images) < 1:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Please upload at least 1 photo of your property.",
        )

    # Spec Section 11 validations
    try:
        sup_val = float(payload.area or 0)
        carp_val = float(payload.carpet_area or 0)
        if sup_val > 0 and carp_val > 0 and carp_val >= sup_val:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Carpet area must be less than super area.",
            )
    except ValueError:
        pass

    if payload.total_floors > 0 and payload.floor_no and payload.floor_no.isdigit():
        if int(payload.floor_no) > payload.total_floors:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Property floor cannot exceed total floors.",
            )

    # WEB-021: Prevent duplicate property submission for same owner/type/locality/price within 24h
    import re as _slug_re
    dup_cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    mob_10 = mobile[-10:] if len(mobile) >= 10 else mobile
    dup_stmt = select(TblProperty).where(
        TblProperty.deleted_at.is_(None),
        TblProperty.recyclebin_status == 0,
        TblProperty.source_owner_mobile.in_([mobile, mob_10, f"+91{mob_10}"]),
        TblProperty.property_type == payload.property_type,
        TblProperty.looking_subcat_type == payload.looking_subcat_type,
        TblProperty.expected_price == payload.expected_price,
        TblProperty.created_date >= dup_cutoff,
    )
    if payload.draft_property_id:
        dup_stmt = dup_stmt.where(TblProperty.property_id != payload.draft_property_id)
    existing_dup = (await db.execute(dup_stmt)).scalars().first()
    if existing_dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This property appears to be already submitted ({existing_dup.propertyid_no}). Please check My Properties.",
        )

    slug_base = (payload.project_name or payload.sub_category_label or payload.locality or "property").lower()
    slug_clean = _slug_re.sub(r"[^a-z0-9]+", "-", slug_base).strip("-") or "property"

    desc_parts = [payload.description or ""]
    if payload.dimensions:
        desc_parts.append(f"Dimensions: {payload.dimensions}")
    if payload.storage_capacity_mt:
        desc_parts.append(f"Cold Storage Capacity: {payload.storage_capacity_mt} MT")
    if payload.sub_category_label:
        desc_parts.append(f"Sub-category: {payload.sub_category_label}")
    if payload.security_deposit:
        desc_parts.append(f"Security Deposit: ₹{payload.security_deposit}")
    if payload.maintenance_per_month:
        desc_parts.append(f"Maintenance: ₹{payload.maintenance_per_month}/month")
    if payload.available_from:
        desc_parts.append(f"Available From: {payload.available_from}")
    if payload.preferred_tenants:
        desc_parts.append(f"Preferred Tenants: {payload.preferred_tenants}")
    if payload.pets_allowed:
        desc_parts.append(f"Pets Allowed: {payload.pets_allowed}")
    if payload.non_veg_allowed:
        desc_parts.append(f"Non-Veg Allowed: {payload.non_veg_allowed}")
    if payload.pg_sharing:
        desc_parts.append(f"PG Sharing: {payload.pg_sharing}")
    if payload.whatsapp_opt_in:
        desc_parts.append("WhatsApp alerts opted-in")
    full_desc = " | ".join(p for p in desc_parts if p)

    prop: Optional[TblProperty] = None
    if payload.draft_property_id:
        existing_draft = (
            await db.execute(
                select(TblProperty).where(
                    TblProperty.property_id == payload.draft_property_id,
                    TblProperty.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if existing_draft and (
            existing_draft.source_owner_mobile == mobile
            or existing_draft.live_request_sent == 0
        ):
            prop = existing_draft

    if prop is not None:
        prop.property_type = payload.property_type
        prop.looking_type = 1 if payload.property_type == 3 else payload.looking_type
        prop.looking_subcat_type = payload.looking_subcat_type
        prop.project_name = payload.project_name or payload.pg_name or payload.sub_category_label
        loc_parts = [p for p in [payload.locality.strip(), payload.city.strip(), (payload.state or "").strip()] if p]
        prop.location = ", ".join(dict.fromkeys(loc_parts))
        prop.sublocality_address = payload.locality.strip()
        prop.nearby_area = payload.city.strip()
        if (payload.pincode or "").strip():
            prop.pincode = payload.pincode.strip()
        prop.location_lat = payload.location_lat
        prop.location_long = payload.location_long
        prop.noof_bhk = payload.noof_bhk
        prop.baathroom = payload.baathroom
        prop.balcony = payload.balcony
        prop.room = payload.room
        prop.kitchen = payload.kitchen
        prop.noof_floors = payload.total_floors
        prop.property_which_floors = payload.floor_no or "0"
        prop.area = payload.area or "0"
        prop.carpet_area = payload.carpet_area or "0"
        prop.area_unit = payload.area_unit
        prop.flooring = payload.flooring
        prop.facing = payload.facing
        prop.corner = payload.corner
        prop.property_ownership = payload.ownership
        prop.transaction_type = payload.transaction_type
        prop.possession_status = payload.possession_status
        prop.boundary = payload.boundary
        prop.width_facing_road = payload.road_width or "0"
        prop.shade = payload.shed
        prop.amenities = payload.amenities
        prop.images = ",".join(valid_images)
        prop.feature_furnished = 1 if payload.furnishing and payload.furnishing != "Unfurnished" else 0
        prop.furnished_type = payload.furnishing or "0"
        prop.expected_price = payload.expected_price
        prop.is_exclusive = 1 if payload.is_exclusive else 0
        prop.hide_owner_phone = 1 if payload.hide_owner_phone else 0
        prop.description = full_desc or None
        prop.live_request_sent = 1
        prop.source_type = payload.source_type
        prop.rentalallow_forid = payload.preferred_tenants or "0"
        prop.source_owner_name = payload.owner_name.strip()
        prop.source_owner_mobile = mobile
        prop.source_owner_email = (payload.owner_email or "").strip() or None
    else:
        from app.services.property_service import generate_property_id

        prop_code = await generate_property_id(db)
        slug = f"{slug_clean}-{prop_code.lower()}"
        prop = TblProperty(
            propertyid_no=prop_code,
            slug=slug,
            property_type=payload.property_type,
            looking_type=1 if payload.property_type == 3 else payload.looking_type,
            looking_subcat_type=payload.looking_subcat_type,
            project_name=payload.project_name or payload.pg_name or payload.sub_category_label,
            location=", ".join(dict.fromkeys([p for p in [payload.locality.strip(), payload.city.strip(), (payload.state or "").strip()] if p])),
            sublocality_address=payload.locality.strip(),
            nearby_area=payload.city.strip(),
            pincode=(payload.pincode or "").strip() or "0",
            location_lat=payload.location_lat,
            location_long=payload.location_long,
            noof_bhk=payload.noof_bhk,
            baathroom=payload.baathroom,
            balcony=payload.balcony,
            room=payload.room,
            kitchen=payload.kitchen,
            noof_floors=payload.total_floors,
            property_which_floors=payload.floor_no or "0",
            area=payload.area or "0",
            carpet_area=payload.carpet_area or "0",
            area_unit=payload.area_unit,
            flooring=payload.flooring,
            facing=payload.facing,
            corner=payload.corner,
            property_ownership=payload.ownership,
            transaction_type=payload.transaction_type,
            possession_status=payload.possession_status,
            boundary=payload.boundary,
            width_facing_road=payload.road_width or "0",
            shade=payload.shed,
            amenities=payload.amenities,
            images=",".join(valid_images),
            feature_furnished=1 if payload.furnishing and payload.furnishing != "Unfurnished" else 0,
            furnished_type=payload.furnishing or "0",
            expected_price=payload.expected_price,
            is_exclusive=1 if payload.is_exclusive else 0,
            hide_owner_phone=1 if payload.hide_owner_phone else 0,
            is_associate_listing=0,
            description=full_desc or None,
            verified_status=0,
            is_active=0,
            live_request_sent=1,
            source_type=payload.source_type,
            rentalallow_forid=payload.preferred_tenants or "0",
            source_owner_name=payload.owner_name.strip(),
            source_owner_mobile=mobile,
            source_owner_email=(payload.owner_email or "").strip() or None,
        )
        db.add(prop)
    await db.flush()

    # Auto-assign newly submitted property to an available Sales employee (round-robin)
    assigned_emp = None
    if not getattr(prop, "assigned_user_id", 0):
        try:
            from app.services.assignment_service import auto_assign_property_to_sales

            assigned_emp = await auto_assign_property_to_sales(prop, db)
        except Exception as exc:
            logger.warning("Auto-assignment skipped for %s: %s", prop.propertyid_no, exc)

    if payload.property_type == 3:
        pg = TblPayingGuest(
            property_id=prop.property_id,
            pg_name=payload.pg_name or payload.project_name or f"PG in {payload.locality.strip()}",
            gender=payload.pg_gender,
            room_type=payload.pg_room_type,
            food_option=payload.pg_food_option,
        )
        db.add(pg)

    await db.commit()
    await db.refresh(prop)

    try:
        from app.services.notifications.staff_notification_service import notify_staff

        prop_label = prop.project_name or prop.sublocality_address or prop.propertyid_no
        if assigned_emp is not None and int(prop.assigned_user_id or 0) > 0:
            await notify_staff(
                db,
                category="PROPERTY",
                event_type="PROPERTY_ASSIGNED",
                title=f"New Property Assigned ({prop.propertyid_no})",
                body=(
                    f"Public property {prop_label} in "
                    f"{prop.sublocality_address or prop.location or 'Alwar'} has been assigned to you."
                ),
                target_screen="PropertyForm",
                target_id=str(prop.property_id),
                payload={"propertyId": int(prop.property_id), "mode": "edit"},
                channel_id="propira_assignments",
                employee_pks=[int(prop.assigned_user_id)],
                allow_self=True,
            )

        await notify_staff(
            db,
            category="PROPERTY",
            event_type="WEBSITE_PROPERTY_SUBMITTED",
            title=f"Website Property Submitted ({prop.propertyid_no})",
            body=(
                f"{prop.source_owner_name or 'Owner'} submitted {prop_label} "
                f"in {prop.sublocality_address or 'Alwar'} for verification."
            ),
            target_screen="PropertyVerification",
            target_id=str(prop.property_id),
            payload={"propertyId": int(prop.property_id)},
            channel_id="propira_assignments",
            role_codes=["SUPER_ADMIN", "ADMIN", "MD"],
            exclude_employee_id=assigned_emp.employee_id if assigned_emp else None,
        )
        if db.in_transaction():
            await db.commit()
    except Exception as exc:
        logger.warning("Push notification dispatch failed in submit_public_property (%s): %s", prop.propertyid_no, exc)

    await cache_delete_prefix("pub:props:")
    await cache_delete_prefix("pub:prop:")

    if payload.whatsapp_opt_in:
        await SafetyGuardrailsService(db).register_consent(
            mobile=mobile,
            channel="WHATSAPP",
            is_opted_in=True,
            source="WEBSITE_PROPERTY_SUBMIT",
        )

    # Trigger WhatsApp Seller Completion nudge (seller_listing_nudge_v1) when quick-post has missing fields
    if mobile:
        try:
            score, missing = _compute_listing_completeness(prop)
            if missing:
                from app.services.ai.agents.whatsapp_agent import WhatsAppAgent

                wa_agent = WhatsAppAgent(db)
                await wa_agent.send_seller_completion_message(
                    mobile=mobile,
                    property_code=prop.propertyid_no,
                    title=prop.project_name or prop.sublocality_address or "Your Property",
                    missing_fields=missing,
                    completeness_score=score,
                )
        except Exception as exc:
            logger.warning("WhatsApp seller completion nudge failed on submit for %s: %s", prop.propertyid_no, exc)

    return {
        "submitted": True,
        "property_id": prop.property_id,
        "propertyid_no": prop.propertyid_no,
        "property_type": prop.property_type,
        "status": "Pending Admin Verification",
        "message": "Your property has been submitted to the Propira verification queue.",
    }


def _compute_listing_completeness(r: TblProperty, ser_images: Any = None) -> tuple[int, List[str]]:
    score = 0
    missing: List[str] = []

    # 1. Purpose & Category (10)
    if (r.property_type or 0) > 0:
        score += 10
    else:
        missing.append("Purpose")

    # 2. Locality (15)
    if (r.sublocality_address or "").strip():
        score += 15
    else:
        missing.append("Locality")

    # 3. Area (15)
    try:
        area_val = float(str(r.area or "0").strip() or 0)
    except (TypeError, ValueError):
        area_val = 0.0
    if area_val > 0:
        score += 15
    else:
        missing.append("Area")

    # 4. Expected Price (15)
    if _safe_float(r.expected_price, 0.0) > 0:
        score += 15
    else:
        missing.append("Price")

    # 5. Title / Project Name (10)
    if (r.project_name or "").strip():
        score += 10
    else:
        missing.append("Title")

    # 6. Map Location Pin (10)
    if (str(r.location_lat or "").strip() and str(r.location_long or "").strip()):
        score += 10
    else:
        missing.append("Map Pin")

    # 7. Specifications (10)
    has_specs = bool(
        _safe_int(r.noof_bhk, 0) > 0
        or _safe_int(r.feature_furnished, 0) > 0
        or (str(r.furnished_type or "").strip() not in ("", "0"))
        or (str(r.width_facing_road or "").strip() not in ("", "0"))
        or _safe_int(r.boundary, 0) > 0
        or _safe_int(r.corner, 0) > 0
        or _safe_int(r.facing, 0) > 0
        or (r.property_type == 3)
    )
    if has_specs:
        score += 10
    else:
        missing.append("Specifications")

    # 8. Description (5)
    if len((r.description or "").strip()) >= 20:
        score += 5
    else:
        missing.append("Description")

    # 9. Photos (10)
    has_photos = False
    if isinstance(ser_images, list) and len(ser_images) > 0:
        has_photos = True
    elif isinstance(ser_images, str) and ser_images.strip() not in ("", "[]"):
        has_photos = True
    elif (r.images or "").strip() not in ("", "[]"):
        has_photos = True
    if has_photos:
        score += 10
    else:
        missing.append("Photos")

    return min(score, 100), missing


@router.get("/my-properties", status_code=status.HTTP_200_OK)
async def list_owner_submitted_properties(
    token_data: Dict[str, Any] = Depends(_verify_website_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return properties submitted by the authenticated website user (verified via Bearer token)."""
    filters = [TblProperty.deleted_at.is_(None), TblProperty.recyclebin_status == 0]
    match_clauses = []
    mobile = str(token_data.get("mobile") or "").strip()
    email = str(token_data.get("email") or "").strip()
    if mobile:
        digits = "".join(ch for ch in mobile if ch.isdigit())
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        elif len(digits) == 11 and digits.startswith("0"):
            digits = digits[1:]
        if digits:
            variants = list({digits, f"91{digits}", f"+91{digits}", f"0{digits}"})
            match_clauses.append(TblProperty.source_owner_mobile.in_(variants))
    if email:
        match_clauses.append(TblProperty.source_owner_email == email)

    if not match_clauses:
        return {"total": 0, "items": []}

    stmt = (
        select(TblProperty)
        .where(*filters, or_(*match_clauses))
        .order_by(TblProperty.property_id.desc())
        .limit(50)
    )
    rows = list((await db.execute(stmt)).scalars().all())
    items = []
    for r in rows:
        try:
            item = _serialize_public_property(r, include_description=True)
            item["locality"] = r.sublocality_address or ""
            item["city"] = r.nearby_area or "Alwar"
            item["source_type"] = r.source_type
            item["hide_owner_phone"] = r.hide_owner_phone
            item["is_exclusive"] = r.is_exclusive
            item["verification_status"] = (
                "Live / Active"
                if (r.verified_status == 1 and r.is_active == 1)
                else "Draft"
                if (r.live_request_sent == 0 and r.verified_status == 0 and r.is_active == 0)
                else "Pending Admin Verification"
            )
            score, missing = _compute_listing_completeness(r, item.get("images"))
            item["completeness_score"] = score
            item["missing_fields"] = missing
            items.append(item)
        except Exception as row_err:
            logger.warning("Skipping malformed property_id=%s in /my-properties: %s", getattr(r, "property_id", None), row_err)
            continue

    return {"total": len(items), "items": items}


class SellerPropertyActionRequest(BaseModel):
    action: str = Field(..., description="pause | resume | mark_sold | edit")
    expected_price: Optional[float] = Field(None, ge=0)
    description: Optional[str] = None
    property_type: Optional[int] = None
    looking_type: Optional[int] = None
    looking_subcat_type: Optional[int] = None
    project_name: Optional[str] = None
    city: Optional[str] = None
    locality: Optional[str] = None
    location_lat: Optional[str] = None
    location_long: Optional[str] = None
    noof_bhk: Optional[int] = None
    baathroom: Optional[int] = None
    balcony: Optional[int] = None
    room: Optional[int] = None
    kitchen: Optional[int] = None
    total_floors: Optional[int] = None
    floor_no: Optional[str] = None
    area: Optional[str] = None
    carpet_area: Optional[str] = None
    area_unit: Optional[int] = None
    furnishing: Optional[str] = None
    flooring: Optional[int] = None
    facing: Optional[int] = None
    corner: Optional[int] = None
    ownership: Optional[int] = None
    transaction_type: Optional[int] = None
    possession_status: Optional[int] = None
    boundary: Optional[int] = None
    road_width: Optional[str] = None
    shed: Optional[str] = None
    amenities: Optional[str] = None
    images: Optional[List[str]] = None
    is_exclusive: Optional[bool] = None
    hide_owner_phone: Optional[bool] = None
    source_type: Optional[int] = None
    preferred_tenants: Optional[str] = None


def _assert_seller_owns_property(prop: TblProperty, token_data: Dict[str, Any]) -> None:
    raw_mobile = "".join(ch for ch in str(token_data.get("mobile") or "") if ch.isdigit())
    mobile = raw_mobile[-10:] if len(raw_mobile) >= 10 else raw_mobile
    email = str(token_data.get("email") or "").strip().lower()
    raw_owner = "".join(ch for ch in str(prop.source_owner_mobile or "") if ch.isdigit())
    owner_mobile = raw_owner[-10:] if len(raw_owner) >= 10 else raw_owner
    owner_email = str(prop.source_owner_email or "").strip().lower()
    owns_by_mobile = bool(mobile and owner_mobile and mobile == owner_mobile)
    owns_by_email = bool(email and owner_email and email == owner_email)
    if not (owns_by_mobile or owns_by_email):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not own this listing.")


@router.patch("/my-properties/{property_id}", status_code=status.HTTP_200_OK)
async def update_seller_property(
    property_id: int,
    payload: SellerPropertyActionRequest,
    token_data: Dict[str, Any] = Depends(_verify_website_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Allow an authenticated seller to pause, resume, mark sold, or update price/description."""
    prop = (
        await db.execute(
            select(TblProperty).where(
                TblProperty.property_id == property_id,
                TblProperty.deleted_at.is_(None),
                TblProperty.recyclebin_status == 0,
            )
        )
    ).scalar_one_or_none()
    if not prop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found.")
    _assert_seller_owns_property(prop, token_data)

    act = payload.action.lower().strip()
    if act == "pause":
        prop.is_active = 0
    elif act == "resume":
        prop.sold_status = 0
        if prop.verified_status == 1:
            prop.is_active = 1
        else:
            prop.live_request_sent = 1
    elif act == "mark_sold":
        prop.sold_status = 1
        prop.is_active = 0
    elif act == "edit":
        effective_purpose = payload.property_type if payload.property_type is not None else (prop.property_type or 2)
        if payload.expected_price is not None:
            _validate_expected_price_for_purpose(payload.expected_price, effective_purpose)
            prop.expected_price = payload.expected_price
        if payload.description is not None:
            prop.description = payload.description.strip() or prop.description
        if payload.property_type is not None:
            prop.property_type = payload.property_type
        if payload.looking_type is not None:
            prop.looking_type = payload.looking_type
        if payload.looking_subcat_type is not None:
            prop.looking_subcat_type = payload.looking_subcat_type
        if payload.project_name is not None:
            prop.project_name = payload.project_name.strip() or prop.project_name
        if payload.locality is not None or payload.city is not None:
            loc = (payload.locality if payload.locality is not None else prop.sublocality_address or "Alwar").strip()
            cty = (payload.city if payload.city is not None else prop.nearby_area or "Alwar").strip()
            prop.sublocality_address = loc
            prop.nearby_area = cty
            prop.location = f"{loc}, {cty}"
        if payload.location_lat is not None:
            prop.location_lat = payload.location_lat
        if payload.location_long is not None:
            prop.location_long = payload.location_long
        if payload.noof_bhk is not None:
            prop.noof_bhk = payload.noof_bhk
        if payload.baathroom is not None:
            prop.baathroom = payload.baathroom
        if payload.balcony is not None:
            prop.balcony = payload.balcony
        if payload.room is not None:
            prop.room = payload.room
        if payload.kitchen is not None:
            prop.kitchen = payload.kitchen
        if payload.total_floors is not None:
            prop.noof_floors = payload.total_floors
        if payload.floor_no is not None:
            prop.property_which_floors = payload.floor_no
        if payload.area is not None:
            prop.area = payload.area
        if payload.carpet_area is not None:
            prop.carpet_area = payload.carpet_area
        if payload.area_unit is not None:
            prop.area_unit = payload.area_unit
        if payload.furnishing is not None:
            prop.furnished_type = payload.furnishing or "0"
            prop.feature_furnished = 1 if payload.furnishing and payload.furnishing != "Unfurnished" else 0
        if payload.flooring is not None:
            prop.flooring = payload.flooring
        if payload.facing is not None:
            prop.facing = payload.facing
        if payload.corner is not None:
            prop.corner = payload.corner
        if payload.ownership is not None:
            prop.property_ownership = payload.ownership
        if payload.transaction_type is not None:
            prop.transaction_type = payload.transaction_type
        if payload.possession_status is not None:
            prop.possession_status = payload.possession_status
        if payload.boundary is not None:
            prop.boundary = payload.boundary
        if payload.road_width is not None:
            prop.width_facing_road = payload.road_width
        if payload.shed is not None:
            prop.shade = payload.shed
        if payload.amenities is not None:
            prop.amenities = payload.amenities
        if payload.images is not None:
            valid_imgs = [u.strip() for u in payload.images if u and u.strip()]
            prop.images = ",".join(valid_imgs)
        if payload.is_exclusive is not None:
            prop.is_exclusive = 1 if payload.is_exclusive else 0
        if payload.hide_owner_phone is not None:
            prop.hide_owner_phone = 1 if payload.hide_owner_phone else 0
        if payload.source_type is not None:
            prop.source_type = payload.source_type
        if payload.preferred_tenants is not None:
            prop.rentalallow_forid = payload.preferred_tenants or "0"
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid action.")

    prop.modified_date = datetime.now(timezone.utc)
    await db.commit()
    await cache_delete_prefix("pub:")
    return {"updated": True, "property_id": prop.property_id, "action": act}


@router.delete("/my-properties/{property_id}", status_code=status.HTTP_200_OK)
async def delete_seller_property(
    property_id: int,
    token_data: Dict[str, Any] = Depends(_verify_website_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Allow an authenticated seller to delete (soft-delete) their own listing."""
    prop = (
        await db.execute(
            select(TblProperty).where(
                TblProperty.property_id == property_id,
                TblProperty.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if not prop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found.")
    _assert_seller_owns_property(prop, token_data)

    prop.deleted_at = datetime.now(timezone.utc)
    prop.recyclebin_status = 1
    prop.is_active = 0
    await db.commit()
    await cache_delete_prefix("pub:")
    return {"deleted": True, "property_id": prop.property_id}


def _last10_digits(raw: Optional[str]) -> str:
    digits = "".join(ch for ch in str(raw or "") if ch.isdigit())
    return digits[-10:] if len(digits) >= 10 else digits


@router.get("/my-enquiries", status_code=status.HTTP_200_OK)
async def list_seller_property_enquiries(
    token_data: Dict[str, Any] = Depends(_verify_website_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return tenant enquiries/callbacks ONLY for rental property owners within the free rental listing limit.

    Sale property sellers never receive direct buyer inquiries here — Propira's team manages sale deals directly.
    """
    from app.models.settings import SystemSetting

    # Load configured free rental listing limit (defaults to 3)
    free_rental_limit = 3
    try:
        limit_setting = (
            await db.execute(
                select(SystemSetting).where(SystemSetting.setting_key == "listing_limits")
            )
        ).scalar_one_or_none()
        if limit_setting and isinstance(limit_setting.setting_value, dict):
            raw_limit = limit_setting.setting_value.get("free_owner_listings")
            if isinstance(raw_limit, (int, float)) and int(raw_limit) > 0:
                free_rental_limit = int(raw_limit)
    except Exception:
        free_rental_limit = 3

    match_clauses = []
    mobile10 = _last10_digits(token_data.get("mobile"))
    email = str(token_data.get("email") or "").strip().lower()
    if mobile10:
        match_clauses.append(
            or_(
                TblProperty.source_owner_mobile == mobile10,
                TblProperty.source_owner_mobile == f"91{mobile10}",
            )
        )
    if email:
        match_clauses.append(func.lower(TblProperty.source_owner_email) == email)

    if not match_clauses:
        return {
            "eligible": False,
            "rental_count": 0,
            "free_rental_limit": free_rental_limit,
            "total": 0,
            "items": [],
        }

    # Only consider rental properties (property_type == 1)
    prop_rows = list(
        (
            await db.execute(
                select(TblProperty).where(
                    TblProperty.deleted_at.is_(None),
                    TblProperty.recyclebin_status == 0,
                    TblProperty.property_type == 1,
                    or_(*match_clauses),
                )
            )
        )
        .scalars()
        .all()
    )
    rental_count = len(prop_rows)
    if rental_count == 0 or rental_count > free_rental_limit:
        return {
            "eligible": False,
            "rental_count": rental_count,
            "free_rental_limit": free_rental_limit,
            "total": 0,
            "items": [],
        }

    prop_by_id: Dict[int, TblProperty] = {p.property_id: p for p in prop_rows}
    prop_by_code: Dict[str, TblProperty] = {
        p.propertyid_no.strip().upper(): p
        for p in prop_rows
        if p.propertyid_no and p.propertyid_no.strip()
    }
    prop_ids = list(prop_by_id.keys())
    prop_codes = [p.propertyid_no.strip() for p in prop_rows if p.propertyid_no and p.propertyid_no.strip()]

    cb_filters = [TblCallback.deleted_at.is_(None)]
    cb_match = [TblCallback.property_id.in_(prop_ids)]
    if prop_codes:
        cb_match.append(TblCallback.property_code.in_(prop_codes))
    cb_rows = list(
        (
            await db.execute(
                select(TblCallback)
                .where(*cb_filters, or_(*cb_match))
                .order_by(TblCallback.created_date.desc())
                .limit(200)
            )
        )
        .scalars()
        .all()
    )

    lead_rows: List[Lead] = []
    inq_rows: List[WebsiteInquiry] = []
    if prop_codes:
        lead_rows = list(
            (
                await db.execute(
                    select(Lead)
                    .where(Lead.related_listing_id.in_(prop_codes))
                    .order_by(Lead.created_at.desc())
                    .limit(200)
                )
            )
            .scalars()
            .all()
        )
        inq_rows = list(
            (
                await db.execute(
                    select(WebsiteInquiry)
                    .where(
                        WebsiteInquiry.deleted_at.is_(None),
                        WebsiteInquiry.related_property_code.in_(prop_codes),
                    )
                    .order_by(WebsiteInquiry.created_at.desc())
                    .limit(200)
                )
            )
            .scalars()
            .all()
        )

    def _prop_meta(pid: Optional[int], pcode: Optional[str]) -> Dict[str, Any]:
        prop = None
        if pid and pid in prop_by_id:
            prop = prop_by_id[pid]
        elif pcode and pcode.strip().upper() in prop_by_code:
            prop = prop_by_code[pcode.strip().upper()]
        if not prop:
            return {
                "property_id": pid,
                "property_code": pcode or "",
                "property_title": pcode or "Your Property",
                "locality": "",
                "slug": "",
            }
        ser = _serialize_public_property(prop, include_description=False)
        return {
            "property_id": prop.property_id,
            "property_code": prop.propertyid_no or "",
            "property_title": ser.get("title") or prop.project_name or prop.propertyid_no or "Property",
            "locality": prop.sublocality_address or prop.nearby_area or "Alwar",
            "slug": ser.get("slug") or "",
        }

    items: List[Dict[str, Any]] = []
    seen_keys = set()

    for cb in cb_rows:
        meta = _prop_meta(cb.property_id, cb.property_code)
        m10 = _last10_digits(cb.mobile_number)
        dedup_key = (m10, (meta["property_code"] or str(meta["property_id"] or "")).upper())
        if m10 and dedup_key in seen_keys:
            continue
        if m10:
            seen_keys.add(dedup_key)
        items.append(
            {
                "id": f"cb-{cb.callback_id}",
                "source_kind": "Callback",
                "enquirer_name": cb.name,
                "enquirer_mobile": m10 or cb.mobile_number,
                "enquirer_email": None,
                "message": cb.message or "",
                "status": CALLBACK_STATUSES.get(cb.lead_status, "New"),
                "created_at": cb.created_date.isoformat() if cb.created_date else None,
                **meta,
            }
        )

    for ld in lead_rows:
        meta = _prop_meta(None, ld.related_listing_id)
        m10 = _last10_digits(ld.mobile)
        dedup_key = (m10, (meta["property_code"] or "").upper())
        if m10 and dedup_key in seen_keys:
            continue
        if m10:
            seen_keys.add(dedup_key)
        items.append(
            {
                "id": f"lead-{ld.lead_id}",
                "source_kind": "Property Enquiry",
                "enquirer_name": ld.full_name,
                "enquirer_mobile": m10 or ld.mobile,
                "enquirer_email": ld.email,
                "message": ld.notes or ld.preferred_locality or "",
                "status": (ld.stage or "NEW").replace("_", " ").title(),
                "created_at": ld.created_at.isoformat() if ld.created_at else None,
                **meta,
            }
        )

    for inq in inq_rows:
        meta = _prop_meta(None, inq.related_property_code)
        m10 = _last10_digits(inq.mobile)
        dedup_key = (m10, (meta["property_code"] or "").upper())
        if m10 and dedup_key in seen_keys:
            continue
        if m10:
            seen_keys.add(dedup_key)
        det = inq.details if isinstance(inq.details, dict) else {}
        items.append(
            {
                "id": f"inq-{inq.id}",
                "source_kind": (inq.inquiry_type or "INQUIRY").replace("_", " ").title(),
                "enquirer_name": inq.full_name,
                "enquirer_mobile": m10 or inq.mobile,
                "enquirer_email": inq.email,
                "message": str(det.get("message") or det.get("notes") or ""),
                "status": (inq.status or "NEW").replace("_", " ").title(),
                "created_at": inq.created_at.isoformat() if inq.created_at else None,
                **meta,
            }
        )

    items.sort(key=lambda x: x.get("created_at") or "", reverse=True)
    return {
        "eligible": True,
        "rental_count": rental_count,
        "free_rental_limit": free_rental_limit,
        "total": len(items),
        "items": items,
    }


@router.get("/locality-rates", status_code=status.HTTP_200_OK)
async def get_public_locality_rates(
    locality: Optional[str] = Query(None, description="Optional locality filter"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Compute colony-wise average price per Sq.Ft. and per Gaj from active Sale listings."""
    loc_filter = (locality or "").strip()
    cache_key = f"pub:locrates:{loc_filter.lower()}"
    cached = await cache_get_json(cache_key)
    if cached is not None:
        return cached

    stmt = select(
        TblProperty.sublocality_address,
        TblProperty.location,
        TblProperty.expected_price,
        TblProperty.area,
        TblProperty.area_unit,
    ).where(
        TblProperty.deleted_at.is_(None),
        TblProperty.recyclebin_status == 0,
        TblProperty.verified_status == 1,
        TblProperty.is_active == 1,
        TblProperty.sold_status == 0,
        TblProperty.property_type == 2,
        TblProperty.expected_price > 0,
    )
    rows = (await db.execute(stmt)).all()
    unit_to_sqft = {0: 1.0, 1: 1.0, 2: 9.0, 3: 9.0, 4: 10.7639, 5: 43560.0, 6: 27225.0}

    grouped: Dict[str, Dict[str, Any]] = {}
    for subloc, loc, price, area_str, area_unit in rows:
        colony_raw = (subloc or (loc or "").split(",")[0] or "Alwar").strip()
        if not colony_raw:
            colony_raw = "Alwar"
        if loc_filter and loc_filter.lower() not in colony_raw.lower() and colony_raw.lower() not in loc_filter.lower():
            continue
        try:
            area_val = float(str(area_str or "0").replace(",", "").strip())
            sqft = area_val * unit_to_sqft.get(int(area_unit or 1), 1.0)
        except (ValueError, TypeError):
            sqft = 0.0
        if sqft <= 0:
            continue
        ppsqft = float(price) / sqft
        bucket = grouped.setdefault(
            colony_raw.lower(),
            {
                "locality": colony_raw,
                "sqft_rates": [],
                "prices": [],
            },
        )
        bucket["sqft_rates"].append(ppsqft)
        bucket["prices"].append(float(price))

    items = []
    for bucket in grouped.values():
        rates = bucket["sqft_rates"]
        prices = bucket["prices"]
        exact_avg_sqft = sum(rates) / len(rates)
        items.append(
            {
                "locality": bucket["locality"],
                "avg_per_sqft": round(exact_avg_sqft),
                "avg_per_gaj": round(exact_avg_sqft * 9),
                "min_price": round(min(prices)),
                "max_price": round(max(prices)),
                "listing_count": len(rates),
            }
        )
    items.sort(key=lambda x: (-x["listing_count"], x["locality"]))
    payload = {"total": len(items), "items": items}
    await cache_set_json(cache_key, payload, ttl_seconds=120)
    return payload


# ---------------------------------------------------------------------------
# Authenticated Website Member Account: Profile, Wishlist & Alerts
# ---------------------------------------------------------------------------

async def _resolve_website_user_from_token(
    token_data: Dict[str, Any],
    db: AsyncSession,
) -> WebsiteUser:
    uid = str(token_data.get("uid") or "").strip()
    mobile = str(token_data.get("mobile") or "").strip()
    email = str(token_data.get("email") or "").strip().lower()

    clauses = []
    if uid:
        clauses.append(WebsiteUser.user_uid == uid)
    if mobile:
        clauses.append(WebsiteUser.mobile == mobile)
    if email:
        clauses.append(func.lower(WebsiteUser.email) == email)

    user: Optional[WebsiteUser] = None
    if clauses:
        user = (
            await db.execute(
                select(WebsiteUser).where(or_(*clauses), WebsiteUser.deleted_at.is_(None)).limit(1)
            )
        ).scalar_one_or_none()

    if not user:
        fallback_uid = uid or f"USR-{secrets.token_hex(4).upper()}"
        user = WebsiteUser(
            user_uid=fallback_uid,
            name="Propira Member",
            mobile=mobile or None,
            email=email or None,
            city="Alwar, Rajasthan",
            gender="Not Specified",
            user_role="BUYER",
            provider="whatsapp" if mobile else "google",
            is_active=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
    return user


def _parse_json_list(raw: Optional[str]) -> list:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _serialize_website_user(u: WebsiteUser) -> Dict[str, Any]:
    return {
        "id": u.user_uid,
        "name": u.name,
        "mobile": u.mobile or "",
        "email": u.email or "",
        "city": u.city or "Alwar, Rajasthan",
        "gender": u.gender or "Not Specified",
        "avatarUrl": getattr(u, "avatar_url", None) or "",
        "user_role": getattr(u, "user_role", "BUYER") or "BUYER",
        "provider": u.provider or "whatsapp",
        "whatsapp_verified": bool(u.mobile),
    }


_DEFAULT_NOTIFICATION_PREFS: Dict[str, bool] = {
    "whatsapp_alerts": True,
    "email_alerts": True,
    "in_app_alerts": True,
    "price_drop_alerts": True,
    "new_enquiry_alerts": True,
}


def _parse_notification_prefs(raw: Optional[str]) -> Dict[str, bool]:
    prefs = dict(_DEFAULT_NOTIFICATION_PREFS)
    if not raw:
        return prefs
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            for k in prefs:
                if k in parsed:
                    prefs[k] = bool(parsed[k])
    except Exception:
        pass
    return prefs


@router.get("/account/state", status_code=status.HTTP_200_OK)
async def get_website_account_state(
    db: AsyncSession = Depends(get_db),
    token_data: Dict[str, Any] = Depends(_verify_website_token),
) -> Dict[str, Any]:
    u = await _resolve_website_user_from_token(token_data, db)
    wishlist_ids = [int(x) for x in _parse_json_list(u.wishlist_json) if isinstance(x, (int, float)) or str(x).isdigit()]
    alerts = _parse_json_list(u.alerts_json)
    notifications: List[Dict[str, Any]] = []
    for alert in alerts:
        if not isinstance(alert, dict):
            continue
        matches = alert.get("matches")
        if not isinstance(matches, list):
            continue
        for m in matches:
            if not isinstance(m, dict):
                continue
            pid = m.get("property_id")
            notifications.append(
                {
                    "id": int(f"{alert.get('id', 1)}{pid or 0}") if str(pid or "").isdigit() else int(datetime.now(timezone.utc).timestamp() * 1000),
                    "title": f"Matching Property Live: {m.get('title') or 'New Listing'}",
                    "desc": f"{m.get('locality') or alert.get('locality') or 'Alwar'} • Ref {m.get('property_code') or pid}",
                    "time": str(m.get("matched_at") or "Recently")[:10],
                    "unread": True,
                }
            )
    return {
        "user": _serialize_website_user(u),
        "wishlist_ids": wishlist_ids,
        "alerts": alerts,
        "notifications": notifications,
        "notification_prefs": _parse_notification_prefs(getattr(u, "notification_prefs_json", None)),
    }


class NotificationPrefsPatchRequest(BaseModel):
    whatsapp_alerts: Optional[bool] = None
    email_alerts: Optional[bool] = None
    in_app_alerts: Optional[bool] = None
    price_drop_alerts: Optional[bool] = None
    new_enquiry_alerts: Optional[bool] = None


@router.patch("/account/notification-settings", status_code=status.HTTP_200_OK)
async def update_website_notification_settings(
    payload: NotificationPrefsPatchRequest,
    db: AsyncSession = Depends(get_db),
    token_data: Dict[str, Any] = Depends(_verify_website_token),
) -> Dict[str, Any]:
    u = await _resolve_website_user_from_token(token_data, db)
    current = _parse_notification_prefs(getattr(u, "notification_prefs_json", None))
    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        if k in current and v is not None:
            current[k] = bool(v)
    u.notification_prefs_json = json.dumps(current)
    await db.commit()
    return {"status": "success", "notification_prefs": current}


class ProfilePatchRequest(BaseModel):
    name: Optional[str] = Field(None, max_length=150)
    email: Optional[str] = Field(None, max_length=255)
    city: Optional[str] = Field(None, max_length=120)
    gender: Optional[str] = Field(None, max_length=40)
    mobile: Optional[str] = Field(None, max_length=20)
    user_role: Optional[str] = Field(None, max_length=32)
    avatar_url: Optional[str] = Field(None, max_length=500)


@router.patch("/account/profile", status_code=status.HTTP_200_OK)
async def update_website_account_profile(
    payload: ProfilePatchRequest,
    db: AsyncSession = Depends(get_db),
    token_data: Dict[str, Any] = Depends(_verify_website_token),
) -> Dict[str, Any]:
    u = await _resolve_website_user_from_token(token_data, db)
    if payload.name is not None and payload.name.strip():
        u.name = payload.name.strip()[:150]
    if payload.email is not None:
        u.email = payload.email.strip()[:255] or None
    if payload.city is not None:
        u.city = payload.city.strip()[:120] or "Alwar, Rajasthan"
    if payload.gender is not None:
        u.gender = payload.gender.strip()[:40] or "Not Specified"
    if payload.mobile is not None and payload.mobile.strip():
        normalized_mobile = _normalize_indian_mobile(payload.mobile)
        existing_phone = (
            await db.execute(
                select(WebsiteUser).where(
                    WebsiteUser.mobile == normalized_mobile,
                    WebsiteUser.id != u.id,
                )
            )
        ).scalar_one_or_none()
        if existing_phone:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This mobile number is already registered with another account.",
            )
        u.mobile = normalized_mobile
    if payload.user_role is not None and payload.user_role.strip():
        u.user_role = _normalize_website_user_role(payload.user_role)
    if payload.avatar_url is not None:
        u.avatar_url = payload.avatar_url.strip()[:500] or None
    await db.commit()
    await db.refresh(u)
    return {"status": "success", "user": _serialize_website_user(u)}


class WishlistToggleRequest(BaseModel):
    property_id: int = Field(..., gt=0)


@router.post("/account/wishlist/toggle", status_code=status.HTTP_200_OK)
async def toggle_website_wishlist(
    payload: WishlistToggleRequest,
    db: AsyncSession = Depends(get_db),
    token_data: Dict[str, Any] = Depends(_verify_website_token),
) -> Dict[str, Any]:
    u = await _resolve_website_user_from_token(token_data, db)
    current = [int(x) for x in _parse_json_list(u.wishlist_json) if isinstance(x, (int, float)) or str(x).isdigit()]
    pid = int(payload.property_id)
    if pid in current:
        nxt = [x for x in current if x != pid]
    else:
        nxt = [pid, *current]
    u.wishlist_json = json.dumps(nxt)
    await db.commit()
    return {"status": "success", "wishlist_ids": nxt}


class AccountAlertCreateRequest(BaseModel):
    requirement: str = Field(..., min_length=2, max_length=255)
    locality: str = Field(..., min_length=2, max_length=150)
    budget: str = Field(default="Flexible", max_length=80)


@router.post("/account/alerts", status_code=status.HTTP_201_CREATED)
async def create_website_account_alert(
    payload: AccountAlertCreateRequest,
    db: AsyncSession = Depends(get_db),
    token_data: Dict[str, Any] = Depends(_verify_website_token),
) -> Dict[str, Any]:
    u = await _resolve_website_user_from_token(token_data, db)
    alerts = _parse_json_list(u.alerts_json)
    new_alert = {
        "id": int(datetime.now(timezone.utc).timestamp() * 1000),
        "requirement": payload.requirement.strip(),
        "locality": payload.locality.strip(),
        "budget": payload.budget.strip() or "Flexible",
        "createdAt": datetime.now(timezone.utc).strftime("%d %b %Y"),
    }
    alerts = [new_alert, *alerts][:30]
    u.alerts_json = json.dumps(alerts)
    await db.commit()
    return {"status": "success", "alert": new_alert, "alerts": alerts}


# ---------------------------------------------------------------------------
# AI Auto-Fill Property Parser (Website Post Wizard & CRM Property Form)
# ---------------------------------------------------------------------------

class PublicPropertyAIParseRequest(BaseModel):
    text: str = Field(..., min_length=3, max_length=1500)


_AI_LOCALITIES = [
    "Shivaji Park",
    "Hasan Khan Mewati Nagar",
    "Matsya Industrial Area",
    "RIICO Industrial Area",
    "Bhagat Singh Circle",
    "Kala Kuan Housing Board",
    "Tijara Road",
    "Alwar Bypass",
    "Scheme No. 1",
    "Scheme No. 2",
    "Scheme No. 3",
    "Scheme No. 4",
    "Scheme No. 5",
    "Scheme No. 6",
    "Scheme No. 7",
    "Scheme No. 8",
    "Scheme No. 9",
    "Scheme No. 10",
    "Scheme 1",
    "Scheme 2",
    "Scheme 3",
    "Scheme 4",
    "Scheme 5",
    "Scheme 6",
    "Scheme 7",
    "Scheme 8",
    "Scheme 9",
    "Scheme 10",
    "Aravali Vihar",
    "Kala Kuan",
    "Vaishali Nagar",
    "Malviya Nagar",
    "Shastri Nagar",
    "Lajpat Nagar",
    "Surya Nagar",
    "Budh Vihar",
    "Motidungri",
    "Moti Dungri",
    "Mannaka",
    "Daudpur",
    "Station Road",
    "Road No. 2",
    "Nangli Circle",
    "Hope Circus",
    "Bhagwanpura",
    "Tapukara",
    "Bhiwadi",
    "Neemrana",
    "Behror",
    "Tijara",
    "Ramgarh",
    "Rajgarh",
    "Kishangarh Bas",
    "Shahjahanpur",
    "Kotputli",
    "MIA",
    "RIICO",
    "Jaipur Road",
    "Jaipur",
    "Alwar",
]


@router.post("/properties/ai-parse", status_code=status.HTTP_200_OK)
async def ai_parse_property_text(payload: PublicPropertyAIParseRequest) -> Dict[str, Any]:
    """Parse a natural-language (English/Hinglish/Hindi) property description into structured fields."""
    import re
    from app.services.ai.llm_client import AIClientService as LLMClient

    raw = payload.text.strip()
    lower = raw.lower()

    # 1. Purpose: 1=Rent, 2=Sell/Buy, 3=PG — ONLY set if explicitly mentioned (never assume)
    property_type: Optional[int] = None
    if re.search(r"\b(pg|paying guest|hostel|co-?living)\b|पीजी|पेइंग\s*गेस्ट|हॉस्टल", lower):
        property_type = 3
    elif re.search(r"\b(rent|kiraye|kiraya|lease|to-?let|on rent|for rent)\b|किराए|किराया|रेंट", lower):
        property_type = 1
    elif re.search(r"\b(sale|sell|buy|bechna|bech|bikri|purchase|resale|for sale)\b|बिक्री|बेचना|बेचने|सेल|खरीद", lower):
        property_type = 2

    # 2. Category & Sub-category — ONLY set if explicitly mentioned (never assume Flat/Plot)
    looking_type: Optional[int] = None
    looking_subcat_type: Optional[int] = None
    sub_label = ""

    if re.search(r"\b(farmhouse|farm house)\b|फार्म\s*हाउस|फार्महाउस", lower):
        looking_type, looking_subcat_type, sub_label = 3, 9, "Farmhouse"
    elif re.search(r"\b(agri|agricultural|kheti|farmland|krishi)\b|खेती|कृषि", lower):
        looking_type, looking_subcat_type, sub_label = 3, 8, "Agricultural Land"
    elif re.search(r"\b(cold storage)\b|कोल्ड\s*स्टोरेज", lower):
        looking_type, looking_subcat_type, sub_label = 4, 12, "Cold Storage"
    elif re.search(r"\b(warehouse|godown|shed)\b|गोदाम|वेयरहाउस", lower):
        looking_type, looking_subcat_type, sub_label = 4, 10, "Warehouse"
    elif re.search(r"\b(factory)\b|फैक्ट्री|कारखाना", lower):
        looking_type, looking_subcat_type, sub_label = 4, 13, "Factory"
    elif re.search(r"\b(industrial plot|riico plot)\b|इंडस्ट्रियल\s*प्लॉट", lower):
        looking_type, looking_subcat_type, sub_label = 4, 11, "Industrial Plot"
    elif re.search(r"\b(commercial plot|commercial land)\b|कमर्शियल\s*प्लॉट", lower):
        looking_type, looking_subcat_type, sub_label = 2, 7, "Commercial Plot"
    elif re.search(r"\b(shop|showroom|dukan|dukkan)\b|दुकान|शोरूम", lower):
        looking_type, looking_subcat_type, sub_label = 2, 6, "Shop"
    elif re.search(r"\b(office|commercial space)\b|ऑफिस|दफ्तर", lower):
        looking_type, looking_subcat_type, sub_label = 2, 5, "Office"
    elif re.search(r"\b(builder floor|independent floor)\b|बिल्डर\s*फ्लोर", lower):
        looking_type, looking_subcat_type, sub_label = 1, 4, "Builder Floor"
    elif re.search(r"\b(flat|apartment)\b|फ्लैट|अपार्टमेंट", lower):
        looking_type, looking_subcat_type, sub_label = 1, 1, "Flat"
    elif re.search(r"\b(villa|independent house|kothi|duplex|makan|ghar|house|bungalow)\b|मकान|घर|कोठी|विला", lower):
        looking_type, looking_subcat_type, sub_label = 1, 2, "Independent House"
    elif re.search(r"\b(plot|land|zameen|jamin)\b|प्लॉट|प्लाट|जमीन|ज़मीन", lower):
        looking_type, looking_subcat_type, sub_label = 1, 3, "Plot"
    elif re.search(r"\b(commercial)\b|कमर्शियल", lower):
        looking_type = 2
    elif re.search(r"\b(industrial)\b|इंडस्ट्रियल", lower):
        looking_type = 4
    elif re.search(r"\b(residential)\b|आवासीय|रेजिडेंशियल", lower):
        looking_type = 1

    is_plot = looking_subcat_type in (3, 7, 8, 11)

    # 3. BHK, Rooms, Bathrooms, Balconies, Kitchen, Floors
    noof_bhk = 0
    if not is_plot and property_type != 3:
        bhk_m = re.search(r"\b([1-9])\s*(?:bhk|bed|bedroom|rk)\b", lower)
        if bhk_m:
            noof_bhk = int(bhk_m.group(1))
            if looking_type is None:
                looking_type = 1

    room_m = re.search(r"\b(\d+)\s*(?:rooms?|kamre|kamra)\b", lower)
    room_cnt = int(room_m.group(1)) if room_m else 0

    bath_m = re.search(r"\b(\d+)\s*(?:bath(?:room)?s?|washroom|toilet)\b", lower)
    bath_cnt = int(bath_m.group(1)) if bath_m else 0

    balc_m = re.search(r"\b(\d+)\s*(?:balcon(?:y|ies))\b", lower)
    balc_cnt = int(balc_m.group(1)) if balc_m else 0

    kit_m = re.search(r"\b(\d+)\s*(?:kitchen|rasoi)\b", lower)
    kit_cnt = int(kit_m.group(1)) if kit_m else (1 if re.search(r"\b(kitchen|modular kitchen)\b", lower) else 0)

    total_floors = 0
    floor_no = ""
    tf_m = re.search(r"\b(\d+)\s*(?:floors?|manzil|storey|story)\b", lower)
    if tf_m:
        total_floors = int(tf_m.group(1))
    fl_m = re.search(r"\b(ground|first|second|third|fourth|1st|2nd|3rd|4th|5th|\d+)(?:\s*floor)\b", lower)
    if fl_m:
        fl_map = {"ground": "0", "first": "1", "1st": "1", "second": "2", "2nd": "2", "third": "3", "3rd": "3", "fourth": "4", "4th": "4", "5th": "5"}
        floor_no = fl_map.get(fl_m.group(1), fl_m.group(1))

    # 4. Area & Unit (1=Sq.Ft, 2=Gaj/Sq.Yd, 4=Sq.Meter, 5=Acre, 6=Bigha)
    area = ""
    area_unit: Optional[int] = None
    regex_area_unit_matched = False
    area_m = re.search(
        r"(\d+(?:\.\d+)?)\s*(?:"
        r"(square\s*yards?|sq\.?\s*yards?|sq\.?\s*yds?|sqyd|yards?|varg\s*gaj|varggaj|varg\s*gaz|varggaz|gaj|gaz|bighas?|acres?|square\s*meters?|sq\.?\s*meters?|sqm|sq\.?\s*m|square\s*feet|square\s*foot|sq\.?\s*feet|sq\.?\s*ft|sqft)\b"
        r"|(वर्ग\s*गज|वर्गगज|गज़|गज|बीघा|एकड़|एकड|वर्ग\s*मीटर|वर्गमीटर|वर्ग\s*फीट|वर्ग\s*फुट|वर्गफीट|वर्गफुट)"
        r")",
        lower,
    )
    if area_m:
        area = area_m.group(1)
        raw_u = (area_m.group(2) or area_m.group(3) or "").replace(".", "").replace(" ", "")
        if raw_u in (
            "gaj", "gaz", "varghaj", "varghaz", "varaggaj", "varggaj", "varggaz",
            "sqyd", "sqyds", "yard", "yards", "sqyard", "sqyards", "squareyard", "squareyards",
            "वर्गगज", "गज", "गज़",
        ):
            area_unit = 2
            regex_area_unit_matched = True
        elif raw_u in ("bigha", "bighas", "बीघा"):
            area_unit = 6
            regex_area_unit_matched = True
        elif raw_u in ("acre", "acres", "एकड़", "एकड"):
            area_unit = 5
            regex_area_unit_matched = True
        elif raw_u in ("sqm", "sqmeter", "sqmeters", "squaremeter", "squaremeters", "वर्गमीटर"):
            area_unit = 4
            regex_area_unit_matched = True
        else:
            area_unit = 1
            regex_area_unit_matched = True

    # 5. Expected Price
    expected_price = 0.0
    cr_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:cr|crore|crores)\b", lower)
    lac_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|l)\b", lower)
    k_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:k|hazar|hazaar|thousand)\b", lower)
    if cr_m:
        expected_price = round(float(cr_m.group(1)) * 10_000_000)
    elif lac_m:
        expected_price = round(float(lac_m.group(1)) * 100_000)
    elif k_m:
        expected_price = round(float(k_m.group(1)) * 1_000)
    else:
        num_m = re.search(r"(?:₹|rs\.?|inr|price|rent)?\s*(\d{4,9})\b", lower)
        if num_m:
            val = float(num_m.group(1))
            if str(int(val)) != area:
                expected_price = val

    # 6. Road Width, Boundary, Corner, Furnishing, Facing, Ownership, Transaction, Possession
    road_width = ""
    road_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:ft|feet|foot)?\s*road\b", lower)
    if road_m:
        road_width = road_m.group(1)

    boundary = 1 if re.search(r"\b(boundary|fenced|char\s*diwari|wall)\b", lower) else 0
    corner = 1 if re.search(r"\bcorner\b", lower) else 0

    furnishing = ""
    if re.search(r"\bsemi[- ]?furnished\b", lower):
        furnishing = "Semi-Furnished"
    elif re.search(r"\bunfurnished\b", lower):
        furnishing = "Unfurnished"
    elif re.search(r"\bfurnished\b", lower):
        furnishing = "Furnished"

    facing = 0
    facing_patterns = [
        (r"\bnorth[- ]?east\b", 5),
        (r"\bnorth[- ]?west\b", 6),
        (r"\bsouth[- ]?east\b", 7),
        (r"\bsouth[- ]?west\b", 8),
        (r"\beast\b", 1),
        (r"\bwest\b", 2),
        (r"\bnorth\b", 3),
        (r"\bsouth\b", 4),
    ]
    for pat, fid in facing_patterns:
        if re.search(pat, lower):
            facing = fid
            break

    ownership = 0
    if re.search(r"\buit\b", lower):
        ownership = 5
    elif re.search(r"\briico\b", lower):
        ownership = 7
    elif re.search(r"\bsociety\s*patta\b", lower):
        ownership = 3
    elif re.search(r"\bagri(?:culture)?\s*patta\b", lower):
        ownership = 4
    elif re.search(r"\brhb\b", lower):
        ownership = 6
    elif re.search(r"\bregistry\b", lower):
        ownership = 2
    elif re.search(r"\bagreement\b", lower):
        ownership = 1

    transaction_type = 1 if re.search(r"\bresale\b", lower) else (2 if re.search(r"\b(new|brand new)\b", lower) else 0)
    possession_status = 2 if re.search(r"\bunder\s*construction\b", lower) else (1 if re.search(r"\bready\s*to\s*move\b", lower) else 0)

    # 7. Locality & City (static list + Sector/Scheme pattern + Hinglish fallback — no assumed city)
    locality = ""
    city = ""
    for loc in _AI_LOCALITIES:
        if loc.lower() in lower:
            if loc in ("Alwar", "Jaipur", "Bhiwadi", "Neemrana", "Behror", "Tapukara", "Tijara"):
                city = loc
                if not locality:
                    locality = loc
            else:
                locality = loc
            if locality and locality != city:
                break

    if not locality or locality == city:
        sec_m = re.search(r"\b(sector\s*\d+[a-z]?|scheme\s*(?:no\.?\s*)?\d+)\b", raw, re.I)
        if sec_m:
            locality = sec_m.group(1).strip().title()

    regex_result: Dict[str, Any] = {
        "property_type": property_type,
        "looking_type": looking_type,
        "looking_subcat_type": looking_subcat_type,
        "sub_category_label": sub_label,
        "noof_bhk": noof_bhk,
        "room": room_cnt,
        "baathroom": bath_cnt,
        "balcony": balc_cnt,
        "kitchen": kit_cnt,
        "total_floors": total_floors,
        "floor_no": floor_no,
        "area": area,
        "carpet_area": "",
        "area_unit": area_unit,
        "expected_price": expected_price,
        "locality": locality,
        "city": city,
        "project_name": "",
        "road_width": road_width,
        "boundary": boundary,
        "corner": corner,
        "furnishing": furnishing,
        "facing": facing,
        "ownership": ownership,
        "transaction_type": transaction_type,
        "possession_status": possession_status,
        "amenities": [],
        "description": raw,
    }

    # 8. Hybrid OpenAI LLM enrichment (extracts any locality/address + detailed fields from Hindi/Hinglish/English)
    try:
        llm = LLMClient()
        if llm.api_key and llm.api_key.strip():
            system_prompt = (
                "You extract ONLY explicitly stated Indian real-estate listing details from English, Hindi, or Hinglish text "
                "(mostly Alwar / Bhiwadi / Neemrana / Tapukara / Rajasthan). "
                "CRITICAL RULE: Return null (or 0 for counts, '' for strings) for ANY field NOT explicitly mentioned by the user. "
                "NEVER guess or assume property_type (Sale/Rent/PG), looking_type (Residential/Commercial/etc.), "
                "looking_subcat_type (Flat/Plot/House), city, or area_unit if not clearly stated in the text.\n"
                "Return ONLY valid JSON with keys:\n"
                "- property_type: int or null (1=Rent, 2=Sale, 3=PG; null if not explicitly mentioned)\n"
                "- looking_type: int or null (1=Residential, 2=Commercial, 3=Agriculture, 4=Industrial; null if not explicitly mentioned)\n"
                "- looking_subcat_type: int or null (1=Flat/Apartment, 2=Independent House/Villa/Makan, 3=Residential Plot, "
                "4=Builder Floor, 5=Office, 6=Shop/Showroom, 7=Commercial Plot, 8=Agricultural Land, 9=Farmhouse, "
                "10=Warehouse, 11=Industrial Plot, 12=Cold Storage, 13=Factory; null if not explicitly mentioned)\n"
                "- sub_category_label: string ('' if looking_subcat_type is null)\n"
                "- noof_bhk: int (0 if not mentioned)\n"
                "- room: int, baathroom: int, balcony: int, kitchen: int\n"
                "- total_floors: int, floor_no: string (e.g. '0','1','2' or '')\n"
                "- area: string (numeric only, e.g. '200', '' if not mentioned), carpet_area: string\n"
                "- area_unit: int or null (1=Sq.Ft, 2=Gaj/Sq.Yd., 4=Sq.Meter, 5=Acre, 6=Bigha; null if not mentioned. "
                "IMPORTANT: 'varg gaj', 'varggaj', 'gaj', 'वर्गगज', 'वर्ग गज', 'गज', 'sq yd', 'square yards' MUST ALWAYS be 2, NEVER 4!)\n"
                "- expected_price: number in INR (e.g. 50 lakh -> 5000000, 1.2 cr -> 12000000, 15k -> 15000, 0 if not mentioned)\n"
                "- locality: string (EXACT colony/sector/area/landmark mentioned, e.g. 'Shivaji Park', 'Scheme No. 2', 'Sector 7', '' if none)\n"
                "- city: string (ONLY if explicitly mentioned, else '')\n"
                "- project_name: string (society/project/building name if mentioned, else '')\n"
                "- road_width: string (numeric feet if mentioned, else '')\n"
                "- boundary: int (1 if mentioned else 0), corner: int (1 if corner else 0)\n"
                "- furnishing: string ('Furnished', 'Semi-Furnished', 'Unfurnished', or '')\n"
                "- facing: int (0=unknown, 1=East, 2=West, 3=North, 4=South, 5=North-East, 6=North-West, 7=South-East, 8=South-West)\n"
                "- ownership: int (0=unknown, 1=Agreement, 2=Registry, 3=Society Patta, 4=Agriculture Patta, 5=UIT, 6=RHB, 7=RIICO)\n"
                "- transaction_type: int (0=unknown, 1=Resale, 2=New)\n"
                "- possession_status: int (0=unknown, 1=Ready to Move, 2=Under Construction)\n"
                "- amenities: array of strings from ['Power Backup','Water Supply','Lift','Park','Own Parking','Parking','Security','Club House','Swimming Pool','Gym','Gated Society','Gated Colony','Electricity Connection']\n"
                "Do not invent or assume values not present in the text."
            )
            ai_data = await llm.chat_completion_json(
                system_prompt=system_prompt,
                user_prompt=f"Property description: {raw}",
                fallback_data={},
                temperature=0.0,
                timeout=6.0,
            )
            if isinstance(ai_data, dict) and ai_data:
                if regex_result["property_type"] is None and ai_data.get("property_type") in (1, 2, 3):
                    # Guard against LLM assuming Sale (2) when no sale/buy/sell words were spoken
                    ai_pt = int(ai_data["property_type"])
                    if ai_pt != 2 or re.search(r"\b(sale|sell|buy|bechna|bech|bikri|purchase|resale)\b|बिक्री|बेचना|बेचने|सेल|खरीद", lower):
                        regex_result["property_type"] = ai_pt
                if regex_result["looking_type"] is None and ai_data.get("looking_type") in (1, 2, 3, 4):
                    regex_result["looking_type"] = int(ai_data["looking_type"])
                if regex_result["looking_subcat_type"] is None and ai_data.get("looking_subcat_type") in range(1, 14):
                    regex_result["looking_subcat_type"] = int(ai_data["looking_subcat_type"])
                if regex_result["looking_subcat_type"] and not regex_result["sub_category_label"] and ai_data.get("sub_category_label"):
                    regex_result["sub_category_label"] = str(ai_data["sub_category_label"]).strip()

                # Enforce canonical subcat -> looking_type consistency so Residential Plot (3) NEVER becomes Agriculture (3)
                subcat_to_category = {
                    1: 1, 2: 1, 3: 1, 4: 1,      # Residential (Flat, House/Villa, Residential Plot, Builder Floor)
                    5: 2, 6: 2, 7: 2,            # Commercial (Office, Shop/Showroom, Commercial Plot)
                    8: 3, 9: 3,                  # Agriculture (Agricultural Land, Farmhouse)
                    10: 4, 11: 4, 12: 4, 13: 4,  # Industrial (Warehouse, Industrial Plot, Cold Storage, Factory)
                }
                final_subcat = regex_result.get("looking_subcat_type")
                if final_subcat in subcat_to_category:
                    regex_result["looking_type"] = subcat_to_category[final_subcat]
                # Guard: plain urban 'plot' without agricultural words must stay Residential Plot (1, 3)
                if (
                    regex_result["looking_type"] == 3
                    and re.search(r"\bplot\b|प्लॉट|प्लाट", lower)
                    and not re.search(r"\b(agri|agricultural|kheti|krishi|farm|farmhouse|bigha|acre|orchard|nursery)\b|खेती|कृषि|फार्म", lower)
                ):
                    regex_result["looking_type"] = 1
                    regex_result["looking_subcat_type"] = 3
                    regex_result["sub_category_label"] = "Residential Plot"
                for int_key in ("noof_bhk", "room", "baathroom", "balcony", "kitchen", "total_floors", "facing", "ownership", "transaction_type", "possession_status", "boundary", "corner"):
                    v = ai_data.get(int_key)
                    if isinstance(v, (int, float)) and int(v) > 0:
                        regex_result[int_key] = int(v)
                if not regex_result["area"] and ai_data.get("area") and str(ai_data["area"]).strip() not in ("", "0"):
                    regex_result["area"] = str(ai_data["area"]).strip()
                if ai_data.get("carpet_area") and str(ai_data["carpet_area"]).strip() not in ("", "0"):
                    regex_result["carpet_area"] = str(ai_data["carpet_area"]).strip()
                if not regex_area_unit_matched and ai_data.get("area_unit") in (1, 2, 3, 4, 5, 6):
                    ai_u = int(ai_data["area_unit"])
                    regex_result["area_unit"] = 2 if ai_u == 3 else ai_u
                if isinstance(ai_data.get("expected_price"), (int, float)) and float(ai_data["expected_price"]) > 0:
                    regex_result["expected_price"] = round(float(ai_data["expected_price"]))
                if ai_data.get("locality") and str(ai_data["locality"]).strip():
                    regex_result["locality"] = str(ai_data["locality"]).strip()
                if ai_data.get("city") and str(ai_data["city"]).strip():
                    regex_result["city"] = str(ai_data["city"]).strip()
                if ai_data.get("project_name") and str(ai_data["project_name"]).strip():
                    regex_result["project_name"] = str(ai_data["project_name"]).strip()
                if ai_data.get("floor_no") and str(ai_data["floor_no"]).strip():
                    regex_result["floor_no"] = str(ai_data["floor_no"]).strip()
                if ai_data.get("road_width") and str(ai_data["road_width"]).strip():
                    regex_result["road_width"] = str(ai_data["road_width"]).strip()
                if ai_data.get("furnishing") in ("Furnished", "Semi-Furnished", "Unfurnished"):
                    regex_result["furnishing"] = ai_data["furnishing"]
                if isinstance(ai_data.get("amenities"), list) and ai_data["amenities"]:
                    regex_result["amenities"] = [str(a).strip() for a in ai_data["amenities"] if str(a).strip()]
    except Exception:
        pass

    return regex_result


class PropertyDraftRequest(BaseModel):
    property_id: Optional[int] = None
    property_type: int = Field(default=2, ge=1, le=3)
    looking_type: int = Field(default=1, ge=1, le=4)
    looking_subcat_type: int = Field(default=1, ge=1, le=20)
    sub_category_label: Optional[str] = None
    owner_name: Optional[str] = None
    owner_mobile: Optional[str] = None
    owner_email: Optional[str] = None
    project_name: Optional[str] = None
    city: Optional[str] = "Alwar"
    locality: Optional[str] = ""
    location_lat: Optional[str] = None
    location_long: Optional[str] = None
    noof_bhk: int = 0
    baathroom: int = 0
    balcony: int = 0
    room: int = 0
    kitchen: int = 0
    total_floors: int = 0
    floor_no: Optional[str] = None
    area: Optional[str] = "0"
    carpet_area: Optional[str] = "0"
    area_unit: int = 1
    furnishing: Optional[str] = None
    flooring: int = 0
    facing: int = 0
    corner: int = 0
    ownership: int = 0
    transaction_type: int = 0
    possession_status: int = 1
    boundary: int = 0
    road_width: Optional[str] = None
    expected_price: float = 0
    description: Optional[str] = None
    source_type: int = 2
    is_exclusive: bool = False
    hide_owner_phone: bool = False
    images: Optional[List[str]] = None


@router.post("/properties/draft", status_code=status.HTTP_200_OK)
async def save_user_property_draft(
    payload: PropertyDraftRequest,
    db: AsyncSession = Depends(get_db),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(HTTPBearer(auto_error=False)),
) -> Dict[str, Any]:
    """Create or update a DB draft in tbl_property after each wizard step."""
    token_mobile = ""
    token_email = ""
    if credentials and credentials.credentials:
        try:
            td = _verify_website_token(credentials)
            token_mobile = str(td.get("mobile") or "").strip()
            token_email = str(td.get("email") or "").strip()
        except Exception:
            pass

    raw_mobile = (payload.owner_mobile or token_mobile or "").strip()
    digits = "".join(ch for ch in raw_mobile if ch.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    if len(digits) != 10 and not token_email:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Valid mobile number or login session required to save draft.",
        )

    loc = (payload.locality or "").strip()
    cty = (payload.city or "Alwar").strip()
    sub_lbl = (payload.sub_category_label or SUBCAT_LABELS.get(payload.looking_subcat_type, "Property")).strip()
    proj_name = (payload.project_name or (f"{sub_lbl} in {loc}" if loc else sub_lbl)).strip()

    prop: Optional[TblProperty] = None
    if payload.property_id:
        prop = (
            await db.execute(
                select(TblProperty).where(
                    TblProperty.property_id == payload.property_id,
                    TblProperty.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if prop and prop.live_request_sent == 1:
            prop = None

    if prop is None:
        import re as _slug_re
        from app.services.property_service import generate_property_id

        prop_code = await generate_property_id(db)
        slug_base = (proj_name or "draft").lower()
        slug_clean = _slug_re.sub(r"[^a-z0-9]+", "-", slug_base).strip("-") or "draft"
        prop = TblProperty(
            propertyid_no=prop_code,
            slug=f"{slug_clean}-{prop_code.lower()}",
            verified_status=0,
            is_active=0,
            live_request_sent=0,
            is_associate_listing=0,
        )
        db.add(prop)

    prop.property_type = payload.property_type
    prop.looking_type = 1 if payload.property_type == 3 else payload.looking_type
    prop.looking_subcat_type = payload.looking_subcat_type
    prop.project_name = proj_name
    prop.location = f"{loc}, {cty}" if loc else cty
    prop.sublocality_address = loc or None
    prop.nearby_area = cty
    prop.location_lat = payload.location_lat
    prop.location_long = payload.location_long
    prop.noof_bhk = payload.noof_bhk
    prop.baathroom = payload.baathroom
    prop.balcony = payload.balcony
    prop.room = payload.room
    prop.kitchen = payload.kitchen
    prop.noof_floors = payload.total_floors
    prop.property_which_floors = payload.floor_no or "0"
    prop.area = payload.area or "0"
    prop.carpet_area = payload.carpet_area or "0"
    prop.area_unit = payload.area_unit
    prop.flooring = payload.flooring
    prop.facing = payload.facing
    prop.corner = payload.corner
    prop.property_ownership = payload.ownership
    prop.transaction_type = payload.transaction_type
    prop.possession_status = payload.possession_status
    prop.boundary = payload.boundary
    prop.width_facing_road = payload.road_width or "0"
    prop.feature_furnished = 1 if payload.furnishing and payload.furnishing != "Unfurnished" else 0
    prop.furnished_type = payload.furnishing or "0"
    prop.expected_price = payload.expected_price
    prop.is_exclusive = 1 if payload.is_exclusive else 0
    prop.hide_owner_phone = 1 if payload.hide_owner_phone else 0
    prop.description = (payload.description or "").strip() or None
    prop.source_type = payload.source_type
    prop.source_owner_name = (payload.owner_name or "Property Owner").strip()
    prop.source_owner_mobile = digits or prop.source_owner_mobile
    prop.source_owner_email = (payload.owner_email or token_email or "").strip() or prop.source_owner_email
    if payload.images is not None:
        prop.images = ",".join(u.strip() for u in payload.images if u and u.strip())

    await db.commit()
    await db.refresh(prop)

    # Flow 1: Trigger WhatsApp Seller Completion nudge if draft has missing fields
    if prop.source_owner_mobile:
        try:
            score, missing = _compute_listing_completeness(prop)
            if missing:
                from app.services.ai.agents.whatsapp_agent import WhatsAppAgent

                wa_agent = WhatsAppAgent(db)
                await wa_agent.send_seller_completion_message(
                    mobile=prop.source_owner_mobile,
                    property_code=prop.propertyid_no,
                    title=prop.project_name or prop.sublocality_address or "Your Property",
                    missing_fields=missing,
                    completeness_score=score,
                )
        except Exception:
            pass

    return {
        "status": "draft",
        "property_id": prop.property_id,
        "propertyid_no": prop.propertyid_no,
    }


@router.get("/faqs", status_code=status.HTTP_200_OK)
async def list_public_faqs(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    """Return active admin-managed FAQs for the public /faqs page."""
    from app.models.site_pages import TblWebsiteFaq

    rows = list(
        (
            await db.execute(
                select(TblWebsiteFaq)
                .where(TblWebsiteFaq.is_active == 1)
                .order_by(TblWebsiteFaq.sort_order.asc(), TblWebsiteFaq.id.asc())
            )
        )
        .scalars()
        .all()
    )
    return {
        "total": len(rows),
        "items": [
            {
                "id": r.id,
                "question": r.question,
                "answer": r.answer,
                "category": r.category,
                "sort_order": r.sort_order,
            }
            for r in rows
        ],
    }


_NON_ALWAR_BLOCKLIST = {
    "vaishali nagar",
    "mansarovar",
    "jagatpura",
    "tonk road",
    "c-scheme",
    "malviya nagar jaipur",
    "jaipur",
}


@router.get("/live-localities", status_code=status.HTTP_200_OK)
async def list_public_live_localities(
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return only Alwar localities and projects that currently have >= 1 live property."""
    cache_key = "pub:live_localities"
    cached = await cache_get_json(cache_key)
    if cached is not None:
        return cached

    stmt = select(
        TblProperty.sublocality_address,
        TblProperty.location,
        TblProperty.project_name,
    ).where(
        TblProperty.deleted_at.is_(None),
        TblProperty.recyclebin_status == 0,
        TblProperty.verified_status == 1,
        TblProperty.is_active == 1,
        TblProperty.sold_status == 0,
    )
    rows = (await db.execute(stmt)).all()

    loc_counts: Dict[str, Dict[str, Any]] = {}
    proj_counts: Dict[str, Dict[str, Any]] = {}

    for subloc, loc, proj_name in rows:
        loc_low = (loc or "").strip().lower()
        if "jaipur" in loc_low:
            continue

        raw_col = (subloc or (loc or "").split(",")[0] or "").strip()
        if raw_col:
            col_low = raw_col.lower()
            if col_low not in _NON_ALWAR_BLOCKLIST and "jaipur" not in col_low:
                entry = loc_counts.setdefault(col_low, {"name": raw_col, "count": 0})
                entry["count"] += 1

        raw_proj = (proj_name or "").strip()
        if raw_proj and raw_proj.lower() not in {"na", "n/a", "none", "-"}:
            p_low = raw_proj.lower()
            if p_low not in _NON_ALWAR_BLOCKLIST and "jaipur" not in p_low:
                p_entry = proj_counts.setdefault(p_low, {"name": raw_proj, "count": 0})
                p_entry["count"] += 1

    localities = sorted(
        loc_counts.values(),
        key=lambda x: (-int(x["count"]), str(x["name"]).lower()),
    )
    projects = sorted(
        proj_counts.values(),
        key=lambda x: (-int(x["count"]), str(x["name"]).lower()),
    )

    payload = {
        "localities": localities,
        "projects": projects,
    }
    await cache_set_json(cache_key, payload, ttl_seconds=300)
    return payload


class CompareSummaryRequest(BaseModel):
    property_ids: List[int] = Field(..., min_length=2, max_length=4)
    language: str = Field(default="en", description="'en' or 'hi'")


def _build_deterministic_compare_summary(
    props: List[Dict[str, Any]], lang: str
) -> Dict[str, Any]:
    """Neutral, factual, information-only pros & cons comparison (no advice or purchase push)."""
    is_hi = lang == "hi"
    prices = [float(p.get("expected_price") or 0) for p in props if float(p.get("expected_price") or 0) > 0]
    min_price = min(prices) if prices else 0.0
    max_price = max(prices) if prices else 0.0

    def _fmt_price(v: float) -> str:
        if v <= 0:
            return "कीमत अनुरोध पर" if is_hi else "Price on request"
        if v >= 10_000_000:
            cr = round(v / 10_000_000, 2)
            cr_s = f"{cr:g}"
            return f"₹{cr_s} करोड़" if is_hi else f"₹{cr_s} Cr"
        if v >= 100_000:
            lakh = round(v / 100_000, 2)
            l_s = f"{lakh:g}"
            return f"₹{l_s} लाख" if is_hi else f"₹{l_s} L"
        return f"₹{int(round(v)):,}"

    comp_items: List[Dict[str, Any]] = []
    spoken_parts: List[str] = []

    for p in props:
        title = str(p.get("project_name") or p.get("title") or "Property").strip()
        loc = str(p.get("location") or "Alwar").strip()
        price = float(p.get("expected_price") or 0)
        area_s = f"{p.get('area') or ''} {p.get('area_unit_label') or ''}".strip()
        bhk = int(p.get("noof_bhk") or 0)
        furn = str(p.get("furnished_type") or "").strip()

        pros: List[str] = []
        cons: List[str] = []

        if price > 0 and min_price > 0 and price == min_price and max_price > min_price:
            pros.append(
                f"तुलना में सबसे कम सूचीबद्ध कीमत ({_fmt_price(price)})"
                if is_hi
                else f"Lowest listed price in this comparison ({_fmt_price(price)})"
            )
        elif price > 0 and max_price > 0 and price == max_price and max_price > min_price:
            cons.append(
                f"तुलना में सबसे अधिक सूचीबद्ध कीमत ({_fmt_price(price)})"
                if is_hi
                else f"Highest listed price among the compared options ({_fmt_price(price)})"
            )

        if loc:
            pros.append(
                f"{loc} क्षेत्र में स्थित"
                if is_hi
                else f"Located in {loc}"
            )
        if area_s and not area_s.startswith("0"):
            pros.append(
                f"सूचीबद्ध क्षेत्रफल: {area_s}"
                if is_hi
                else f"Listed area: {area_s}"
            )
        else:
            cons.append(
                "क्षेत्रफल विवरण सूची में उपलब्ध नहीं है"
                if is_hi
                else "Area details are not listed"
            )

        if bhk > 0:
            pros.append(f"{bhk} BHK लेआउट" if is_hi else f"{bhk} BHK configuration")
        if furn and furn != "0":
            pros.append(f"फर्निशिंग: {furn}" if is_hi else f"Furnishing: {furn}")
        elif int(p.get("property_type") or 2) == 1:
            cons.append(
                "फर्निशिंग स्थिति स्पष्ट नहीं है"
                if is_hi
                else "Furnishing status not specified"
            )

        if not cons:
            cons.append(
                "विस्तृत दस्तावेज़ और मौके की जांच स्वयं करें"
                if is_hi
                else "Check site access and documents directly during visit"
            )

        comp_items.append(
            {
                "property_id": p["property_id"],
                "title": title,
                "location": loc,
                "pros": pros[:3],
                "cons": cons[:2],
            }
        )
        if is_hi:
            spoken_parts.append(f"{title}, {loc}: मुख्य बातें — {', '.join(pros[:2])}. ध्यान देने योग्य — {cons[0]}.")
        else:
            spoken_parts.append(f"{title} in {loc}: Key points — {', '.join(pros[:2])}. Note — {cons[0]}.")

    loc_names = " vs ".join([str(p.get("location") or "Alwar").split(",")[0].strip() for p in props])
    if is_hi:
        overview = f"{len(props)} प्रॉपर्टीज ({loc_names}) के सूचीबद्ध विवरणों का तथ्यात्मक तुलना सारांश नीचे दिया गया है।"
        disclaimer = "केवल जानकारी के लिए — यह सारांश सूचीबद्ध विवरणों पर आधारित है, कोई खरीद सलाह या गारंटी नहीं है।"
    else:
        overview = f"Neutral factual summary comparing {len(props)} listed properties ({loc_names}) based on their published details."
        disclaimer = "Information only — based on listed details; not buying, financial, or legal advice."

    return {
        "language": "hi" if is_hi else "en",
        "overview": overview,
        "disclaimer": disclaimer,
        "items": comp_items,
        "spoken_text": f"{overview} {' '.join(spoken_parts)}",
    }


@router.post("/compare-summary", status_code=status.HTTP_200_OK)
async def get_public_compare_ai_summary(
    payload: CompareSummaryRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """T5/R13: Short neutral AI pros & cons summary for 2-4 compared properties (EN or HI)."""
    clean_ids = [int(i) for i in dict.fromkeys(payload.property_ids) if int(i) > 0][:4]
    if len(clean_ids) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select at least 2 properties to compare.",
        )

    lang = "hi" if (payload.language or "en").strip().lower().startswith("hi") else "en"
    cache_key = f"pub:compare_ai:v1:{','.join(str(x) for x in sorted(clean_ids))}:{lang}"
    cached = await cache_get_json(cache_key)
    if cached is not None:
        return cached

    rows = list(
        (
            await db.execute(
                select(TblProperty).where(
                    TblProperty.property_id.in_(clean_ids),
                    TblProperty.deleted_at.is_(None),
                    TblProperty.recyclebin_status == 0,
                )
            )
        )
        .scalars()
        .all()
    )
    if len(rows) < 2:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="At least 2 matching properties are required for comparison.",
        )

    by_id = {r.property_id: _serialize_public_property(r, include_description=False) for r in rows}
    ordered_props = [by_id[pid] for pid in clean_ids if pid in by_id]

    fallback = _build_deterministic_compare_summary(ordered_props, lang)

    # Attempt optional LLM enhancement with strict neutrality & information-only guardrails
    try:
        from app.services.ai.llm_client import AIClientService

        ai_client = AIClientService()
        lang_instruction = (
            "Write ALL text in clear, natural Hindi (Devanagari script)."
            if lang == "hi"
            else "Write ALL text in clear, concise English."
        )
        system_prompt = (
            "You summarize real estate listings in Alwar for side-by-side comparison. "
            f"{lang_instruction} "
            "STRICT RULES: Information only — NO buying advice, NO recommendations, NO promises, "
            "NO legal guarantees, and NOTHING that pushes a purchase. "
            "For each property, give 2 short factual pros and 1-2 short factual cons/considerations "
            "about the property specs and its Alwar location. "
            "Respond strictly in JSON: "
            "{\"overview\": \"1-2 neutral sentences\", "
            "\"items\": [{\"property_id\": 123, \"pros\": [\"...\"], \"cons\": [\"...\"]}], "
            "\"spoken_text\": \"short 3-4 sentence neutral audio summary\"}."
        )
        compact_props = [
            {
                "property_id": p["property_id"],
                "title": p.get("project_name") or p.get("title"),
                "location": p.get("location"),
                "purpose": "Rent" if p.get("property_type") == 1 else ("PG" if p.get("property_type") == 3 else "Sale"),
                "category": p.get("subcat_label"),
                "price": p.get("expected_price"),
                "area": f"{p.get('area') or ''} {p.get('area_unit_label') or ''}".strip(),
                "bhk": p.get("noof_bhk"),
                "furnishing": p.get("furnished_type"),
            }
            for p in ordered_props
        ]
        llm_out = await asyncio.wait_for(
            ai_client.chat_completion_json(
                system_prompt=system_prompt,
                user_prompt=json.dumps(compact_props, ensure_ascii=False),
                fallback_data={},
            ),
            timeout=8.0,
        )
        if isinstance(llm_out, dict) and llm_out.get("overview") and isinstance(llm_out.get("items"), list):
            llm_by_id = {
                int(it["property_id"]): it
                for it in llm_out["items"]
                if isinstance(it, dict) and it.get("property_id") is not None
            }
            merged_items = []
            for fb_item in fallback["items"]:
                ai_it = llm_by_id.get(int(fb_item["property_id"]))
                if ai_it and ai_it.get("pros"):
                    merged_items.append(
                        {
                            "property_id": fb_item["property_id"],
                            "title": fb_item["title"],
                            "location": fb_item["location"],
                            "pros": [str(x).strip() for x in ai_it.get("pros", []) if str(x).strip()][:3],
                            "cons": [str(x).strip() for x in ai_it.get("cons", []) if str(x).strip()][:2] or fb_item["cons"],
                        }
                    )
                else:
                    merged_items.append(fb_item)
            fallback["overview"] = str(llm_out["overview"]).strip()
            fallback["items"] = merged_items
            if llm_out.get("spoken_text"):
                fallback["spoken_text"] = str(llm_out["spoken_text"]).strip()
    except Exception as exc:
        logger.debug("Compare AI LLM fallback used: %s", exc)

    await cache_set_json(cache_key, fallback, ttl_seconds=600)
    return fallback
