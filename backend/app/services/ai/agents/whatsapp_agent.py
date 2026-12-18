from __future__ import annotations
import re
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any, List

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai_agents import CustomerConsent, AIAgentExecutionLog
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.ai.llm_client import AIClientService
from app.services.ai.prompts import WHATSAPP_AGENT_SYSTEM_PROMPT
from app.services.ai.agents.property_search_agent import PropertySearchAgent
from app.services.notifications.whatsapp_gateway import WhatsAppGateway, whatsapp_gateway

logger = logging.getLogger(__name__)

OPT_OUT_KEYWORDS = {
    "STOP",
    "UNSUBSCRIBE",
    "OPT OUT",
    "OPTOUT",
    "BAND KARO",
    "ROKO",
    "HATAO",
    "CANCEL",
    "END",
    "QUIT",
    "DO NOT MESSAGE",
    "NO MORE MESSAGES",
}

RE_OPT_IN_KEYWORDS = {
    "START",
    "SUBSCRIBE",
    "YES",
    "HAAN",
    "SHURU KARO",
    "RESUME",
}


def _detect_opt_out(text: str) -> bool:
    """Detects whether text indicates an opt-out intent."""
    if not text:
        return False
    clean = text.strip().upper()
    if clean in OPT_OUT_KEYWORDS:
        return True
    if re.search(r"\b(stop|unsubscribe|opt\s*out|optout|band\s*karo|roko|hatao)\b", text, re.IGNORECASE):
        return True
    return False


