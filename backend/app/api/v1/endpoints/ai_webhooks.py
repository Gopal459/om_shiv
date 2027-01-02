from __future__ import annotations
import hashlib
import hmac
import json
import os
import re
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Optional

from fastapi import APIRouter, Depends, Query, Response, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models.callbacks import TblCallback
from app.models.leads import Lead, LeadActivity
from app.models.opportunities import TblOpportunity
from app.services.ai.agents.meta_lead_agent import MetaLeadAgent
from app.services.ai.agents.facebook_dm_agent import FacebookDMAgent
from app.services.ai.agents.whatsapp_agent import WhatsAppAgent
from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent
from app.services.notifications.staff_notification_service import notify_staff
from app.services.notifications.whatsapp_gateway import whatsapp_gateway
from app.services.notifications.whatsapp_message_store import (
    has_processed_wamid,
    record_whatsapp_message,
    update_delivery_status,
)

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


_SEEN_FB_MIDS: list[str] = []


async def _process_facebook_dm_event(
    entry: Dict[str, Any],
    msg_event: Dict[str, Any],
    raw_payload: Dict[str, Any],
    db: AsyncSession,
) -> Dict[str, Any]:
    """Routes a Facebook Page Messenger DM event to FacebookDMAgent."""
    # 1. Ignore non-message webhook events (delivery receipts, read receipts, reactions, echoes)
    if msg_event.get("delivery") or msg_event.get("read") or msg_event.get("reaction"):
        return {"success": True, "status": "IGNORED_NON_MESSAGE_EVENT"}

    msg_obj = msg_event.get("message") if isinstance(msg_event.get("message"), dict) else {}
    if msg_obj.get("is_echo"):
        return {"success": True, "status": "IGNORED_ECHO"}

    sender_id = str((msg_event.get("sender") or {}).get("id") or raw_payload.get("sender_id") or "")
    page_id = str((msg_event.get("recipient") or {}).get("id") or entry.get("id") or "")
    if sender_id and page_id and sender_id == page_id:
        return {"success": True, "status": "IGNORED_PAGE_SELF_EVENT"}

    text = str(
        msg_obj.get("text")
        or (msg_event.get("postback") or {}).get("title")
        or raw_payload.get("text")
        or raw_payload.get("message")
        or ""
    ).strip()

    if not sender_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Missing sender.id in Facebook Messenger webhook payload",
        )

    if not text:
        return {"success": True, "status": "IGNORED_EMPTY_TEXT"}

    # 2. Deduplicate Meta webhook retries by message ID (mid)
    mid = str(msg_obj.get("mid") or "").strip()
    if mid:
        if mid in _SEEN_FB_MIDS:
            return {"success": True, "status": "IGNORED_DUPLICATE_MID"}
        _SEEN_FB_MIDS.append(mid)
        if len(_SEEN_FB_MIDS) > 500:
            del _SEEN_FB_MIDS[:250]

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


def _verify_whatsapp_signature(raw_body: bytes, signature_header: Optional[str]) -> None:
    """Verify Meta X-Hub-Signature-256 HMAC signature when WHATSAPP_APP_SECRET is configured."""
    app_secret = (
        os.environ.get("WHATSAPP_APP_SECRET")
        or getattr(settings, "WHATSAPP_APP_SECRET", "")
        or ""
    ).strip()
    if not app_secret:
        return
    if not signature_header or not signature_header.startswith("sha256="):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing or malformed X-Hub-Signature-256 header",
        )
    received_sig = signature_header.split("sha256=", 1)[1].strip()
    expected_sig = hmac.new(
        app_secret.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(received_sig, expected_sig):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid X-Hub-Signature-256 signature",
        )


def _extract_meta_message_text(msg: Dict[str, Any]) -> tuple[str, str]:
    """Extract readable text and message_type from a Meta Cloud API message object."""
    msg_type = str(msg.get("type") or "text").lower()
    if msg_type == "text":
        text_obj = msg.get("text")
        if isinstance(text_obj, dict):
            return str(text_obj.get("body") or ""), "text"
        return str(text_obj or ""), "text"
    if msg_type == "interactive":
        inter = msg.get("interactive") or {}
        if isinstance(inter.get("button_reply"), dict):
            return str(inter["button_reply"].get("title") or inter["button_reply"].get("id") or ""), "interactive"
        if isinstance(inter.get("list_reply"), dict):
            return str(inter["list_reply"].get("title") or inter["list_reply"].get("id") or ""), "interactive"
    if msg_type == "button":
        btn = msg.get("button") or {}
        return str(btn.get("text") or btn.get("payload") or ""), "interactive"
    if msg_type == "location":
        loc = msg.get("location") or {}
        parts = [loc.get("name"), loc.get("address")]
        label = ", ".join(str(p) for p in parts if p)
        if not label and loc.get("latitude") is not None:
            label = f"Location ({loc.get('latitude')}, {loc.get('longitude')})"
        return label or "Shared location", "location"
    if msg_type in {"image", "document", "video", "audio"}:
        media_obj = msg.get(msg_type) or {}
        caption = media_obj.get("caption") or media_obj.get("filename") or f"[{msg_type} attachment]"
        return str(caption), msg_type
    return "", msg_type


