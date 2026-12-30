from __future__ import annotations
from datetime import datetime
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, Query, Request, Response, status, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import AliasChoices, BaseModel, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decode_access_token
from app.services.callback_service import (
    callback_service,
    validate_mobile_input,
    validate_non_blank_input,
)
from app.services.intake_service import intake_service
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.api.v1.endpoints.callbacks import get_current_employee

router = APIRouter()
security = HTTPBearer(auto_error=False)


# --- Pydantic Schemas ---

def _validate_indian_mobile(v: Any) -> str:
    raw = str(v or "").strip()
    if any(ch.isalpha() for ch in raw):
        raise ValueError("Mobile number must contain digits only (no letters)")
    digits = "".join(ch for ch in raw if ch.isdigit())
    if digits.startswith("0") and len(digits) == 11:
        digits = digits[1:]
    if digits.startswith("91") and len(digits) == 12:
        digits = digits[2:]
    if len(digits) != 10 or digits[0] not in "6789":
        raise ValueError("Please enter a valid 10-digit Indian mobile number starting with 6-9")
    return digits


class LeadIntakeRequest(BaseModel):
    source: str = Field(default="PROPERTY_INQUIRY", description="Lead source channel")
    full_name: str = Field(..., description="Customer full name")
    mobile: str = Field(..., description="10 or 12-digit mobile number")
    email: Optional[str] = Field(None, description="Customer email address")
    lead_type: str = Field(default="BUYER", description="BUYER, SELLER, TENANT, OWNER")
    related_listing_id: Optional[str] = Field(None, description="Related property listing ID (OP-YYYY-NNNNN)")
    related_project_id: Optional[int] = Field(None, description="Related builder project ID")
    budget_min: Optional[float] = Field(None, description="Minimum budget in INR")
    budget_max: Optional[float] = Field(None, description="Maximum budget in INR")
    preferred_city: Optional[str] = Field("Alwar", description="Preferred city")
    preferred_locality: Optional[str] = Field(None, description="Preferred locality / sector")
    idempotency_key: Optional[str] = Field(None, description="Unique idempotency token")
    referral_code: Optional[str] = Field(None, description="Creator tracking code or CP code")
    partner_id: Optional[int] = Field(None, description="Explicit ChannelPartner ID")
    accompanied_by: Optional[str] = Field(None, description="Omshiv employee ID for L1 accompanied visit")
    terms_accepted: bool = Field(default=False, description="User accepted Terms of Use and Privacy Policy")
    marketing_consent: bool = Field(default=False, description="Optional opt-in for property updates and offers")
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_term: Optional[str] = None
    utm_content: Optional[str] = None

    @field_validator("mobile", mode="before")
    @classmethod
    def validate_indian_mobile(cls, v: Any) -> str:
        return _validate_indian_mobile(v)


class LeadIntakeResponse(BaseModel):
    lead_id: Optional[str] = Field(None, description="Assigned sequence ID (OB-YYYY-NNNNNN)")
    is_duplicate: bool = Field(False, description="True if deduplicated against recent lead")
    is_test: bool = Field(False, description="True if suppressed as test lead")
    status: str = Field(..., description="created, duplicate, idempotent, suppressed")
    full_name: Optional[str] = None
    mobile: Optional[str] = None
    stage: Optional[str] = None
    is_untouched: Optional[bool] = None


class WebsiteInquiryCreateRequest(BaseModel):
    inquiry_type: str = Field(
        ...,
        description="CALLBACK, PROBLEM_REPORT, SERVICE_LOAN, SERVICE_LEGAL, SERVICE_INTERIOR, CONTACT_US",
    )
    full_name: str = Field(..., description="Full name of requester")
    mobile: str = Field(..., description="Mobile number")
    email: Optional[str] = Field(None, description="Email address")
    details: Optional[Dict[str, Any]] = Field(None, description="Custom form payload/specifications")
    terms_accepted: bool = Field(default=False, description="User accepted Terms of Use and Privacy Policy")
    marketing_consent: bool = Field(default=False, description="Optional opt-in for property updates and offers")
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_term: Optional[str] = None
    utm_content: Optional[str] = None

    @field_validator("mobile", mode="before")
    @classmethod
    def validate_indian_mobile(cls, v: Any) -> str:
        return _validate_indian_mobile(v)


