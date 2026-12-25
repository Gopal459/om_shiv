"""AI Agent Control Center & Safety Admin REST API (Task 17).

Exposes admin management endpoints for:
  - Listing all AI agents with operating modes (DISABLED / SHADOW / LIVE),
    active state, rate limits, and execution metrics.
  - Toggling any agent between Active (LIVE or SHADOW) and Inactive (DISABLED)
    with zero server restart and full immutable AuditLog trail.
  - Reviewing, approving, and rejecting Human-in-the-Loop (HITL) staged actions.
  - Inspecting execution & shadow logs with automatic PII masking.
  - Managing customer TRAI/DPDP communication consent (opt-in / opt-out).
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.ai_agents import (
    AIAgentConfig,
    AIAgentExecutionLog,
    AIApprovalQueue,
    CustomerConsent,
)
from app.models.settings import AuditLog
from app.services.ai.safety_guardrails import (
    SafetyGuardrailsService,
    _get_phone_variants,
    _normalize_phone,
)
from app.services.ai.tools import AIToolRegistry

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/v1/ai", tags=["ai-admin"])
security = HTTPBearer(auto_error=False)

VALID_MODES = {"DISABLED", "SHADOW", "LIVE"}

# Canonical catalog of all 13 AI Agent configurations wired into Omshiv CRM
DEFAULT_AI_AGENTS: List[Dict[str, Any]] = [
    {
        "agent_name": "property_search",
        "display_name": "AI Property Search Agent",
        "mode": "SHADOW",
        "rate_limit_per_hour": 30,
        "requires_hitl": False,
        "is_customer_facing": True,
        "extra_config": {
            "category": "Conversational",
            "channel": "WhatsApp / Web Chat",
            "description": "Understands buyer inquiries in English, Hindi & Hinglish and searches live verified properties with Indian pricing (Lakh/Cr).",
        },
    },
    {
        "agent_name": "lead_qualification",
        "display_name": "AI Lead Qualification Agent",
        "mode": "SHADOW",
        "rate_limit_per_hour": 30,
        "requires_hitl": True,
        "is_customer_facing": False,
        "extra_config": {
            "category": "Intelligence",
            "channel": "CRM / Chat / Transcript",
            "description": "Scores leads 0-100 (HOT/WARM/COLD), extracts budget/BHK/locality, and routes LOST proposals to HITL approvals.",
        },
    },
    {
        "agent_name": "customer_support",
        "display_name": "AI Customer Support Agent",
        "mode": "SHADOW",
        "rate_limit_per_hour": 25,
        "requires_hitl": False,
        "is_customer_facing": True,
        "extra_config": {
            "category": "Conversational",
            "channel": "Support / Chat",
            "description": "Answers verified property & policy FAQs and escalates legal disputes, fraud claims, or human requests immediately.",
        },
    },
    {
        "agent_name": "site_visit_agent",
        "display_name": "AI Site Visit Booking Agent",
        "mode": "SHADOW",
        "rate_limit_per_hour": 15,
        "requires_hitl": False,
        "is_customer_facing": True,
        "extra_config": {
            "category": "Scheduling",
            "channel": "WhatsApp / Voice",
            "description": "Checks daily slot availability (10:00-17:00), prevents double-booking, and schedules property site visits.",
        },
    },
    {
        "agent_name": "sales_assistant",
        "display_name": "AI Sales Assistant Copilot",
        "mode": "SHADOW",
        "rate_limit_per_hour": 40,
        "requires_hitl": True,
        "is_customer_facing": False,
        "extra_config": {
            "category": "Intelligence",
            "channel": "Internal CRM Copilot",
            "description": "Generates executive lead briefings, drafts personalized follow-ups, and stages sensitive stage overrides for manager review.",
        },
    },
    {
        "agent_name": "document_processing",
        "display_name": "AI Document Processing Agent (OCR)",
        "mode": "SHADOW",
        "rate_limit_per_hour": 20,
        "requires_hitl": False,
        "is_customer_facing": False,
        "extra_config": {
            "category": "Intelligence",
            "channel": "Property Verification PDF/Image",
            "description": "Extracts Khasra No., Plot Area, Seller, Registry Date & DLC rates from scanned Pattas/Registries and flags missing 90A approvals.",
        },
    },
    {
        "agent_name": "whatsapp_agent",
        "display_name": "AI WhatsApp Agent",
        "mode": "SHADOW",
        "rate_limit_per_hour": 10,
        "requires_hitl": False,
        "is_customer_facing": True,
        "extra_config": {
            "category": "Conversational",
            "channel": "DoubleTick WhatsApp",
            "description": "24x7 automated WhatsApp assistant with instant STOP/BAND KARO opt-out detection and hourly anti-spam caps.",
        },
    },
    {
        "agent_name": "meta_lead_agent",
        "display_name": "Meta Lead Ads Agent",
        "mode": "SHADOW",
        "rate_limit_per_hour": 50,
        "requires_hitl": False,
        "is_customer_facing": False,
        "extra_config": {
            "category": "Capture",
            "channel": "Facebook / Meta Lead Ads",
            "description": "Captures Meta Lead Ads instantaneously, deduplicates by mobile/idempotency key, logs consent, and triggers qualification.",
        },
    },
    {
        "agent_name": "instagram_agent",
        "display_name": "Instagram Direct & Ads Agent",
        "mode": "SHADOW",
        "rate_limit_per_hour": 50,
        "requires_hitl": False,
        "is_customer_facing": False,
        "extra_config": {
            "category": "Capture",
            "channel": "Instagram DM / Lead Ads",
            "description": "Extracts phone numbers from Instagram DMs, prevents duplicate leads, logs consent, and starts qualification.",
        },
    },
    {
        "agent_name": "facebook_dm_agent",
        "display_name": "AI Facebook Messenger DM Agent",
        "mode": "SHADOW",
        "rate_limit_per_hour": 30,
        "requires_hitl": False,
        "is_customer_facing": True,
        "extra_config": {
            "category": "Conversational",
            "channel": "Facebook Page DM",
            "description": "Handles Facebook Page Messenger DMs 24x7, extracts leads & PR-XXXX codes, searches properties, and auto-replies via Graph API.",
        },
    },
    {
        "agent_name": "followup_journey_agent",
        "display_name": "AI Follow-Up & Post-Visit Nurturing",
        "mode": "SHADOW",
        "rate_limit_per_hour": 10,
        "requires_hitl": False,
        "is_customer_facing": True,
        "extra_config": {
            "category": "Nurturing",
            "channel": "WhatsApp Cadence (Day 0-30)",
            "description": "Runs Day 0/1/3/7/15/30 nurturing and analyzes post-visit feedback with 24h anti-spam cooldown and terminal-stage skip.",
        },
    },
    {
        "agent_name": "new_property_alert_agent",
        "display_name": "New Property Alert Agent",
        "mode": "SHADOW",
        "rate_limit_per_hour": 10,
        "requires_hitl": False,
        "is_customer_facing": True,
        "extra_config": {
            "category": "Scheduling",
            "channel": "WhatsApp Broadcast",
            "description": "Matches newly verified live properties to buyers by city/budget with 7-day duplicate suppression and TRAI consent check.",
        },
    },
    {
        "agent_name": "voice_calling_agent",
        "display_name": "AI Voice Calling Agent (Sarvam AI)",
        "mode": "SHADOW",
        "rate_limit_per_hour": 5,
        "requires_hitl": False,
        "is_customer_facing": True,
        "extra_config": {
            "category": "Scheduling",
            "channel": "Sarvam AI Voice (Exotel / Twilio)",
            "description": "Real-time Hinglish AI calling powered by Sarvam Saaras STT, Sarvam LLM & Bulbul TTS under strict TRAI gates (09:00-21:00 IST, VOICE opt-in).",
        },
    },
    {
        "agent_name": "ai_orchestrator",
        "display_name": "Central AI Agent Orchestrator",
        "mode": "SHADOW",
        "rate_limit_per_hour": 60,
        "requires_hitl": False,
        "is_customer_facing": True,
        "extra_config": {
            "category": "Intelligence",
            "channel": "All Channels (FB / WA / IG / Web)",
            "description": "Unified AI router that handles casual chat, routes FAQs to CustomerSupport, Buyer queries to PropertySearch & SiteVisit, and Seller requests to unverified drafts.",
        },
    },
    {
        "agent_name": "ai_scheduler",
        "display_name": "Async Background Scheduler & PII Purge",
        "mode": "SHADOW",
        "rate_limit_per_hour": 60,
        "requires_hitl": False,
        "is_customer_facing": False,
        "extra_config": {
            "category": "Nurturing",
            "channel": "Internal Cron Workers",
            "description": "Orchestrates nurturing cycles, alert retries, daytime call retries, and 90-day DPDP PII log purging.",
        },
    },
    {
        "agent_name": "propira_guide_crawler",
        "display_name": "Propira Guide Collector Agent (Govt & RERA)",
        "mode": "SHADOW",
        "rate_limit_per_hour": 30,
        "requires_hitl": True,
        "is_customer_facing": False,
        "extra_config": {
            "category": "Intelligence",
            "channel": "Govt Portals (UDH / Revenue / ePanjiyan / RERA / Courts)",
            "description": "Politely monitors Rajasthan govt portals for new orders & PDFs, runs Hindi+English OCR, stages files for team approval (HITL), and generates the daily morning summary.",
        },
    },
]


# ---------------------------------------------------------------------------
# Helpers & Dependencies
# ---------------------------------------------------------------------------

def get_actor_from_token(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> str:
    """Extract authenticated employee_id from Bearer JWT, falling back to ADMIN_SYSTEM."""
    if credentials and credentials.credentials:
        try:
            payload = decode_access_token(credentials.credentials)
            sub = payload.get("sub")
            if sub:
                return str(sub)
        except Exception:
            pass
    return "ADMIN_SYSTEM"


async def ensure_default_ai_agents(db: AsyncSession) -> List[AIAgentConfig]:
    """Seed any missing default AI agent configs idempotently and return all configs."""
    existing_res = await db.execute(select(AIAgentConfig))
    existing_map = {cfg.agent_name: cfg for cfg in existing_res.scalars().all()}

    added = False
    now = datetime.now(timezone.utc)
    for spec in DEFAULT_AI_AGENTS:
        if spec["agent_name"] not in existing_map:
            cfg = AIAgentConfig(
                agent_name=spec["agent_name"],
                display_name=spec["display_name"],
                mode=spec["mode"],
                rate_limit_per_hour=spec["rate_limit_per_hour"],
                requires_hitl=spec["requires_hitl"],
                is_customer_facing=spec["is_customer_facing"],
                extra_config=spec["extra_config"],
                created_at=now,
                updated_at=now,
            )
            db.add(cfg)
            existing_map[spec["agent_name"]] = cfg
            added = True

    if added:
        await db.commit()
        for cfg in existing_map.values():
            await db.refresh(cfg)

    # Return in canonical order first, then any custom agents alphabetically
    ordered: List[AIAgentConfig] = []
    seen = set()
    for spec in DEFAULT_AI_AGENTS:
        name = spec["agent_name"]
        if name in existing_map:
            ordered.append(existing_map[name])
            seen.add(name)
    for name in sorted(existing_map.keys()):
        if name not in seen:
            ordered.append(existing_map[name])
    return ordered


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class AgentPatchRequest(BaseModel):
    mode: Optional[str] = Field(
        None,
        description="Operating mode: DISABLED, SHADOW, or LIVE",
    )
    is_active: Optional[bool] = Field(
        None,
        description="Convenience active/inactive switch. False -> DISABLED; True -> target_mode or LIVE.",
    )
    active_mode: Optional[str] = Field(
        default="LIVE",
        description="Target mode when is_active=True (LIVE or SHADOW, defaults to LIVE).",
    )
    rate_limit_per_hour: Optional[int] = Field(None, ge=1, le=1000)
    requires_hitl: Optional[bool] = None
    reason: Optional[str] = None
    confirm_live: bool = False


class ApprovalDecisionRequest(BaseModel):
    review_note: Optional[str] = Field(None, max_length=500)


class ConsentToggleRequest(BaseModel):
    mobile: str = Field(..., min_length=8, max_length=20)
    channel: str = Field(default="WHATSAPP")
    reason: Optional[str] = Field(None, max_length=255)


# ---------------------------------------------------------------------------
# Agent Config & Toggle Endpoints
# ---------------------------------------------------------------------------

@router.get("/agents", summary="List all AI agents with operating status and metrics")
async def list_ai_agents(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    """Return all configured AI agents (auto-seeding defaults on first request)."""
    configs = await ensure_default_ai_agents(db)

    # Aggregate execution counts per agent
    log_stats_stmt = select(
        AIAgentExecutionLog.agent_name,
        AIAgentExecutionLog.status,
        func.count(AIAgentExecutionLog.id),
    ).group_by(AIAgentExecutionLog.agent_name, AIAgentExecutionLog.status)
    stat_rows = (await db.execute(log_stats_stmt)).all()

    metrics: Dict[str, Dict[str, int]] = {}
    for agent_name, log_status, cnt in stat_rows:
        bucket = metrics.setdefault(
            agent_name,
            {"total_runs": 0, "success_runs": 0, "shadow_runs": 0, "blocked_runs": 0},
        )
        bucket["total_runs"] += int(cnt or 0)
        if log_status == "SUCCESS":
            bucket["success_runs"] += int(cnt or 0)
        elif log_status == "SHADOW_LOGGED":
            bucket["shadow_runs"] += int(cnt or 0)
        elif log_status and log_status.startswith("BLOCKED"):
            bucket["blocked_runs"] += int(cnt or 0)

    pending_approvals_count = (
        await db.execute(
            select(func.count(AIApprovalQueue.id)).where(AIApprovalQueue.status == "PENDING")
        )
    ).scalar() or 0

    default_meta = {s["agent_name"]: s["extra_config"] for s in DEFAULT_AI_AGENTS}

    items = []
    active_count = 0
    live_count = 0
    shadow_count = 0
    disabled_count = 0

    for cfg in configs:
        mode_upper = (cfg.mode or "SHADOW").upper()
        is_active = mode_upper != "DISABLED"
        if mode_upper == "LIVE":
            live_count += 1
            active_count += 1
        elif mode_upper == "SHADOW":
            shadow_count += 1
            active_count += 1
        else:
            disabled_count += 1

        meta = cfg.extra_config if isinstance(cfg.extra_config, dict) and cfg.extra_config else default_meta.get(cfg.agent_name, {})
        agent_metrics = metrics.get(
            cfg.agent_name,
            {"total_runs": 0, "success_runs": 0, "shadow_runs": 0, "blocked_runs": 0},
        )

        items.append(
            {
                "id": cfg.id,
                "agent_name": cfg.agent_name,
                "display_name": cfg.display_name,
                "mode": mode_upper,
                "is_active": is_active,
                "rate_limit_per_hour": cfg.rate_limit_per_hour,
                "requires_hitl": bool(cfg.requires_hitl),
                "is_customer_facing": bool(cfg.is_customer_facing),
                "category": meta.get("category", "General"),
                "channel": meta.get("channel", "CRM"),
                "description": meta.get("description", ""),
                "metrics": agent_metrics,
                "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
            }
        )

    return {
        "agents": items,
        "summary": {
            "total": len(items),
            "active": active_count,
            "live": live_count,
            "shadow": shadow_count,
            "disabled": disabled_count,
            "pending_approvals": int(pending_approvals_count),
        },
    }


@router.patch(
    "/agents/{agent_name}",
    summary="Update AI agent operating mode (Active/Inactive/Shadow/Live) or rate limit",
)
async def update_ai_agent(
    agent_name: str,
    payload: AgentPatchRequest,
    request: Request,
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Toggle an AI agent active/inactive or change mode (DISABLED / SHADOW / LIVE)."""
    await ensure_default_ai_agents(db)

    res = await db.execute(
        select(AIAgentConfig).where(AIAgentConfig.agent_name == agent_name)
    )
    cfg = res.scalar_one_or_none()
    if not cfg:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"AI agent '{agent_name}' not found.",
        )

    old_state = {
        "mode": cfg.mode,
        "rate_limit_per_hour": cfg.rate_limit_per_hour,
        "requires_hitl": cfg.requires_hitl,
    }

    target_mode: Optional[str] = None
    if payload.mode is not None:
        candidate = payload.mode.strip().upper()
        if candidate not in VALID_MODES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid mode '{payload.mode}'. Must be one of {sorted(VALID_MODES)}.",
            )
        target_mode = candidate
    elif payload.is_active is not None:
        if not payload.is_active:
            target_mode = "DISABLED"
        else:
            preferred = (payload.active_mode or "LIVE").strip().upper()
            target_mode = preferred if preferred in {"LIVE", "SHADOW"} else "LIVE"

    now = datetime.now(timezone.utc)
    if target_mode == "LIVE" and (cfg.mode or "").upper() != "LIVE":
        if not payload.confirm_live:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Switching an AI agent to LIVE mode requires explicit confirmation (confirm_live=true).",
            )
        if not (payload.reason or "").strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Switching an AI agent to LIVE mode requires a non-empty audit reason.",
            )
    if target_mode is not None:
        cfg.mode = target_mode
    if payload.rate_limit_per_hour is not None:
        cfg.rate_limit_per_hour = payload.rate_limit_per_hour
    if payload.requires_hitl is not None:
        cfg.requires_hitl = payload.requires_hitl
    cfg.updated_at = now

    new_state = {
        "mode": cfg.mode,
        "rate_limit_per_hour": cfg.rate_limit_per_hour,
        "requires_hitl": cfg.requires_hitl,
        "reason": payload.reason,
    }

    audit = AuditLog(
        id=str(uuid.uuid4()),
        entity_name="AIAgentConfig",
        entity_id=cfg.agent_name,
        action="UPDATE_AI_AGENT_CONFIG",
        old_state=old_state,
        new_state=new_state,
        performed_by=actor,
        ip_address=request.client.host if request.client else None,
        timestamp=now,
    )
    db.add(audit)
    await db.commit()
    await db.refresh(cfg)

    return {
        "success": True,
        "agent_name": cfg.agent_name,
        "display_name": cfg.display_name,
        "mode": cfg.mode,
        "is_active": cfg.mode != "DISABLED",
        "rate_limit_per_hour": cfg.rate_limit_per_hour,
        "requires_hitl": bool(cfg.requires_hitl),
        "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
    }


