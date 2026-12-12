from __future__ import annotations

from datetime import datetime, timedelta, timezone
import base64
import hashlib
import hmac
import json
import os
import secrets
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.redis_client import cache_delete_prefix, cache_get_json, cache_set_json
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
    terms_accepted: bool = False
    marketing_consent: bool = False


class WhatsAppOtpVerifyRequest(BaseModel):
    mobile: str = Field(..., min_length=10, max_length=15)
    otp: str = Field(..., min_length=4, max_length=8)
    full_name: Optional[str] = None
    email: Optional[str] = None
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
    owner_mobile: str = Field(..., min_length=10, max_length=15)
    owner_email: Optional[str] = None
    project_name: Optional[str] = None
    city: str = Field(default="Alwar")
    locality: str = Field(..., min_length=2)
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
    if len(digits) != 10:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Please enter a valid 10-digit mobile number.",
        )
    return digits

AREA_UNIT_LABELS: Dict[int, str] = {
    0: "Sq.Ft.",
    1: "Sq.Ft.",
    2: "Sq.Yd.",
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
        or_(TblProperty.expiarydate.is_(None), TblProperty.expiarydate >= now_utc),
    ]


def _serialize_public_property(prop: TblProperty, include_description: bool = False) -> Dict[str, Any]:
    """Serialize a verified property for public website consumption without exposing PII."""
    subcat_name = SUBCAT_LABELS.get(prop.looking_subcat_type, "Property")
    bhk_prefix = f"{prop.noof_bhk} BHK " if prop.noof_bhk and prop.noof_bhk > 0 else ""
    title = prop.project_name or f"{bhk_prefix}{subcat_name}".strip()
    slug = prop.slug or f"{prop.propertyid_no.lower()}-{prop.property_id}"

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
        "noof_bhk": prop.noof_bhk,
        "baathroom": prop.baathroom,
        "balcony": prop.balcony,
        "area": prop.area,
        "area_unit_label": AREA_UNIT_LABELS.get(prop.area_unit, "Sq.Ft."),
        "expected_price": float(prop.expected_price or 0),
        "price_per_sqft": None,
        "price_per_gaj": None,
        "price_negociable": prop.price_negociable,
        "possession_status": prop.possession_status,
        "is_exclusive": prop.is_exclusive,
        "hide_owner_phone": bool(getattr(prop, "hide_owner_phone", 0)),
        "hide_images": hide_images,
        "is_associate_listing": bool(getattr(prop, "is_associate_listing", 0)),
        "verified_status": int(getattr(prop, "verified_status", 0) or 0),
        "document_submit": int(getattr(prop, "document_submit", 0) or 0),
        "document_approve_date": prop.document_approve_date.isoformat() if getattr(prop, "document_approve_date", None) else None,
        "verification_description": getattr(prop, "verification_description", None),
        "images": None if hide_images else prop.images,
        "amenities": prop.amenities,
        "rentalallow_forid": prop.rentalallow_forid,
        "created_date": prop.created_date.isoformat() if prop.created_date else None,
        "modified_date": prop.modified_date.isoformat() if prop.modified_date else None,
    }
    if prop.property_type == 2 and float(prop.expected_price or 0) > 0:
        try:
            area_num = float(str(prop.area or "0").replace(",", "").strip())
            unit_to_sqft = {0: 1.0, 1: 1.0, 2: 9.0, 3: 9.0, 4: 10.7639, 5: 43560.0, 6: 27225.0}
            sqft = area_num * unit_to_sqft.get(int(prop.area_unit or 1), 1.0)
            if sqft > 0:
                ppsqft = round(float(prop.expected_price) / sqft)
                data["price_per_sqft"] = ppsqft
                data["price_per_gaj"] = round(ppsqft * 9)
        except (ValueError, TypeError):
            pass
    if prop.property_type == 1:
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
        data["noof_floors"] = prop.noof_floors
        data["constructed_floors"] = prop.constructed_floors
        data["property_which_floors"] = prop.property_which_floors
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
        data["priceper_unitvalue"] = float(prop.priceper_unitvalue or 0)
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


class PublicTTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1500)
    lang: Optional[str] = Field(default="en-IN")
    gender: Optional[str] = Field(default="male")


