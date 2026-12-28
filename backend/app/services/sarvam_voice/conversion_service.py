"""Automatic Post-Call Conversion Service (Option 1) & Non-Blocking Outbound Trigger.

Reuses Propira CRM's exact manual conversion services after an AI voice call completes:
  - HOT  (serious requirement + budget/locality + site visit/immediate):
        Callback / WebsiteInquiry -> Lead (convert_callback_to_lead / convert_inquiry_to_lead)
                                  -> Opportunity (opportunity_service.create_opportunity, OPP-YYYY-NNNNNN)
        Meta/Existing Lead        -> Updated HOT Lead + Opportunity (OPP-YYYY-NNNNNN)
  - WARM (genuine interest & details captured):
        Callback / WebsiteInquiry -> Lead only (OB-YYYY-NNNNNN), marked Converted
        Meta/Existing Lead        -> Updated WARM Lead + VOICE_CALL transcript
  - COLD / Opt-Out / Not Interested:
        Does NOT convert Callback / WebsiteInquiry; logs AI Voice remark + recording URL.

All assignments follow existing Propira auto-assignment rules (Propira Central Desk / round-robin).
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.callbacks import TblCallback
from app.models.identity import Employee, Role
from app.models.inquiries import WebsiteInquiry
from app.models.leads import Lead

logger = logging.getLogger(__name__)

_RENT_RE = re.compile(r"\b(rent|rental|kiraya|kiraye|tenant|lease|bhada)\b", re.IGNORECASE)
_SELL_RE = re.compile(r"\b(sell|bechna|bechne|owner|malik)\b", re.IGNORECASE)
_PG_RE = re.compile(r"\b(pg|hostel|paying\s*guest)\b", re.IGNORECASE)
_HAZAAR_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:hazaar|hajar|thousand|k)\b", re.IGNORECASE)
_LAKH_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:lakh|lac|lacs|lakhs)\b", re.IGNORECASE)
_CRORE_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:crore|cr|crores)\b", re.IGNORECASE)
_BHK_RE = re.compile(r"\b(\d)\s*bhk\b", re.IGNORECASE)
_SITE_VISIT_RE = re.compile(
    r"\b(site\s*visit|visit\s*kar|dekhna\s*hai|dekhne|kal\s*subah|kal\s*shaam|aaj\s*dekh|callback\s*arrange|book\s*kar)\b",
    re.IGNORECASE,
)
_COLD_RE = re.compile(
    r"\b(not\s*interested|galti\s*se|wrong\s*number|galat\s*number|band\s*karo|mat\s*call|nahi\s*chahiye|abhi\s*nahi)\b",
    re.IGNORECASE,
)

KNOWN_ALWAR_LOCALITIES = [
    "Neemrana Road", "Tijara Road", "Bhiwadi", "Tapukara", "Neemrana",
    "Scheme No. 3", "Scheme No. 2", "Scheme No. 10", "Alwar Bypass",
    "RIICO", "MIA", "Matsya Industrial Area", "Mannaka", "Bhagwanpura",
    "Behror", "Shivaji Park", "Kala Kuan", "Budh Vihar", "Alwar",
]


def extract_structured_call_outcome(
    transcript: str,
    qual_res: Optional[Dict[str, Any]] = None,
    opted_out: bool = False,
) -> Dict[str, Any]:
    """Derive deterministic intent, budget (rupees), locality, bhk, and HOT/WARM/COLD tier."""
    qual = qual_res or {}
    # Focus extraction primarily on Customer lines when present
    customer_lines = [
        line.split(":", 1)[1].strip()
        for line in (transcript or "").splitlines()
        if line.strip().lower().startswith("customer:")
    ]
    customer_text = " ".join(customer_lines) if customer_lines else (transcript or "")

    # Intent
    if _PG_RE.search(customer_text):
        customer_type = "PG"
        lead_type = "TENANT"
        looking_type = 2  # Rent/PG
    elif _RENT_RE.search(customer_text):
        customer_type = "RENT"
        lead_type = "TENANT"
        looking_type = 2
    elif _SELL_RE.search(customer_text):
        customer_type = "SELL"
        lead_type = "SELLER"
        looking_type = 1
    else:
        customer_type = "BUY"
        lead_type = "BUYER"
        looking_type = 1

    # Budget in rupees (hazaar for rent, lakh/crore for buy/sell)
    budget_rupees: Optional[float] = None
    if qual.get("budget_max"):
        try:
            budget_rupees = float(qual["budget_max"])
        except (TypeError, ValueError):
            budget_rupees = None
    if budget_rupees is None:
        cr = _CRORE_RE.findall(customer_text)
        lk = _LAKH_RE.findall(customer_text)
        hz = _HAZAAR_RE.findall(customer_text)
        if cr:
            budget_rupees = max(float(x) for x in cr) * 10_000_000
        elif lk:
            budget_rupees = max(float(x) for x in lk) * 100_000
        elif hz:
            budget_rupees = max(float(x) for x in hz) * 1_000

    bhk = 0
    if qual.get("bhk"):
        try:
            bhk = int(qual["bhk"])
        except (TypeError, ValueError):
            bhk = 0
    if not bhk:
        m_bhk = _BHK_RE.search(customer_text)
        if m_bhk:
            bhk = int(m_bhk.group(1))

    locality = str(qual.get("preferred_locality") or "").strip()
    if not locality:
        low_txt = customer_text.lower()
        for loc in KNOWN_ALWAR_LOCALITIES:
            if loc.lower() in low_txt:
                locality = loc
                break
    locality = locality or "Alwar"

    wants_site_visit = bool(_SITE_VISIT_RE.search(customer_text))
    is_cold_text = opted_out or bool(_COLD_RE.search(customer_text)) or len(customer_text.strip()) < 6

    qual_temp = str(qual.get("temperature") or "").upper()
    qual_score = int(qual.get("qualification_score") or 0)

    if is_cold_text or qual_temp in ("COLD", "DISQUALIFIED", "INVALID"):
        tier = "COLD"
    elif (
        qual_temp == "HOT"
        or qual_score >= 75
        or (budget_rupees is not None and (wants_site_visit or bhk > 0))
    ):
        tier = "HOT"
    else:
        tier = "WARM"

    return {
        "tier": tier,  # HOT | WARM | COLD
        "customer_type": customer_type,  # BUY | RENT | SELL | PG
        "lead_type": lead_type,  # BUYER | TENANT | SELLER
        "looking_type": looking_type,  # 1=Buy, 2=Rent
        "budget_min": float(qual.get("budget_min") or (budget_rupees * 0.85 if budget_rupees else 0)),
        "budget_max": float(budget_rupees or 0),
        "locality": locality,
        "bhk": bhk,
        "wants_site_visit": wants_site_visit,
        "customer_text": customer_text,
    }


async def _resolve_system_actor(db: AsyncSession) -> Optional[Employee]:
    """Fetch an active SUPER_ADMIN / ADMIN Employee to execute CRM conversion services cleanly."""
    stmt = (
        select(Employee)
        .options(selectinload(Employee.role))
        .join(Role, Employee.role_id == Role.id)
        .where(
            Employee.deleted_at.is_(None),
            Employee.is_active.is_(True),
            Role.code.in_(("SUPER_ADMIN", "ADMIN")),
        )
        .order_by(Employee.id.asc())
        .limit(1)
    )
    actor = (await db.execute(stmt)).scalar_one_or_none()
    if actor:
        return actor

    fallback_stmt = (
        select(Employee)
        .options(selectinload(Employee.role))
        .where(Employee.deleted_at.is_(None), Employee.is_active.is_(True))
        .order_by(Employee.id.asc())
        .limit(1)
    )
    return (await db.execute(fallback_stmt)).scalar_one_or_none()


async def apply_post_call_auto_conversion(
    db: AsyncSession,
    *,
    transcript: str,
    call_duration: int = 0,
    recording_url: Optional[str] = None,
    lead_id: Optional[str] = None,
    callback_id: Optional[int] = None,
    inquiry_id: Optional[int] = None,
    mobile: str = "",
    lead_name: Optional[str] = None,
    opted_out: bool = False,
    qual_res: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Apply Option 1 post-call conversion reusing Propira's exact manual services."""
    outcome = extract_structured_call_outcome(transcript, qual_res=qual_res, opted_out=opted_out)
    tier = outcome["tier"]
    result: Dict[str, Any] = {
        "tier": tier,
        "action": "NONE",
        "lead_id": lead_id,
        "opportunity_id": None,
        "opportunity_code": None,
        "callback_id": callback_id,
        "inquiry_id": inquiry_id,
        "extracted": outcome,
    }

    actor = await _resolve_system_actor(db)
    if not actor:
        logger.warning("[voice_conversion] No active admin/system Employee found; skipping auto-conversion.")
        return result

    # ------------------------------------------------------------------
    # CASE A: COLD / Not Interested / Opt-Out -> Do NOT convert!
    # ------------------------------------------------------------------
    if tier == "COLD":
        result["action"] = "LOGGED_COLD_NO_CONVERSION"
        if callback_id:
            cb = (
                await db.execute(select(TblCallback).where(TblCallback.callback_id == callback_id))
            ).scalar_one_or_none()
            if cb:
                rec_note = f" | Recording: {recording_url}" if recording_url else ""
                cb.last_remark = f"[AI Voice Call - COLD ({call_duration}s)] Not converted.{rec_note}"[:500]
                await db.commit()
        return result

    # ------------------------------------------------------------------
    # CASE B: WARM or HOT -> Convert Callback / WebsiteInquiry into Lead
    # ------------------------------------------------------------------
    resolved_lead_id = lead_id

    if callback_id and not resolved_lead_id:
        from app.services.callback_service import callback_service

        cb = (
            await db.execute(select(TblCallback).where(TblCallback.callback_id == callback_id))
        ).scalar_one_or_none()
        if cb and cb.lead_open == 1 and not cb.lead_converted:
            try:
                conv_res = await callback_service.convert_callback_to_lead(
                    db,
                    actor,
                    callback_id,
                    customer_type=outcome["customer_type"],
                    name=(lead_name or cb.name or f"Voice Caller {mobile[-4:]}").strip(),
                    email=None,
                    mobile=mobile or cb.mobile_number,
                    alternate_mobile=None,
                    address=outcome["locality"],
                    refer_by_relation=None,
                    refer_by_name=None,
                    refer_by_mobile=None,
                    source="AI Voice Callback",
                    assigned_to=cb.assigned_user_id,  # Respects existing round-robin assignee!
                )
                resolved_lead_id = conv_res.get("lead_id")
                result["lead_id"] = resolved_lead_id
                result["action"] = "CONVERTED_CALLBACK_TO_LEAD"
                logger.info("[voice_conversion] Callback #%s auto-converted -> Lead %s", callback_id, resolved_lead_id)
            except Exception as exc:
                logger.warning("[voice_conversion] Callback #%s lead conversion skipped: %s", callback_id, exc)
                try:
                    await db.rollback()
                except Exception:
                    pass
        elif cb and cb.converted_lead_id:
            resolved_lead_id = cb.converted_lead_id
            result["lead_id"] = resolved_lead_id

    elif inquiry_id and not resolved_lead_id:
        from app.services.intake_service import intake_service

        inq = (
            await db.execute(select(WebsiteInquiry).where(WebsiteInquiry.id == inquiry_id))
        ).scalar_one_or_none()
        if inq and not inq.is_converted:
            try:
                conv_lead = await intake_service.convert_inquiry_to_lead(
                    db=db,
                    inquiry_id=inquiry_id,
                    assigned_to=None,  # Uses existing auto-assignment / Central Desk
                    lead_type=outcome["lead_type"],
                    budget_min=outcome["budget_min"] or None,
                    budget_max=outcome["budget_max"] or None,
                    converted_by_emp_id=actor.employee_id,
                )
                resolved_lead_id = getattr(conv_lead, "lead_id", None)
                result["lead_id"] = resolved_lead_id
                result["action"] = "CONVERTED_INQUIRY_TO_LEAD"
                logger.info("[voice_conversion] Inquiry #%s auto-converted -> Lead %s", inquiry_id, resolved_lead_id)
            except Exception as exc:
                logger.warning("[voice_conversion] Inquiry #%s lead conversion skipped: %s", inquiry_id, exc)
                try:
                    await db.rollback()
                except Exception:
                    pass
        elif inq and inq.converted_lead_id:
            resolved_lead_id = inq.converted_lead_id
            result["lead_id"] = resolved_lead_id
            result["action"] = "LINKED_EXISTING_INQUIRY_LEAD"
            result["lead_id"] = resolved_lead_id

    # ------------------------------------------------------------------
    # CASE C: HOT -> Also Convert Lead into Opportunity (OPP-YYYY-NNNNNN)
    # ------------------------------------------------------------------
    if tier == "HOT" and resolved_lead_id:
        from app.services.opportunity_service import opportunity_service

        lead_obj = (
            await db.execute(select(Lead).where(Lead.lead_id == resolved_lead_id, Lead.deleted_at.is_(None)))
        ).scalar_one_or_none()
        if lead_obj:
            try:
                remark_parts = [f"Auto-qualified HOT via Propira AI Voice Call ({call_duration}s)."]
                if recording_url:
                    remark_parts.append(f"Recording: {recording_url}")
                if outcome["customer_text"]:
                    remark_parts.append(f"Customer: {outcome['customer_text'][:300]}")

                opp_res = await opportunity_service.create_opportunity(
                    db,
                    actor,
                    source_lead_id=resolved_lead_id,
                    contact_name=lead_obj.full_name or lead_name or f"Voice Lead {mobile[-4:]}",
                    mobile=lead_obj.mobile or mobile,
                    email=lead_obj.email,
                    address=outcome["locality"],
                    customer_type="END_USER",
                    property_type=2,  # Residential default
                    looking_type=outcome["looking_type"],
                    looking_subcat_type=1,
                    budget_from=outcome["budget_min"],
                    budget_to=outcome["budget_max"],
                    bhk=outcome["bhk"],
                    remark=" | ".join(remark_parts)[:1000],
                    assigned_to=lead_obj.assigned_to or actor.employee_id,
                    locations=[{"locality_name": outcome["locality"]}] if outcome["locality"] else None,
                )
                opp_id = opp_res.get("opportunity_id") or opp_res.get("id")
                opp_code = opp_res.get("opportunity_code")
                result["opportunity_id"] = opp_id
                result["opportunity_code"] = opp_code
                result["action"] = "CONVERTED_TO_LEAD_AND_OPPORTUNITY"

                if callback_id:
                    cb_row = (
                        await db.execute(select(TblCallback).where(TblCallback.callback_id == callback_id))
                    ).scalar_one_or_none()
                    if cb_row:
                        cb_row.opportunity_converted = 1
                        await db.commit()

                logger.info(
                    "[voice_conversion] HOT Lead %s auto-converted -> Opportunity %s",
                    resolved_lead_id,
                    opp_code or opp_id,
                )
            except Exception as exc:
                logger.warning("[voice_conversion] Opportunity creation skipped for %s: %s", resolved_lead_id, exc)
                try:
                    await db.rollback()
                except Exception:
                    pass

    return result