# ---------------------------------------------------------------------------
# Human-in-the-Loop (HITL) Approval Queue Endpoints
# ---------------------------------------------------------------------------

@router.get("/approvals", summary="List HITL staged approval requests")
async def list_ai_approvals(
    status_filter: Optional[str] = Query(default="PENDING", alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """List AIApprovalQueue entries filtered by status (PENDING, APPROVED, REJECTED, or ALL)."""
    stmt = select(AIApprovalQueue).order_by(AIApprovalQueue.requested_at.desc()).limit(limit)
    if status_filter and status_filter.upper() != "ALL":
        stmt = stmt.where(func.upper(AIApprovalQueue.status) == status_filter.upper())

    rows = (await db.execute(stmt)).scalars().all()
    items = [
        {
            "id": row.id,
            "agent_name": row.agent_name,
            "lead_id": row.lead_id,
            "action_type": row.action_type,
            "proposed_payload": row.proposed_payload or {},
            "status": row.status,
            "requested_at": row.requested_at.isoformat() if row.requested_at else None,
            "reviewed_by": row.reviewed_by,
            "reviewed_at": row.reviewed_at.isoformat() if row.reviewed_at else None,
            "review_note": row.review_note,
        }
        for row in rows
    ]
    return {"approvals": items, "total": len(items)}


@router.post("/approvals/{approval_id}/approve", summary="Approve and execute staged AI action")
async def approve_ai_action(
    approval_id: str,
    body: ApprovalDecisionRequest = ApprovalDecisionRequest(),
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Approve a PENDING HITL item and execute its CRM mutation safely."""
    tools = AIToolRegistry(db)
    ok = await tools.execute_approved_action(
        approval_id=approval_id,
        reviewer_id=actor,
        review_note=body.review_note,
        db=db,
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Approval item not found or is no longer PENDING.",
        )
    return {"success": True, "approval_id": approval_id, "status": "APPROVED", "reviewed_by": actor}


@router.post("/approvals/{approval_id}/reject", summary="Reject staged AI action without mutating lead")
async def reject_ai_action(
    approval_id: str,
    body: ApprovalDecisionRequest = ApprovalDecisionRequest(),
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Reject a PENDING HITL item leaving CRM records untouched."""
    tools = AIToolRegistry(db)
    ok = await tools.reject_staged_action(
        approval_id=approval_id,
        reviewer_id=actor,
        review_note=body.review_note,
        db=db,
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Approval item not found or is no longer PENDING.",
        )
    return {"success": True, "approval_id": approval_id, "status": "REJECTED", "reviewed_by": actor}


# ---------------------------------------------------------------------------
# Execution & Shadow Audit Logs (PII Masked)
# ---------------------------------------------------------------------------

@router.get("/logs", summary="Query AI execution and shadow logs with PII masking")
async def list_ai_logs(
    agent_name: Optional[str] = Query(default=None),
    lead_id: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return recent AIAgentExecutionLog records with mobile/email PII masked."""
    stmt = select(AIAgentExecutionLog).order_by(AIAgentExecutionLog.created_at.desc()).limit(limit)
    if agent_name:
        stmt = stmt.where(AIAgentExecutionLog.agent_name == agent_name)
    if lead_id:
        stmt = stmt.where(AIAgentExecutionLog.lead_id == lead_id)
    if status_filter:
        stmt = stmt.where(AIAgentExecutionLog.status == status_filter)

    rows = (await db.execute(stmt)).scalars().all()
    guardrails = SafetyGuardrailsService(db)

    logs = [
        {
            "id": row.id,
            "agent_name": row.agent_name,
            "lead_id": row.lead_id,
            "channel": row.channel,
            "mode": row.mode,
            "trigger_event": row.trigger_event,
            "input_summary": guardrails.mask_pii(row.input_summary) if row.input_summary else None,
            "output_response": guardrails.mask_pii(row.output_response) if row.output_response else None,
            "tools_called": row.tools_called or [],
            "status": row.status,
            "approval_id": row.approval_id,
            "error_message": guardrails.mask_pii(row.error_message) if row.error_message else None,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }
        for row in rows
    ]
    return {"logs": logs, "total": len(logs)}


# ---------------------------------------------------------------------------
# Consent Management Endpoints
# ---------------------------------------------------------------------------

@router.get("/consent/{mobile}", summary="Inspect customer communication consent status across channels")
async def get_customer_consent(
    mobile: str,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Check current opt-in/opt-out state for a customer mobile number."""
    variants = _get_phone_variants(mobile)
    if not variants:
        variants = [mobile]

    stmt = (
        select(CustomerConsent)
        .where(CustomerConsent.mobile.in_(variants))
        .order_by(CustomerConsent.updated_at.desc(), CustomerConsent.id.desc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    by_channel: Dict[str, Any] = {}
    for row in rows:
        ch = (row.channel or "WHATSAPP").upper()
        if ch not in by_channel:
            by_channel[ch] = {
                "channel": ch,
                "is_opted_in": bool(row.is_opted_in),
                "consent_source": row.consent_source,
                "opt_out_reason": row.opt_out_reason,
                "updated_at": row.updated_at.isoformat() if row.updated_at else None,
            }

    return {
        "mobile": _normalize_phone(mobile) or mobile,
        "channels": by_channel,
    }


@router.post("/consent/opt-out", summary="Manually opt-out a customer from an AI communication channel")
async def manual_opt_out(
    body: ConsentToggleRequest,
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Revoke customer communication consent immediately."""
    guardrails = SafetyGuardrailsService(db)
    consent = await guardrails.register_consent(
        mobile=body.mobile,
        channel=body.channel,
        is_opted_in=False,
        source=f"ADMIN:{actor}",
        reason=body.reason or "Manual admin opt-out",
    )
    return {
        "success": True,
        "mobile": consent.mobile,
        "channel": consent.channel,
        "is_opted_in": consent.is_opted_in,
    }


@router.post("/consent/opt-in", summary="Manually opt-in a customer for an AI communication channel")
async def manual_opt_in(
    body: ConsentToggleRequest,
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Record explicit customer communication opt-in."""
    guardrails = SafetyGuardrailsService(db)
    consent = await guardrails.register_consent(
        mobile=body.mobile,
        channel=body.channel,
        is_opted_in=True,
        source=f"ADMIN:{actor}",
        reason=body.reason,
    )
    return {
        "success": True,
        "mobile": consent.mobile,
        "channel": consent.channel,
        "is_opted_in": consent.is_opted_in,
    }


# ---------------------------------------------------------------------------
# Direct Meta WhatsApp Cloud API — Status, Test Dispatch & Message Logs
# ---------------------------------------------------------------------------

class WhatsAppTestSendRequest(BaseModel):
    mobile: str = Field(..., min_length=10, max_length=20)
    mode: str = Field(default="text", description="'text' or 'template'")
    text: Optional[str] = Field(default=None, max_length=1000)
    template_name: Optional[str] = Field(default=None, max_length=128)
    language_code: str = Field(default="en", max_length=16)


@router.get("/whatsapp/status", summary="Inspect Direct Meta WhatsApp Cloud API health and delivery metrics")
async def get_whatsapp_cloud_status(
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return Meta WhatsApp Cloud API configuration status and message delivery counts."""
    import os
    from app.core.config import settings
    from app.models.whatsapp import WhatsAppMessage
    from app.services.notifications.whatsapp_gateway import WhatsAppGateway

    gw = WhatsAppGateway()
    phone_id = gw.phone_number_id
    masked_phone_id = (
        f"{phone_id[:4]}****{phone_id[-4:]}" if len(phone_id) > 8 else ("configured" if phone_id else "")
    )
    app_secret_set = bool((os.environ.get("WHATSAPP_APP_SECRET") or settings.WHATSAPP_APP_SECRET or "").strip())
    waba_set = bool((os.environ.get("WHATSAPP_WABA_ID") or settings.WHATSAPP_WABA_ID or "").strip())
    guardrails = SafetyGuardrailsService(db)
    test_numbers = sorted(await guardrails._get_whatsapp_live_test_numbers())

    counts: Dict[str, int] = {
        "total": 0,
        "sent": 0,
        "delivered": 0,
        "read": 0,
        "failed": 0,
        "received": 0,
        "shadow": 0,
    }
    try:
        rows = (
            await db.execute(
                select(WhatsAppMessage.status, func.count(WhatsAppMessage.id))
                .group_by(WhatsAppMessage.status)
            )
        ).all()
        for st_name, cnt in rows:
            key = str(st_name or "").lower()
            counts["total"] += int(cnt)
            if key in counts:
                counts[key] = int(cnt)
    except Exception:
        pass

    return {
        "provider": "meta_whatsapp_cloud_api",
        "configured": gw.is_configured,
        "api_version": gw.api_version,
        "token_configured": bool(gw.access_token),
        "phone_number_id_configured": bool(phone_id),
        "phone_number_id_masked": masked_phone_id,
        "waba_id_configured": waba_set,
        "webhook_signature_configured": app_secret_set,
        "otp_template": gw.otp_template,
        "webhook_endpoint": "/v1/ai/webhooks/whatsapp",
        "live_test_numbers": test_numbers,
        "message_counts": counts,
    }


@router.post("/whatsapp/test-send", summary="Send a test text or template message via Direct Meta WhatsApp Cloud API")
async def send_whatsapp_test_message(
    body: WhatsAppTestSendRequest,
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Dispatch a test WhatsApp message and log it to tbl_whatsapp_messages."""
    from app.services.notifications.whatsapp_gateway import WhatsAppGateway
    from app.services.notifications.whatsapp_message_store import record_whatsapp_message

    gw = WhatsAppGateway()
    send_mode = (body.mode or "text").strip().lower()

    if send_mode == "template":
        tpl = (body.template_name or "hello_world").strip()
        result = await gw.send_template(
            mobile=body.mobile,
            template_name=tpl,
            language_code=body.language_code or "en_US",
        )
        preview = f"[Template: {tpl}]"
        msg_type = "template"
        tpl_name = tpl
    else:
        txt = (body.text or "Namaste! This is a test message from Propira Direct WhatsApp Cloud API.").strip()
        result = await gw.send_message_detailed(mobile=body.mobile, text=txt)
        preview = txt
        msg_type = "text"
        tpl_name = None

    await record_whatsapp_message(
        db,
        direction="OUTBOUND",
        mobile=body.mobile,
        message_type=msg_type,
        template_name=tpl_name,
        body_preview=preview,
        wamid=result.get("wamid"),
        status="sent" if result.get("ok") else "failed",
        error_message=result.get("error"),
        raw_metadata={"triggered_by": actor, "mock": bool(result.get("mock"))},
    )

    return {
        "success": bool(result.get("ok")),
        "mock": bool(result.get("mock")),
        "wamid": result.get("wamid"),
        "status_code": result.get("status_code"),
        "error": result.get("error"),
    }


@router.get("/whatsapp/messages", summary="List recent WhatsApp Cloud API inbound and outbound messages")
async def list_whatsapp_messages(
    direction: Optional[str] = Query(None, description="INBOUND or OUTBOUND"),
    msg_status: Optional[str] = Query(None, alias="status"),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return recent persisted WhatsApp messages with delivery status."""
    from app.models.whatsapp import WhatsAppMessage

    stmt = select(WhatsAppMessage).order_by(WhatsAppMessage.created_at.desc()).limit(limit)
    if direction:
        stmt = stmt.where(WhatsAppMessage.direction == direction.upper())
    if msg_status:
        stmt = stmt.where(WhatsAppMessage.status == msg_status.lower())

    try:
        rows = (await db.execute(stmt)).scalars().all()
    except Exception:
        rows = []

    guardrails = SafetyGuardrailsService(db)
    return {
        "total": len(rows),
        "messages": [
            {
                "id": r.id,
                "wamid": r.wamid,
                "direction": r.direction,
                "mobile": guardrails.mask_pii(r.mobile),
                "lead_id": r.lead_id,
                "message_type": r.message_type,
                "template_name": r.template_name,
                "body_preview": guardrails.mask_pii(r.body_preview or ""),
                "status": r.status,
                "error_code": r.error_code,
                "error_message": r.error_message,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


# ---------------------------------------------------------------------------
# DoubleTick-Style WhatsApp Team Inbox & Direct Admin Messaging APIs
# ---------------------------------------------------------------------------

class WhatsAppAdminSendRequest(BaseModel):
    mobile: str = Field(..., min_length=10, max_length=20)
    mode: str = Field(default="text", description="'text', 'template', or 'media'")
    text: Optional[str] = Field(default=None, max_length=4000)
    template_name: Optional[str] = Field(default=None, max_length=128)
    language_code: str = Field(default="en", max_length=16)
    template_params: Optional[List[str]] = Field(default=None)
    media_type: Optional[str] = Field(default="document", description="image | document | video")
    media_url: Optional[str] = Field(default=None, max_length=1000)
    caption: Optional[str] = Field(default=None, max_length=1000)
    filename: Optional[str] = Field(default=None, max_length=255)
    lead_id: Optional[str] = Field(default=None, max_length=32)


@router.get("/whatsapp/conversations", summary="List all WhatsApp chat conversations with delivery & pending stats")
async def list_whatsapp_conversations(
    filter_by: str = Query("all", alias="filter", description="all | needs_reply | pending | failed | within_24h | opted_out"),
    search: Optional[str] = Query(None, max_length=120),
    limit: int = Query(100, ge=1, le=300),
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return DoubleTick-style grouped WhatsApp conversations with lead enrichment and KPIs."""
    from datetime import timedelta
    from app.models.leads import Lead
    from app.models.whatsapp import WhatsAppMessage
    from app.services.notifications.whatsapp_gateway import normalize_whatsapp_phone

    _ = actor  # Ensures authenticated Admin / Super Admin access

    rows = (
        await db.execute(
            select(WhatsAppMessage)
            .order_by(WhatsAppMessage.created_at.desc())
            .limit(2000)
        )
    ).scalars().all()

    now_utc = datetime.now(timezone.utc)
    cutoff_24h = now_utc - timedelta(hours=24)

    summary = {
        "total_chats": 0,
        "needs_reply_chats": 0,
        "total_messages": len(rows),
        "sent": 0,
        "delivered": 0,
        "read": 0,
        "pending_queued": 0,
        "failed": 0,
        "received": 0,
        "shadow": 0,
    }

    conv_map: Dict[str, Dict[str, Any]] = {}
    for msg in rows:
        st = (msg.status or "").lower()
        if st in summary:
            summary[st] += 1
        if st == "queued":
            summary["pending_queued"] += 1

        norm = normalize_whatsapp_phone(msg.mobile) or msg.mobile
        msg_ts = msg.created_at
        if msg_ts and msg_ts.tzinfo is None:
            msg_ts = msg_ts.replace(tzinfo=timezone.utc)

        if norm not in conv_map:
            conv_map[norm] = {
                "mobile": norm,
                "lead_id": msg.lead_id,
                "contact_name": None,
                "lead_stage": None,
                "lead_city": None,
                "last_message": msg.body_preview or (f"[Template: {msg.template_name}]" if msg.template_name else f"[{msg.message_type}]"),
                "last_direction": msg.direction,
                "last_status": st,
                "last_message_type": msg.message_type,
                "last_message_at": msg_ts.isoformat() if msg_ts else None,
                "last_inbound_at": None,
                "total_messages": 0,
                "inbound_count": 0,
                "outbound_count": 0,
                "pending_count": 0,
                "failed_count": 0,
                "is_opted_in": True,
            }

        c = conv_map[norm]
        c["total_messages"] += 1
        if not c["lead_id"] and msg.lead_id:
            c["lead_id"] = msg.lead_id
        if msg.direction == "INBOUND":
            c["inbound_count"] += 1
            if c["last_inbound_at"] is None and msg_ts:
                c["last_inbound_at"] = msg_ts
        else:
            c["outbound_count"] += 1
        if st == "queued":
            c["pending_count"] += 1
        if st == "failed":
            c["failed_count"] += 1

    # Enrich with CRM Leads & CustomerConsent
    all_variants: set[str] = set()
    for norm in conv_map.keys():
        all_variants.update(_get_phone_variants(norm))

    if all_variants:
        leads = (
            await db.execute(select(Lead).where(Lead.mobile.in_(list(all_variants))))
        ).scalars().all()
        for ld in leads:
            norm = normalize_whatsapp_phone(ld.mobile)
            if norm in conv_map:
                conv_map[norm]["contact_name"] = conv_map[norm]["contact_name"] or getattr(ld, "full_name", None)
                conv_map[norm]["lead_id"] = conv_map[norm]["lead_id"] or ld.lead_id
                conv_map[norm]["lead_stage"] = getattr(ld, "stage", None)
                conv_map[norm]["lead_city"] = getattr(ld, "city", None)

        consents = (
            await db.execute(
                select(CustomerConsent)
                .where(
                    CustomerConsent.mobile.in_(list(all_variants)),
                    CustomerConsent.channel == "WHATSAPP",
                )
                .order_by(CustomerConsent.updated_at.desc(), CustomerConsent.id.desc())
            )
        ).scalars().all()
        seen_consent: set[str] = set()
        for cs in consents:
            norm = normalize_whatsapp_phone(cs.mobile)
            if norm in conv_map and norm not in seen_consent:
                seen_consent.add(norm)
                conv_map[norm]["is_opted_in"] = bool(cs.is_opted_in)

    conversations: List[Dict[str, Any]] = []
    q = (search or "").strip().lower()
    flt = (filter_by or "all").strip().lower()

    for c in conv_map.values():
        last_in = c.pop("last_inbound_at")
        within_24h = bool(last_in and last_in >= cutoff_24h)
        needs_reply = c["last_direction"] == "INBOUND"
        c["within_24h_window"] = within_24h
        c["needs_reply"] = needs_reply
        c["last_inbound_at"] = last_in.isoformat() if last_in else None

        summary["total_chats"] += 1
        if needs_reply:
            summary["needs_reply_chats"] += 1

        if flt == "needs_reply" and not needs_reply:
            continue
        if flt == "pending" and not (needs_reply or c["pending_count"] > 0 or c["failed_count"] > 0):
            continue
        if flt == "failed" and c["failed_count"] == 0:
            continue
        if flt == "within_24h" and not within_24h:
            continue
        if flt == "opted_out" and c["is_opted_in"]:
            continue

        if q:
            haystack = " ".join(
                str(x or "")
                for x in [c["mobile"], c["contact_name"], c["lead_id"], c["last_message"]]
            ).lower()
            if q not in haystack:
                continue

        conversations.append(c)

    return {
        "summary": summary,
        "total": len(conversations),
        "conversations": conversations[:limit],
    }


@router.get("/whatsapp/conversations/{mobile}/messages", summary="Get full chronological WhatsApp chat history for a contact")
async def get_whatsapp_conversation_thread(
    mobile: str,
    limit: int = Query(200, ge=1, le=500),
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return full unmasked chat thread, lead details, consent status, and 24h window state."""
    from datetime import timedelta
    from app.models.leads import Lead
    from app.models.whatsapp import WhatsAppMessage
    from app.services.notifications.whatsapp_gateway import normalize_whatsapp_phone

    _ = actor
    norm = normalize_whatsapp_phone(mobile) or mobile
    variants = _get_phone_variants(norm) or [norm]

    rows = (
        await db.execute(
            select(WhatsAppMessage)
            .where(WhatsAppMessage.mobile.in_(variants))
            .order_by(WhatsAppMessage.created_at.asc())
            .limit(limit)
        )
    ).scalars().all()

    lead = (
        await db.execute(select(Lead).where(Lead.mobile.in_(variants)).limit(1))
    ).scalar_one_or_none()

    consent = (
        await db.execute(
            select(CustomerConsent)
            .where(
                CustomerConsent.mobile.in_(variants),
                CustomerConsent.channel == "WHATSAPP",
            )
            .order_by(CustomerConsent.updated_at.desc(), CustomerConsent.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    now_utc = datetime.now(timezone.utc)
    cutoff_24h = now_utc - timedelta(hours=24)
    last_in_ts = None
    for r in reversed(rows):
        if r.direction == "INBOUND" and r.created_at:
            ts = r.created_at if r.created_at.tzinfo else r.created_at.replace(tzinfo=timezone.utc)
            last_in_ts = ts
            break

    return {
        "mobile": norm,
        "contact_name": getattr(lead, "full_name", None) if lead else None,
        "lead_id": lead.lead_id if lead else None,
        "lead_stage": getattr(lead, "stage", None) if lead else None,
        "lead_city": getattr(lead, "city", None) if lead else None,
        "is_opted_in": bool(consent.is_opted_in) if consent else True,
        "opt_out_reason": consent.opt_out_reason if consent else None,
        "within_24h_window": bool(last_in_ts and last_in_ts >= cutoff_24h),
        "last_inbound_at": last_in_ts.isoformat() if last_in_ts else None,
        "total": len(rows),
        "messages": [
            {
                "id": r.id,
                "wamid": r.wamid,
                "direction": r.direction,
                "mobile": r.mobile,
                "lead_id": r.lead_id,
                "message_type": r.message_type,
                "template_name": r.template_name,
                "body_preview": r.body_preview or "",
                "status": r.status,
                "error_code": r.error_code,
                "error_message": r.error_message,
                "sent_by": (r.raw_metadata or {}).get("sent_by") or (r.raw_metadata or {}).get("triggered_by") or ("AI_AGENT" if r.direction == "OUTBOUND" else "CUSTOMER"),
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in rows
        ],
    }


@router.post("/whatsapp/send", summary="Admin/Super Admin direct WhatsApp message dispatch (Text, Template, or Media)")
async def admin_send_whatsapp_message(
    body: WhatsAppAdminSendRequest,
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Send a WhatsApp message directly from the Admin / Super Admin Inbox."""
    from app.models.leads import Lead, LeadActivity
    from app.services.notifications.whatsapp_gateway import WhatsAppGateway, normalize_whatsapp_phone
    from app.services.notifications.whatsapp_message_store import record_whatsapp_message

    gw = WhatsAppGateway()
    norm = normalize_whatsapp_phone(body.mobile) or body.mobile
    send_mode = (body.mode or "text").strip().lower()

    if send_mode == "template":
        tpl = (body.template_name or "").strip()
        if not tpl:
            raise HTTPException(status_code=422, detail="template_name is required for template mode")
        components = None
        if body.template_params:
            components = [
                {
                    "type": "body",
                    "parameters": [{"type": "text", "text": str(p)} for p in body.template_params],
                }
            ]
        result = await gw.send_template(
            mobile=norm,
            template_name=tpl,
            language_code=body.language_code or "en",
            components=components,
        )
        msg_type = "template"
        tpl_name = tpl
        preview = f"[Template: {tpl}]" + (f" ({', '.join(body.template_params)})" if body.template_params else "")
    elif send_mode == "media":
        if not (body.media_url or "").strip():
            raise HTTPException(status_code=422, detail="media_url is required for media mode")
        mtype = (body.media_type or "document").strip().lower()
        result = await gw.send_media(
            mobile=norm,
            media_type=mtype,
            media_url=body.media_url.strip(),
            caption=body.caption,
            filename=body.filename,
        )
        msg_type = mtype
        tpl_name = None
        preview = body.caption or body.filename or f"[{mtype}: {body.media_url.strip()}]"
    else:
        txt = (body.text or "").strip()
        if not txt:
            raise HTTPException(status_code=422, detail="text is required for text mode")
        result = await gw.send_message_detailed(mobile=norm, text=txt)
        msg_type = "text"
        tpl_name = None
        preview = txt

    # Resolve linked CRM lead if not explicitly passed
    lead_id = body.lead_id
    if not lead_id:
        variants = _get_phone_variants(norm)
        if variants:
            lead_row = (
                await db.execute(select(Lead.lead_id).where(Lead.mobile.in_(variants)).limit(1))
            ).scalar_one_or_none()
            if lead_row:
                lead_id = str(lead_row)

    saved = await record_whatsapp_message(
        db,
        direction="OUTBOUND",
        mobile=norm,
        message_type=msg_type,
        template_name=tpl_name,
        body_preview=preview,
        wamid=result.get("wamid"),
        status="sent" if result.get("ok") else "failed",
        lead_id=lead_id,
        error_message=result.get("error"),
        raw_metadata={
            "sent_by": actor,
            "source": "ADMIN_INBOX",
            "mock": bool(result.get("mock")),
            "media_url": body.media_url,
            "template_params": body.template_params,
            "language_code": body.language_code,
        },
    )

    # Also log CRM LeadActivity when linked to a Lead
    if lead_id and result.get("ok"):
        try:
            db.add(
                LeadActivity(
                    lead_id=lead_id,
                    action_type="WHATSAPP_ADMIN_SENT",
                    outcome="SENT",
                    note=f"WhatsApp ({msg_type}) sent by {actor}: {preview[:200]}",
                    performed_by=actor,
                    created_at=datetime.now(timezone.utc),
                )
            )
            await db.commit()
        except Exception:
            await db.rollback()

    return {
        "success": bool(result.get("ok")),
        "mock": bool(result.get("mock")),
        "id": saved.id if saved else None,
        "wamid": result.get("wamid"),
        "status": "sent" if result.get("ok") else "failed",
        "error": result.get("error"),
    }


@router.post("/whatsapp/messages/{message_id}/retry", summary="Retry a failed or queued outbound WhatsApp message")
async def retry_whatsapp_message(
    message_id: str,
    actor: str = Depends(get_actor_from_token),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Re-dispatch a failed/queued outbound WhatsApp message."""
    from app.models.whatsapp import WhatsAppMessage
    from app.services.notifications.whatsapp_gateway import WhatsAppGateway

    msg = (
        await db.execute(select(WhatsAppMessage).where(WhatsAppMessage.id == message_id))
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="WhatsApp message not found")
    if msg.direction != "OUTBOUND":
        raise HTTPException(status_code=400, detail="Only outbound messages can be retried")

    gw = WhatsAppGateway()
    meta = msg.raw_metadata or {}
    if msg.message_type == "template" and msg.template_name:
        params = meta.get("template_params")
        components = (
            [{"type": "body", "parameters": [{"type": "text", "text": str(p)} for p in params]}]
            if params
            else None
        )
        result = await gw.send_template(
            mobile=msg.mobile,
            template_name=msg.template_name,
            language_code=meta.get("language_code") or "en",
            components=components,
        )
    elif msg.message_type in {"image", "document", "video"} and meta.get("media_url"):
        result = await gw.send_media(
            mobile=msg.mobile,
            media_type=msg.message_type,
            media_url=meta["media_url"],
            caption=msg.body_preview,
        )
    else:
        result = await gw.send_message_detailed(mobile=msg.mobile, text=msg.body_preview or "")

    msg.status = "sent" if result.get("ok") else "failed"
    if result.get("wamid"):
        msg.wamid = result["wamid"]
    msg.error_message = result.get("error")
    msg.raw_metadata = {**meta, "retried_by": actor, "retried_at": datetime.now(timezone.utc).isoformat()}
    msg.updated_at = datetime.now(timezone.utc)
    await db.commit()

    return {
        "success": bool(result.get("ok")),
        "id": msg.id,
        "wamid": msg.wamid,
        "status": msg.status,
        "error": result.get("error"),
    }
