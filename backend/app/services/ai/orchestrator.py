from __future__ import annotations
import logging
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import and_, desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from app.models.leads import LeadActivity
from app.models.messenger_session import TblMessengerSession
from app.models.properties import TblProperty
from app.services.ai.agents.customer_support_agent import CustomerSupportAgent
from app.services.ai.agents.lead_qualification_agent import LeadQualificationAgent
from app.services.ai.agents.meta_lead_agent import MetaLeadAgent, _extract_mobile_from_text
from app.services.ai.agents.property_search_agent import PropertySearchAgent
from app.services.ai.agents.site_visit_agent import SiteVisitAgent
from app.services.ai.llm_client import AIClientService
from app.services.ai.safety_guardrails import SafetyGuardrailsService

logger = logging.getLogger(__name__)

OPT_OUT_PATTERN = re.compile(
    r"\b(stop|unsubscribe|opt\s*out|optout|band\s*karo|roko|hatao)\b",
    re.IGNORECASE,
)

CASUAL_GREETING_PATTERN = re.compile(
    r"^(hi+|hello+|hey+|hlo|namaste|good\s+(?:morning|afternoon|evening)|"
    r"kaise\s+ho|kya\s+haal(?:\s+hai)?|how\s+are\s+you|thanks?|thank\s+you|"
    r"dhanyavaad|shukriya|ok+|okay|cool|great|bye+)[\s!.,?]*$",
    re.IGNORECASE,
)

FAQ_SUPPORT_PATTERN = re.compile(
    r"\b(rera|90a|90-a|patta|registry|brokerage|commission|fees|charges|office|timing|hours|"
    r"address|contact|email|grievance|privacy|terms|disclaimer|fraud|complaint|legal|advocate|"
    r"verification|ai\s+verified|owner\s+declared|propira\s+kya|who\s+are\s+you|about\s+propira)\b",
    re.IGNORECASE,
)

SELL_INTENT_PATTERN = re.compile(
    r"\b(sell|bechna|bechni|bechne|list\s+my\s+property|owner\s+listing|apna\s+(?:flat|plot|villa|ghar|makaan|shop|dukaan)\s+(?:bech|sell))\b",
    re.IGNORECASE,
)
RENT_INTENT_PATTERN = re.compile(
    r"\b(rent|kiraya|kiraye|lease|pg|co-living|tenant)\b",
    re.IGNORECASE,
)
BUY_INTENT_PATTERN = re.compile(
    r"\b(buy|kharidna|kharidni|purchase|chahiye|looking\s+for|need\s+a|bhk|flat|plot|villa|house|home|shop|showroom|office|commercial)\b",
    re.IGNORECASE,
)
VISIT_INTENT_PATTERN = re.compile(
    r"\b(site\s*visit|visit\s+book|book\s+visit|schedule\s+visit|dekhna\s+hai|dekhni\s+hai)\b",
    re.IGNORECASE,
)