class WhatsAppAgent:
    """Agent 7: AI WhatsApp Agent (Shadow Mode & Instant Opt-Out).
    
    Provides 24x7 intelligent WhatsApp assistance for Propira Omshiv Real Estate:
    - Instant opt-out detection ("STOP", "UNSUBSCRIBE", "BAND KARO") registering TRAI compliance.
    - Safety guardrails and operating mode enforcement (DISABLED, SHADOW, LIVE).
    - In SHADOW mode: generates responses and records audit logs without live dispatch.
    - In LIVE mode: checks rate limits and dispatches via DoubleTick WhatsApp Gateway.
    - Connects with PropertySearchAgent for conversational real estate queries.
    - Handles proactive outbound messaging with TRAI consent and rate limit verification.
    """

    def __init__(
        self,
        db: AsyncSession,
        ai_client: Optional[AIClientService] = None,
        guardrails: Optional[SafetyGuardrailsService] = None,
        tools: Optional[Any] = None,
        search_agent: Optional[PropertySearchAgent] = None,
        gateway: Optional[WhatsAppGateway] = None,
        whatsapp_gateway: Optional[WhatsAppGateway] = None,
    ):
        self.db = db
        self.ai_client = ai_client or AIClientService()
        self.guardrails = guardrails or SafetyGuardrailsService(db)
        self.tools = tools
        self.search_agent = search_agent or PropertySearchAgent(db, ai_client=self.ai_client, guardrails=self.guardrails)
        self.gateway = gateway or whatsapp_gateway or globals()["whatsapp_gateway"]
        self.agent_name = "whatsapp_agent"

    async def handle_incoming_message(
        self,
        mobile: str,
        text: str,
        lead_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Processes an incoming WhatsApp message.
        
        Args:
            mobile: Customer phone number.
            text: Inbound message content.
            lead_id: Optional CRM lead identifier.
            
        Returns:
            Dictionary with execution status, mode, live dispatch state, and reply text.
        """
        clean_mobile = str(mobile).strip()
        clean_text = (text or "").strip()

        # 1. Instant Opt-Out Detection
        if _detect_opt_out(clean_text):
            mode = await self.guardrails.get_agent_mode(self.agent_name, mobile=clean_mobile)
            await self.guardrails.register_consent(
                mobile=clean_mobile,
                channel="WHATSAPP",
                is_opted_in=False,
                source="WHATSAPP_INCOMING",
                reason=clean_text,
            )
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="WHATSAPP",
                mode=mode,
                trigger_event="OPT_OUT",
                input_summary=clean_text,
                output_response="User opted out from WhatsApp messaging.",
                status="SUCCESS",
            )
            return {
                "status": "OPTED_OUT",
                "opt_out": True,
                "dispatched_live": False,
                "mode": mode,
                "reply_text": "You have been unsubscribed from WhatsApp notifications. Reply START to resubscribe.",
            }

        # 2. Feature Flag Check
        mode = await self.guardrails.get_agent_mode(self.agent_name, mobile=clean_mobile)
        if mode == "DISABLED":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="WHATSAPP",
                mode=mode,
                trigger_event="INCOMING_MESSAGE",
                input_summary=clean_text,
                output_response="WhatsApp agent is disabled by configuration.",
                status="BLOCKED_FLAG",
                error_message="whatsapp_agent is DISABLED",
            )
            return {
                "status": "BLOCKED_FLAG",
                "mode": "DISABLED",
                "dispatched_live": False,
                "reply_text": None,
                "error": "WhatsApp agent is disabled by configuration.",
            }

        # 2b. Inbound 30-day Renewal Keyword Handling ("RENEW" or "RENEW OP-2026-XXXXX")
        renew_match = re.match(r"^RENEW(?:\s+(OP-\d{4}-\d+))?\s*$", clean_text, re.IGNORECASE)
        if renew_match:
            requested_code = renew_match.group(1).upper() if renew_match.group(1) else None
            return await self._handle_inbound_renewal_reply(
                mobile=clean_mobile,
                mode=mode,
                requested_code=requested_code,
                lead_id=lead_id,
            )

        # 3. Consent Management (Prevent silent re-opt-in for previously opted-out users)
        phone_variants = [clean_mobile]
        if len(clean_mobile) == 10:
            phone_variants.append(f"91{clean_mobile}")
        elif len(clean_mobile) == 12 and clean_mobile.startswith("91"):
            phone_variants.append(clean_mobile[2:])

        consent_stmt = (
            select(CustomerConsent)
            .where(
                CustomerConsent.mobile.in_(phone_variants),
                func.upper(CustomerConsent.channel) == "WHATSAPP",
            )
            .order_by(CustomerConsent.updated_at.desc(), CustomerConsent.id.desc())
            .limit(1)
        )
        c_res = await self.db.execute(consent_stmt)
        existing_consent = c_res.scalar_one_or_none()

        is_explicit_reopt = clean_text.upper() in RE_OPT_IN_KEYWORDS

        if existing_consent is not None:
            if existing_consent.is_opted_in is False:
                # User previously opted out: ONLY re-opt-in if they send explicit re-subscribe keyword
                if is_explicit_reopt:
                    await self.guardrails.register_consent(
                        mobile=clean_mobile,
                        channel="WHATSAPP",
                        is_opted_in=True,
                        source="WHATSAPP_INCOMING",
                        reason=clean_text,
                    )
            elif is_explicit_reopt:
                await self.guardrails.register_consent(
                    mobile=clean_mobile,
                    channel="WHATSAPP",
                    is_opted_in=True,
                    source="WHATSAPP_INCOMING",
                    reason=clean_text,
                )
        else:
            # First-time inbound inquiry: auto-register consent
            await self.guardrails.register_consent(
                mobile=clean_mobile,
                channel="WHATSAPP",
                is_opted_in=True,
                source="WHATSAPP_INCOMING",
            )

        # 3b. Creator Tracking Code Capture (e.g. "Hi Propira PR-RAHUL21")
        code_match = re.search(r"\b(PR-[A-Z0-9]{3,20})\b", clean_text, re.IGNORECASE)
        if code_match:
            ref_code = code_match.group(1).upper()
            try:
                from app.services.intake_service import intake_service

                intake_res = await intake_service.create_or_dedup_lead(
                    db=self.db,
                    source="WHATSAPP",
                    full_name=f"WhatsApp Lead {clean_mobile[-4:]}",
                    mobile=clean_mobile,
                    referral_code=ref_code,
                    source_channel="WHATSAPP",
                    source_owner_type="CREATOR",
                    source_detail=clean_text[:200],
                )
                lead_id = lead_id or intake_res.get("lead_id")
            except Exception as exc:
                logger.warning("WhatsApp creator code attribution skipped: %s", exc)

        # 4. Sliding-window Rate Limit Check in LIVE mode
        if mode == "LIVE":
            within_limit = await self.guardrails.check_rate_limit(
                clean_mobile,
                channel="WHATSAPP",
                max_per_hour=10,
            )
            if not within_limit:
                await self.guardrails.record_execution_log(
                    agent_name=self.agent_name,
                    lead_id=lead_id,
                    channel="WHATSAPP",
                    mode=mode,
                    trigger_event="INCOMING_MESSAGE",
                    input_summary=clean_text,
                    output_response="Rate limit exceeded.",
                    status="RATE_LIMITED",
                    error_message="Rate limit exceeded (max 10/hour)",
                )
                return {
                    "status": "RATE_LIMITED",
                    "mode": mode,
                    "dispatched_live": False,
                    "error": "Rate limit exceeded for this mobile number.",
                }

        # 5. Property Search & Catalog Context
        is_property_query = bool(
            re.search(
                r"\b(bhk|flat|apartment|villa|plot|house|budget|price|lakh|cr|crore|alwar|jaipur|neemrana|bhiwadi|buy|rent|sale|kothi|farmhouse|commercial|shop|office)\b",
                clean_text,
                re.IGNORECASE,
            )
        )
        recommended_properties: List[Dict[str, Any]] = []
        property_context = ""

        if is_property_query and self.search_agent:
            try:
                search_res = await self.search_agent.search_properties_conversational(
                    query=clean_text,
                    session_context={"lead_id": lead_id, "channel": "WHATSAPP"},
                )
                if search_res.get("success"):
                    recommended_properties = search_res.get("properties", [])
                    property_context = search_res.get("response_text", "")
            except Exception as exc:
                logger.warning("PropertySearchAgent execution notice: %s", exc)

        # 6. LLM Conversational Reply Generation
        user_prompt = f"Customer message from {clean_mobile}: '{clean_text}'"
        if property_context:
            user_prompt += f"\n\nProperty Catalog Results:\n{property_context}"

        fallback_reply = (
            property_context
            or "Namaste! Thank you for reaching out to Propira Omshiv Real Estate. How can we assist you with properties in Rajasthan & NCR today? 😊"
        )
        rec_catalog_ids = [
            str(p.get("property_id") or p.get("id"))
            for p in recommended_properties
            if isinstance(p, dict) and (p.get("property_id") or p.get("id"))
        ]

        parsed = await self.ai_client.chat_completion_json(
            system_prompt=WHATSAPP_AGENT_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            fallback_data={
                "reply_text": fallback_reply,
                "intent": "PROPERTY_SEARCH" if is_property_query else "GENERAL_FAQ",
                "opt_out_detected": False,
                "recommended_property_ids": rec_catalog_ids,
                "requires_agent_followup": False,
            },
        )

        # In case the LLM itself detected opt-out from colloquial phrasing
        if parsed.get("opt_out_detected") or parsed.get("intent") == "OPT_OUT":
            await self.guardrails.register_consent(
                mobile=clean_mobile,
                channel="WHATSAPP",
                is_opted_in=False,
                source="WHATSAPP_INCOMING",
                reason=clean_text,
            )
            return {
                "status": "OPTED_OUT",
                "opt_out": True,
                "dispatched_live": False,
                "mode": mode,
                "reply_text": "You have been unsubscribed from WhatsApp notifications. Reply START to resubscribe.",
            }

        reply_text = parsed.get("reply_text") or fallback_reply
        llm_rec_ids = [str(pid) for pid in (parsed.get("recommended_property_ids") or [])]
        recommended_property_ids = list(dict.fromkeys(llm_rec_ids + rec_catalog_ids))
        intent = parsed.get("intent", "GENERAL_FAQ")
        requires_agent_followup = bool(parsed.get("requires_agent_followup", False))

        # 7. Operating Mode Handling (SHADOW vs LIVE)
        if mode == "SHADOW":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="WHATSAPP",
                mode="SHADOW",
                trigger_event="INCOMING_MESSAGE",
                input_summary=clean_text,
                output_response=reply_text,
                tools_called=[{
                    "tool": "whatsapp_incoming_shadow",
                    "intent": intent,
                    "recommended_count": len(recommended_property_ids),
                }],
                status="SHADOW_LOGGED",
            )
            return {
                "status": "SUCCESS",
                "mode": "SHADOW",
                "dispatched_live": False,
                "reply_text": reply_text,
                "intent": intent,
                "recommended_property_ids": recommended_property_ids,
                "requires_agent_followup": requires_agent_followup,
            }

        # LIVE Mode: Dispatch via WhatsApp Gateway
        gateway_success = await self.gateway.send_message(mobile=clean_mobile, text=reply_text)
        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=lead_id,
            channel="WHATSAPP",
            mode="LIVE",
            trigger_event="INCOMING_MESSAGE",
            input_summary=clean_text,
            output_response=reply_text,
            tools_called=[{
                "tool": "whatsapp_send_message",
                "intent": intent,
                "gateway_success": gateway_success,
            }],
            status="SUCCESS" if gateway_success else "DELIVERY_FAILED",
        )

        return {
            "status": "SUCCESS" if gateway_success else "DELIVERY_FAILED",
            "mode": "LIVE",
            "dispatched_live": True,
            "reply_text": reply_text,
            "intent": intent,
            "recommended_property_ids": recommended_property_ids,
            "requires_agent_followup": requires_agent_followup,
        }

    async def dispatch_outbound_message(
        self,
        mobile: str,
        text: str,
        lead_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Dispatches proactive outbound message with TRAI consent and rate limit verification.
        
        Args:
            mobile: Destination mobile number.
            text: Message text to send.
            lead_id: Optional CRM lead identifier.
            
        Returns:
            Dictionary with dispatch status, mode, and live dispatch state.
        """
        clean_mobile = str(mobile).strip()
        clean_text = (text or "").strip()

        # 1. Feature Flag Check
        mode = await self.guardrails.get_agent_mode(self.agent_name, mobile=clean_mobile)
        if mode == "DISABLED":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="WHATSAPP",
                mode=mode,
                trigger_event="OUTBOUND_DISPATCH",
                input_summary=clean_text,
                output_response="WhatsApp agent disabled.",
                status="BLOCKED_FLAG",
                error_message="whatsapp_agent is DISABLED",
            )
            return {
                "status": "BLOCKED_FLAG",
                "mode": "DISABLED",
                "dispatched_live": False,
                "error": "WhatsApp agent is disabled by configuration.",
            }

        # 2. TRAI Consent Check (Outbound marketing REQUIRES prior explicit opt-in)
        is_opted_in = await self.guardrails.verify_consent(clean_mobile, "WHATSAPP")
        if not is_opted_in:
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="WHATSAPP",
                mode=mode,
                trigger_event="OUTBOUND_DISPATCH",
                input_summary=clean_text,
                output_response="Blocked: Customer has not consented to WhatsApp communication.",
                status="BLOCKED_CONSENT",
                error_message="No explicit opt-in found for recipient",
            )
            return {
                "status": "BLOCKED_CONSENT",
                "dispatched_live": False,
                "error": "Customer has not consented to WhatsApp communication.",
            }

        # 3. Rate Limit Check
        within_limit = await self.guardrails.check_rate_limit(
            clean_mobile,
            channel="WHATSAPP",
            max_per_hour=10,
        )
        if not within_limit:
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="WHATSAPP",
                mode=mode,
                trigger_event="OUTBOUND_DISPATCH",
                input_summary=clean_text,
                output_response="Blocked: Rate limit reached.",
                status="RATE_LIMITED",
                error_message="Rate limit exceeded (max 10/hour)",
            )
            return {
                "status": "RATE_LIMITED",
                "dispatched_live": False,
                "error": "Rate limit exceeded for this mobile number.",
            }

        # 4. Mode Handling
        if mode == "SHADOW":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="WHATSAPP",
                mode="SHADOW",
                trigger_event="OUTBOUND_DISPATCH",
                input_summary=clean_text,
                output_response=clean_text,
                status="SHADOW_LOGGED",
            )
            return {
                "status": "SUCCESS",
                "mode": "SHADOW",
                "dispatched_live": False,
                "text": clean_text,
            }

        # LIVE Mode
        gateway_success = await self.gateway.send_message(mobile=clean_mobile, text=clean_text)
        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=lead_id,
            channel="WHATSAPP",
            mode="LIVE",
            trigger_event="OUTBOUND_DISPATCH",
            input_summary=clean_text,
            output_response=clean_text,
            status="SUCCESS" if gateway_success else "DELIVERY_FAILED",
        )
        return {
            "status": "SUCCESS" if gateway_success else "DELIVERY_FAILED",
            "mode": "LIVE",
            "dispatched_live": True,
            "text": clean_text,
        }

    async def _is_explicitly_opted_out(self, mobile: str) -> bool:
        """Return True only if the recipient explicitly opted out of WhatsApp."""
        digits = re.sub(r"\D", "", str(mobile or ""))
        last10 = digits[-10:] if len(digits) >= 10 else digits
        variants = list({str(mobile).strip(), digits, last10, f"91{last10}", f"+91{last10}"} - {""})
        if not variants:
            return False
        stmt = (
            select(CustomerConsent)
            .where(
                CustomerConsent.mobile.in_(variants),
                func.upper(CustomerConsent.channel) == "WHATSAPP",
            )
            .order_by(CustomerConsent.updated_at.desc(), CustomerConsent.id.desc())
            .limit(1)
        )
        consent = (await self.db.execute(stmt)).scalar_one_or_none()
        return bool(consent is not None and consent.is_opted_in is False)

    async def _dispatch_seller_lifecycle_message(
        self,
        *,
        mobile: str,
        text: str,
        trigger_event: str,
        property_code: str,
        dedup_hours: int = 24,
    ) -> Dict[str, Any]:
        """Shared dispatcher for seller lifecycle WhatsApp flows (completion, live, 30-day renewal)."""
        clean_mobile = str(mobile or "").strip()
        clean_text = (text or "").strip()
        if not clean_mobile:
            return {"status": "SKIPPED", "dispatched_live": False, "reason": "No mobile number"}

        mode = await self.guardrails.get_agent_mode(self.agent_name, mobile=clean_mobile)
        if mode == "DISABLED":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                channel="WHATSAPP",
                mode=mode,
                trigger_event=trigger_event,
                input_summary=f"{property_code} -> {clean_mobile}",
                output_response="WhatsApp agent disabled.",
                status="BLOCKED_FLAG",
                error_message="whatsapp_agent is DISABLED",
            )
            return {"status": "BLOCKED_FLAG", "mode": "DISABLED", "dispatched_live": False}

        if await self._is_explicitly_opted_out(clean_mobile):
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                channel="WHATSAPP",
                mode=mode,
                trigger_event=trigger_event,
                input_summary=f"{property_code} -> {clean_mobile}",
                output_response="Blocked: Seller opted out of WhatsApp.",
                status="BLOCKED_CONSENT",
                error_message="Recipient explicitly opted out",
            )
            return {"status": "BLOCKED_CONSENT", "mode": mode, "dispatched_live": False}

        if dedup_hours > 0:
            cutoff = datetime.now(timezone.utc) - timedelta(hours=dedup_hours)
            dup_stmt = (
                select(AIAgentExecutionLog.id)
                .where(
                    AIAgentExecutionLog.agent_name == self.agent_name,
                    AIAgentExecutionLog.trigger_event == trigger_event,
                    AIAgentExecutionLog.input_summary.ilike(f"%{property_code}%"),
                    AIAgentExecutionLog.created_at >= cutoff,
                    AIAgentExecutionLog.status.in_(["SUCCESS", "SHADOW_LOGGED"]),
                )
                .limit(1)
            )
            if (await self.db.execute(dup_stmt)).scalar_one_or_none() is not None:
                return {"status": "DEDUP_SKIPPED", "mode": mode, "dispatched_live": False}

        if mode == "SHADOW":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                channel="WHATSAPP",
                mode="SHADOW",
                trigger_event=trigger_event,
                input_summary=f"{property_code} -> {clean_mobile}",
                output_response=clean_text,
                status="SHADOW_LOGGED",
            )
            return {
                "status": "SUCCESS",
                "mode": "SHADOW",
                "dispatched_live": False,
                "trigger_event": trigger_event,
                "text": clean_text,
            }

        gateway_success = await self.gateway.send_message(mobile=clean_mobile, text=clean_text)
        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            channel="WHATSAPP",
            mode="LIVE",
            trigger_event=trigger_event,
            input_summary=f"{property_code} -> {clean_mobile}",
            output_response=clean_text,
            status="SUCCESS" if gateway_success else "DELIVERY_FAILED",
        )
        return {
            "status": "SUCCESS" if gateway_success else "DELIVERY_FAILED",
            "mode": "LIVE",
            "dispatched_live": True,
            "trigger_event": trigger_event,
            "text": clean_text,
        }

    async def send_seller_completion_message(
        self,
        *,
        mobile: str,
        property_code: str,
        title: str,
        missing_fields: List[str],
        completeness_score: int = 0,
        dashboard_url: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Flow 1: Seller listing completion nudge with missing fields and dashboard link."""
        from app.core.config import settings

        base_url = (dashboard_url or f"{settings.PUBLIC_WEBSITE_URL.rstrip('/')}/dashboard?tab=my-properties").strip()
        missing_text = ", ".join(missing_fields[:5]) if missing_fields else "additional details"
        msg = (
            f"Hi! Your Propira listing \"{title}\" ({property_code}) is {completeness_score}% complete. "
            f"Add {missing_text} to get verified faster and attract more buyers/tenants: {base_url}\n"
            f"Reply STOP to opt out."
        )
        return await self._dispatch_seller_lifecycle_message(
            mobile=mobile,
            text=msg,
            trigger_event="SELLER_COMPLETION",
            property_code=property_code,
            dedup_hours=24,
        )

    async def send_listing_live_message(
        self,
        *,
        mobile: str,
        property_code: str,
        title: str,
        slug: str,
        live_url: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Flow 2: 'Your listing is live' confirmation sent when a property goes Live."""
        from app.core.config import settings

        url = (live_url or f"{settings.PUBLIC_WEBSITE_URL.rstrip('/')}/properties/{slug}").strip()
        msg = (
            f"Great news! Your property listing \"{title}\" ({property_code}) is now LIVE on Propira "
            f"for 30 days. View your listing here: {url}\n"
            f"Reply STOP to opt out."
        )
        return await self._dispatch_seller_lifecycle_message(
            mobile=mobile,
            text=msg,
            trigger_event="LISTING_LIVE",
            property_code=property_code,
            dedup_hours=12,
        )

    async def send_30day_renewal_message(
        self,
        *,
        mobile: str,
        property_code: str,
        title: str,
        days_remaining: int = 0,
        is_expired: bool = False,
        dashboard_url: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Flow 3: 30-day renewal reminder (expiring soon) or expired renewal prompt."""
        from app.core.config import settings

        base_url = (dashboard_url or f"{settings.PUBLIC_WEBSITE_URL.rstrip('/')}/dashboard?tab=my-properties").strip()
        if is_expired:
            msg = (
                f"Your Propira listing \"{title}\" ({property_code}) has completed its 30-day validity "
                f"and is now offline. Reply RENEW {property_code} to make it live for another 30 days, "
                f"or renew from your dashboard: {base_url}"
            )
            event_name = "LISTING_EXPIRED_RENEWAL"
        else:
            day_word = "day" if days_remaining == 1 else "days"
            msg = (
                f"Reminder: Your Propira listing \"{title}\" ({property_code}) expires in {days_remaining} {day_word}. "
                f"Reply RENEW {property_code} to extend validity by 30 days, or manage it here: {base_url}"
            )
            event_name = "LISTING_RENEWAL_REMINDER"

        return await self._dispatch_seller_lifecycle_message(
            mobile=mobile,
            text=msg,
            trigger_event=event_name,
            property_code=property_code,
            dedup_hours=24,
        )

    async def _handle_inbound_renewal_reply(
        self,
        *,
        mobile: str,
        mode: str,
        requested_code: Optional[str] = None,
        lead_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Handles seller replying 'RENEW' or 'RENEW OP-YYYY-NNNNN' on WhatsApp to extend 30-day validity."""
        from app.models.properties import TblProperty

        digits = re.sub(r"\D", "", str(mobile or ""))
        last10 = digits[-10:] if len(digits) >= 10 else digits
        variants = list({mobile, digits, last10, f"91{last10}", f"+91{last10}", f"0{last10}"} - {""})

        stmt = select(TblProperty).where(
            TblProperty.source_owner_mobile.in_(variants),
            TblProperty.deleted_at.is_(None),
            TblProperty.recyclebin_status == 0,
            TblProperty.sold_status != 1,
        )
        if requested_code:
            stmt = stmt.where(func.upper(TblProperty.propertyid_no) == requested_code)
        stmt = stmt.order_by(TblProperty.property_id.desc()).limit(1)
        prop = (await self.db.execute(stmt)).scalar_one_or_none()

        if not prop:
            reply_text = (
                f"We couldn't find an eligible property{f' ({requested_code})' if requested_code else ''} "
                "linked to your mobile number to renew."
            )
        else:
            now = datetime.now(timezone.utc)
            prop.expiarydate = now + timedelta(days=30)
            prop.sold_status = 0
            if prop.verified_status == 1:
                prop.is_active = 1
            prop.modified_date = now
            await self.db.commit()
            try:
                from app.core.redis_client import cache_delete_prefix
                await cache_delete_prefix("pub:")
            except Exception:
                pass
            reply_text = (
                f"Done! Your listing ({prop.propertyid_no}) has been renewed for 30 days"
                f"{' and is now LIVE on Propira' if prop.is_active == 1 else ''}."
            )

        if mode == "LIVE":
            gateway_success = await self.gateway.send_message(mobile=mobile, text=reply_text)
            status_str = "SUCCESS" if gateway_success else "DELIVERY_FAILED"
            dispatched = True
        else:
            status_str = "SHADOW_LOGGED"
            dispatched = False

        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=lead_id,
            channel="WHATSAPP",
            mode=mode,
            trigger_event="LISTING_RENEWED_BY_SELLER",
            input_summary=f"RENEW {requested_code or ''}".strip(),
            output_response=reply_text,
            status=status_str,
        )
        return {
            "status": status_str,
            "mode": mode,
            "dispatched_live": dispatched,
            "reply_text": reply_text,
            "renewed_property_code": prop.propertyid_no if prop else None,
        }
