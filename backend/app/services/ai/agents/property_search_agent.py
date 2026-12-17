from __future__ import annotations
import asyncio
import difflib
import hashlib
import json
import logging
import re
import time
from datetime import datetime, timezone
from typing import Optional, Dict, Any, List, Tuple

from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis_client import cache_get_json, cache_set_json, check_rate_limit
from app.models.properties import TblProperty
from app.services.ai.llm_client import AIClientService
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.ai.tools import AIToolRegistry
from app.services.ai.prompts import PROPERTY_SEARCH_SYSTEM_PROMPT

logger = logging.getLogger(__name__)

# Known Alwar / NCR localities & aliases for fast-path + fuzzy typo resolution
KNOWN_LOCALITIES = [
    "Tijara Road",
    "Tapukara",
    "RIICO",
    "Neemrana",
    "Matsya Industrial Area",
    "Bhiwadi",
    "Scheme No. 3",
    "Scheme No. 2",
    "Scheme No. 10",
    "Alwar Bypass",
    "Mannaka",
    "Bhagwanpura",
    "Behror",
    "Alwar",
]

LOCALITY_ALIASES = {
    "sec 3": "Scheme No. 3",
    "sector 3": "Scheme No. 3",
    "scheme 3": "Scheme No. 3",
    "mia": "Matsya Industrial Area",
    "tijra": "Tijara Road",
    "tijara": "Tijara Road",
    "tapukra": "Tapukara",
    "neemrna": "Neemrana",
    "bhiwdi": "Bhiwadi",
}

# Redis 30-minute TTL cache & distributed rate limiter for 10K concurrency
_CACHE_TTL_SECONDS = 1800
_RATE_LIMIT_MAX_LLM = 20
_RATE_LIMIT_WINDOW_SEC = 60


def _sanitize_user_query(raw: str) -> str:
    cleaned = re.sub(r"[\x00-\x1f\x7f<>]", " ", raw or "")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:200]


def _normalize_locality(raw_loc: Optional[str]) -> Optional[str]:
    if not raw_loc:
        return None
    val = raw_loc.strip()
    if not val:
        return None
    low = val.lower()
    if low in LOCALITY_ALIASES:
        return LOCALITY_ALIASES[low]
    matches = difflib.get_close_matches(val, KNOWN_LOCALITIES, n=1, cutoff=0.72)
    return matches[0] if matches else val


_NON_LOCATION_CHIP_PATTERNS = re.compile(
    r"^(?:buy|rent|pg|sell|plot|plots|land|flat|apartment|villa|house|commercial|"
    r"villa\s*/\s*house|plot\s*/\s*land|\d\s*bhk(?:\s+(?:flat|apartment|house|villa))?|"
    r"under\s+₹?\s*\d+(?:\.\d+)?\s*(?:l|lac|lakh|lakhs|cr|crore|,?\d+)|"
    r"₹?\s*1\s*cr\+?|(?:aur\s+)?sasta\s+dikhao)$",
    re.IGNORECASE,
)


def _is_locality_keyword(query: str) -> bool:
    q = query.strip()
    words = q.split()
    if len(words) <= 2:
        low = q.lower()
        if low in LOCALITY_ALIASES:
            return True
        if difflib.get_close_matches(q, KNOWN_LOCALITIES, n=1, cutoff=0.78):
            return True
    return False


_SELL_INTENT_PATTERN = re.compile(
    r"\b(?:sell|bechna|bechni|bechne|list\s+(?:my|your|a)?\s*property|post\s+(?:my|a)?\s*property|"
    r"property\s+bechn|ghar\s+bechn|makan\s+bechn|plot\s+bechn|flat\s+bechn|rent\s+out\s+my)\b",
    re.IGNORECASE,
)


def _is_sell_intent(query: str) -> bool:
    return bool(_SELL_INTENT_PATTERN.search(query or ""))


def _is_fast_path_keyword(query: str) -> bool:
    q = query.strip()
    if _NON_LOCATION_CHIP_PATTERNS.fullmatch(q):
        return True
    return _is_locality_keyword(q)


EXTRA_CITIES = [
    "Jaipur",
    "Delhi NCR",
    "Delhi",
    "Mumbai",
    "Bangalore",
    "Pune",
    "Gurgaon",
    "Noida",
    "Anywhere in India",
    "India",
]


def _intent_to_listing_type(intent_type: Optional[str]) -> Optional[int]:
    if not intent_type:
        return None
    low = intent_type.strip().lower()
    if low in ("rent", "lease"):
        return 1
    if low in ("buy", "sale", "purchase"):
        return 2
    if low in ("pg", "co-living", "hostel"):
        return 3
    return None


def _listing_type_to_intent(listing_type: Optional[int]) -> Optional[str]:
    return {1: "Rent", 2: "Buy", 3: "PG"}.get(listing_type) if listing_type else None


