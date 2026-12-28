from __future__ import annotations
import logging
import os
import re
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.leads import Lead, LeadActivity, TblLead
from app.models.ai_agents import AIAgentConfig
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.ai.llm_client import AIClientService

logger = logging.getLogger(__name__)

DND_MARKERS = {"DND", "DO_NOT_DISTURB", "OPTED_OUT", "OPT_OUT"}
_DND_TEXT_RE = re.compile(
    r"\b(dnd|do\s*not\s*disturb|opt[\s_-]*out|opted[\s_-]*out|unsubscribe)\b",
    re.IGNORECASE,
)

TERMINAL_LEAD_STAGES = {
    "WON",
    "CLOSED_WON",
    "CONVERTED",
    "SOLVED",
    "REGISTERED",
    "LOST",
    "CLOSED_LOST",
    "DISQUALIFIED",
    "NOT_INTERESTED",
    "BOOKED",
    "JUNK",
    "DROPPED",
    "DND",
    "DO_NOT_DISTURB",
    "OPTED_OUT",
    "OPT_OUT",
}

STEP_TEMPLATES: Dict[str, str] = {
    "DAY_0": (
        "Namaste {name}! Welcome to Propira.com. Thank you for expressing interest "
        "in our properties. How can we assist you with your property search today?"
    ),
    "DAY_1": (
        "Hello {name}, based on your preferences, we have curated some top property listings "
        "in {city}. Would you like to explore them or schedule a visit?"
    ),
    "DAY_3": (
        "Hi {name}, checking in to see if you had a chance to review the property options "
        "we shared for {city}. Would you like to schedule an on-site visit this week?"
    ),
    "DAY_7": (
        "Dear {name}, we have newly released residential plots and villas in {city}. "
        "Let us know if you'd like more details or assistance from our dedicated property advisor."
    ),
    "DAY_15": (
        "Hello {name}, are you still actively exploring properties in {city}? "
        "We are here to help whenever you are ready with fresh inventory and attractive terms."
    ),
    "DAY_30": (
        "Namaste {name}, exciting new real estate developments and exclusive offers are live "
        "in {city}. Feel free to reach out anytime to get updated brochures and price sheets."
    ),
}


