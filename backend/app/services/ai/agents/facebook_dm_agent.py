from __future__ import annotations
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.services.ai.llm_client import AIClientService
from app.services.ai.orchestrator import AIOrchestrator
from app.services.ai.safety_guardrails import SafetyGuardrailsService

logger = logging.getLogger(__name__)

MESSENGER_WINDOW_HOURS = 24


async def send_facebook_messenger_reply(
    recipient_psid: str,
    text: str,
    page_access_token: Optional[str] = None,
) -> Dict[str, Any]:
    """Dispatches a text reply to a Facebook Page Messenger user via Meta Graph API."""
    token = (
        page_access_token
        or getattr(settings, "META_PAGE_ACCESS_TOKEN", "")
        or os.environ.get("META_PAGE_ACCESS_TOKEN", "")
    )
    if not token:
        return {"sent": False, "reason": "META_PAGE_ACCESS_TOKEN not configured"}

    url = "https://graph.facebook.com/v21.0/me/messages"
    payload = {
        "recipient": {"id": recipient_psid},
        "messaging_type": "RESPONSE",
        "message": {"text": text[:1900]},
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, params={"access_token": token}, json=payload)
        if 200 <= resp.status_code < 300:
            return {"sent": True, "response": resp.json()}
        logger.warning("Facebook Messenger API error %s: %s", resp.status_code, resp.text[:300])
        return {"sent": False, "status_code": resp.status_code, "error": resp.text[:300]}
    except Exception as exc:
        logger.exception("Failed to send Facebook Messenger reply")
        return {"sent": False, "error": str(exc)}


class FacebookDMAgent:
    """Facebook Page Messenger DM Channel Adapter backed by the Central AIOrchestrator."""

    def __init__(
        self,
        db: AsyncSession,
        ai_client: Optional[AIClientService] = None,
        guardrails: Optional[SafetyGuardrailsService] = None,
    ):
        self.db = db
        self.ai_client = ai_client or AIClientService()
        self.guardrails = guardrails or SafetyGuardrailsService(db)
        self.orchestrator = AIOrchestrator(db, ai_client=self.ai_client, guardrails=self.guardrails)
        self.agent_name = "facebook_dm_agent"

    @staticmethod
    def _is_within_24h_window(last_dt: Optional[datetime]) -> bool:
        if not last_dt:
            return True
        if last_dt.tzinfo is None:
            last_dt = last_dt.replace(tzinfo=timezone.utc)
        return (datetime.now(timezone.utc) - last_dt) <= timedelta(hours=MESSENGER_WINDOW_HOURS)

    async def handle_incoming_dm(
        self,
        sender_id: str,
        text: str,
        page_id: Optional[str] = None,
        referral_code: Optional[str] = None,
        sender_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Delegates incoming Facebook Messenger DM to AIOrchestrator & dispatches reply if LIVE."""
        clean_text = (text or "").strip()
        mode = await self.guardrails.get_agent_mode(self.agent_name)

        if mode == "DISABLED":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                channel="FACEBOOK_DM",
                mode=mode,
                trigger_event="FACEBOOK_DM_INBOUND",
                input_summary=clean_text[:500],
                output_response="Facebook DM agent is disabled by configuration.",
                status="BLOCKED_FLAG",
            )
            return {"success": False, "status": "BLOCKED_FLAG", "mode": mode, "dispatched": False, "reply_text": ""}

        allowed = await self.guardrails.check_rate_limit(mobile=sender_id, channel="FACEBOOK_DM", max_per_hour=30)
        if not allowed:
            return {"success": False, "status": "BLOCKED_RATE_LIMIT", "mode": mode, "dispatched": False, "reply_text": ""}

        orch_res = await self.orchestrator.process_message(
            channel="FACEBOOK_DM",
            sender_id=sender_id,
            text=clean_text,
            page_id=page_id,
            referral_code=referral_code,
            sender_name=sender_name,
        )

        if orch_res.get("status") == "OPT_OUT":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                channel="FACEBOOK_DM",
                mode=mode,
                trigger_event="FACEBOOK_DM_OPT_OUT",
                input_summary=clean_text[:500],
                output_response=orch_res["reply_text"],
                status="OPT_OUT",
            )
            return {**orch_res, "mode": mode, "dispatched": False}

        reply_text = orch_res["reply_text"]
        within_24h = self._is_within_24h_window(orch_res.get("last_customer_msg_at"))
        dispatched = False
        dispatch_info: Dict[str, Any] = {"sent": False, "reason": f"Mode is {mode}"}

        if mode == "LIVE":
            if not within_24h:
                dispatch_info = {"sent": False, "reason": "Outside 24h Messenger policy window"}
            else:
                dispatch_info = await send_facebook_messenger_reply(sender_id, reply_text)
                dispatched = bool(dispatch_info.get("sent"))

        status_str = "SUCCESS" if mode == "LIVE" else "SHADOW"
        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=orch_res.get("lead_id"),
            channel="FACEBOOK_DM",
            mode=mode,
            trigger_event=f"FACEBOOK_DM_{orch_res.get('turn_mode', 'CHAT')}",
            input_summary=clean_text[:500],
            output_response=reply_text[:1000],
            status=status_str,
        )

        return {
            "success": True,
            "status": status_str,
            "mode": mode,
            "intent": orch_res.get("intent"),
            "turn_mode": orch_res.get("turn_mode"),
            "collected_data": orch_res.get("collected_data", {}),
            "matched_properties_count": orch_res.get("matched_properties_count", 0),
            "lead_id": orch_res.get("lead_id"),
            "draft_property_id": orch_res.get("draft_property_id"),
            "sales_notified": orch_res.get("sales_notified", False),
            "within_24h_window": within_24h,
            "dispatched": dispatched,
            "dispatch_info": dispatch_info,
            "reply_text": reply_text,
        }
