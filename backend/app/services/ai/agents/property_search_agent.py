from __future__ import annotations
import asyncio
import difflib
import json
import logging
import re
import time
from datetime import datetime, timezone
from typing import Optional, Dict, Any, List, Tuple

from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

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

# In-memory 15-minute TTL cache & per-client rate limiter for LLM cost control
_SEARCH_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_CACHE_TTL_SECONDS = 900
_RATE_BUCKETS: Dict[str, List[float]] = {}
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


def _is_fast_path_keyword(query: str) -> bool:
    words = query.strip().split()
    if len(words) <= 2:
        low = query.lower().strip()
        if low in LOCALITY_ALIASES:
            return True
        if difflib.get_close_matches(query, KNOWN_LOCALITIES, n=1, cutoff=0.78):
            return True
    return False


def _allow_llm_call(client_key: str) -> bool:
    now = time.monotonic()
    bucket = [t for t in _RATE_BUCKETS.get(client_key, []) if now - t < _RATE_LIMIT_WINDOW_SEC]
    if len(bucket) >= _RATE_LIMIT_MAX_LLM:
        _RATE_BUCKETS[client_key] = bucket
        return False
    bucket.append(now)
    _RATE_BUCKETS[client_key] = bucket
    return True


def _deterministic_parse(
    query: str,
    tab_listing_type: Optional[int],
    previous_filters: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """Fast regex/keyword parser used for fast-path, timeouts, rate-limits, or disabled LLM."""
    low = query.lower()
    filters: Dict[str, Any] = {}

    if tab_listing_type in (1, 2, 3):
        filters["listing_type"] = tab_listing_type
    if any(w in low for w in ("rent", "kiraye", "kiraya", "lease")):
        filters["listing_type"] = 1
    elif any(w in low for w in ("pg", "hostel", "paying guest", "co-living")):
        filters["listing_type"] = 3
    elif any(w in low for w in ("buy", "sale", "kharid", "purchase")):
        filters["listing_type"] = 2

    bhk_match = re.search(r"(\d)\s*bhk", low)
    if bhk_match:
        filters["bhk"] = int(bhk_match.group(1))

    # Budget extraction (e.g. "50 lakh", "50L", "1.5 cr", "15000")
    cr_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:cr|crore)", low)
    lakh_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b", low)
    if cr_match:
        filters["max_price"] = int(float(cr_match.group(1)) * 10_000_000)
    elif lakh_match:
        filters["max_price"] = int(float(lakh_match.group(1)) * 100_000)

    if any(w in low for w in ("commercial", "shop", "showroom", "office")):
        filters["category_code"] = 2
    elif any(w in low for w in ("warehouse", "factory", "industrial", "riico")):
        filters["category_code"] = 4
    elif any(w in low for w in ("agriculture", "farm", "kheti")):
        filters["category_code"] = 3
    elif bhk_match or any(w in low for w in ("flat", "apartment", "villa", "house", "plot", "ghar")):
        filters["category_code"] = 1

    # Locality extraction
    for alias, target in LOCALITY_ALIASES.items():
        if alias in low:
            filters["locality"] = target
            break
    if "locality" not in filters:
        for loc in KNOWN_LOCALITIES:
            if loc.lower() in low and loc != "Alwar":
                filters["locality"] = loc
                break
        if "locality" not in filters and _is_fast_path_keyword(query):
            filters["locality"] = _normalize_locality(query)

    # Multi-turn follow-up adjustments (e.g. "aur sasta dikhao")
    is_followup_cheaper = any(w in low for w in ("sasta", "cheaper", "kam budget", "low price"))
    if previous_filters and (is_followup_cheaper or len(filters) <= 1):
        merged = {k: v for k, v in previous_filters.items() if v is not None}
        merged.update(filters)
        if is_followup_cheaper and merged.get("max_price"):
            merged["max_price"] = int(float(merged["max_price"]) * 0.8)
        filters = merged

    vague = not any(
        k in filters for k in ("locality", "bhk", "max_price", "min_price")
    )
    return {
        "filters": filters,
        "confidence_score": 0.45 if vague else 0.82,
        "clarification_needed": vague,
        "clarifying_question": (
            "Aap Buy, Rent ya PG dekhna chahte hain? Locality ya budget batayein."
            if vague
            else None
        ),
        "suggested_chips": (
            ["2 BHK in Tijara Road", "Under ₹50 Lakh", "Rent Flats in Alwar", "Boys PG"]
            if vague
            else []
        ),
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
    ) -> Dict[str, Any]:
        """Production AI Property Search pipeline for AlwarMap.com website:
        - Prompt-injection sanitization & strict filter allowlist
        - Fast-path for simple keywords + 15-min TTL cache + per-client rate limit
        - Strict 2.5s LLM timeout with deterministic regex fallback
        - Fuzzy locality matching + multi-turn context merge
        - Ambiguity detection (confidence_score, clarification_needed)
        - Progressive zero-results relaxation (±20% budget / broaden locality)
        """
        t0 = time.monotonic()
        clean_query = _sanitize_user_query(query)
        tab_map = {"rent": 1, "buy": 2, "pg": 3}
        tab_listing_type = tab_map.get((tab or "").lower())

        if not clean_query:
            base_filters = {"listing_type": tab_listing_type} if tab_listing_type else {}
            rows = await self._query_tbl_properties(base_filters)
            return {
                "success": True,
                "query": "",
                "parsed_filters": base_filters,
                "confidence_score": 1.0,
                "clarification_needed": False,
                "clarifying_question": None,
                "suggested_chips": [],
                "relaxation_applied": False,
                "relaxation_reason": None,
                "cache_hit": False,
                "fast_path": True,
                "response_text": f"Showing {len(rows)} verified properties.",
                "rows": rows,
            }

        mode = await self.guardrails.get_agent_mode(self.agent_name)
        cache_key = json.dumps(
            {
                "q": clean_query.lower(),
                "t": tab_listing_type,
                "prev": previous_filters or {},
            },
            sort_keys=True,
        )

        cache_hit = False
        fast_path = False
        extracted: Optional[Dict[str, Any]] = None

        cached = _SEARCH_CACHE.get(cache_key)
        if cached and (time.monotonic() - cached[0]) < _CACHE_TTL_SECONDS:
            cache_hit = True
            extracted = cached[1]
        elif _is_fast_path_keyword(clean_query) and not previous_filters:
            fast_path = True
            extracted = _deterministic_parse(clean_query, tab_listing_type, None)
        elif mode == "DISABLED" or not _allow_llm_call(client_key):
            fast_path = True
            extracted = _deterministic_parse(clean_query, tab_listing_type, previous_filters)
        else:
            # Sandboxed LLM Extraction with 2.5s timeout
            try:
                user_prompt = (
                    f"<user_query>{clean_query}</user_query>\n"
                    f"Active Tab Listing Type: {tab_listing_type}\n"
                    f"Previous Filters Context: {json.dumps(previous_filters or {})}"
                )
                llm_raw = await asyncio.wait_for(
                    self.ai_client.chat_completion_json(
                        system_prompt=PROPERTY_SEARCH_SYSTEM_PROMPT,
                        user_prompt=user_prompt,
                        fallback_data={},
                    ),
                    timeout=2.5,
                )
                if isinstance(llm_raw, dict) and llm_raw:
                    allowed: Dict[str, Any] = {}
                    if llm_raw.get("locality"):
                        allowed["locality"] = _normalize_locality(str(llm_raw["locality"]))
                    if llm_raw.get("city"):
                        allowed["city"] = str(llm_raw["city"]).strip()[:60]
                    if llm_raw.get("bhk") is not None:
                        try:
                            allowed["bhk"] = int(llm_raw["bhk"])
                        except (ValueError, TypeError):
                            pass
                    if llm_raw.get("listing_type") in (1, 2, 3):
                        allowed["listing_type"] = int(llm_raw["listing_type"])
                    elif tab_listing_type:
                        allowed["listing_type"] = tab_listing_type
                    if llm_raw.get("category_code") in (1, 2, 3, 4):
                        allowed["category_code"] = int(llm_raw["category_code"])
                    if llm_raw.get("sub_category_code") is not None:
                        try:
                            allowed["sub_category_code"] = int(llm_raw["sub_category_code"])
                        except (ValueError, TypeError):
                            pass
                    if llm_raw.get("min_price") is not None:
                        try:
                            allowed["min_price"] = float(llm_raw["min_price"])
                        except (ValueError, TypeError):
                            pass
                    if llm_raw.get("max_price") is not None:
                        try:
                            allowed["max_price"] = float(llm_raw["max_price"])
                        except (ValueError, TypeError):
                            pass

                    # Multi-turn merge if previous_filters present
                    if previous_filters and llm_raw.get("price_adjustment") == "CHEAPER":
                        merged = {k: v for k, v in previous_filters.items() if v is not None}
                        merged.update(allowed)
                        if merged.get("max_price"):
                            merged["max_price"] = int(float(merged["max_price"]) * 0.8)
                        allowed = merged

                    conf = float(llm_raw.get("confidence_score") or 0.75)
                    clar_needed = bool(llm_raw.get("clarification_needed")) or conf < 0.6
                    extracted = {
                        "filters": allowed,
                        "confidence_score": round(min(1.0, max(0.0, conf)), 2),
                        "clarification_needed": clar_needed,
                        "clarifying_question": llm_raw.get("clarifying_question"),
                        "suggested_chips": (llm_raw.get("suggested_chips") or [])[:4],
                    }
                    _SEARCH_CACHE[cache_key] = (time.monotonic(), extracted)
            except (asyncio.TimeoutError, Exception) as exc:
                logger.warning("AI search LLM timeout/fallback triggered: %s", exc)

        if not extracted:
            extracted = _deterministic_parse(clean_query, tab_listing_type, previous_filters)

        filters = dict(extracted.get("filters") or {})
        if filters.get("locality"):
            filters["locality"] = _normalize_locality(filters["locality"])

        # Query live TblProperty
        rows = await self._query_tbl_properties(filters)
        relaxation_applied = False
        relaxation_reason: Optional[str] = None

        # Progressive Zero-Results Relaxation
        if len(rows) == 0 and filters:
            relaxed = dict(filters)
            if relaxed.get("max_price"):
                relaxed["max_price"] = int(float(relaxed["max_price"]) * 1.2)
            if relaxed.get("locality"):
                relaxed.pop("locality", None)
            rows = await self._query_tbl_properties(relaxed)
            if len(rows) > 0:
                relaxation_applied = True
                relaxation_reason = (
                    "Exact match nahi mila — budget (±20%) aur nearby Alwar locations ke options dikha rahe hain."
                )
            else:
                # Tier 2 fallback: keep listing_type only
                tier2 = {"listing_type": filters["listing_type"]} if filters.get("listing_type") else {}
                rows = await self._query_tbl_properties(tier2)
                if len(rows) > 0:
                    relaxation_applied = True
                    relaxation_reason = "Exact filters par 0 results mile — matching category ke latest verified options dikha rahe hain."

        latency_ms = int((time.monotonic() - t0) * 1000)
        summary_text = (
            relaxation_reason
            if relaxation_applied and relaxation_reason
            else f"Found {len(rows)} verified properties for '{clean_query}'."
        )

        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=None,
            channel="WEB",
            mode=mode,
            trigger_event="SMART_WEBSITE_SEARCH",
            input_summary=clean_query,
            output_response=summary_text,
            tools_called=[
                {
                    "tool": "smart_search_tbl_properties",
                    "filters": filters,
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
            "query": clean_query,
            "parsed_filters": filters,
            "confidence_score": extracted.get("confidence_score", 0.8),
            "clarification_needed": extracted.get("clarification_needed", False),
            "clarifying_question": extracted.get("clarifying_question"),
            "suggested_chips": extracted.get("suggested_chips", []),
            "relaxation_applied": relaxation_applied,
            "relaxation_reason": relaxation_reason,
            "cache_hit": cache_hit,
            "fast_path": fast_path,
            "latency_ms": latency_ms,
            "response_text": summary_text,
            "rows": rows,
        }