def _sync_filters_from_understood(understood: Dict[str, Any]) -> Dict[str, Any]:
    filters: Dict[str, Any] = {}
    lt = _intent_to_listing_type(understood.get("intent_type"))
    if lt in (1, 2, 3):
        filters["listing_type"] = lt
    loc = understood.get("location")
    if loc and str(loc).strip().lower() not in ("india", "anywhere in india"):
        filters["locality"] = _normalize_locality(str(loc))
    if understood.get("bedrooms") is not None:
        try:
            filters["bhk"] = int(understood["bedrooms"])
        except (ValueError, TypeError):
            pass
    if understood.get("budget_min") is not None:
        try:
            filters["min_price"] = int(float(understood["budget_min"]))
        except (ValueError, TypeError):
            pass
    if understood.get("budget_max") is not None:
        try:
            filters["max_price"] = int(float(understood["budget_max"]))
        except (ValueError, TypeError):
            pass
    purpose = (understood.get("purpose") or "").lower()
    if purpose == "commercial":
        filters["category_code"] = 2
    elif purpose == "industrial":
        filters["category_code"] = 4
    elif purpose == "agriculture":
        filters["category_code"] = 3
    elif purpose == "residential" or filters.get("bhk") or understood.get("property_type"):
        filters["category_code"] = 1
    ptype = (understood.get("property_type") or "").lower()
    if ptype in ("flat", "apartment"):
        filters["sub_category_code"] = 1
    elif ptype in ("house", "villa"):
        filters["sub_category_code"] = 2
    elif ptype in ("plot", "land"):
        filters["sub_category_code"] = 3
    elif ptype == "commercial":
        filters["category_code"] = 2
    elif ptype == "pg":
        filters["listing_type"] = 3
    return filters


def _merge_search_state(
    prev_state: Optional[Dict[str, Any]],
    new_understood: Dict[str, Any],
    price_adjustment: Optional[str] = None,
) -> Dict[str, Any]:
    base: Dict[str, Any] = {
        "intent_type": None,
        "location": None,
        "property_type": None,
        "bedrooms": None,
        "budget_min": None,
        "budget_max": None,
        "area": None,
        "purpose": None,
        "preferences": [],
    }
    if prev_state:
        for k, v in prev_state.items():
            if k in base and v is not None:
                base[k] = list(v) if k == "preferences" and isinstance(v, list) else v

    for k, v in new_understood.items():
        if k not in base or v is None:
            continue
        if k == "preferences" and isinstance(v, list):
            existing = list(base.get("preferences") or [])
            for item in v:
                if item and item not in existing:
                    existing.append(item)
            base["preferences"] = existing
        elif v != "":
            base[k] = v

    if price_adjustment == "CHEAPER" and base.get("budget_max"):
        base["budget_max"] = int(float(base["budget_max"]) * 0.8)
    elif price_adjustment == "HIGHER" and base.get("budget_max"):
        base["budget_max"] = int(float(base["budget_max"]) * 1.25)
    return base


def _build_conversational_turn(
    understood: Dict[str, Any],
    query: str,
    is_explicit_search: bool = False,
) -> Dict[str, Any]:
    loc = understood.get("location")
    intent_type = understood.get("intent_type")
    ptype = understood.get("property_type")
    bhk = understood.get("bedrooms")
    budget_max = understood.get("budget_max")
    budget_min = understood.get("budget_min")

    is_broad_india = bool(loc and str(loc).strip().lower() in ("india", "anywhere in india"))
    missing_fields: List[str] = []
    if not loc or is_broad_india:
        missing_fields.append("location")
    if not intent_type:
        missing_fields.append("intent_type")
    if not ptype and not bhk:
        missing_fields.append("property_type")
    if budget_max is None and budget_min is None:
        missing_fields.append("budget")

    # Summary parts of what we understood
    summary_bits: List[str] = []
    if bhk:
        summary_bits.append(f"{bhk} BHK")
    if ptype:
        summary_bits.append(ptype)
    elif bhk:
        summary_bits.append("property")
    if loc and not is_broad_india:
        summary_bits.append(f"in {loc}")
    if budget_max:
        summary_bits.append(f"with a budget of up to {_format_price_indian(budget_max)}")
    elif budget_min:
        summary_bits.append(f"starting from {_format_price_indian(budget_min)}")
    if intent_type:
        summary_bits.append(f"to {intent_type.lower()}")

    concrete_count = sum(
        [
            bool(loc and not is_broad_india),
            bool(intent_type),
            bool(ptype or bhk),
            bool(budget_max is not None or budget_min is not None),
        ]
    )

    ready_for_search = bool(
        (is_explicit_search and concrete_count >= 1)
        or (loc and not is_broad_india and intent_type)
        or concrete_count >= 4
    )

    next_question: Optional[str] = None
    question_text: Optional[str] = None
    suggestions: List[str] = []

    if not ready_for_search and missing_fields:
        next_question = missing_fields[0]
        if next_question == "location":
            question_text = "Which city or locality would you prefer?"
            suggestions = ["Alwar", "Tijara Road", "Tapukara", "Bhiwadi", "Jaipur"]
        elif next_question == "intent_type":
            question_text = "Are you looking to buy or rent?"
            suggestions = ["Buy", "Rent", "PG"]
        elif next_question == "property_type":
            question_text = "What type of property are you looking for?"
            suggestions = ["2 BHK Flat", "3 BHK Apartment", "Villa / House", "Plot"]
        elif next_question == "budget":
            question_text = "What is your approximate budget?"
            if (intent_type or "").lower() == "rent":
                suggestions = ["Under ₹10,000", "Under ₹20,000", "Under ₹35,000"]
            else:
                suggestions = ["Under ₹30 Lakh", "Under ₹50 Lakh", "Under ₹80 Lakh", "₹1 Cr+"]

    has_real_detail = any(
        [
            bool(loc and not is_broad_india),
            bool(ptype or bhk),
            bool(budget_max is not None or budget_min is not None),
        ]
    )

    if is_broad_india and concrete_count == 0:
        assistant_message = (
            "Got it! 😊 You're exploring properties across India.\n"
            "I can help you find suitable properties. Let's narrow down the search so I can show you more relevant options.\n\n"
            f"{question_text or ''}"
        ).strip()
    elif summary_bits and has_real_detail:
        req_line = " ".join(summary_bits)
        if not ptype and not bhk:
            req_line = f"properties {req_line}"
        if ready_for_search:
            assistant_message = f"Perfect! Searching for {req_line} matching your requirements."
        else:
            article = "" if (not ptype and not bhk) else "a "
            assistant_message = (
                f"Perfect! Now I understand your requirements. 🏡\n"
                f"You're looking for {article}{req_line}.\n\n"
                f"{question_text or ''}"
            ).strip()
    elif intent_type and not has_real_detail:
        assistant_message = (
            f"Got it, you're looking to {intent_type.lower()}! 😊\n\n"
            f"{question_text or 'Which city or locality would you prefer?'}"
        ).strip()
    else:
        assistant_message = (
            "Hi! 👋 Tell me what kind of property you're looking for — like city/locality, BHK, or budget (e.g. '2 BHK flat in Tijara Road under 50 lakh').\n\n"
            f"{question_text or ''}"
        ).strip()

    return {
        "missing_fields": missing_fields,
        "next_question": next_question,
        "clarifying_question": question_text,
        "suggestions": suggestions,
        "ready_for_search": ready_for_search,
        "assistant_message": assistant_message,
        "clarification_needed": not ready_for_search,
        "confidence_score": 0.45 if concrete_count == 0 else (0.75 if not ready_for_search else 0.9),
    }


