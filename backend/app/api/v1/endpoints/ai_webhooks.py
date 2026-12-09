from __future__ import annotations
import os
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Optional

from fastapi import APIRouter, Depends, Query, Response, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models.leads import Lead, LeadActivity
from app.services.ai.agents.meta_lead_agent import MetaLeadAgent
from app.services.ai.agents.facebook_dm_agent import FacebookDMAgent
from app.services.ai.agents.whatsapp_agent import WhatsAppAgent
from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent

logger = logging.getLogger(__name__)

router = APIRouter()

DEFAULT_VERIFY_TOKEN = "omshiv_meta_secret_token"


def _verify_meta_challenge(
    hub_mode: Optional[str],
    hub_verify_token: Optional[str],
    hub_challenge: Optional[str],
) -> Response:
    """Verifies standard Meta/Instagram webhook subscription challenge."""
    expected_token = (
        os.environ.get("META_VERIFY_TOKEN")
        or getattr(settings, "META_VERIFY_TOKEN", None)
        or DEFAULT_VERIFY_TOKEN
    )
    if hub_mode == "subscribe":
        if expected_token and hub_verify_token != expected_token:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Verification token mismatch",
            )
        if hub_challenge is not None:
            try:
                challenge_int = int(hub_challenge)
                return Response(content=str(challenge_int), media_type="text/plain")
            except (ValueError, TypeError):
                return Response(content=str(hub_challenge), media_type="text/plain")

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid verification request: hub.mode must be 'subscribe'",
    )


@router.get("/meta", summary="Meta Ads Webhook Subscription Verification")
async def verify_meta_webhook(
    hub_mode: Optional[str] = Query(None, alias="hub.mode"),
    hub_verify_token: Optional[str] = Query(None, alias="hub.verify_token"),
    hub_challenge: Optional[str] = Query(None, alias="hub.challenge"),
):
    """GET verification challenge for Meta Ads leadgen webhook."""
    return _verify_meta_challenge(hub_mode, hub_verify_token, hub_challenge)


@router.post("/meta", summary="Meta Ads & Facebook Page DM Webhook Endpoint")
async def post_meta_lead(
    payload: Dict[str, Any],
    db: AsyncSession = Depends(get_db),
):
    """POST endpoint for Meta Ads LeadGen and Facebook Page Messenger DM webhooks."""
    # Detect Facebook Page Messenger DM structure: entry[0].messaging
    entries = payload.get("entry")
    if isinstance(entries, list) and len(entries) > 0:
        entry = entries[0]
        messaging = entry.get("messaging")
        if isinstance(messaging, list) and len(messaging) > 0:
            return await _process_facebook_dm_event(entry, messaging[0], payload, db)

    lead_payload = dict(payload)

    # Check for Meta nested webhook entry structure (LeadGen changes)
    if isinstance(entries, list) and len(entries) > 0:
        entry = entries[0]
        changes = entry.get("changes", [])
        if changes and isinstance(changes, list) and len(changes) > 0:
            val = changes[0].get("value", {})
            if isinstance(val, dict):
                lead_payload = {**val, **payload}

    # Extract creator tracking code (PR-XXXX) from DM/comment if present
    raw_text = str(lead_payload.get("text") or lead_payload.get("message") or lead_payload.get("comment") or "")
    import re as _re
    code_match = _re.search(r"\b(PR-[A-Z0-9]{3,20})\b", raw_text, _re.IGNORECASE)
    if code_match and not lead_payload.get("referral_code"):
        lead_payload["referral_code"] = code_match.group(1).upper()

    agent = MetaLeadAgent(db)
    result = await agent.process_meta_lead(lead_payload, channel="META_LEAD_ADS")
    return result


async def _process_facebook_dm_event(
    entry: Dict[str, Any],
    msg_event: Dict[str, Any],
    raw_payload: Dict[str, Any],
    db: AsyncSession,
) -> Dict[str, Any]:
    """Routes a Facebook Page Messenger DM event to FacebookDMAgent."""
    msg_obj = msg_event.get("message") if isinstance(msg_event.get("message"), dict) else {}
    if msg_obj.get("is_echo"):
        return {"success": True, "status": "IGNORED_ECHO"}

    sender_id = str((msg_event.get("sender") or {}).get("id") or raw_payload.get("sender_id") or "")
    page_id = str((msg_event.get("recipient") or {}).get("id") or entry.get("id") or "")
    text = str(
        msg_obj.get("text")
        or (msg_event.get("postback") or {}).get("title")
        or raw_payload.get("text")
        or raw_payload.get("message")
        or ""
    )

    if not sender_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Missing sender.id in Facebook Messenger webhook payload",
        )

    agent = FacebookDMAgent(db)
    return await agent.handle_incoming_dm(
        sender_id=sender_id,
        text=text,
        page_id=page_id or None,
        sender_name=raw_payload.get("sender_name"),
    )