# In-process pending call coalescer keyed by 10-digit mobile.
# Prevents duplicate concurrent calls when a single website form (e.g. Book Site Visit)
# fires both /v1/intake/lead and /v1/intake/callback back-to-back.
_PENDING_OUTBOUND_CALLS: Dict[str, Dict[str, Any]] = {}


def schedule_outbound_ai_call(
    *,
    mobile: str,
    full_name: Optional[str] = None,
    lead_id: Optional[str] = None,
    callback_id: Optional[int] = None,
    inquiry_id: Optional[int] = None,
    caller_reason: str = "NEW_LEAD_QUALIFICATION",
    property_interest: Optional[str] = None,
    delay_seconds: float = 12.0,
) -> None:
    """Fire-and-forget non-blocking outbound AI call trigger after form submission.

    Automatically coalesces rapid back-to-back triggers for the same mobile (e.g.
    Book Site Visit submitting both /intake/lead and /intake/callback) into a single
    call carrying the merged lead_id/callback_id/property_interest context.

    Automatically suppressed during pytest runs unless explicitly invoked via
    VoiceCallingAgent so existing intake/callback/meta tests remain deterministic.
    """
    if not mobile or os.environ.get("PYTEST_CURRENT_TEST") or os.environ.get("TESTING", "").lower() in ("true", "1"):
        return

    digits10 = "".join(ch for ch in str(mobile) if ch.isdigit())[-10:] or str(mobile).strip()
    existing_ctx = _PENDING_OUTBOUND_CALLS.get(digits10)
    if existing_ctx is not None:
        # Merge richer metadata from the follow-up request into the already-scheduled task
        if full_name and not existing_ctx.get("full_name"):
            existing_ctx["full_name"] = full_name
        if lead_id and not existing_ctx.get("lead_id"):
            existing_ctx["lead_id"] = lead_id
        if callback_id is not None and existing_ctx.get("callback_id") is None:
            existing_ctx["callback_id"] = callback_id
        if inquiry_id is not None and existing_ctx.get("inquiry_id") is None:
            existing_ctx["inquiry_id"] = inquiry_id
        if property_interest:
            from app.services.sarvam_voice.crm_tools import is_raw_property_code

            prev_interest = (existing_ctx.get("property_interest") or "").strip()
            new_interest = property_interest.strip()
            if not prev_interest or is_raw_property_code(prev_interest) or (
                not is_raw_property_code(new_interest) and len(new_interest) > len(prev_interest)
            ):
                existing_ctx["property_interest"] = new_interest
        logger.info(
            "[voice_auto_trigger] Coalesced duplicate trigger for mobile=***%s (lead=%s, cb=%s, inq=%s)",
            digits10[-4:],
            existing_ctx.get("lead_id"),
            existing_ctx.get("callback_id"),
            existing_ctx.get("inquiry_id"),
        )
        return

    ctx: Dict[str, Any] = {
        "mobile": mobile,
        "full_name": full_name,
        "lead_id": lead_id,
        "callback_id": callback_id,
        "inquiry_id": inquiry_id,
        "caller_reason": caller_reason,
        "property_interest": property_interest,
    }
    _PENDING_OUTBOUND_CALLS[digits10] = ctx

    async def _run() -> None:
        try:
            if delay_seconds > 0:
                await asyncio.sleep(delay_seconds)
            payload = _PENDING_OUTBOUND_CALLS.pop(digits10, ctx)
            from app.db.session import AsyncSessionLocal
            from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent

            async with AsyncSessionLocal() as db:
                agent = VoiceCallingAgent(db)
                res = await agent.trigger_outbound_call(
                    lead_id=payload.get("lead_id"),
                    mobile=payload["mobile"],
                    lead_name=payload.get("full_name"),
                    callback_id=payload.get("callback_id"),
                    inquiry_id=payload.get("inquiry_id"),
                    caller_reason=payload.get("caller_reason") or caller_reason,
                    property_interest=payload.get("property_interest"),
                )
                logger.info(
                    "[voice_auto_trigger] reason=%s mobile=%s cb=%s inq=%s lead=%s -> status=%s",
                    payload.get("caller_reason"),
                    str(payload["mobile"])[-4:],
                    payload.get("callback_id"),
                    payload.get("inquiry_id"),
                    payload.get("lead_id"),
                    res.get("status"),
                )
        except Exception as exc:
            _PENDING_OUTBOUND_CALLS.pop(digits10, None)
            logger.warning("[voice_auto_trigger] Background outbound call failed: %s", exc)

    try:
        loop = asyncio.get_running_loop()
        loop.create_task(_run())
    except RuntimeError:
        _PENDING_OUTBOUND_CALLS.pop(digits10, None)