class FollowupJourneyAgent:
    """Agent 10 & 11: AI Follow-Up & Post-Site Visit Nurturing Engine.

    Automates customer lifecycle engagement and post-site visit feedback processing:
    - Agent 10: Lifecycle Nurturing Engine across Day 0, Day 1, Day 3, Day 7, Day 15, Day 30.
      Enforces terminal stage skip, TRAI/DND consent checks, and 24-hour anti-spam cooldown.
    - Agent 11: Post-Site Visit Feedback Analyzer classifying responses into actionable
      intents (FUTURE_PROSPECT, INTERESTED, BUDGET_MISMATCH, NOT_INTERESTED, ESCALATE)
      with automated temperature adjustment, follow-up scheduling, and opt-out execution.
    - Operates safely under feature flags: DISABLED, SHADOW (audit-only), and LIVE.
    """

    def __init__(
        self,
        db: AsyncSession,
        guardrails: Optional[SafetyGuardrailsService] = None,
        ai_client: Optional[AIClientService] = None,
        whatsapp_agent: Optional[Any] = None,
        default_mode: str = "LIVE",
        allow_live_send: Optional[bool] = None,
        force_shadow: bool = False,
    ):
        self.db = db
        self.guardrails = guardrails or SafetyGuardrailsService(db)
        self.ai_client = ai_client or AIClientService()
        self.whatsapp_agent = whatsapp_agent
        self.agent_name = "followup_journey_agent"
        self.default_mode = default_mode
        self.allow_live_send = allow_live_send
        self.force_shadow = force_shadow

    def _is_live_send_enabled(self) -> bool:
        """Return True only when real Follow-Up WhatsApp sending is explicitly enabled."""
        if self.allow_live_send is not None:
            return bool(self.allow_live_send)
        raw_env = os.environ.get("FOLLOWUP_LIVE_WHATSAPP_SEND_ENABLED")
        if raw_env is not None:
            return raw_env.strip().lower() in ("true", "1", "yes")
        return bool(getattr(settings, "FOLLOWUP_LIVE_WHATSAPP_SEND_ENABLED", False))

    async def _get_mode(self) -> str:
        """Resolves agent operating mode from AIAgentConfig or falls back to default."""
        stmt = select(AIAgentConfig).where(AIAgentConfig.agent_name == self.agent_name)
        res = await self.db.execute(stmt)
        config = res.scalar_one_or_none()
        resolved = config.mode.upper() if (config and config.mode) else self.default_mode.upper()
        if self.force_shadow and resolved == "LIVE":
            return "SHADOW"
        return resolved

    @staticmethod
    def _is_lead_marked_dnd(lead: Lead) -> bool:
        """Return True if the lead record itself carries a DND / opt-out marker."""
        stage_upper = (lead.stage or "").strip().upper()
        temp_upper = (lead.temperature or "").strip().upper()
        if stage_upper in DND_MARKERS or temp_upper in DND_MARKERS:
            return True
        if lead.lost_reason and _DND_TEXT_RE.search(str(lead.lost_reason)):
            return True
        return False

    async def _is_legacy_tbl_lead_disqualified(self, lead_id: str) -> bool:
        """Return True if paired legacy tbl_leads record is Disqualified (2) or Converted (5)."""
        try:
            stmt = (
                select(TblLead.lead_status, TblLead.disqualified_reason)
                .where(
                    TblLead.lead_unique_id == lead_id,
                    TblLead.deleted_at.is_(None),
                )
                .limit(1)
            )
            row = (await self.db.execute(stmt)).first()
            if row is None:
                return False
            lead_status, disqualified_reason = row
            return int(lead_status or 0) in (2, 5) or int(disqualified_reason or 0) > 0
        except Exception:
            return False

    async def evaluate_nurturing_step(self, lead_id: str) -> Dict[str, Any]:
        """Evaluates and dispatches the appropriate lifecycle nurturing step for a lead.

        Enforces:
        1. Lead existence and active status.
        2. Terminal stage suppression (WON, LOST, etc.).
        3. Feature flag governance (DISABLED, SHADOW, LIVE).
        4. Customer communication consent verification (TRAI/DND).
        5. 24-hour anti-spam activity cooldown.
        6. Lifecycle timing based on lead creation age.

        Args:
            lead_id: Unique lead identifier (e.g., OB-2026-000010).

        Returns:
            Dictionary indicating execution status, determined step, and action metadata.
        """
        # 1. Fetch Lead (skip test leads)
        stmt = select(Lead).where(Lead.lead_id == lead_id, Lead.deleted_at.is_(None))
        lead = (await self.db.execute(stmt)).scalar_one_or_none()
        if not lead:
            return {"success": False, "reason": "LEAD_NOT_FOUND"}
        if getattr(lead, "is_test", False):
            return {"success": True, "action": "SKIPPED_TEST_LEAD"}

        # 2. Check DND markers on lead record
        if self._is_lead_marked_dnd(lead):
            return {"success": True, "action": "SKIPPED_DND", "reason": "DND", "sent": False}

        # 3. Check Terminal / Disqualified Stage (modern Lead + paired legacy TblLead)
        if (lead.stage and lead.stage.strip().upper() in TERMINAL_LEAD_STAGES) or (
            await self._is_legacy_tbl_lead_disqualified(lead.lead_id)
        ):
            return {"success": True, "action": "SKIPPED_TERMINAL_STAGE", "sent": False}

        # 4. Check Agent Mode
        mode = await self._get_mode()
        if mode == "DISABLED":
            return {"success": False, "reason": "AGENT_DISABLED", "sent": False}

        # 5. Check DND / Explicit Opt-Out across communication channels
        if await self.guardrails.is_dnd_or_opted_out(lead.mobile):
            return {"success": True, "action": "SKIPPED_DND", "reason": "DND_OPTED_OUT", "sent": False}

        # 6. Check Explicit WhatsApp Consent
        has_consent = await self.guardrails.verify_consent(lead.mobile, channel="WHATSAPP")
        if not has_consent:
            return {"success": False, "reason": "NO_CONSENT", "sent": False}

        # 5. Anti-spam & Cooldown Check (LeadActivity OR AIAgentExecutionLog within last 24 hours)
        from app.models.ai_agents import AIAgentExecutionLog

        cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
        recent_act_stmt = (
            select(LeadActivity.id)
            .where(
                LeadActivity.lead_id == lead.lead_id,
                LeadActivity.created_at >= cutoff,
            )
            .limit(1)
        )
        recent_act = (await self.db.execute(recent_act_stmt)).scalar_one_or_none()
        if recent_act:
            return {"success": True, "action": "COOLDOWN_ACTIVE"}

        recent_log_stmt = (
            select(AIAgentExecutionLog.id)
            .where(
                AIAgentExecutionLog.lead_id == lead.lead_id,
                AIAgentExecutionLog.agent_name.in_([self.agent_name, "ai_scheduler"]),
                AIAgentExecutionLog.trigger_event.in_(["EVALUATE_NURTURING_STEP", "NURTURING_CYCLE"]),
                AIAgentExecutionLog.status.in_(["SUCCESS", "SHADOW_LOGGED"]),
                AIAgentExecutionLog.created_at >= cutoff,
            )
            .limit(1)
        )
        recent_log = (await self.db.execute(recent_log_stmt)).scalar_one_or_none()
        if recent_log:
            return {"success": True, "action": "COOLDOWN_ACTIVE"}

        # 6. Calculate Days Since Lead Creation & Determine Step
        now = datetime.now(timezone.utc)
        created_dt = lead.created_at or now
        if created_dt.tzinfo is None:
            created_dt = created_dt.replace(tzinfo=timezone.utc)
        days_since = max(0, (now - created_dt).days)

        if days_since == 0:
            step_name = "DAY_0"
        elif days_since <= 2:
            step_name = "DAY_1"
        elif days_since <= 6:
            step_name = "DAY_3"
        elif days_since <= 14:
            step_name = "DAY_7"
        elif days_since <= 29:
            step_name = "DAY_15"
        else:
            step_name = "DAY_30"

        raw_name = (lead.full_name or "").strip()
        if not raw_name or raw_name.lower() in ("facebook user", "unknown", "test", "test user", "guest"):
            client_name = "Valued Client"
        else:
            client_name = raw_name
        city_name = (lead.preferred_city or "Alwar").strip()
        template = STEP_TEMPLATES.get(step_name, STEP_TEMPLATES["DAY_0"])
        message_text = template.format(name=client_name, city=city_name)

        # 7. SHADOW Mode or Live-Send Approval Gate (never send or mark SENT until explicitly approved)
        live_send_enabled = self._is_live_send_enabled()
        if mode == "SHADOW" or not live_send_enabled:
            gate_reason = "SHADOW_MODE" if mode == "SHADOW" else "LIVE_SEND_DISABLED"
            log_prefix = (
                f"Shadow nurture {step_name}"
                if mode == "SHADOW"
                else f"Live send disabled (awaiting approval) — {step_name} not sent"
            )
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead.lead_id,
                channel="WHATSAPP",
                mode="SHADOW",
                trigger_event="EVALUATE_NURTURING_STEP",
                input_summary=f"Evaluated nurturing for lead {lead.lead_id} (days={days_since})",
                output_response=f"{log_prefix}: {message_text}",
                status="SHADOW_LOGGED",
            )
            return {
                "success": True,
                "mode": "SHADOW",
                "sent": False,
                "reason": gate_reason,
                "step": step_name,
                "message": message_text,
            }

        # 8. LIVE Mode Execution — mark SENT ONLY after WhatsApp Cloud API confirms delivery
        if not (self.whatsapp_agent and hasattr(self.whatsapp_agent, "dispatch_outbound_message")):
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead.lead_id,
                channel="WHATSAPP",
                mode="LIVE",
                trigger_event="EVALUATE_NURTURING_STEP",
                input_summary=f"Evaluated nurturing for lead {lead.lead_id} (days={days_since})",
                output_response=f"Not sent ({step_name}): No WhatsApp dispatcher configured.",
                status="DELIVERY_FAILED",
                error_message="NO_WHATSAPP_DISPATCHER",
            )
            return {
                "success": False,
                "sent": False,
                "mode": "LIVE",
                "reason": "NO_WHATSAPP_DISPATCHER",
                "step": step_name,
                "message": message_text,
            }

        try:
            dispatch_res = await self.whatsapp_agent.dispatch_outbound_message(
                mobile=lead.mobile,
                text=message_text,
                lead_id=lead.lead_id,
            )
        except Exception as exc:
            logger.warning(f"Error dispatching via whatsapp_agent: {exc}")
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead.lead_id,
                channel="WHATSAPP",
                mode="LIVE",
                trigger_event="EVALUATE_NURTURING_STEP",
                input_summary=f"Evaluated nurturing for lead {lead.lead_id} (days={days_since})",
                output_response=f"Not sent ({step_name}): WhatsApp dispatch error.",
                status="DELIVERY_FAILED",
                error_message=str(exc),
            )
            return {
                "success": False,
                "sent": False,
                "mode": "LIVE",
                "reason": "WHATSAPP_DISPATCH_ERROR",
                "error": str(exc),
                "step": step_name,
                "message": message_text,
            }

        if isinstance(dispatch_res, dict) and str(dispatch_res.get("mode") or "").upper() == "SHADOW":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead.lead_id,
                channel="WHATSAPP",
                mode="SHADOW",
                trigger_event="EVALUATE_NURTURING_STEP",
                input_summary=f"Evaluated nurturing for lead {lead.lead_id} (days={days_since})",
                output_response=f"WhatsApp agent in SHADOW — {step_name} not sent: {message_text}",
                status="SHADOW_LOGGED",
            )
            return {
                "success": True,
                "sent": False,
                "mode": "SHADOW",
                "reason": "WHATSAPP_AGENT_SHADOW",
                "step": step_name,
                "message": message_text,
            }

        wamid = dispatch_res.get("wamid") if isinstance(dispatch_res, dict) else None
        is_mock = bool(dispatch_res.get("mock")) if isinstance(dispatch_res, dict) else False
        explicit_confirmed = dispatch_res.get("confirmed") if isinstance(dispatch_res, dict) else None
        confirmed = (
            isinstance(dispatch_res, dict)
            and dispatch_res.get("status") == "SUCCESS"
            and dispatch_res.get("dispatched_live") is True
            and bool(wamid)
            and not is_mock
            and (explicit_confirmed is None or explicit_confirmed is True)
        )

        if not confirmed:
            fail_reason = (
                (dispatch_res.get("status") if isinstance(dispatch_res, dict) else None)
                or "WHATSAPP_NOT_CONFIRMED"
            )
            if fail_reason == "SUCCESS":
                fail_reason = "WHATSAPP_NOT_CONFIRMED"
            fail_error = dispatch_res.get("error") if isinstance(dispatch_res, dict) else None
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead.lead_id,
                channel="WHATSAPP",
                mode="LIVE",
                trigger_event="EVALUATE_NURTURING_STEP",
                input_summary=f"Evaluated nurturing for lead {lead.lead_id} (days={days_since})",
                output_response=f"Not sent ({step_name}): WhatsApp confirmation missing ({fail_reason}).",
                status="DELIVERY_FAILED",
                error_message=fail_error or fail_reason,
            )
            return {
                "success": False,
                "sent": False,
                "mode": "LIVE",
                "reason": fail_reason,
                "error": fail_error,
                "step": step_name,
                "message": message_text,
            }

        activity = LeadActivity(
            lead_id=lead.lead_id,
            action_type="FOLLOW_UP_NURTURE",
            outcome="SENT",
            note=f"Nurturing step {step_name} sent (wamid: {wamid}): {message_text}",
            created_at=datetime.now(timezone.utc),
        )
        self.db.add(activity)
        await self.db.commit()

        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=lead.lead_id,
            channel="WHATSAPP",
            mode="LIVE",
            trigger_event="EVALUATE_NURTURING_STEP",
            input_summary=f"Evaluated nurturing for lead {lead.lead_id} (days={days_since})",
            output_response=f"Live nurture {step_name} confirmed (wamid={wamid}): {message_text}",
            tools_called=[{"tool": "whatsapp_outbound", "wamid": wamid, "step": step_name}],
            status="SUCCESS",
        )

        return {
            "success": True,
            "sent": True,
            "mode": "LIVE",
            "step": step_name,
            "message": message_text,
            "wamid": wamid,
        }

    async def process_post_visit_feedback(
        self,
        lead_id: str,
        visit_id: str,
        feedback_text: str,
    ) -> Dict[str, Any]:
        """Analyzes post-site visit customer feedback, adjusting lead state and scheduling follow-ups.

        Args:
            lead_id: CRM lead identifier.
            visit_id: Unique site visit identifier (e.g. SV-1).
            feedback_text: Natural language customer feedback.

        Returns:
            Dictionary containing processed intent, summary, scheduled follow-up days, and mode.
        """
        # 1. Fetch Lead (skip test leads)
        stmt = select(Lead).where(Lead.lead_id == lead_id, Lead.deleted_at.is_(None))
        lead = (await self.db.execute(stmt)).scalar_one_or_none()
        if not lead:
            return {"success": False, "reason": "LEAD_NOT_FOUND"}
        if getattr(lead, "is_test", False):
            return {"success": True, "action": "SKIPPED_TEST_LEAD"}

        # 2. Check Agent Mode
        mode = await self._get_mode()
        if mode == "DISABLED":
            return {"success": False, "reason": "AGENT_DISABLED"}

        # 3. Rule-based Fallback Heuristics
        lower_text = (feedback_text or "").lower().strip()
        fallback_intent = "INTERESTED"
        fallback_months = 0
        fallback_days = 7
        fallback_summary = (feedback_text or "").strip()

        if any(w in lower_text for w in ["stop", "unsubscribe", "mat karo", "not interested", "nahi chahiye", "don't call", "never call", "nahi lena"]):
            fallback_intent = "NOT_INTERESTED"
            fallback_days = 0
            fallback_summary = "Customer requested to stop / not interested"
        elif any(w in lower_text for w in ["3 mahine", "3 months", "months", "baad", "future", "baad me", "agle saal", "later", "planning"]):
            fallback_intent = "FUTURE_PROSPECT"
            fallback_months = 3
            fallback_days = 60
            fallback_summary = "Liked property but planning purchase in future / 3 months"
        elif any(w in lower_text for w in ["budget", "expensive", "costly", "mehenga", "price high", "jyada"]):
            fallback_intent = "BUDGET_MISMATCH"
            fallback_days = 14
            fallback_summary = "Budget mismatch or price concerns"
        elif any(w in lower_text for w in ["token", "book", "finalize", "deal", "kharidna", "pasand", "acchi lagi"]):
            fallback_intent = "INTERESTED"
            fallback_days = 2
            fallback_summary = "Customer expressed high interest to proceed or book"

        fallback_data = {
            "intent": fallback_intent,
            "timeline_months": fallback_months,
            "feedback_summary": fallback_summary,
            "scheduled_follow_up_days": fallback_days,
        }

        # 4. LLM Classification via AI Client
        system_prompt = (
            "You are an AI post-site-visit feedback classifier for Propira.com (Indian real estate). "
            "Analyze customer feedback and classify into JSON: "
            "intent (FUTURE_PROSPECT, INTERESTED, BUDGET_MISMATCH, NOT_INTERESTED, ESCALATE), "
            "timeline_months (integer), "
            "feedback_summary (concise English summary), "
            "scheduled_follow_up_days (integer days to wait before next contact)."
        )
        user_prompt = f"Customer post-visit feedback for visit {visit_id}: \"{feedback_text}\""

        parsed: Optional[Dict[str, Any]] = None
        if hasattr(self.ai_client, "chat_completion_json"):
            try:
                parsed = await self.ai_client.chat_completion_json(
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    fallback_data=fallback_data,
                )
            except Exception as exc:
                logger.warning(f"AIClient chat_completion_json failed: {exc}")
                parsed = fallback_data
        elif hasattr(self.ai_client, "generate_response"):
            try:
                resp = await self.ai_client.generate_response(system_prompt, user_prompt)
                if isinstance(resp, dict):
                    parsed = resp
            except Exception as exc:
                logger.warning(f"AIClient generate_response failed: {exc}")
                parsed = fallback_data

        if not parsed or not isinstance(parsed, dict) or "intent" not in parsed:
            parsed = fallback_data

        intent = str(parsed.get("intent") or fallback_intent).upper()
        timeline_months = int(parsed.get("timeline_months") or fallback_months)
        feedback_summary = str(parsed.get("feedback_summary") or fallback_summary)
        scheduled_follow_up_days = int(parsed.get("scheduled_follow_up_days") or fallback_days)

        if intent == "FUTURE_PROSPECT" and scheduled_follow_up_days < 60:
            scheduled_follow_up_days = 60
        elif intent == "INTERESTED" and scheduled_follow_up_days <= 0:
            scheduled_follow_up_days = 2

        # 5. Determine Temperature and Follow-up Date
        now = datetime.now(timezone.utc)
        follow_up_date = now + timedelta(days=scheduled_follow_up_days) if scheduled_follow_up_days > 0 else None

        new_temp = lead.temperature
        if intent == "FUTURE_PROSPECT":
            new_temp = "FUTURE_PROSPECT"
        elif intent == "INTERESTED":
            new_temp = "HOT"
        elif intent == "NOT_INTERESTED":
            new_temp = "COLD"
        elif intent == "BUDGET_MISMATCH":
            new_temp = "WARM"
        elif intent == "ESCALATE":
            new_temp = "HOT"

        # Check for explicit opt-out
        is_opt_out = (
            intent == "NOT_INTERESTED"
            or any(w in lower_text for w in ["stop", "unsubscribe", "mat karo", "don't call", "never call"])
        )

        # 6. SHADOW Mode Execution
        if mode == "SHADOW":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead.lead_id,
                channel="WHATSAPP",
                mode="SHADOW",
                trigger_event="POST_VISIT_FEEDBACK",
                input_summary=f"Visit {visit_id} feedback: {feedback_text}",
                output_response=f"Intent: {intent}, FollowUp: {scheduled_follow_up_days}d, Summary: {feedback_summary}",
                status="SHADOW_LOGGED",
            )
            return {
                "success": True,
                "lead_id": lead_id,
                "visit_id": visit_id,
                "intent": intent,
                "feedback_summary": feedback_summary,
                "scheduled_follow_up_days": scheduled_follow_up_days,
                "mode": "SHADOW",
            }

        # 7. LIVE Mode Execution
        if is_opt_out:
            if hasattr(self.guardrails, "record_opt_out"):
                await self.guardrails.record_opt_out(lead.mobile, channel="WHATSAPP")
            else:
                await self.guardrails.register_consent(
                    lead.mobile, channel="WHATSAPP", is_opted_in=False, reason="Customer requested STOP"
                )

        lead.temperature = new_temp

        activity = LeadActivity(
            lead_id=lead.lead_id,
            action_type="POST_VISIT_FEEDBACK",
            outcome=intent,
            note=feedback_summary,
            follow_up_date=follow_up_date,
            stage_before=lead.stage,
            stage_after=lead.stage,
            temperature=new_temp,
            created_at=datetime.now(timezone.utc),
        )
        self.db.add(activity)
        await self.db.commit()
        await self.db.refresh(lead)

        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=lead.lead_id,
            channel="WHATSAPP",
            mode="LIVE",
            trigger_event="POST_VISIT_FEEDBACK",
            input_summary=f"Visit {visit_id} feedback: {feedback_text}",
            output_response=f"Intent: {intent}, FollowUp: {scheduled_follow_up_days}d, Summary: {feedback_summary}",
            status="SUCCESS",
        )

        return {
            "success": True,
            "lead_id": lead_id,
            "visit_id": visit_id,
            "intent": intent,
            "feedback_summary": feedback_summary,
            "scheduled_follow_up_days": scheduled_follow_up_days,
            "mode": "LIVE",
        }