class CallbackIntakeRequest(BaseModel):
    name: str = Field(..., max_length=255, description="Customer name")
    mobile_number: str = Field(
        ...,
        max_length=32,
        validation_alias=AliasChoices("mobile_number", "phone"),
        description="Customer mobile number",
    )
    phone_code: str = Field(default="+91", max_length=16, description="Country calling code")
    message: Optional[str] = Field(default=None, description="Optional callback note")
    property_id: Optional[int] = Field(default=None, description="Optional numeric property ID")
    property_code: Optional[str] = Field(default=None, max_length=32, description="Optional property code OP-YYYY-NNNNN")
    terms_accepted: bool = Field(default=False, description="User accepted Terms of Use and Privacy Policy")
    marketing_consent: bool = Field(default=False, description="Optional opt-in for property updates and offers")
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_term: Optional[str] = None
    utm_content: Optional[str] = None

    @field_validator("name")
    @classmethod
    def validate_name_non_blank(cls, v: str) -> str:
        return validate_non_blank_input(v, "Name")

    @field_validator("mobile_number")
    @classmethod
    def validate_mobile_digits(cls, v: str) -> str:
        return validate_mobile_input(v)


class CallbackIntakeResponse(BaseModel):
    callback_id: int
    lead_unique_id: Optional[str] = None
    name: str
    mobile_number: str
    phone_code: str
    message: Optional[str] = None
    property_id: Optional[int] = None
    property_code: Optional[str] = None
    assigned_user_id: Optional[str] = None
    lead_status: int
    calls_status: int
    lead_open: int
    created_date: datetime

    model_config = {"from_attributes": True}


class WebsiteInquiryResponse(BaseModel):
    id: int
    inquiry_type: str
    full_name: str
    mobile: str
    email: Optional[str] = None
    details: Optional[Dict[str, Any]] = None
    related_property_code: Optional[str] = None
    linked_property: Optional[Dict[str, Any]] = None
    is_converted: bool
    converted_lead_id: Optional[str] = None
    converted_by_emp_id: Optional[str] = None
    converted_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ConvertInquiryRequest(BaseModel):
    assigned_to: Optional[str] = Field(None, description="Employee ID to assign the converted lead")
    lead_type: str = Field(default="BUYER", description="BUYER, SELLER, TENANT, OWNER")
    budget_min: Optional[float] = Field(None, description="Optional minimum budget")
    budget_max: Optional[float] = Field(None, description="Optional maximum budget")


class LeadDetailResponse(BaseModel):
    id: int
    lead_id: str
    full_name: str
    mobile: str
    email: Optional[str] = None
    lead_type: str
    source: str
    assigned_to: Optional[str] = None
    stage: str
    temperature: Optional[str] = None
    budget_min: Optional[float] = None
    budget_max: Optional[float] = None
    preferred_city: Optional[str] = None
    preferred_locality: Optional[str] = None
    is_untouched: bool
    is_duplicate: bool
    is_test: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