ORCHESTRATOR_TOOLS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "answer_support_or_policy",
            "description": "Call CustomerSupportAgent for general Propira questions, RERA/90A, office hours, verification rules, or escalations.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string"},
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_session_fields",
            "description": "Save extracted customer intent and Buyer/Seller details into the conversation session.",
            "parameters": {
                "type": "object",
                "properties": {
                    "intent": {"type": "string", "enum": ["CASUAL", "SUPPORT", "BUY", "RENT", "SELL"]},
                    "name": {"type": "string"},
                    "phone": {"type": "string"},
                    "city": {"type": "string"},
                    "location": {"type": "string"},
                    "property_type": {"type": "string"},
                    "bhk": {"type": "integer"},
                    "budget_inr": {"type": "number"},
                    "budget_text": {"type": "string"},
                    "possession": {"type": "string"},
                    "size_sqft": {"type": "string"},
                    "expected_price_inr": {"type": "number"},
                    "expected_price_text": {"type": "string"},
                    "ownership": {"type": "string"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_matching_properties",
            "description": "Search live verified properties in Propira database matching buyer requirements.",
            "parameters": {
                "type": "object",
                "properties": {
                    "location": {"type": "string"},
                    "property_type": {"type": "string"},
                    "bhk": {"type": "integer"},
                    "max_budget_inr": {"type": "number"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "save_crm_lead",
            "description": "Create or update a CRM Lead and run LeadQualificationAgent once phone number is shared.",
            "parameters": {
                "type": "object",
                "properties": {
                    "phone": {"type": "string"},
                    "name": {"type": "string"},
                    "customer_type": {"type": "string", "enum": ["BUYER", "SELLER"]},
                    "requirement_summary": {"type": "string"},
                },
                "required": ["phone", "customer_type"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_seller_draft_listing",
            "description": "Create Seller CRM Lead AND an UNVERIFIED property draft (never auto-published) once seller details and phone are collected.",
            "parameters": {
                "type": "object",
                "properties": {
                    "owner_name": {"type": "string"},
                    "phone": {"type": "string"},
                    "property_type": {"type": "string"},
                    "location": {"type": "string"},
                    "size_sqft": {"type": "string"},
                    "bhk": {"type": "integer"},
                    "expected_price_inr": {"type": "number"},
                    "ownership": {"type": "string"},
                },
                "required": ["phone", "location"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "book_site_visit",
            "description": "Check availability and book a property site visit via SiteVisitAgent.",
            "parameters": {
                "type": "object",
                "properties": {
                    "preferred_date": {"type": "string", "description": "YYYY-MM-DD"},
                    "preferred_time": {"type": "string", "description": "HH:MM e.g. 11:00"},
                    "property_id": {"type": "integer"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "notify_sales_team",
            "description": "Log a high-priority sales team alert on the CRM lead for serious qualified buyers or seller drafts.",
            "parameters": {
                "type": "object",
                "properties": {
                    "summary": {"type": "string"},
                    "priority": {"type": "string", "enum": ["HIGH", "MEDIUM"]},
                },
                "required": ["summary"],
            },
        },
    },
]


def _parse_indian_price(text: str) -> Optional[float]:
    if not text:
        return None
    cr_matches = re.findall(r"(\d+(?:\.\d+)?)\s*(?:cr|crore|crores)\b", text, re.IGNORECASE)
    if cr_matches:
        return float(cr_matches[-1]) * 10_000_000.0
    lakh_matches = re.findall(r"(\d+(?:\.\d+)?)\s*(?:lakh|lac|lacs|lakhs|l)\b", text, re.IGNORECASE)
    if lakh_matches:
        return float(lakh_matches[-1]) * 100_000.0
    k_matches = re.findall(r"(\d+(?:\.\d+)?)\s*(?:k|thousand)\b", text, re.IGNORECASE)
    if k_matches:
        return float(k_matches[-1]) * 1_000.0
    return None


def _resolve_visit_date_and_time(preferred_date: Optional[str], preferred_time: Optional[str]) -> tuple[str, str]:
    """Resolve natural-language dates ('Sunday', 'tomorrow', '2026-12-27') and times ('4 pm', '16:00') to YYYY-MM-DD & HH:MM."""
    now_ist = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
    raw_date = (preferred_date or "").strip()
    raw_time = (preferred_time or "").strip()

    # 1. Resolve date
    resolved_date: Optional[str] = None
    iso_m = re.search(r"(\d{4}-\d{2}-\d{2})", raw_date)
    if iso_m:
        resolved_date = iso_m.group(1)
    else:
        low_d = raw_date.lower()
        if "today" in low_d or "aaj" in low_d:
            resolved_date = now_ist.strftime("%Y-%m-%d")
        elif "tomorrow" in low_d or "kal" in low_d:
            resolved_date = (now_ist + timedelta(days=1)).strftime("%Y-%m-%d")
        else:
            weekdays = {
                "monday": 0, "mon": 0,
                "tuesday": 1, "tue": 1,
                "wednesday": 2, "wed": 2,
                "thursday": 3, "thu": 3,
                "friday": 4, "fri": 4,
                "saturday": 5, "sat": 5,
                "sunday": 6, "sun": 6,
            }
            for day_name, target_wd in weekdays.items():
                if day_name in low_d:
                    delta = (target_wd - now_ist.weekday()) % 7
                    if delta == 0:
                        delta = 7
                    resolved_date = (now_ist + timedelta(days=delta)).strftime("%Y-%m-%d")
                    break
    if not resolved_date:
        resolved_date = (now_ist + timedelta(days=1)).strftime("%Y-%m-%d")

    # 2. Resolve time
    resolved_time = "11:00"
    if raw_time:
        t_24 = re.search(r"\b(\d{1,2}):(\d{2})\b", raw_time)
        t_ampm = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", raw_time, re.IGNORECASE)
        if t_ampm:
            hr = int(t_ampm.group(1))
            mn = int(t_ampm.group(2) or 0)
            ap = t_ampm.group(3).lower()
            if ap == "pm" and hr < 12:
                hr += 12
            elif ap == "am" and hr == 12:
                hr = 0
            resolved_time = f"{hr:02d}:{mn:02d}"
        elif t_24:
            resolved_time = f"{int(t_24.group(1)):02d}:{int(t_24.group(2)):02d}"

    return resolved_date, resolved_time


def _classify_and_extract(text: str, current_intent: str, current_data: Dict[str, Any]) -> Dict[str, Any]:
    """Determines turn intent (CASUAL / SUPPORT / BUY / RENT / SELL) and extracts structured fields."""
    updates: Dict[str, Any] = {}
    if not text:
        return updates

    clean = text.strip()

    # Priority 1: Explicit casual greeting / thanks (do NOT force lead questions)
    if CASUAL_GREETING_PATTERN.match(clean):
        updates["turn_mode"] = "CASUAL"
        if current_intent == "UNKNOWN":
            updates["intent"] = "CASUAL"
        return updates

    # Priority 2: General support / FAQ / RERA / legal question
    if FAQ_SUPPORT_PATTERN.search(clean) and not (BUY_INTENT_PATTERN.search(clean) or SELL_INTENT_PATTERN.search(clean)):
        updates["turn_mode"] = "SUPPORT"
        if current_intent in ("UNKNOWN", "CASUAL"):
            updates["intent"] = "SUPPORT"

    # Priority 3: Buy / Rent / Sell intent
    if SELL_INTENT_PATTERN.search(clean):
        updates["intent"] = "SELL"
        updates["turn_mode"] = "SELL"
    elif RENT_INTENT_PATTERN.search(clean) and current_intent != "SELL":
        updates["intent"] = "RENT"
        updates["turn_mode"] = "RENT"
    elif BUY_INTENT_PATTERN.search(clean):
        if current_intent in ("UNKNOWN", "CASUAL", "SUPPORT"):
            updates["intent"] = "BUY"
        updates["turn_mode"] = updates.get("intent") or current_intent

    phone = _extract_mobile_from_text(clean)
    if phone:
        updates["phone"] = phone

    code_match = re.search(r"\b(PR-[A-Z0-9]{3,20})\b", clean, re.IGNORECASE)
    if code_match:
        updates["referral_code"] = code_match.group(1).upper()

    name_match = re.search(
        r"(?:my\s+name\s+is|mera\s+naam|i\s+am|naam\s*[:\-]?)\s+([A-Za-z][A-Za-z\s]{1,35}?)(?:\s+(?:hai|hu|hoon|from|and|,|\.)|$)",
        clean,
        re.IGNORECASE,
    )
    if name_match:
        updates["name"] = name_match.group(1).strip().title()

    for ptype, pattern in [
        ("Flat", r"\b(flat|apartment)\b"),
        ("Plot", r"\b(plot|land|zameen|jamin)\b"),
        ("Villa", r"\b(villa|bungalow|independent\s+house|kothi)\b"),
        ("Shop", r"\b(shop|showroom|dukaan)\b"),
        ("Office", r"\b(office|commercial)\b"),
    ]:
        if re.search(pattern, clean, re.IGNORECASE):
            updates["property_type"] = ptype
            break

    bhk_match = re.search(r"\b([1-6])\s*bhk\b", clean, re.IGNORECASE)
    if bhk_match:
        updates["bhk"] = int(bhk_match.group(1))

    for city in ["Jaipur", "Alwar", "Neemrana", "Tapukara", "Bhiwadi", "Gurgaon", "Delhi"]:
        if re.search(rf"\b{city}\b", clean, re.IGNORECASE):
            updates["city"] = city
            break

    # Strip price tokens before extracting locality so 'in alwar 45L' becomes 'Alwar', not 'In Alwar 45L'
    loc_source = re.sub(
        r"\b\d+(?:\.\d+)?\s*(?:cr|crore|crores|lakh|lakhs|lac|lacs|l|k|thousand)\b",
        "",
        clean,
        flags=re.IGNORECASE,
    )
    loc_match = re.search(
        r"\b(?:in|at|near|me|mein|area)\s+([A-Za-z0-9\s\.\-]{3,35}?)(?:\s+(?:me|mein|under|budget|ke|ki|ka|for|plot|flat|villa|bhk|,|\.)|$)",
        loc_source,
        re.IGNORECASE,
    )
    if loc_match:
        loc_val = re.sub(r"^(?:in|at|near|me|mein)\s+", "", loc_match.group(1).strip(), flags=re.IGNORECASE).strip()
        if loc_val and loc_val.lower() not in {"my", "budget", "ready", "move", "alwar", "jaipur"}:
            updates["location"] = loc_val.title()
        elif "city" in updates:
            updates["location"] = updates["city"]
    elif "city" in updates and not current_data.get("location"):
        updates["location"] = updates["city"]

    parsed_price = _parse_indian_price(clean)
    if parsed_price:
        eff_intent = updates.get("intent") or current_intent
        if eff_intent == "SELL":
            updates["expected_price_inr"] = parsed_price
            updates["expected_price_text"] = clean[:80]
        else:
            updates["budget_inr"] = parsed_price
            updates["budget_text"] = clean[:80]

    if re.search(r"\b(ready\s*to\s*move|ready|immediate)\b", clean, re.IGNORECASE):
        updates["possession"] = "Ready to move"
    elif re.search(r"\b(under\s*construction|new\s*launch)\b", clean, re.IGNORECASE):
        updates["possession"] = "Under construction"

    size_match = re.search(r"\b(\d{2,6}(?:\.\d+)?)\s*(?:sq\.?\s*ft|sqft|gaj|sq\.?\s*yd|yard)\b", clean, re.IGNORECASE)
    if size_match:
        updates["size_sqft"] = size_match.group(0).strip()

    if re.search(r"\b(i\s+am\s+owner|khud\s+owner|owner\s+hu|self\s+owned|malik)\b", clean, re.IGNORECASE):
        updates["ownership"] = "Owner"
    elif re.search(r"\b(authorised|authorized|representative|broker|agent|family)\b", clean, re.IGNORECASE):
        updates["ownership"] = "Authorised Representative"

    return updates


class AIOrchestrator:
    """Central AI Orchestrator connecting all Propira AI Agents across channels.

    Routes incoming messages naturally between:
    - Casual Conversation (greetings, chitchat — zero forced form questions)
    - CustomerSupportAgent (FAQs, RERA/90A, office info, legal/fraud escalation)
    - PropertySearchAgent (live verified property matching)
    - MetaLeadAgent + LeadQualificationAgent (CRM lead capture & scoring)
    - Seller Draft Builder (unverified `verified_status=0` drafts)
    - SiteVisitAgent (slot check & booking)
    - Sales Team Alerts (`LeadActivity` notifications)
    """

    def __init__(
        self,
        db: AsyncSession,
        ai_client: Optional[AIClientService] = None,
        guardrails: Optional[SafetyGuardrailsService] = None,
    ):
        self.db = db
        self.ai_client = ai_client or AIClientService()
        self.guardrails = guardrails or SafetyGuardrailsService(db)
        self.agent_name = "ai_orchestrator"

    @staticmethod
    def _session_key(channel: str, sender_id: str) -> str:
        # Preserve direct PSID key for FACEBOOK_DM backwards compatibility
        if channel.upper() == "FACEBOOK_DM":
            return sender_id
        return f"{channel.upper()}:{sender_id}"

    async def _get_or_create_session(
        self,
        channel: str,
        sender_id: str,
        page_id: Optional[str] = None,
    ) -> TblMessengerSession:
        key = self._session_key(channel, sender_id)
        stmt = select(TblMessengerSession).where(TblMessengerSession.psid == key)
        session_obj = (await self.db.execute(stmt)).scalar_one_or_none()
        now = datetime.now(timezone.utc)
        if session_obj is None:
            session_obj = TblMessengerSession(
                psid=key,
                page_id=page_id,
                intent="UNKNOWN",
                collected_data={},
                messages=[],
                last_customer_msg_at=now,
            )
            self.db.add(session_obj)
            await self.db.flush()
        else:
            if page_id:
                session_obj.page_id = page_id
            session_obj.last_customer_msg_at = now
        return session_obj

    async def _search_matching_properties(
        self,
        location: Optional[str] = None,
        property_type: Optional[str] = None,
        bhk: Optional[int] = None,
        max_budget_inr: Optional[float] = None,
        intent: str = "BUY",
    ) -> List[Dict[str, Any]]:
        def _build_stmt(use_bhk: bool, use_budget: bool, use_location: bool):
            conditions = [
                TblProperty.verified_status == 1,
                TblProperty.recyclebin_status == 0,
                TblProperty.sold_status == 0,
                TblProperty.deleted_at.is_(None),
            ]
            if intent == "RENT":
                conditions.append(TblProperty.property_type == 1)
            elif intent == "BUY":
                conditions.append(TblProperty.property_type == 2)

            if use_bhk and bhk and int(bhk) > 0:
                conditions.append(TblProperty.noof_bhk == int(bhk))
            if use_budget and max_budget_inr and float(max_budget_inr) > 0:
                conditions.append(TblProperty.expected_price <= float(max_budget_inr) * 1.15)
            if use_location and location:
                loc_clean = f"%{location.strip()}%"
                conditions.append(
                    (TblProperty.location.ilike(loc_clean))
                    | (TblProperty.sublocality_address.ilike(loc_clean))
                    | (TblProperty.nearby_area.ilike(loc_clean))
                    | (TblProperty.project_name.ilike(loc_clean))
                )
            return (
                select(TblProperty)
                .where(and_(*conditions))
                .order_by(desc(TblProperty.property_id))
                .limit(5)
            )

        # 1. Try exact match first
        rows = list((await self.db.execute(_build_stmt(True, True, True))).scalars().all())
        # 2. If zero results (e.g. stale BHK or slightly tight budget), relax BHK first
        if not rows and bhk:
            rows = list((await self.db.execute(_build_stmt(False, True, True))).scalars().all())
        # 3. Still zero? Relax budget to show closest verified options in that location
        if not rows and max_budget_inr:
            rows = list((await self.db.execute(_build_stmt(False, False, True))).scalars().all())

        return [
            {
                "property_id": p.property_id,
                "code": p.propertyid_no,
                "title": p.project_name or p.sublocality_address or "Verified Property",
                "location": p.location or p.sublocality_address or p.nearby_area or "Alwar",
                "bhk": p.noof_bhk,
                "area": f"{p.area} {p.area_unit or 'Sq.Ft'}" if p.area else None,
                "expected_price": float(p.expected_price or 0),
                "slug": p.slug,
            }
            for p in rows[:3]
        ]

    async def _save_crm_lead(
        self,
        session_obj: TblMessengerSession,
        channel: str,
        sender_id: str,
        phone: str,
        name: Optional[str],
        customer_type: str,
        summary: str,
    ) -> Dict[str, Any]:
        meta_agent = MetaLeadAgent(self.db, guardrails=self.guardrails)
        data = session_obj.collected_data or {}
        res = await meta_agent.process_meta_lead(
            {
                "mobile": phone,
                "full_name": name or data.get("name") or data.get("owner_name") or f"User {sender_id[-4:]}",
                "city": data.get("city") or data.get("location") or "Alwar",
                "text": summary,
                "referral_code": data.get("referral_code"),
                "customer_type": customer_type,
                "budget": data.get("budget_inr") or data.get("expected_price_inr"),
                "sender": {"id": sender_id},
                "page_id": session_obj.page_id,
            },
            channel=channel.upper(),
        )
        if res.get("lead_id"):
            session_obj.lead_id = res["lead_id"]
        return res

    async def _create_seller_draft(
        self,
        session_obj: TblMessengerSession,
        data: Dict[str, Any],
    ) -> Dict[str, Any]:
        if session_obj.draft_property_id:
            return {"created": False, "property_id": session_obj.draft_property_id, "status": "DRAFT_ALREADY_EXISTS"}

        looking_map = {"Flat": 1, "Plot": 1, "Villa": 1, "Shop": 2, "Office": 2}
        ptype_str = str(data.get("property_type") or "Flat")
        looking_type = looking_map.get(ptype_str, 1)
        loc = str(data.get("location") or data.get("city") or "Alwar")
        bhk = int(data.get("bhk") or 0)
        area_raw = re.sub(r"[^\d.]", "", str(data.get("size_sqft") or "0")) or "0"
        price_val = float(data.get("expected_price_inr") or 0)
        owner_name = str(data.get("owner_name") or data.get("name") or "Owner")
        phone = str(data.get("phone") or "")

        code = f"FB-DRAFT-{uuid.uuid4().hex[:6].upper()}"
        draft = TblProperty(
            propertyid_no=code,
            property_type=2,
            looking_type=looking_type,
            location=loc,
            sublocality_address=loc,
            noof_bhk=bhk,
            area=area_raw,
            expected_price=price_val,
            verified_status=0,
            is_active=0,
            source_type=1,
            source_owner_name=owner_name,
            source_owner_mobile=phone,
            description=(
                f"Seller Draft via AI Orchestrator | Ownership: {data.get('ownership', 'Owner')} | "
                f"Type: {ptype_str} | Size: {data.get('size_sqft', 'N/A')} | "
                f"Expected Price: {data.get('expected_price_text', price_val)}"
            ),
        )
        self.db.add(draft)
        await self.db.flush()
        assigned_emp = None
        try:
            from app.services.assignment_service import auto_assign_property_to_sales

            assigned_emp = await auto_assign_property_to_sales(draft, self.db)
        except Exception:
            pass
        if assigned_emp is not None and int(draft.assigned_user_id or 0) > 0:
            try:
                from app.services.notifications.staff_notification_service import notify_staff

                await notify_staff(
                    self.db,
                    category="PROPERTY",
                    event_type="PROPERTY_ASSIGNED",
                    title=f"New Seller Draft Assigned ({code})",
                    body=f"AI seller draft in {loc} ({code}) has been assigned to you.",
                    target_screen="PropertyForm",
                    target_id=str(draft.property_id),
                    payload={"propertyId": int(draft.property_id), "mode": "edit"},
                    channel_id="propira_assignments",
                    employee_pks=[int(draft.assigned_user_id)],
                    allow_self=True,
                )
            except Exception as exc:
                logger.warning("Notification dispatch failed in AIOrchestrator._create_seller_draft: %s", exc)
        session_obj.draft_property_id = draft.property_id
        return {
            "created": True,
            "property_id": draft.property_id,
            "property_code": code,
            "verified_status": 0,
        }

    async def _notify_sales_team(
        self,
        session_obj: TblMessengerSession,
        channel: str,
        summary: str,
        priority: str = "HIGH",
    ) -> Dict[str, Any]:
        if session_obj.lead_id:
            activity = LeadActivity(
                lead_id=session_obj.lead_id,
                action_type="AI_SALES_ALERT",
                outcome=priority,
                note=f"[{priority}] {channel} AI Orchestrator Lead Alert: {summary}",
                next_action="Call qualified lead",
            )
            self.db.add(activity)
        session_obj.sales_notified = 1
        return {"notified": True, "lead_id": session_obj.lead_id, "priority": priority}

    def _build_casual_reply(self, text: str) -> str:
        low = text.lower()
        if any(w in low for w in ("thank", "shukriya", "dhanyavaad")):
            return "You're most welcome! Kabhi bhi koi real estate question ho ya property dekhni ho, bas message kar dijiyega."
        if any(w in low for w in ("kaise ho", "how are you", "kya haal")):
            return "Main bilkul badhiya hoon, shukriya! Batayiye, aaj main aapki kaise madad kar sakta hoon?"
        if "bye" in low:
            return "Dhanyavaad! Aapka din shubh ho. Zaroorat padne par kabhi bhi message karein."
        return "Namaste! Main Propira AI Assistant hoon. Batayiye, aaj main aapki kis tarah help kar sakta hoon?"

    def _build_deterministic_reply(
        self,
        clean_text: str,
        turn_mode: str,
        session_obj: TblMessengerSession,
        matched_props: List[Dict[str, Any]],
        draft_info: Optional[Dict[str, Any]],
        support_reply: Optional[str],
    ) -> str:
        if turn_mode == "CASUAL":
            return self._build_casual_reply(clean_text)

        if turn_mode == "SUPPORT" and support_reply:
            return support_reply

        intent = session_obj.intent
        data = session_obj.collected_data or {}

        if intent == "SELL":
            if draft_info and draft_info.get("property_id"):
                return (
                    f"Dhanyavaad {data.get('owner_name') or data.get('name') or 'ji'}! "
                    f"Aapki property details save ho gayi hain (Draft ID: {draft_info.get('property_code', draft_info['property_id'])}). "
                    "Hamari verification team aapse jaldi call par connect karegi — verify hone ke baad hi property Propira par publish hogi."
                )
            missing = []
            if not data.get("property_type"):
                missing.append("property type (Flat, Plot, Villa ya Shop)")
            if not data.get("location"):
                missing.append("area/location")
            if not data.get("size_sqft"):
                missing.append("size (sq. ft. / gaj)")
            if not data.get("expected_price_inr"):
                missing.append("expected price")
            if not data.get("ownership"):
                missing.append("kya aap owner hain ya authorised representative")
            if not (data.get("owner_name") or data.get("name")):
                missing.append("aapka naam")
            if not data.get("phone"):
                missing.append("contact mobile number")
            return f"Bilkul! Main aapki property selling mein help karunga. Kripya bataiye: {', '.join(missing[:2])}?"

        if intent in ("BUY", "RENT"):
            if matched_props and not data.get("phone"):
                prop_lines = "\n".join(
                    f"• {p['code']} — {p['bhk'] or ''} BHK in {p['location']} (₹{int(p['expected_price']):,})"
                    for p in matched_props[:2]
                )
                return (
                    f"{data.get('location') or 'Aapke area'} mein {len(matched_props)} verified options available hain:\n"
                    f"{prop_lines}\n\nKya main aapko inki details aur site visit schedule bhejun? Apna 10-digit mobile number share kar dijiye."
                )
            if matched_props and data.get("phone"):
                prop_lines = "\n".join(
                    f"• {p['code']} — {p['bhk'] or ''} BHK in {p['location']} (₹{int(p['expected_price']):,})"
                    for p in matched_props[:3]
                )
                return (
                    f"Thank you! Aapki request save ho gayi hai. Ye options aapke liye match hue hain:\n"
                    f"{prop_lines}\n\nSite visit book karne ke liye preferred date aur time bata dijiye!"
                )
            missing = []
            if not data.get("property_type"):
                missing.append("property type (Flat, Plot, Villa ya Commercial)")
            if not data.get("location"):
                missing.append("preferred location/city")
            if data.get("property_type") in (None, "Flat", "Villa") and not data.get("bhk"):
                missing.append("BHK (1/2/3 BHK)")
            if not data.get("budget_inr"):
                missing.append("budget")
            if not data.get("phone"):
                missing.append("10-digit mobile number")
            if not missing:
                return "Thank you! Hamari sales team ko aapki requirement share kar di gayi hai. Kya aap site visit book karna chahenge?"
            return f"Zaroor! Sahi options dikhane ke liye apna {' aur '.join(missing[:2])} bataiye?"

        return support_reply or self._build_casual_reply(clean_text)

    async def process_message(
        self,
        channel: str,
        sender_id: str,
        text: str,
        page_id: Optional[str] = None,
        referral_code: Optional[str] = None,
        sender_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Unified multi-agent orchestration entry point for any conversational channel."""
        clean_text = (text or "").strip()

        if clean_text and OPT_OUT_PATTERN.search(clean_text):
            return {
                "success": True,
                "status": "OPT_OUT",
                "intent": "OPT_OUT",
                "reply_text": "You have been opted out of promotional messages from Propira. Reply anytime if you need assistance.",
                "collected_data": {},
                "matched_properties_count": 0,
                "lead_id": None,
                "draft_property_id": None,
                "sales_notified": False,
            }

        session_obj = await self._get_or_create_session(channel, sender_id, page_id)
        data: Dict[str, Any] = dict(session_obj.collected_data or {})
        if sender_name and not data.get("name"):
            data["name"] = sender_name
        if referral_code:
            data["referral_code"] = referral_code

        extracted = _classify_and_extract(clean_text, session_obj.intent, data)
        turn_mode = extracted.pop("turn_mode", session_obj.intent)
        if extracted.get("intent"):
            session_obj.intent = extracted.pop("intent")
        if session_obj.intent == "SELL" and "name" in extracted:
            extracted["owner_name"] = extracted["name"]
        data.update({k: v for k, v in extracted.items() if v is not None})
        session_obj.collected_data = data

        history: List[Dict[str, str]] = list(session_obj.messages or [])
        if clean_text:
            history.append({"role": "user", "content": clean_text})
        history = history[-14:]

        matched_props: List[Dict[str, Any]] = []
        draft_info: Optional[Dict[str, Any]] = None
        support_reply: Optional[str] = None

        if turn_mode == "SUPPORT":
            support_agent = CustomerSupportAgent(self.db, ai_client=self.ai_client, guardrails=self.guardrails)
            sup_res = await support_agent.answer_inquiry(
                customer_query=clean_text,
                session_context={"channel": channel, "lead_id": session_obj.lead_id},
            )
            sup_text = str(sup_res.get("response") or "").strip()
            if sup_text and "currently unavailable" not in sup_text.lower():
                support_reply = sup_text

        if session_obj.intent in ("BUY", "RENT") and turn_mode not in ("CASUAL", "SUPPORT"):
            matched_props = await self._search_matching_properties(
                location=data.get("location") or data.get("city"),
                property_type=data.get("property_type"),
                bhk=data.get("bhk"),
                max_budget_inr=data.get("budget_inr"),
                intent=session_obj.intent,
            )

        if data.get("phone"):
            cust_type = "SELLER" if session_obj.intent == "SELL" else "BUYER"
            summary = f"Intent={session_obj.intent}, Data={data}"
            await self._save_crm_lead(
                session_obj, channel, sender_id, str(data["phone"]), data.get("name"), cust_type, summary
            )
            if session_obj.intent == "SELL" and data.get("location") and not session_obj.draft_property_id:
                draft_info = await self._create_seller_draft(session_obj, data)
            if not session_obj.sales_notified:
                await self._notify_sales_team(session_obj, channel, summary, priority="HIGH")

        now_ist = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
        today_label = now_ist.strftime("%Y-%m-%d (%A)")
        upcoming_cal = ", ".join(
            (now_ist + timedelta(days=i)).strftime("%A=%Y-%m-%d")
            for i in range(7)
        )
        system_msg = {
            "role": "system",
            "content": (
                f"You are Propira's Central AI Real Estate Assistant (Alwar & Jaipur, Rajasthan). "
                f"Today's date (IST): {today_label}. Upcoming 7 days: {upcoming_cal}. "
                "IMPORTANT CONVERSATION RULES: "
                "1) Match the user's language (Hinglish/English) and keep replies concise without markdown '**'. "
                "2) If the user is doing casual chat/greeting ('hi', 'kaise ho', 'thanks'), reply warmly WITHOUT asking for budget, location, or phone number. "
                "3) If the user asks a general/RERA/policy/company/office question, call `answer_support_or_policy` WITHOUT pushing a lead form. "
                "4) For BUY/RENT/SELL intent, ask 1-2 missing questions at a time and use `search_matching_properties` for live verified listings. "
                "5) STRICT BOOKING RULE: NEVER claim a site visit is booked or confirmed unless you actually call `book_site_visit` AND it returns `success: true` with a `visit_id`. "
                "Always pick the exact YYYY-MM-DD date from the 'Upcoming 7 days' calendar above (never guess dates!). "
                "If `phone` is missing in Collected fields or `book_site_visit` returns `needs_phone: true`, politely ask for their 10-digit mobile number FIRST before confirming. "
                f"Current session intent: {session_obj.intent}. Collected fields: {data}. Matching properties: {matched_props}."
            ),
        }

        async def _tool_exec(fn_name: str, args: Dict[str, Any]) -> Any:
            nonlocal matched_props, draft_info, support_reply
            if fn_name == "answer_support_or_policy":
                support_agent = CustomerSupportAgent(self.db, ai_client=self.ai_client, guardrails=self.guardrails)
                res = await support_agent.answer_inquiry(
                    customer_query=args.get("query") or clean_text,
                    session_context={"channel": channel, "lead_id": session_obj.lead_id},
                )
                return res
            if fn_name == "update_session_fields":
                if args.get("intent"):
                    session_obj.intent = args["intent"]
                for k, v in args.items():
                    if k != "intent" and v is not None:
                        data[k] = v
                session_obj.collected_data = dict(data)
                flag_modified(session_obj, "collected_data")
                return {"ok": True, "collected_data": data}
            if fn_name == "search_matching_properties":
                matched_props = await self._search_matching_properties(
                    location=args.get("location") or data.get("location"),
                    property_type=args.get("property_type") or data.get("property_type"),
                    bhk=args.get("bhk") or data.get("bhk"),
                    max_budget_inr=args.get("max_budget_inr") or data.get("budget_inr"),
                    intent=session_obj.intent if session_obj.intent in ("BUY", "RENT") else "BUY",
                )
                return {"count": len(matched_props), "properties": matched_props}
            if fn_name == "save_crm_lead":
                return await self._save_crm_lead(
                    session_obj,
                    channel,
                    sender_id,
                    args["phone"],
                    args.get("name"),
                    args.get("customer_type", "BUYER"),
                    args.get("requirement_summary", ""),
                )
            if fn_name == "create_seller_draft_listing":
                data.update({k: v for k, v in args.items() if v is not None})
                session_obj.collected_data = data
                await self._save_crm_lead(
                    session_obj, channel, sender_id, args["phone"], args.get("owner_name"), "SELLER", str(data)
                )
                draft_info = await self._create_seller_draft(session_obj, data)
                return draft_info
            if fn_name == "book_site_visit":
                from app.models.leads import SiteVisit

                visit_date, slot_time = _resolve_visit_date_and_time(
                    args.get("preferred_date"),
                    args.get("preferred_time"),
                )
                # Ensure we have a real CRM Lead before creating SiteVisit (FK on leads.lead_id)
                if not session_obj.lead_id:
                    if data.get("phone"):
                        await self._save_crm_lead(
                            session_obj,
                            channel,
                            sender_id,
                            str(data["phone"]),
                            data.get("name"),
                            "BUYER",
                            f"Site visit requested for {visit_date} at {slot_time}",
                        )
                    else:
                        return {
                            "success": False,
                            "needs_phone": True,
                            "scheduled_date": visit_date,
                            "scheduled_time": slot_time,
                            "message": "Please share your 10-digit mobile number so I can confirm and save your site visit booking.",
                        }

                # Resolve target TblProperty cleanly
                prop_obj = None
                req_pid = args.get("property_id")
                if req_pid:
                    try:
                        prop_obj = (
                            await self.db.execute(
                                select(TblProperty).where(TblProperty.property_id == int(req_pid))
                            )
                        ).scalar_one_or_none()
                    except (TypeError, ValueError):
                        prop_obj = (
                            await self.db.execute(
                                select(TblProperty).where(TblProperty.propertyid_no == str(req_pid))
                            )
                        ).scalar_one_or_none()
                if prop_obj is None and matched_props:
                    prop_obj = (
                        await self.db.execute(
                            select(TblProperty).where(TblProperty.property_id == int(matched_props[0]["property_id"]))
                        )
                    ).scalar_one_or_none()

                prop_code = prop_obj.propertyid_no if prop_obj else (str(req_pid) if req_pid else None)
                prop_title = (
                    (prop_obj.project_name or prop_obj.sublocality_address or prop_obj.location)
                    if prop_obj
                    else "Propira Verified Property"
                )

                sv = SiteVisit(
                    lead_id=session_obj.lead_id,
                    property_id=prop_code,
                    property_title=prop_title,
                    scheduled_date=visit_date,
                    scheduled_time=slot_time,
                    status="SCHEDULED",
                    notes=f"Booked via {channel} AI Assistant ({visit_date} {slot_time})",
                    created_by="AI_ORCHESTRATOR",
                )
                self.db.add(sv)
                self.db.add(
                    LeadActivity(
                        lead_id=session_obj.lead_id,
                        action_type="SITE_VISIT",
                        outcome="SCHEDULED",
                        note=f"Site visit booked via {channel} for {prop_title} ({prop_code or 'N/A'}) on {visit_date} at {slot_time}",
                        performed_by=None,
                        created_at=datetime.now(timezone.utc),
                    )
                )
                await self.db.flush()
                return {
                    "success": True,
                    "visit_id": sv.id,
                    "lead_id": session_obj.lead_id,
                    "property_code": prop_code,
                    "property_title": prop_title,
                    "scheduled_date": visit_date,
                    "scheduled_time": slot_time,
                    "status": "SCHEDULED",
                    "message": f"Site visit confirmed for {prop_title} on {visit_date} at {slot_time}!",
                }
            if fn_name == "notify_sales_team":
                return await self._notify_sales_team(session_obj, channel, args.get("summary", ""), args.get("priority", "HIGH"))
            return {"error": "Unknown tool"}

        ai_reply = await self.ai_client.chat_with_tools(
            messages=[system_msg, *history],
            tools=ORCHESTRATOR_TOOLS,
            tool_executor=_tool_exec,
        )

        reply_text = ai_reply or self._build_deterministic_reply(
            clean_text, turn_mode, session_obj, matched_props, draft_info, support_reply
        )

        history.append({"role": "assistant", "content": reply_text})
        session_obj.collected_data = dict(data)
        session_obj.messages = list(history[-14:])
        flag_modified(session_obj, "collected_data")
        flag_modified(session_obj, "messages")
        await self.db.commit()

        return {
            "success": True,
            "status": "OK",
            "intent": session_obj.intent,
            "turn_mode": turn_mode,
            "collected_data": session_obj.collected_data,
            "matched_properties_count": len(matched_props),
            "lead_id": session_obj.lead_id,
            "draft_property_id": session_obj.draft_property_id,
            "sales_notified": bool(session_obj.sales_notified),
            "last_customer_msg_at": session_obj.last_customer_msg_at,
            "reply_text": reply_text,
        }