@router.get("/facebook-dm", summary="Facebook Messenger DM Webhook Verification")
async def verify_facebook_dm_webhook(
    hub_mode: Optional[str] = Query(None, alias="hub.mode"),
    hub_verify_token: Optional[str] = Query(None, alias="hub.verify_token"),
    hub_challenge: Optional[str] = Query(None, alias="hub.challenge"),
):
    """GET verification challenge for Facebook Page Messenger webhook."""
    return _verify_meta_challenge(hub_mode, hub_verify_token, hub_challenge)


@router.post("/facebook-dm", summary="Facebook Messenger DM Inbound Webhook")
async def post_facebook_dm(
    payload: Dict[str, Any],
    db: AsyncSession = Depends(get_db),
):
    """POST endpoint for Facebook Page Messenger DM events (nested Meta or flat test format)."""
    entries = payload.get("entry")
    if isinstance(entries, list) and len(entries) > 0:
        entry = entries[0]
        messaging = entry.get("messaging")
        if isinstance(messaging, list) and len(messaging) > 0:
            return await _process_facebook_dm_event(entry, messaging[0], payload, db)

    sender_id = str(payload.get("sender_id") or (payload.get("sender") or {}).get("id") or "")
    text = str(payload.get("text") or payload.get("message") or "")
    if not sender_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Missing sender_id in Facebook DM payload",
        )

    agent = FacebookDMAgent(db)
    return await agent.handle_incoming_dm(
        sender_id=sender_id,
        text=text,
        page_id=payload.get("page_id"),
        sender_name=payload.get("sender_name"),
    )


@router.get("/instagram", summary="Instagram Webhook Subscription Verification")
async def verify_instagram_webhook(
    hub_mode: Optional[str] = Query(None, alias="hub.mode"),
    hub_verify_token: Optional[str] = Query(None, alias="hub.verify_token"),
    hub_challenge: Optional[str] = Query(None, alias="hub.challenge"),
):
    """GET verification challenge for Instagram webhook."""
    return _verify_meta_challenge(hub_mode, hub_verify_token, hub_challenge)


@router.post("/instagram", summary="Instagram Lead/Direct Ingestion Endpoint")
async def post_instagram_lead(
    payload: Dict[str, Any],
    db: AsyncSession = Depends(get_db),
):
    """POST endpoint for Instagram lead messages and inquiries."""
    lead_payload = dict(payload)

    # Check for Instagram messaging structure
    if "entry" in payload and isinstance(payload["entry"], list) and len(payload["entry"]) > 0:
        entry = payload["entry"][0]
        messaging = entry.get("messaging", [])
        if messaging and isinstance(messaging, list) and len(messaging) > 0:
            msg = messaging[0]
            if isinstance(msg, dict):
                lead_payload = {**msg, **payload}

    # Extract creator tracking code (PR-XXXX) from Instagram DM/comment if present
    raw_text = str(lead_payload.get("text") or lead_payload.get("message") or lead_payload.get("comment") or "")
    import re as _re
    code_match = _re.search(r"\b(PR-[A-Z0-9]{3,20})\b", raw_text, _re.IGNORECASE)
    if code_match and not lead_payload.get("referral_code"):
        lead_payload["referral_code"] = code_match.group(1).upper()

    agent = MetaLeadAgent(db)
    result = await agent.process_meta_lead(lead_payload, channel="INSTAGRAM")
    return result


@router.get("/whatsapp", summary="WhatsApp Webhook Subscription Verification")
async def verify_whatsapp_webhook(
    hub_mode: Optional[str] = Query(None, alias="hub.mode"),
    hub_verify_token: Optional[str] = Query(None, alias="hub.verify_token"),
    hub_challenge: Optional[str] = Query(None, alias="hub.challenge"),
):
    """GET verification challenge for WhatsApp webhook subscription."""
    return _verify_meta_challenge(hub_mode, hub_verify_token, hub_challenge)