def get_actor_employee_id(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Optional[str]:
    """Extract authenticated employee_id from Bearer token if present."""
    if credentials and credentials.credentials:
        try:
            payload = decode_access_token(credentials.credentials)
            sub = payload.get("sub")
            if sub:
                return str(sub)
        except Exception:
            pass
    return None


# --- Endpoints ---

@router.post(
    "/intake/lead",
    response_model=LeadIntakeResponse,
    summary="Inbound Lead Intake API (Unified 6-way ingestion)",
)
async def intake_lead(
    payload: LeadIntakeRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
    actor_id: Optional[str] = Depends(get_actor_employee_id),
):
    """Ingest inbound leads with phone normalization, test suppression, and 24h deduplication."""
    utm_parts = [
        f"{k}={v.strip()}"
        for k, v in (
            ("utm_source", payload.utm_source),
            ("utm_medium", payload.utm_medium),
            ("utm_campaign", payload.utm_campaign),
            ("utm_term", payload.utm_term),
            ("utm_content", payload.utm_content),
        )
        if v and v.strip()
    ]
    utm_detail = "; ".join(utm_parts) if utm_parts else None
    src_upper = (payload.source or "").strip().upper()
    is_admin_or_manual = bool(actor_id) or src_upper in (
        "ADMIN",
        "CRM_ADMIN",
        "MANUAL",
        "BULK_IMPORT",
        "WALK_IN",
        "OFFLINE",
    ) or src_upper.startswith("SOURCE_")
    has_consent = bool(payload.marketing_consent or payload.terms_accepted)
    result = await intake_service.create_or_dedup_lead(
        db=db,
        source=payload.source,
        full_name=payload.full_name,
        mobile=payload.mobile,
        email=payload.email,
        lead_type=payload.lead_type,
        related_listing_id=payload.related_listing_id,
        related_project_id=payload.related_project_id,
        budget_min=payload.budget_min,
        budget_max=payload.budget_max,
        preferred_city=payload.preferred_city,
        preferred_locality=payload.preferred_locality,
        idempotency_key=payload.idempotency_key,
        referral_code=payload.referral_code,
        partner_id=payload.partner_id,
        accompanied_by=payload.accompanied_by,
        consent_flag=has_consent,
        source_detail=utm_detail,
        source_channel="ADMIN" if is_admin_or_manual else None,
    )
    if has_consent and payload.mobile and not is_admin_or_manual:
        guardrails = SafetyGuardrailsService(db)
        for ch in ("WHATSAPP", "CALL", "VOICE"):
            await guardrails.register_consent(
                mobile=payload.mobile,
                channel=ch,
                is_opted_in=True,
                source="WEBSITE_LEAD_INTAKE",
            )

    if result.get("lead_id") and payload.mobile and not result.get("is_test") and not is_admin_or_manual:
        from app.services.sarvam_voice.conversion_service import schedule_outbound_ai_call
        from app.services.sarvam_voice.crm_tools import resolve_spoken_property_details

        prop_details = await resolve_spoken_property_details(
            db,
            property_code=payload.related_listing_id,
            property_interest=payload.preferred_locality,
        )
        schedule_outbound_ai_call(
            mobile=payload.mobile,
            full_name=payload.full_name,
            lead_id=result.get("lead_id"),
            caller_reason="WEBSITE_LEAD_INTAKE",
            property_interest=prop_details.get("summary") or payload.preferred_locality,
        )

    if result.get("status") == "created":
        response.status_code = status.HTTP_201_CREATED
    else:
        response.status_code = status.HTTP_200_OK

    return result


@router.post(
    "/intake/callback",
    response_model=CallbackIntakeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Public Request A Callback Form Intake",
)
async def submit_callback_request(
    payload: CallbackIntakeRequest,
    db: AsyncSession = Depends(get_db),
):
    """Submit a public Request A Callback form with automatic TELECALLER round-robin."""
    utm_parts = [
        f"{k}={v.strip()}"
        for k, v in (
            ("utm_source", payload.utm_source),
            ("utm_medium", payload.utm_medium),
            ("utm_campaign", payload.utm_campaign),
            ("utm_term", payload.utm_term),
            ("utm_content", payload.utm_content),
        )
        if v and v.strip()
    ]
    msg_val = payload.message
    if utm_parts:
        utm_tag = f"[{'; '.join(utm_parts)}]"
        msg_val = f"{msg_val} {utm_tag}".strip() if msg_val else utm_tag

    callback = await callback_service.create_callback(
        db,
        name=payload.name,
        mobile_number=payload.mobile_number,
        phone_code=payload.phone_code,
        message=msg_val,
        property_id=payload.property_id,
        property_code=payload.property_code,
    )
    if (payload.marketing_consent or payload.terms_accepted) and payload.mobile_number:
        guardrails = SafetyGuardrailsService(db)
        for ch in ("WHATSAPP", "CALL", "VOICE"):
            await guardrails.register_consent(
                mobile=payload.mobile_number,
                channel=ch,
                is_opted_in=True,
                source="WEBSITE_CALLBACK",
            )
    if payload.mobile_number:
        from app.services.sarvam_voice.conversion_service import schedule_outbound_ai_call
        from app.services.sarvam_voice.crm_tools import resolve_spoken_property_details

        cb_id = callback.get("callback_id") if isinstance(callback, dict) else getattr(callback, "callback_id", None)
        prop_details = await resolve_spoken_property_details(
            db,
            property_id=payload.property_id,
            property_code=payload.property_code,
            property_interest=payload.message,
        )
        schedule_outbound_ai_call(
            mobile=payload.mobile_number,
            full_name=payload.name,
            callback_id=cb_id,
            caller_reason="WEBSITE_CALLBACK_REQUEST",
            property_interest=prop_details.get("summary") or None,
        )
    return callback


@router.post(
    "/intake/inquiry",
    response_model=WebsiteInquiryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Public Website Inquiry Form Intake",
)
async def submit_website_inquiry(
    payload: WebsiteInquiryCreateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Submit a public inquiry (Callback, Problem Report, Services, Help Center)."""
    utm_dict = {
        k: v.strip()
        for k, v in (
            ("utm_source", payload.utm_source),
            ("utm_medium", payload.utm_medium),
            ("utm_campaign", payload.utm_campaign),
            ("utm_term", payload.utm_term),
            ("utm_content", payload.utm_content),
        )
        if v and v.strip()
    }
    merged_details = {**(payload.details or {}), **utm_dict} if utm_dict else payload.details
    inquiry = await intake_service.create_website_inquiry(
        db=db,
        inquiry_type=payload.inquiry_type,
        full_name=payload.full_name,
        mobile=payload.mobile,
        email=payload.email,
        details=merged_details,
        consent_flag=bool(payload.marketing_consent or payload.terms_accepted),
    )
    if (payload.marketing_consent or payload.terms_accepted) and payload.mobile:
        guardrails = SafetyGuardrailsService(db)
        for ch in ("WHATSAPP", "CALL", "VOICE"):
            await guardrails.register_consent(
                mobile=payload.mobile,
                channel=ch,
                is_opted_in=True,
                source=f"WEBSITE_{payload.inquiry_type}",
            )
    if payload.mobile and (payload.inquiry_type or "").upper() != "PROBLEM_REPORT":
        from app.services.sarvam_voice.conversion_service import schedule_outbound_ai_call
        from app.services.sarvam_voice.crm_tools import resolve_spoken_property_details

        inq_id = inquiry.get("id") if isinstance(inquiry, dict) else getattr(inquiry, "id", None)
        det = payload.details if isinstance(payload.details, dict) else {}
        prop_details = await resolve_spoken_property_details(
            db,
            property_id=det.get("property_id") if isinstance(det.get("property_id"), int) else None,
            property_code=det.get("property_code") or det.get("related_property_code"),
            property_interest=det.get("property_title") or det.get("locality"),
            inquiry_id=inq_id,
        )
        schedule_outbound_ai_call(
            mobile=payload.mobile,
            full_name=payload.full_name,
            inquiry_id=inq_id,
            caller_reason=f"WEBSITE_INQUIRY_{(payload.inquiry_type or 'CONTACT').upper()}",
            property_interest=prop_details.get("summary") or None,
        )
    return inquiry


def _require_website_forms_perm(actor: Any, allowed_keys: tuple[str, ...]) -> None:
    role = getattr(actor, "role", None)
    role_code = (getattr(role, "code", None) or "").upper()
    if role_code in ("SUPER_ADMIN", "ADMIN"):
        return
    perms = getattr(role, "permissions", None) or {}
    wf_perms = perms.get("website_forms") or []
    if not isinstance(wf_perms, list) or not any(k in wf_perms for k in allowed_keys):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient role permissions for Website Inquiries.",
        )


@router.get(
    "/crm/inquiries",
    response_model=List[WebsiteInquiryResponse],
    status_code=status.HTTP_200_OK,
    summary="List Website Inquiries for CRM staff review",
)
async def list_crm_inquiries(
    is_converted: Optional[bool] = Query(False, description="Filter by conversion status"),
    inquiry_type: Optional[str] = Query(None, description="Filter by inquiry_type e.g. FRANCHISEE_REQUEST"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_emp: Any = Depends(get_current_employee),
):
    """Retrieve website inquiries, defaulting to unconverted requests for staff triage."""
    _require_website_forms_perm(current_emp, ("view", "menu_inquiries", "manage"))
    inquiries = await intake_service.list_unconverted_inquiries(
        db=db,
        is_converted=is_converted,
        inquiry_type=inquiry_type,
        limit=limit,
        offset=offset,
    )
    from app.services.property_service import resolve_linked_property_maps

    prop_ids: set[int] = set()
    prop_codes: set[str] = set()
    for inq in inquiries:
        d = inq.details if isinstance(inq.details, dict) else {}
        code = getattr(inq, "related_property_code", None) or d.get("property_code") or d.get("related_property_code") or d.get("propertyid_no")
        if isinstance(code, str) and code.strip():
            prop_codes.add(code.strip())
        raw_pid = d.get("property_id")
        if raw_pid is not None:
            try:
                prop_ids.add(int(raw_pid))
            except (TypeError, ValueError):
                pass
    by_id, by_code = await resolve_linked_property_maps(db, property_ids=prop_ids, property_codes=prop_codes)

    enriched = []
    for inq in inquiries:
        d = inq.details if isinstance(inq.details, dict) else {}
        code = getattr(inq, "related_property_code", None) or d.get("property_code") or d.get("related_property_code") or d.get("propertyid_no")
        code_clean = code.strip() if isinstance(code, str) and code.strip() else None
        lp = by_code.get(code_clean) if code_clean else None
        if not lp and d.get("property_id") is not None:
            try:
                lp = by_id.get(int(d["property_id"]))
            except (TypeError, ValueError):
                lp = None
        enriched.append(
            {
                "id": inq.id,
                "inquiry_type": inq.inquiry_type,
                "full_name": inq.full_name,
                "mobile": inq.mobile,
                "email": inq.email,
                "details": inq.details,
                "related_property_code": code_clean or (lp["propertyid_no"] if lp else None),
                "linked_property": lp,
                "is_converted": inq.is_converted,
                "converted_lead_id": inq.converted_lead_id,
                "converted_by_emp_id": inq.converted_by_emp_id,
                "converted_at": inq.converted_at,
                "created_at": inq.created_at,
            }
        )
    return enriched


@router.post(
    "/crm/inquiries/{id}/convert-to-lead",
    response_model=LeadDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="1-Click Conversion: Convert Website Inquiry into an active Lead",
)
async def convert_inquiry_to_lead(
    id: int,
    payload: ConvertInquiryRequest,
    db: AsyncSession = Depends(get_db),
    actor_id: Optional[str] = Depends(get_actor_employee_id),
    current_emp: Any = Depends(get_current_employee),
):
    """1-Click convert a website inquiry into an official pipeline lead."""
    _require_website_forms_perm(current_emp, ("convert_inquiry", "convert", "manage"))
    lead = await intake_service.convert_inquiry_to_lead(
        db=db,
        inquiry_id=id,
        assigned_to=payload.assigned_to,
        lead_type=payload.lead_type,
        budget_min=payload.budget_min,
        budget_max=payload.budget_max,
        converted_by_emp_id=actor_id,
    )
    return lead
