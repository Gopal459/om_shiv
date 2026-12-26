"""Dedicated FastAPI Router for Isolated Dograh AI Voice Calling Service.

Mounted at `/v1/dograh-voice`:
  - GET  /v1/dograh-voice/health   : Service status, active engine switch, mock vs live indicator
  - POST /v1/dograh-voice/outbound : Trigger outbound Dograh call (enforces TRAI/Consent/Flag/Dedup gates)
  - POST /v1/dograh-voice/webhook  : Post-call Dograh Webhook Node callback -> CRM transcript & conversion sync
"""

from __future__ import annotations

import hmac
import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints.callbacks import get_current_employee
from app.core.database import get_db
from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent
from app.services.dograh_voice.config import get_active_voice_engine, get_dograh_voice_config
from app.services.dograh_voice.orchestrator import DograhCallOrchestrator

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/v1/dograh-voice", tags=["dograh-voice"])


class DograhOutboundCallRequest(BaseModel):
    lead_id: Optional[str] = Field(default=None, description="CRM Lead ID to dial")
    callback_id: Optional[int] = Field(default=None, description="Open Website Callback ID to dial & auto-convert")
    inquiry_id: Optional[int] = Field(default=None, description="Open Website Inquiry ID to dial & auto-convert")
    mobile: Optional[str] = Field(default=None, description="Customer mobile (required if lead_id is omitted)")
    lead_name: Optional[str] = Field(default=None)
    caller_reason: str = Field(default="NEW_LEAD_QUALIFICATION")
    property_interest: Optional[str] = Field(default=None)
    bypass_quiet_hours: bool = Field(default=False, description="Internal test override only")
    allow_recall: bool = Field(default=False, description="Set true to manually re-call an already-called customer")


def _verify_dograh_webhook_secret(request: Request, query_secret: Optional[str]) -> None:
    """Verify optional DOGRAH_WEBHOOK_SECRET via header, Bearer token, or query param."""
    cfg = get_dograh_voice_config()
    expected = cfg.webhook_secret
    if not expected:
        return

    header_secret = (request.headers.get("X-Dograh-Webhook-Secret") or "").strip()
    auth_header = (request.headers.get("Authorization") or "").strip()
    bearer_secret = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    candidate = header_secret or bearer_secret or (query_secret or "").strip()

    if not candidate or not hmac.compare_digest(candidate, expected):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or missing Dograh webhook secret.",
        )


@router.get("/health", summary="Dograh AI Voice Service Health & Switch Status")
async def dograh_voice_health() -> Dict[str, Any]:
    cfg = get_dograh_voice_config()
    active_engine = get_active_voice_engine()
    return {
        "status": "healthy",
        "service": "dograh-voice-agent",
        "active_engine": active_engine,
        "is_active_engine": active_engine == "dograh",
        "mode": "live" if not cfg.use_mock else "mock",
        "dograh_configured": cfg.is_configured,
        "api_base_url": cfg.api_base_url,
        "workflow_id": cfg.workflow_id or None,
        "trigger_mode": cfg.trigger_mode,
        "agent_uuid_configured": bool(cfg.agent_uuid),
        "trigger_uuid_configured": bool(cfg.trigger_uuid),
        "endpoint_type": "trigger_uuid" if cfg.trigger_uuid else ("workflow_uuid" if cfg.agent_uuid else "unconfigured"),
        "webhook_secret_configured": bool(cfg.webhook_secret),
        "webhook_endpoint": "/v1/dograh-voice/webhook",
    }


@router.post(
    "/outbound",
    summary="Trigger Outbound Dograh AI Call (TRAI, Consent, Dedup & Feature-Flag Gated)",
    dependencies=[Depends(get_current_employee)],
)
async def trigger_dograh_outbound_call(
    payload: DograhOutboundCallRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    agent = VoiceCallingAgent(db)
    return await agent.trigger_outbound_call(
        lead_id=payload.lead_id,
        callback_id=payload.callback_id,
        inquiry_id=payload.inquiry_id,
        mobile=payload.mobile,
        lead_name=payload.lead_name,
        caller_reason=payload.caller_reason,
        property_interest=payload.property_interest,
        bypass_quiet_hours=payload.bypass_quiet_hours,
        allow_recall=payload.allow_recall,
        engine_override="dograh",
    )


@router.post("/webhook", summary="Dograh Post-Call Webhook Node Callback")
async def dograh_post_call_webhook(
    request: Request,
    secret: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Receive post-call outcome, transcript, recording URL, and gathered context from Dograh."""
    _verify_dograh_webhook_secret(request, secret)

    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid JSON payload from Dograh webhook.",
        )

    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Dograh webhook payload must be a JSON object.",
        )

    orchestrator = DograhCallOrchestrator(db=db)
    return await orchestrator.process_webhook_payload(payload)