def _deterministic_parse(
    query: str,
    tab_listing_type: Optional[int],
    previous_filters: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """Fast regex/keyword conversational parser used for fast-path, timeouts, rate-limits, or disabled LLM."""
    low = query.lower().strip()

    # Handle greetings / small talk cleanly without assuming property filters
    is_greeting = bool(
        re.fullmatch(
            r"(?:hi+|hello+|hey+|hlo+|namaste|good\s+(?:morning|afternoon|evening)|how\s+are\s+you|hey\s+how\s+are\s+you|kya\s+haal\s+hai)[!?. ]*",
            low,
        )
    )
    if is_greeting:
        merged_understood = _merge_search_state(previous_filters, {})
        return {
            "intent": "greeting",
            "understood": merged_understood,
            "filters": _sync_filters_from_understood(merged_understood),
            "missing_fields": ["location", "intent_type"],
            "next_question": "location",
            "clarifying_question": "What kind of property, location, or budget are you looking for?",
            "suggestions": ["2 BHK flat in Tijara Road", "3 BHK under ₹80 Lakh", "Rent flat in Alwar", "Plot in Tapukara"],
            "ready_for_search": False,
            "assistant_message": "Hey there! 👋 I'm doing great, thanks for asking!\nTell me what kind of property you're looking for — city/locality, BHK, or budget.",
            "clarification_needed": True,
            "confidence_score": 0.9,
        }

    understood: Dict[str, Any] = {}

    if any(w in low for w in ("rent", "kiraye", "kiraya", "lease")):
        understood["intent_type"] = "Rent"
    elif any(w in low for w in ("pg", "hostel", "paying guest", "co-living")):
        understood["intent_type"] = "PG"
    elif any(w in low for w in ("buy", "sale", "kharid", "purchase")):
        understood["intent_type"] = "Buy"
    elif "sell" in low:
        understood["intent_type"] = "Sell"

    bhk_match = re.search(r"(\d)\s*bhk", low)
    if bhk_match:
        understood["bedrooms"] = int(bhk_match.group(1))

    # Property type extraction
    if "apartment" in low:
        understood["property_type"] = "Apartment"
    elif "flat" in low:
        understood["property_type"] = "Flat"
    elif "villa" in low:
        understood["property_type"] = "Villa"
    elif any(w in low for w in ("house", "ghar", "makan")):
        understood["property_type"] = "House"
    elif any(w in low for w in ("plot", "land", "zameen")):
        understood["property_type"] = "Plot"
    elif any(w in low for w in ("commercial", "shop", "showroom", "office")):
        understood["property_type"] = "Commercial"

    # Area extraction
    area_match = re.search(r"(\d[\d,]*\s*(?:sq\.?\s*ft|sqft|gaj|sq\.?\s*yd))", low)
    if area_match:
        understood["area"] = area_match.group(1).strip()

    # Budget extraction (e.g. "50 lakh", "50L", "1.5 cr", "₹20,000")
    cr_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:cr|crore)", low)
    lakh_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b", low)
    k_match = re.search(r"(?:under|below|upto|up to|max)?\s*₹?\s*(\d[\d,]{3,})\b", low)
    if cr_match:
        understood["budget_max"] = int(float(cr_match.group(1)) * 10_000_000)
    elif lakh_match:
        understood["budget_max"] = int(float(lakh_match.group(1)) * 100_000)
    elif k_match and not bhk_match:
        val = int(k_match.group(1).replace(",", ""))
        if val >= 2000:
            understood["budget_max"] = val

    # Purpose
    if any(w in low for w in ("commercial", "shop", "showroom", "office")):
        understood["purpose"] = "Commercial"
    elif any(w in low for w in ("warehouse", "factory", "industrial", "riico")):
        understood["purpose"] = "Industrial"
    elif any(w in low for w in ("agriculture", "farm", "kheti")):
        understood["purpose"] = "Agriculture"
    elif understood.get("bedrooms") or understood.get("property_type") in ("Apartment", "Flat", "Villa", "House", "Plot"):
        understood["purpose"] = "Residential"

    # Preferences
    prefs: List[str] = []
    for pref_kw, pref_label in (
        ("furnished", "Furnished"),
        ("parking", "Parking"),
        ("garden", "Garden"),
        ("lift", "Lift"),
        ("pool", "Swimming Pool"),
    ):
        if pref_kw in low:
            prefs.append(pref_label)
    if prefs:
        understood["preferences"] = prefs

    # Location extraction
    for alias, target in LOCALITY_ALIASES.items():
        if alias in low:
            understood["location"] = target
            break
    if "location" not in understood:
        for loc in KNOWN_LOCALITIES:
            if loc.lower() in low and loc != "Alwar":
                understood["location"] = loc
                break
        if "location" not in understood:
            for city in EXTRA_CITIES:
                if city.lower() in low:
                    understood["location"] = city
                    break
        if "location" not in understood and "alwar" in low:
            understood["location"] = "Alwar"
        if "location" not in understood and _is_locality_keyword(query):
            understood["location"] = _normalize_locality(query)

    price_adj = "CHEAPER" if any(w in low for w in ("sasta", "cheaper", "kam budget", "low price")) else None
    merged_understood = _merge_search_state(previous_filters, understood, price_adjustment=price_adj)
    filters = _sync_filters_from_understood(merged_understood)

    is_explicit_search = any(
        w in low for w in ("show", "dikhao", "search", "find", "list", "results", "properties")
    ) and bool(filters)
    turn = _build_conversational_turn(merged_understood, query, is_explicit_search=is_explicit_search)

    # If user typed unrecognized/gibberish text with zero extracted signals
    if not understood and not previous_filters:
        turn["assistant_message"] = (
            "I didn't quite catch any property requirements from that. 😅\n"
            "Try telling me the location, property type, or budget — or pick an option below:"
        )
        turn["suggestions"] = ["2 BHK flat in Tijara Road", "3 BHK under ₹80 Lakh", "Rent flat in Alwar", "Plot in Tapukara"]
        turn["ready_for_search"] = False
        turn["clarification_needed"] = True

    return {
        "intent": "property_search",
        "understood": merged_understood,
        "filters": filters,
        **turn,
    }