async def _resolve_tracked_whatsapp_assignee(
    db: AsyncSession, raw_mobile: str
) -> tuple[str, Optional[str], Optional[str]]:
    """Resolve 10-digit normalized mobile to active tracked CRM assignee (Opportunity -> Lead -> Callback)."""
    digits = re.sub(r"\D", "", str(raw_mobile or ""))
    normalized_mobile = digits[-10:] if len(digits) >= 10 else digits
    if not normalized_mobile:
        return "", None, None

    mobile_variants = list(
        {
            v
            for v in (
                normalized_mobile,
                f"91{normalized_mobile}",
                f"+91{normalized_mobile}",
                f"0{normalized_mobile}",
                digits,
                str(raw_mobile).strip(),
            )
            if v
        }
    )

    opp_row = (
        await db.execute(
            select(TblOpportunity.assigned_to, TblOpportunity.contact_name)
            .where(
                TblOpportunity.deleted_at.is_(None),
                TblOpportunity.lead_open == 1,
                TblOpportunity.assigned_to.is_not(None),
                TblOpportunity.assigned_to != "",
                TblOpportunity.mobile.in_(mobile_variants),
            )
            .order_by(TblOpportunity.updated_at.desc(), TblOpportunity.opportunity_id.desc())
            .limit(1)
        )
    ).first()
    if opp_row and opp_row[0]:
        return normalized_mobile, str(opp_row[0]).strip(), opp_row[1]

    lead_row = (
        await db.execute(
            select(Lead.assigned_to, Lead.full_name)
            .where(
                Lead.deleted_at.is_(None),
                func.upper(func.coalesce(Lead.stage, "NEW")).notin_(["LOST", "DISQUALIFIED"]),
                Lead.assigned_to.is_not(None),
                Lead.assigned_to != "",
                Lead.mobile.in_(mobile_variants),
            )
            .order_by(Lead.updated_at.desc(), Lead.id.desc())
            .limit(1)
        )
    ).first()
    if lead_row and lead_row[0]:
        return normalized_mobile, str(lead_row[0]).strip(), lead_row[1]

    cb_row = (
        await db.execute(
            select(TblCallback.assigned_user_id, TblCallback.name)
            .where(
                TblCallback.deleted_at.is_(None),
                TblCallback.lead_open == 1,
                TblCallback.assigned_user_id.is_not(None),
                TblCallback.assigned_user_id != "",
                TblCallback.mobile_number.in_(mobile_variants),
            )
            .order_by(TblCallback.modified_date.desc(), TblCallback.callback_id.desc())
            .limit(1)
        )
    ).first()
    if cb_row and cb_row[0]:
        return normalized_mobile, str(cb_row[0]).strip(), cb_row[1]

    return normalized_mobile, None, None