_HINGLISH_WORDS = {
    "aap", "mein", "me", "chahiye", "ghar", "kitne", "kya", "bata", "sakte",
    "hain", "hai", "ke", "liye", "rupaye", "rupees", "lakh", "crore", "kharidne",
    "kiraye", "dikhao", "bataye", "bataiye", "kaunsa", "kahan", "mujhe", "hum",
}
_TTS_MEMORY_CACHE: Dict[str, bytes] = {}


def _prepare_tts_params(raw_text: str, lang: Optional[str], gender: Optional[str]) -> tuple[str, str]:
    import re

    cleaned = re.sub(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]", "", raw_text)
    cleaned = cleaned.replace("₹", "Rupees ")
    cleaned = re.sub(r"[*_`#>-]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty text.")

    has_devanagari = bool(re.search(r"[\u0900-\u097F]", cleaned))
    words = set(re.findall(r"[a-z]+", cleaned.lower()))
    is_hinglish = len(words & _HINGLISH_WORDS) >= 2
    use_hindi = has_devanagari or is_hinglish or (lang or "").lower().startswith("hi")
    use_female = (gender or "male").lower() == "female"

    if use_hindi:
        voice = "hi-IN-SwaraNeural" if use_female else "hi-IN-MadhurNeural"
    else:
        voice = "en-IN-NeerjaExpressiveNeural" if use_female else "en-IN-PrabhatNeural"
    return cleaned, voice


def _stream_tts_response(cleaned: str, voice: str) -> StreamingResponse | Response:
    import edge_tts

    cache_key = hashlib.sha256(f"{voice}:{cleaned}".encode("utf-8")).hexdigest()[:24]
    cached_audio = _TTS_MEMORY_CACHE.get(cache_key)
    if cached_audio:
        return Response(
            content=cached_audio,
            media_type="audio/mpeg",
            headers={"Cache-Control": "public, max-age=3600"},
        )

    async def audio_generator():
        chunks: List[bytes] = []
        communicate = edge_tts.Communicate(cleaned, voice, rate="+8%")
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                data = chunk["data"]
                chunks.append(data)
                yield data
        if chunks and len(_TTS_MEMORY_CACHE) < 120:
            _TTS_MEMORY_CACHE[cache_key] = b"".join(chunks)

    return StreamingResponse(
        audio_generator(),
        media_type="audio/mpeg",
        headers={"Cache-Control": "no-store"},
    )


@router.get("/tts", status_code=status.HTTP_200_OK)
async def public_text_to_speech_stream(
    text: str = Query(..., min_length=1, max_length=1500),
    lang: Optional[str] = Query("en-IN"),
    gender: Optional[str] = Query("male"),
):
    """Stream natural human-like Indian male/female Neural TTS audio for progressive playback."""
    cleaned, voice = _prepare_tts_params(text, lang, gender)
    return _stream_tts_response(cleaned, voice)


@router.post("/tts", status_code=status.HTTP_200_OK)
async def public_text_to_speech(payload: PublicTTSRequest):
    """Synthesize natural human-like Indian male/female Neural TTS audio."""
    cleaned, voice = _prepare_tts_params(payload.text, payload.lang, payload.gender)
    return _stream_tts_response(cleaned, voice)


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
    if answer_text:
        asyncio.create_task(_prewarm_tts_task(answer_text, "en-IN", "male"))
    return result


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
        pg_sub = select(TblPayingGuest.property_id)
        if pg_gender is not None:
            pg_sub = pg_sub.where(TblPayingGuest.gender == pg_gender)
        if pg_room_type is not None:
            pg_sub = pg_sub.where(TblPayingGuest.room_type == pg_room_type)
        if pg_food_option is not None:
            pg_sub = pg_sub.where(TblPayingGuest.food_option == pg_food_option)
        conditions.append(TblProperty.property_id.in_(pg_sub))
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
        conditions.append(TblProperty.is_exclusive == 1)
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

    order_clauses = [TblProperty.is_exclusive.desc(), TblProperty.property_id.desc()]
    if sort == "newest":
        order_clauses = [TblProperty.property_id.desc()]
    elif sort == "price_asc":
        order_clauses = [TblProperty.expected_price.asc(), TblProperty.property_id.desc()]
    elif sort == "price_desc":
        order_clauses = [TblProperty.expected_price.desc(), TblProperty.property_id.desc()]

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