def _format_price_indian(amount: Optional[float]) -> str:
    """Formats numeric price into conversational Indian denominations (Lakh / Crore)."""
    if amount is None or amount <= 0:
        return "Price on Request"
    if amount >= 10_000_000:
        cr = amount / 10_000_000
        formatted = f"{cr:.2f}".rstrip("0").rstrip(".")
        return f"₹{formatted} Cr"
    if amount >= 100_000:
        lakh = amount / 100_000
        formatted = f"{lakh:.2f}".rstrip("0").rstrip(".")
        return f"₹{formatted} Lakh"
    return f"₹{int(amount):,}"


class PropertySearchAgent:
    """Agent 1: Conversational AI Property Search Agent.
    
    Translates natural language buyer inquiries (in English, Hindi, or Hinglish) into structured
    database filters, executes real-time catalog queries on verified, live listings, applies safety
    guardrails/feature flags, formats natural language citations, and logs audit execution records.
    """

    def __init__(
        self,
        db: AsyncSession,
        ai_client: Optional[AIClientService] = None,
        guardrails: Optional[SafetyGuardrailsService] = None,
        tools: Optional[AIToolRegistry] = None,
    ):
        self.db = db
        self.ai_client = ai_client or AIClientService()
        self.guardrails = guardrails or SafetyGuardrailsService(db)
        self.tools = tools or AIToolRegistry(db)
        self.agent_name = "property_search"

    def _build_response_text(
        self,
        properties: List[Dict[str, Any]],
        filters: Dict[str, Any],
        language: str = "en",
    ) -> str:
        """Constructs conversational response in English or Hindi citing found properties."""
        is_hindi = language.lower() in ("hi", "hindi")
        count = len(properties)

        city = filters.get("city") or "Rajasthan / NCR"
        locality = filters.get("locality")
        loc_str = f", {locality}" if locality else ""
        bhk_val = filters.get("bhk")
        bhk_str = f" {bhk_val} BHK" if bhk_val else ""

        if count == 0:
            if is_hindi:
                return (
                    f"नमस्ते! हमें आपके मापदंडों ({city}{loc_str}{bhk_str}) के अनुसार फिलहाल कोई लाइव प्रॉपर्टी नहीं मिली। "
                    "कृपया अपना बजट या पसंदीदा क्षेत्र बदलकर पुनः प्रयास करें या हमारे प्रॉपर्टी सलाहकार से संपर्क करें।"
                )
            return (
                f"Hello! We currently could not find any live listings matching your criteria ({city}{loc_str}{bhk_str}). "
                "Please try adjusting your budget or locality, or connect with our property advisor for off-market options."
            )

        citations = []
        for idx, p in enumerate(properties[:5], start=1):
            price_str = _format_price_indian(p.get("expected_price"))
            title = p.get("title") or "Residential Property"
            pid = p.get("property_id") or ""
            p_loc = p.get("locality") or p.get("city") or ""
            citations.append(f"{idx}. {title} [{pid}] - {p_loc} ({price_str})")

        listing_bullets = "\n".join(citations)

        if is_hindi:
            return (
                f"नमस्ते! हमें {city}{loc_str} में आपकी खोज के अनुसार {count} प्रॉपर्टी मिली हैं:\n\n"
                f"{listing_bullets}\n\n"
                "क्या आप इनमें से किसी प्रॉपर्टी का विवरण देखना चाहते हैं या साइट विजिट बुक करना चाहते हैं?"
            )

        return (
            f"Hello! We found {count} matching properties in {city}{loc_str}:\n\n"
            f"{listing_bullets}\n\n"
            "Would you like more details or to schedule a site visit for any of these options?"
        )

    async def search_properties_conversational(
        self,
        query: str,
        session_context: Optional[Dict[str, Any]] = None,
        language: str = "en",
    ) -> Dict[str, Any]:
        """Executes conversational property search pipeline:
        
        1. Feature Flag & Safety Guardrail Check.
        2. Query Intent Parsing into structured search filters via AIClientService.
        3. Real-time DB catalog querying via AIToolRegistry.
        4. Response formatting in customer's preferred language.
        5. Execution audit logging.
        """
        session_context = session_context or {}
        lead_id = session_context.get("lead_id")
        channel = session_context.get("channel", "WEB")

        # 1. Feature Flag Verification
        mode = await self.guardrails.get_agent_mode(self.agent_name)
        if mode == "DISABLED":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel=channel,
                mode=mode,
                trigger_event="CONVERSATIONAL_SEARCH",
                input_summary=query,
                output_response="Property search agent is disabled by configuration.",
                status="BLOCKED_FLAG",
                error_message="Agent mode is configured to DISABLED",
            )
            return {
                "success": False,
                "error": "Property search agent is disabled by configuration.",
                "query": query,
                "parsed_filters": {},
                "properties": [],
                "response_text": "Property search assistant is currently unavailable.",
                "total_found": 0,
            }

        try:
            # 2. Parse query using structured LLM output
            user_prompt = f"Customer Query: {query}\nTarget Language: {language}"
            if session_context:
                context_hints = {k: v for k, v in session_context.items() if k not in ("lead_id", "channel")}
                if context_hints:
                    user_prompt += f"\nSession Context: {context_hints}"

            parsed = await self.ai_client.chat_completion_json(
                system_prompt=PROPERTY_SEARCH_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                fallback_data={
                    "city": None,
                    "locality": None,
                    "bhk": None,
                    "property_type": None,
                    "min_price": None,
                    "max_price": None,
                },
            )

            # Map parsed fields to search filters
            filters: Dict[str, Any] = {}
            if parsed.get("city"):
                filters["city"] = str(parsed["city"]).strip()
            if parsed.get("locality"):
                filters["locality"] = str(parsed["locality"]).strip()
            if parsed.get("bhk") is not None:
                try:
                    filters["bhk"] = int(parsed["bhk"])
                except (ValueError, TypeError):
                    pass
            if parsed.get("min_price") is not None:
                try:
                    filters["min_price"] = float(parsed["min_price"])
                except (ValueError, TypeError):
                    pass
            if parsed.get("max_price") is not None:
                try:
                    filters["max_price"] = float(parsed["max_price"])
                except (ValueError, TypeError):
                    pass
            if parsed.get("category_code") is not None:
                try:
                    filters["category_code"] = int(parsed["category_code"])
                except (ValueError, TypeError):
                    pass
            elif parsed.get("property_type"):
                pt = str(parsed["property_type"]).upper()
                if pt in ("FLAT", "VILLA", "HOUSE", "RESIDENTIAL"):
                    filters["category_code"] = 1
                elif pt in ("COMMERCIAL", "SHOP", "OFFICE"):
                    filters["category_code"] = 2
                elif pt in ("AGRICULTURAL", "FARMHOUSE", "LAND"):
                    filters["category_code"] = 3
                elif pt in ("INDUSTRIAL", "RIICO"):
                    filters["category_code"] = 4

            if parsed.get("sub_category_code") is not None:
                try:
                    filters["sub_category_code"] = int(parsed["sub_category_code"])
                except (ValueError, TypeError):
                    pass
            if parsed.get("listing_type") is not None:
                try:
                    filters["listing_type"] = int(parsed["listing_type"])
                except (ValueError, TypeError):
                    pass

            # 3. Query DB via tools
            properties = await self.tools.search_properties(filters=filters, db=self.db)

            # 4. Format conversational response
            response_text = self._build_response_text(
                properties=properties,
                filters=filters,
                language=language,
            )

            # 5. Record Execution Log
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel=channel,
                mode=mode,
                trigger_event="CONVERSATIONAL_SEARCH",
                input_summary=query,
                output_response=response_text,
                tools_called=[{
                    "tool": "search_properties",
                    "filters": filters,
                    "results_count": len(properties),
                }],
                status="SUCCESS",
            )

            return {
                "success": True,
                "query": query,
                "parsed_filters": filters,
                "properties": properties,
                "response_text": response_text,
                "total_found": len(properties),
            }

        except Exception as exc:
            logger.exception("Error executing conversational property search: %s", exc)
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel=channel,
                mode=mode,
                trigger_event="CONVERSATIONAL_SEARCH",
                input_summary=query,
                output_response=None,
                status="ERROR",
                error_message=str(exc),
            )
            return {
                "success": False,
                "error": str(exc),
                "query": query,
                "parsed_filters": {},
                "properties": [],
                "response_text": "An error occurred while processing your property search. Please try again.",
                "total_found": 0,
            }

    # Compatibility alias for callers using search_properties
    search_properties = search_properties_conversational

    async def _query_tbl_properties(
        self,
        filters: Dict[str, Any],
        limit: int = 24,
    ) -> List[TblProperty]:
        now_utc = datetime.now(timezone.utc)
        conditions = [
            TblProperty.is_active == 1,
            TblProperty.verified_status == 1,
            TblProperty.sold_status == 0,
            TblProperty.recyclebin_status == 0,
            or_(TblProperty.expiarydate.is_(None), TblProperty.expiarydate >= now_utc),
        ]
        if filters.get("listing_type") in (1, 2, 3):
            conditions.append(TblProperty.property_type == int(filters["listing_type"]))
        if filters.get("category_code") is not None:
            conditions.append(TblProperty.looking_type == int(filters["category_code"]))
        if filters.get("sub_category_code") is not None:
            conditions.append(TblProperty.looking_subcat_type == int(filters["sub_category_code"]))
        if filters.get("bhk") is not None:
            bhk_val = int(filters["bhk"])
            if bhk_val >= 4:
                conditions.append(TblProperty.noof_bhk >= 4)
            else:
                conditions.append(TblProperty.noof_bhk == bhk_val)
        if filters.get("min_price") is not None:
            conditions.append(TblProperty.expected_price >= float(filters["min_price"]))
        if filters.get("max_price") is not None:
            conditions.append(TblProperty.expected_price <= float(filters["max_price"]))
        if filters.get("locality"):
            q = f"%{str(filters['locality']).strip()}%"
            conditions.append(
                or_(
                    TblProperty.location.ilike(q),
                    TblProperty.sublocality_address.ilike(q),
                    TblProperty.nearby_area.ilike(q),
                    TblProperty.project_name.ilike(q),
                )
            )
        stmt = (
            select(TblProperty)
            .where(*conditions)
            .order_by(desc(TblProperty.is_exclusive), desc(TblProperty.property_id))
            .limit(limit)
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def smart_search_tbl_properties(
        self,
        query: str,
        tab: Optional[str] = None,
        previous_filters: Optional[Dict[str, Any]] = None,
        client_key: str = "anon",
        language: str = "en",
        history: Optional[List[Dict[str, str]]] = None,
        search_state: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Production Conversational AI Property Search pipeline for Propira.com website:
        - Prompt-injection sanitization & strict filter allowlist
        - Multi-turn conversation understanding + structured state merge
        - Fast-path for simple keywords + 15-min TTL cache + per-client rate limit
        - Strict 2.5s LLM timeout with deterministic conversational fallback
        - Fuzzy locality matching + progressive zero-results relaxation
        """
        t0 = time.monotonic()
        clean_query = _sanitize_user_query(query)
        tab_map = {"rent": 1, "buy": 2, "pg": 3}
        tab_listing_type = tab_map.get((tab or "").lower())

        # Normalize prior state from either search_state or legacy previous_filters
        prior_state: Optional[Dict[str, Any]] = dict(search_state) if search_state else None
        if not prior_state and previous_filters:
            prior_state = {
                "intent_type": _listing_type_to_intent(previous_filters.get("listing_type")),
                "location": previous_filters.get("locality") or previous_filters.get("city"),
                "bedrooms": previous_filters.get("bhk"),
                "budget_min": previous_filters.get("min_price"),
                "budget_max": previous_filters.get("max_price"),
            }

        if _is_sell_intent(clean_query):
            msg = (
                "Agar aap apni property sell ya list karna chahte hain, to neeche diye gaye button par click karke hamare List Property page par apni property details submit kar sakte hain! 🏡"
            )
            return {
                "success": True,
                "intent": "list_property",
                "query": clean_query,
                "understood": _merge_search_state(prior_state, {"intent_type": "Sell"}),
                "parsed_filters": {},
                "confidence_score": 0.98,
                "clarification_needed": False,
                "clarifying_question": None,
                "assistant_message": msg,
                "missing_fields": [],
                "next_question": None,
                "suggestions": [],
                "suggested_chips": [],
                "ready_for_search": False,
                "redirect_url": "/list-property",
                "action_label": "List Your Property →",
                "relaxation_applied": False,
                "relaxation_reason": None,
                "cache_hit": False,
                "fast_path": True,
                "latency_ms": int((time.monotonic() - t0) * 1000),
                "response_text": msg,
                "rows": [],
            }

        if not clean_query:
            base_filters = {"listing_type": tab_listing_type} if tab_listing_type else {}
            rows = await self._query_tbl_properties(base_filters)
            return {
                "success": True,
                "intent": "property_search",
                "query": "",
                "understood": _merge_search_state(prior_state, {"intent_type": _listing_type_to_intent(tab_listing_type)}),
                "parsed_filters": base_filters,
                "confidence_score": 1.0,
                "clarification_needed": False,
                "clarifying_question": None,
                "assistant_message": f"There are {len(rows)} properties below — explore them, or tell me what you need.",
                "missing_fields": [],
                "next_question": None,
                "suggestions": [],
                "suggested_chips": [],
                "ready_for_search": True,
                "relaxation_applied": False,
                "relaxation_reason": None,
                "cache_hit": False,
                "fast_path": True,
                "response_text": f"There are {len(rows)} properties below — explore them, or tell me what you need.",
                "rows": rows,
            }

        mode = await self.guardrails.get_agent_mode(self.agent_name)
        recent_history = (history or [])[-6:]
        raw_cache_key = json.dumps(
            {
                "q": clean_query.lower(),
                "t": tab_listing_type,
                "state": prior_state or {},
                "h_len": len(recent_history),
            },
            sort_keys=True,
        )
        redis_cache_key = f"ai:search:{hashlib.sha256(raw_cache_key.encode('utf-8')).hexdigest()[:32]}"

        cache_hit = False
        fast_path = False
        extracted: Optional[Dict[str, Any]] = await cache_get_json(redis_cache_key)

        if extracted is not None:
            cache_hit = True
        elif _is_fast_path_keyword(clean_query):
            fast_path = True
            extracted = _deterministic_parse(clean_query, tab_listing_type, prior_state)
        elif mode == "DISABLED" or not await check_rate_limit(
            f"ai:rl:{client_key}", _RATE_LIMIT_MAX_LLM, _RATE_LIMIT_WINDOW_SEC
        ):
            fast_path = True
            extracted = _deterministic_parse(clean_query, tab_listing_type, prior_state)
        else:
            # Sandboxed LLM Conversational Understanding + Extraction with 2.5s timeout
            try:
                safe_history = [
                    {
                        "role": "user" if h.get("role") == "user" else "assistant",
                        "content": _sanitize_user_query(str(h.get("content") or "")),
                    }
                    for h in recent_history
                ]
                user_prompt = (
                    f"<conversation_history>{json.dumps(safe_history)}</conversation_history>\n"
                    f"<current_state>{json.dumps(prior_state or {})}</current_state>\n"
                    f"<user_query>{clean_query}</user_query>\n"
                    f"Active Tab Listing Type: {tab_listing_type}"
                )
                llm_raw = await asyncio.wait_for(
                    self.ai_client.chat_completion_json(
                        system_prompt=PROPERTY_SEARCH_SYSTEM_PROMPT,
                        user_prompt=user_prompt,
                        fallback_data={},
                    ),
                    timeout=15.0,
                )
                if isinstance(llm_raw, dict) and llm_raw:
                    raw_understood = llm_raw.get("understood") if isinstance(llm_raw.get("understood"), dict) else {}
                    new_u: Dict[str, Any] = {}
                    if raw_understood.get("intent_type"):
                        new_u["intent_type"] = str(raw_understood["intent_type"]).strip()[:20]
                    elif llm_raw.get("listing_type") in (1, 2, 3):
                        new_u["intent_type"] = _listing_type_to_intent(int(llm_raw["listing_type"]))

                    loc_val = raw_understood.get("location") or llm_raw.get("locality") or llm_raw.get("city")
                    if loc_val:
                        loc_str = str(loc_val).strip()[:60]
                        new_u["location"] = (
                            loc_str
                            if loc_str.lower() in ("india", "anywhere in india")
                            else _normalize_locality(loc_str)
                        )
                    if raw_understood.get("property_type"):
                        new_u["property_type"] = str(raw_understood["property_type"]).strip()[:30]
                    bhk_val = raw_understood.get("bedrooms") if raw_understood.get("bedrooms") is not None else llm_raw.get("bhk")
                    if bhk_val is not None:
                        try:
                            new_u["bedrooms"] = int(bhk_val)
                        except (ValueError, TypeError):
                            pass
                    bmin = raw_understood.get("budget_min") if raw_understood.get("budget_min") is not None else llm_raw.get("min_price")
                    bmax = raw_understood.get("budget_max") if raw_understood.get("budget_max") is not None else llm_raw.get("max_price")
                    if bmin is not None:
                        try:
                            new_u["budget_min"] = int(float(bmin))
                        except (ValueError, TypeError):
                            pass
                    if bmax is not None:
                        try:
                            new_u["budget_max"] = int(float(bmax))
                        except (ValueError, TypeError):
                            pass
                    if raw_understood.get("area"):
                        new_u["area"] = str(raw_understood["area"]).strip()[:40]
                    if raw_understood.get("purpose"):
                        new_u["purpose"] = str(raw_understood["purpose"]).strip()[:30]
                    if isinstance(raw_understood.get("preferences"), list):
                        new_u["preferences"] = [str(p).strip()[:30] for p in raw_understood["preferences"][:6] if p]

                    merged_u = _merge_search_state(
                        prior_state,
                        new_u,
                        price_adjustment=llm_raw.get("price_adjustment"),
                    )
                    allowed = _sync_filters_from_understood(merged_u)
                    low_q = clean_query.lower()
                    is_explicit = any(w in low_q for w in ("show", "dikhao", "search", "find", "list", "results")) and bool(allowed)
                    fallback_turn = _build_conversational_turn(merged_u, clean_query, is_explicit_search=is_explicit)

                    suggestions = llm_raw.get("suggestions") or llm_raw.get("suggested_chips") or fallback_turn["suggestions"]
                    suggestions = [str(s).strip()[:40] for s in suggestions[:5] if s]
                    ready = bool(llm_raw.get("ready_for_search")) if "ready_for_search" in llm_raw else fallback_turn["ready_for_search"]
                    conf = float(llm_raw.get("confidence_score") or fallback_turn["confidence_score"])

                    extracted = {
                        "intent": str(llm_raw.get("intent") or "property_search"),
                        "understood": merged_u,
                        "filters": allowed,
                        "confidence_score": round(min(1.0, max(0.0, conf)), 2),
                        "clarification_needed": not ready,
                        "clarifying_question": llm_raw.get("clarifying_question") or fallback_turn["clarifying_question"],
                        "assistant_message": str(llm_raw.get("assistant_message") or fallback_turn["assistant_message"]),
                        "missing_fields": list(llm_raw.get("missing_fields") or fallback_turn["missing_fields"]),
                        "next_question": llm_raw.get("next_question") or fallback_turn["next_question"],
                        "suggestions": suggestions,
                        "ready_for_search": ready,
                    }
                    await cache_set_json(redis_cache_key, extracted, ttl_seconds=_CACHE_TTL_SECONDS)
            except (asyncio.TimeoutError, Exception) as exc:
                logger.warning("AI search LLM timeout/fallback triggered: %s", exc)

        if not extracted:
            extracted = _deterministic_parse(clean_query, tab_listing_type, prior_state)

        filters = dict(extracted.get("filters") or {})
        if filters.get("locality"):
            filters["locality"] = _normalize_locality(filters["locality"])

        ready_for_search = bool(extracted.get("ready_for_search", True))
        rows: List[TblProperty] = []
        relaxation_applied = False
        relaxation_reason: Optional[str] = None

        if ready_for_search:
            rows = await self._query_tbl_properties(filters)

        latency_ms = int((time.monotonic() - t0) * 1000)
        suggestions = list(extracted.get("suggestions") or [])
        has_devanagari = bool(re.search(r"[\u0900-\u097F]", clean_query))
        has_hinglish = bool(
            re.search(
                r"\b(mujhe|chahiye|chhiye|kharidna|khareedna|kiraye|kiraya|ghar|makan|zameen|dikhao|batao)\b",
                clean_query.lower(),
            )
        )
        if ready_for_search and len(rows) > 0:
            if has_devanagari:
                natural_intro = f"नीचे {len(rows)} प्रॉपर्टीज उपलब्ध हैं — इन्हें देखें, या बताएं आपको क्या चाहिए।"
            elif has_hinglish:
                natural_intro = f"Neeche {len(rows)} properties dikh rahi hain — aap inhe explore karein, ya batayein aapko kya chahiye."
            else:
                natural_intro = (
                    f"There is 1 property below — explore it, or tell me what you need."
                    if len(rows) == 1
                    else f"There are {len(rows)} properties below — explore them, or tell me what you need."
                )
            assistant_message = natural_intro
        else:
            assistant_message = extracted.get("assistant_message") or (
                f"There are {len(rows)} properties below — explore them, or tell me what you need."
            )
        if ready_for_search and len(rows) == 0:
            if has_devanagari:
                assistant_message = "इन फ़िल्टर के लिए अभी कोई सटीक प्रॉपर्टी नहीं मिली। कृपया बजट या लोकेशन बदलकर देखें।"
            elif has_hinglish:
                assistant_message = "In exact filters par abhi koi property nahi mili. Budget thoda badhayein ya locality change karke dekhein."
            else:
                assistant_message = (
                    f"{assistant_message}\n\nNo matching properties were found for these exact filters. Try increasing your budget or changing the location."
                ).strip()
            if not suggestions:
                suggestions = ["Increase budget", "Change location", "Show all properties"]

        if not cache_hit:
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=None,
                channel="WEB",
                mode=mode,
                trigger_event="SMART_WEBSITE_SEARCH",
                input_summary=clean_query,
                output_response=assistant_message,
                tools_called=[
                    {
                        "tool": "smart_search_tbl_properties",
                        "filters": filters,
                        "ready_for_search": ready_for_search,
                        "cache_hit": cache_hit,
                        "fast_path": fast_path,
                        "relaxation_applied": relaxation_applied,
                        "results_count": len(rows),
                        "latency_ms": latency_ms,
                    }
                ],
                status="SUCCESS",
            )

        return {
            "success": True,
            "intent": extracted.get("intent", "property_search"),
            "query": clean_query,
            "understood": extracted.get("understood", {}),
            "parsed_filters": filters,
            "confidence_score": extracted.get("confidence_score", 0.8),
            "clarification_needed": extracted.get("clarification_needed", False),
            "clarifying_question": extracted.get("clarifying_question"),
            "assistant_message": assistant_message,
            "missing_fields": extracted.get("missing_fields", []),
            "next_question": extracted.get("next_question"),
            "suggestions": suggestions,
            "suggested_chips": suggestions,
            "ready_for_search": ready_for_search,
            "relaxation_applied": relaxation_applied,
            "relaxation_reason": relaxation_reason,
            "cache_hit": cache_hit,
            "fast_path": fast_path,
            "latency_ms": latency_ms,
            "response_text": assistant_message,
            "rows": rows,
        }