@router.post("/whatsapp", summary="WhatsApp Inbound Message Webhook")
async def post_whatsapp_message(
    payload: Dict[str, Any],
    db: AsyncSession = Depends(get_db),
):
    """POST endpoint for incoming WhatsApp messages."""
    mobile = None
    text = None
    lead_id = payload.get("lead_id")

    # Direct flat format: {"mobile": "...", "text": "..."}
    if "mobile" in payload:
        mobile = payload.get("mobile")
    elif "from" in payload:
        mobile = payload.get("from")
    elif "phone" in payload:
        mobile = payload.get("phone")

    if "text" in payload and isinstance(payload["text"], str):
        text = payload.get("text")
    elif "message" in payload and isinstance(payload["message"], str):
        text = payload.get("message")
    elif "body" in payload and isinstance(payload["body"], str):
        text = payload.get("body")

    # Meta Cloud API nested structure: entry -> changes -> value -> messages
    if not mobile or not text:
        if "entry" in payload and isinstance(payload["entry"], list) and len(payload["entry"]) > 0:
            entry = payload["entry"][0]
            changes = entry.get("changes", [])
            if changes and isinstance(changes, list) and len(changes) > 0:
                val = changes[0].get("value", {})
                messages = val.get("messages", [])
                if messages and isinstance(messages, list) and len(messages) > 0:
                    msg = messages[0]
                    mobile = mobile or msg.get("from")
                    msg_text = msg.get("text", {})
                    if isinstance(msg_text, dict):
                        text = text or msg_text.get("body")
                    elif isinstance(msg_text, str):
                        text = text or msg_text

    if not mobile:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Missing mobile number or sender in webhook payload",
        )

    agent = WhatsAppAgent(db)
    result = await agent.handle_incoming_message(
        mobile=str(mobile),
        text=str(text or ""),
        lead_id=str(lead_id) if lead_id else None,
    )
    return result


@router.post("/voice/status", summary="Exotel Call Status Webhook")
async def post_voice_status(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """POST endpoint for Exotel call status callbacks."""
    try:
        data = await request.json()
    except Exception:
        try:
            form = await request.form()
            data = dict(form)
        except Exception:
            data = {}

    call_sid = data.get("CallSid") or data.get("call_sid") or data.get("Sid")
    call_status = data.get("Status") or data.get("status") or data.get("CallStatus") or "COMPLETED"
    lead_id = data.get("CustomField") or data.get("custom_field") or data.get("lead_id")
    duration = data.get("Duration") or data.get("duration") or data.get("CallDuration") or 0
    recording_url = data.get("RecordingUrl") or data.get("recording_url")

    if lead_id:
        lead_exists = (
            await db.execute(select(Lead.lead_id).where(Lead.lead_id == str(lead_id)))
        ).scalar_one_or_none()
        if lead_exists:
            activity = LeadActivity(
                lead_id=str(lead_id),
                action_type="VOICE_CALL_STATUS",
                outcome=str(call_status),
                note=f"Call {call_sid} status: {call_status} (duration: {duration}s)" + (f" | Recording: {recording_url}" if recording_url else ""),
                performed_by="EXOTEL_WEBHOOK",
                created_at=datetime.now(timezone.utc),
            )
            db.add(activity)
            await db.commit()

    return {
        "status": "received",
        "call_sid": call_sid,
        "call_status": call_status,
        "lead_id": lead_id,
    }


@router.post("/voice/transcript", summary="Exotel Voice Transcript Ingestion Endpoint")
async def post_voice_transcript(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """POST endpoint for inbound speech-to-text call transcripts."""
    try:
        data = await request.json()
    except Exception:
        try:
            form = await request.form()
            data = dict(form)
        except Exception:
            data = {}

    lead_id = data.get("lead_id") or data.get("CustomField") or data.get("custom_field")
    transcript = (
        data.get("transcript")
        or data.get("conversation")
        or data.get("text")
        or data.get("SpeechResult")
        or ""
    )
    raw_duration = data.get("call_duration") or data.get("duration") or data.get("CallDuration") or 0
    try:
        duration = int(raw_duration)
    except (ValueError, TypeError):
        duration = 0
    recording_url = data.get("recording_url") or data.get("RecordingUrl")

    if not lead_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Missing lead_id or CustomField in payload",
        )

    agent = VoiceCallingAgent(db)
    result = await agent.process_call_transcript(
        lead_id=str(lead_id),
        transcript=str(transcript),
        call_duration=duration,
        recording_url=str(recording_url) if recording_url else None,
    )
    return result