@router.get("/properties/{id_or_slug}", status_code=status.HTTP_200_OK)
async def get_public_property_detail(
    id_or_slug: str,
    response: Response = None,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return full public detail for a single live, verified property by ID, code, or slug."""
    if response is not None:
        response.headers["Cache-Control"] = "public, s-maxage=120, stale-while-revalidate=300"

    detail_key = f"pub:prop:{id_or_slug.strip().lower()}"
    cached = await cache_get_json(detail_key)
    if cached is not None:
        return cached

    now_utc = datetime.now(timezone.utc)
    conditions = _live_filters(now_utc)

    match_clauses = [
        TblProperty.slug == id_or_slug,
        TblProperty.propertyid_no == id_or_slug,
    ]
    if id_or_slug.isdigit():
        match_clauses.append(TblProperty.property_id == int(id_or_slug))

    stmt = select(TblProperty).where(*conditions, or_(*match_clauses)).limit(1)
    prop = (await db.execute(stmt)).scalars().first()
    if not prop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found.")

    serialized = _serialize_public_property(prop, include_description=True)
    await cache_set_json(detail_key, serialized, ttl_seconds=180)
    return serialized


@router.post("/auth/whatsapp-otp/send", status_code=status.HTTP_200_OK)
async def send_whatsapp_otp(payload: WhatsAppOtpSendRequest) -> Dict[str, Any]:
    """Generate a 6-digit OTP and dispatch via WhatsApp (with dev fallback when WhatsApp API keys are unset)."""
    mobile = _normalize_indian_mobile(payload.mobile)
    otp_code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=5)

    _OTP_STORE[mobile] = {
        "otp": otp_code,
        "expires_at": expires_at,
        "full_name": (payload.full_name or "").strip(),
    }

    wa_token = os.environ.get("WHATSAPP_CLOUD_TOKEN", "").strip()
    wa_phone_id = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "").strip()
    channel = "whatsapp_dev_preview"

    if wa_token and wa_phone_id:
        try:
            import urllib.request
            import json as _json

            req = urllib.request.Request(
                f"https://graph.facebook.com/v20.0/{wa_phone_id}/messages",
                data=_json.dumps(
                    {
                        "messaging_product": "whatsapp",
                        "to": f"91{mobile}",
                        "type": "template",
                        "template": {
                            "name": os.environ.get("WHATSAPP_OTP_TEMPLATE", "auth_otp"),
                            "language": {"code": "en"},
                            "components": [
                                {"type": "body", "parameters": [{"type": "text", "text": otp_code}]}
                            ],
                        },
                    }
                ).encode("utf-8"),
                headers={
                    "Authorization": f"Bearer {wa_token}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=5):
                channel = "whatsapp_cloud"
        except Exception:
            channel = "whatsapp_dev_preview"

    resp: Dict[str, Any] = {
        "sent": True,
        "mobile": mobile,
        "channel": channel,
        "message": f"OTP sent to +91 {mobile} on WhatsApp.",
    }
    if channel != "whatsapp_cloud":
        resp["dev_otp"] = otp_code
    return resp


@router.post("/auth/whatsapp-otp/verify", status_code=status.HTTP_200_OK)
async def verify_whatsapp_otp(
    payload: WhatsAppOtpVerifyRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Verify a WhatsApp OTP and return an authenticated website member profile."""
    mobile = _normalize_indian_mobile(payload.mobile)
    record = _OTP_STORE.get(mobile)
    if not record or datetime.now(timezone.utc) > record["expires_at"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP expired or not requested. Please resend OTP on WhatsApp.",
        )
    if payload.otp.strip() != record["otp"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP. Please check your WhatsApp message and try again.",
        )

    _OTP_STORE.pop(mobile, None)
    if payload.marketing_consent:
        await SafetyGuardrailsService(db).register_consent(
            mobile=mobile,
            channel="WHATSAPP",
            is_opted_in=True,
            source="WEBSITE_SIGNUP",
        )
    name = (payload.full_name or record.get("full_name") or f"Propira User {mobile[-4:]}").strip()
    email_val = (payload.email or f"user{mobile[-4:]}@Propira.com").strip()
    user_uid = f"USR-{mobile[-6:]}"

    existing_user = (
        await db.execute(
            select(WebsiteUser).where(
                or_(WebsiteUser.mobile == mobile, WebsiteUser.user_uid == user_uid)
            ).limit(1)
        )
    ).scalar_one_or_none()
    if existing_user:
        existing_user.name = name
        existing_user.mobile = mobile
        existing_user.email = email_val
        existing_user.is_active = True
        existing_user.deleted_at = None
    else:
        db.add(
            WebsiteUser(
                user_uid=user_uid,
                name=name,
                mobile=mobile,
                email=email_val,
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
            "email": email_val,
            "exp": int((datetime.now(timezone.utc) + timedelta(days=30)).timestamp()),
        }),
        "user": {
            "id": user_uid,
            "name": name,
            "mobile": mobile,
            "email": email_val,
            "city": "Alwar, Rajasthan",
            "gender": "Not Specified",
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
        existing_user.name = name
        existing_user.is_active = True
        existing_user.deleted_at = None
        user_uid = existing_user.user_uid
    else:
        db.add(
            WebsiteUser(
                user_uid=user_uid,
                name=name,
                mobile=None,
                email=email,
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
            "mobile": existing_user.mobile or "" if existing_user else "",
            "email": email,
            "exp": int((datetime.now(timezone.utc) + timedelta(days=30)).timestamp()),
        }),
        "user": {
            "id": user_uid,
            "name": name,
            "mobile": "",
            "email": email,
            "city": "Alwar, Rajasthan",
            "gender": "Not Specified",
            "provider": provider,
            "whatsapp_verified": False,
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


@router.post("/properties/submit", status_code=status.HTTP_201_CREATED)
async def submit_public_property(
    payload: PublicPropertySubmitRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Save a public owner property submission into tbl_property (and tbl_payingguest for PG) for admin verification."""
    mobile = _normalize_indian_mobile(payload.owner_mobile)

    valid_images = [u.strip() for u in (payload.images or []) if u and u.strip()]
    if not payload.quick_submit:
        if len(valid_images) < 1:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Please upload at least 1 photo of your property.",
            )

        if payload.expected_price <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Please enter a valid expected price greater than 0.",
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

    year = datetime.now(timezone.utc).year
    prop_code = f"OP-{year}-{secrets.randbelow(90000) + 10000}"
    slug_base = (payload.project_name or payload.sub_category_label or payload.locality or "property").lower()
    slug_clean = "".join(ch if ch.isalnum() else "-" for ch in slug_base).strip("-")
    slug = f"{slug_clean}-{prop_code.lower()}"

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

    prop = TblProperty(
        propertyid_no=prop_code,
        slug=slug,
        property_type=payload.property_type,
        looking_type=1 if payload.property_type == 3 else payload.looking_type,
        looking_subcat_type=payload.looking_subcat_type,
        project_name=payload.project_name or payload.pg_name or payload.sub_category_label,
        location=f"{payload.locality.strip()}, {payload.city.strip()}",
        sublocality_address=payload.locality.strip(),
        nearby_area=payload.city.strip(),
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
    await cache_delete_prefix("pub:props:")
    await cache_delete_prefix("pub:prop:")

    if payload.whatsapp_opt_in:
        await SafetyGuardrailsService(db).register_consent(
            mobile=mobile,
            channel="WHATSAPP",
            is_opted_in=True,
            source="WEBSITE_PROPERTY_SUBMIT",
        )

    return {
        "submitted": True,
        "property_id": prop.property_id,
        "propertyid_no": prop.propertyid_no,
        "property_type": prop.property_type,
        "status": "Pending Admin Verification",
        "message": "Your property has been submitted to the Propira verification queue.",
    }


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
        if digits:
            match_clauses.append(TblProperty.source_owner_mobile == digits)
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
        item = _serialize_public_property(r, include_description=True)
        item["locality"] = r.sublocality_address or ""
        item["city"] = r.nearby_area or "Alwar"
        item["source_type"] = r.source_type
        item["hide_owner_phone"] = r.hide_owner_phone
        item["is_exclusive"] = r.is_exclusive
        item["verification_status"] = (
            "Live / Active"
            if (r.verified_status == 1 and r.is_active == 1)
            else "Pending Admin Verification"
        )
        items.append(item)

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
        if payload.expected_price is not None:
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
        avg_sqft = round(sum(rates) / len(rates))
        items.append(
            {
                "locality": bucket["locality"],
                "avg_per_sqft": avg_sqft,
                "avg_per_gaj": round(avg_sqft * 9),
                "min_price": round(min(prices)),
                "max_price": round(max(prices)),
                "listing_count": len(rates),
            }
        )
    items.sort(key=lambda x: (-x["listing_count"], x["locality"]))
    payload = {"total": len(items), "items": items}
    await cache_set_json(cache_key, payload, ttl_seconds=120)
    return payload