@router.post("/whatsapp", summary="WhatsApp Inbound Message & Status Webhook")
async def post_whatsapp_message(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """POST endpoint for Direct Meta WhatsApp Cloud API inbound messages and delivery receipts."""
    raw_body = await request.body()
    _verify_whatsapp_signature(raw_body, request.headers.get("X-Hub-Signature-256"))

    try:
        payload: Dict[str, Any] = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid JSON payload",
        )

    mobile: Optional[str] = None
    text: Optional[str] = None
    wamid: Optional[str] = payload.get("wamid")
    message_type = "text"
    lead_id = payload.get("lead_id")

    # 1. Handle Meta Cloud API nested structure: entry -> changes -> value -> statuses / messages
    entries = payload.get("entry")
    if isinstance(entries, list) and len(entries) > 0:
        entry = entries[0]
        changes = entry.get("changes", [])
        if isinstance(changes, list) and len(changes) > 0:
            val = changes[0].get("value", {}) or {}

            # 1a. Delivery & Read status receipts (sent / delivered / read / failed)
            statuses = val.get("statuses")
            if isinstance(statuses, list) and len(statuses) > 0 and not val.get("messages"):
                updated_count = 0
                for st in statuses:
                    st_id = st.get("id")
                    st_val = st.get("status")
                    err_code = None
                    err_msg = None
                    errors = st.get("errors")
                    if isinstance(errors, list) and errors:
                        err_code = errors[0].get("code")
                        err_msg = errors[0].get("title") or errors[0].get("message")
                    if st_id and st_val:
                        updated = await update_delivery_status(
                            db,
                            wamid=str(st_id),
                            new_status=str(st_val),
                            error_code=str(err_code) if err_code is not None else None,
                            error_message=str(err_msg) if err_msg else None,
                        )
                        if updated:
                            updated_count += 1
                return {
                    "success": True,
                    "status": "STATUS_UPDATED",
                    "updated": updated_count,
                }

            # 1b. Inbound customer messages
            messages = val.get("messages", [])
            if isinstance(messages, list) and len(messages) > 0:
                msg = messages[0]
                mobile = msg.get("from")
                wamid = msg.get("id") or wamid
                text, message_type = _extract_meta_message_text(msg)
                if message_type == "image" and isinstance(msg.get("image"), dict):
                    payload["_meta_media_id"] = msg["image"].get("id")
                if message_type == "location" and isinstance(msg.get("location"), dict):
                    payload["_meta_lat"] = msg["location"].get("latitude")
                    payload["_meta_lng"] = msg["location"].get("longitude")

    # 2. Direct flat format fallback: {"mobile": "...", "text": "..."}
    if not mobile:
        if "mobile" in payload:
            mobile = payload.get("mobile")
        elif "from" in payload:
            mobile = payload.get("from")
        elif "phone" in payload:
            mobile = payload.get("phone")

    if text is None:
        if "text" in payload and isinstance(payload["text"], str):
            text = payload.get("text")
        elif "message" in payload and isinstance(payload["message"], str):
            text = payload.get("message")
        elif "body" in payload and isinstance(payload["body"], str):
            text = payload.get("body")

    if not mobile:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Missing mobile number or sender in webhook payload",
        )

    # 3. Idempotency / Deduplication on Meta wamid
    if wamid and await has_processed_wamid(db, str(wamid)):
        return {
            "success": True,
            "status": "DUPLICATE_IGNORED",
            "wamid": str(wamid),
        }

    # 4. Persist inbound message & send read receipt (blue ticks)
    await record_whatsapp_message(
        db,
        direction="INBOUND",
        mobile=str(mobile),
        message_type=message_type,
        body_preview=str(text or ""),
        wamid=str(wamid) if wamid else None,
        status="received",
        lead_id=str(lead_id) if lead_id else None,
    )
    if wamid:
        try:
            await whatsapp_gateway.mark_as_read(str(wamid))
        except Exception:
            pass

    # 4b. Download inbound WhatsApp image bytes if attached (for Seller Draft auto-fill)
    media_bytes: Optional[bytes] = None
    media_mime: Optional[str] = None
    meta_media_id = payload.get("_meta_media_id")
    if meta_media_id:
        try:
            downloaded = await whatsapp_gateway.download_media(str(meta_media_id))
            if downloaded:
                media_bytes, media_mime = downloaded
        except Exception:
            pass

    tracked_mobile, tracked_assignee, tracked_name = await _resolve_tracked_whatsapp_assignee(
        db, str(mobile)
    )

    agent = WhatsAppAgent(db)
    result = await agent.handle_incoming_message(
        mobile=str(mobile),
        text=str(text or ""),
        lead_id=str(lead_id) if lead_id else None,
        media_bytes=media_bytes,
        media_mime=media_mime,
        location_lat=payload.get("_meta_lat"),
        location_long=payload.get("_meta_lng"),
    )

    # 5. Persist outbound AI reply when generated
    reply_text = result.get("reply_text") or result.get("reply")
    if reply_text:
        is_live = bool(result.get("dispatched_live") or result.get("live_dispatched"))
        out_wamid = getattr(agent.gateway, "last_wamid", None) if is_live else None
        out_status = "sent" if is_live else "shadow"
        await record_whatsapp_message(
            db,
            direction="OUTBOUND",
            mobile=str(mobile),
            message_type="text",
            body_preview=str(reply_text),
            wamid=out_wamid,
            status=out_status,
            lead_id=str(result.get("lead_id") or lead_id) if (result.get("lead_id") or lead_id) else None,
        )

    # 6. Notify assigned CRM representative for tracked contacts (5-minute burst coalescing)
    if tracked_mobile and tracked_assignee:
        try:
            preview_text = (str(text or "").strip() or f"[{message_type} message]")[:180]
            await notify_staff(
                db,
                category="WHATSAPP",
                event_type="WHATSAPP_INBOUND_MESSAGE",
                title=f"WhatsApp from {tracked_name or tracked_mobile}",
                body=preview_text,
                target_screen="WhatsAppInbox",
                target_id=tracked_mobile,
                payload={"mobile": tracked_mobile},
                channel_id="propira_messages",
                employee_ids=[tracked_assignee],
                allow_self=True,
                dedup_key=f"wa_in:{tracked_mobile}",
                dedup_window_seconds=300,
                dedup_unread_only=True,
            )
            if db.in_transaction():
                await db.commit()
        except Exception as exc:
            logger.warning("Inbound WhatsApp notification failed for %s: %s", tracked_mobile, exc)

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
                performed_by=None,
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


