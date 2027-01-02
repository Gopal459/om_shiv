"""API endpoints for Real Estate Projects Module:
- Admin Project CRUD, Status Toggle, Builder Dropdown, File Uploads
- Public Project List/Detail, Wishlist, and saveProjectLead (tbl_projectcontactlead + tbl_leads_project)
- Project Enquiries & Project Leads CRM (tabs, reschedule, status, transfer, reopen, history, import, export)
"""

import csv
import io
import logging
import os
import re
import uuid
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_access_token
from app.db.session import get_db
from app.api.v1.endpoints.callbacks import get_current_employee
from app.services.governance_service import require_admin_and_log_export
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.models.identity import Employee
from app.models.projects import (
    TblLeadActivityProject,
    TblLeadProject,
    TblProject,
    TblProjectContactLead,
    TblProjectWishlist,
)
from app.services.media_service import optimize_and_store_property_image
from app.services.notifications.staff_notification_service import notify_staff

logger = logging.getLogger(__name__)
router = APIRouter(tags=["projects"])
public_router = APIRouter(tags=["projects-public"])
_optional_security = HTTPBearer(auto_error=False)


def _get_optional_actor_emp_id(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_optional_security),
) -> Optional[str]:
    if credentials and credentials.credentials:
        try:
            payload = decode_access_token(credentials.credentials)
            if payload.get("sub"):
                return str(payload["sub"])
        except Exception:
            pass
    return None


def _clean_actor_emp_id(actor_or_id: Any) -> Optional[str]:
    if isinstance(actor_or_id, Employee):
        return actor_or_id.employee_id
    if isinstance(actor_or_id, str) and actor_or_id.strip():
        return actor_or_id.strip()
    return None

MOBILE_10_RE = re.compile(r"^[0-9]{10}$")

NEARBY_FACILITIES_MASTER = [
    "Bus Station",
    "Petrol Pump",
    "Bank",
    "Park",
    "School",
    "Shopping Mall",
    "Hospital",
    "ATM",
    "Fitness",
    "Grocery",
    "Pharmacy",
    "Movie Theater",
    "Restaurant",
]


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower().strip()).strip("-")
    return slug or f"project-{uuid.uuid4().hex[:6]}"


def _serialize_project(p: TblProject) -> Dict[str, Any]:
    return {
        "project_id": p.project_id,
        "segment": p.segment,
        "segment_label": "Trending Project" if p.segment == 2 else "Top Project",
        "project_name": p.project_name,
        "project_slug": p.project_slug,
        "rera_number": p.rera_number,
        "launching_date": p.launching_date,
        "possession_date": p.possession_date,
        "possession_status": p.possession_status,
        "about_project": p.about_project,
        "builder_id": p.builder_id,
        "builder_name": p.builder_name,
        "builder_mobile": p.builder_mobile,
        "builder_est_year": p.builder_est_year,
        "builder_total_projects": p.builder_total_projects,
        "about_builder": p.about_builder,
        "city": p.city,
        "location": p.location,
        "sublocality": p.sublocality,
        "location_lat": p.location_lat,
        "location_long": p.location_long,
        "category": p.category,
        "property_type": p.property_type,
        "sub_category": p.sub_category,
        "price_from": float(p.price_from or 0),
        "price_to": float(p.price_to or 0),
        "total_area": p.total_area,
        "total_units": p.total_units,
        "min_size": p.min_size,
        "max_size": p.max_size,
        "no_of_bhk": p.no_of_bhk,
        "flors_data": p.flors_data or [],
        "specifications": p.specifications or {},
        "nearby_facilities": p.nearby_facilities or [],
        "reference_images": p.reference_images or [],
        "document_image": p.document_image,
        "brochre_image": p.brochre_image,
        "is_active": p.is_active,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


class FloorPlanItem(BaseModel):
    name: str
    size: Optional[str] = ""
    unit: Optional[str] = "Sq.Ft"
    price: Optional[str] = ""
    image: Optional[str] = ""


class ProjectUpsertRequest(BaseModel):
    segment: int = Field(1, ge=1, le=2)
    project_name: str = Field(..., min_length=2, max_length=255)
    rera_number: Optional[str] = None
    launching_date: Optional[str] = None
    possession_date: Optional[str] = None
    possession_status: Optional[str] = None
    about_project: Optional[str] = None

    builder_id: Optional[int] = None
    builder_name: str = Field(..., min_length=2, max_length=255)
    builder_mobile: str = Field(..., description="Exact 10-digit mobile")
    builder_est_year: Optional[str] = None
    builder_total_projects: int = 0
    about_builder: Optional[str] = None

    city: str = "Alwar"
    location: str = Field(..., min_length=2, max_length=255)
    sublocality: Optional[str] = None
    location_lat: Optional[str] = None
    location_long: Optional[str] = None
    category: str = "Residential"
    property_type: str = "Apartment / Flat"
    sub_category: Optional[str] = None

    price_from: float = 0.0
    price_to: float = 0.0
    total_area: Optional[str] = None
    total_units: int = 0
    min_size: Optional[str] = None
    max_size: Optional[str] = None
    no_of_bhk: int = Field(1, ge=1)
    flors_data: List[FloorPlanItem] = Field(default_factory=list)

    specifications: Dict[str, Any] = Field(default_factory=dict)
    nearby_facilities: List[str] = Field(default_factory=list)
    reference_images: List[str] = Field(default_factory=list)
    document_image: Optional[str] = None
    brochre_image: Optional[str] = None
    is_active: int = 1


class ProjectStatusPatch(BaseModel):
    is_active: int = Field(..., ge=0, le=1)


class ProjectLeadSubmitRequest(BaseModel):
    project_id: int
    contact_name: str = Field(..., min_length=2, max_length=255)
    phone_code: str = "+91"
    contact_mobile: str
    contact_email: Optional[str] = None
    terms_accepted: bool = False
    marketing_consent: bool = False

    @field_validator("contact_mobile")
    @classmethod
    def _validate_mobile(cls, v: str) -> str:
        digits = re.sub(r"\D", "", v.strip())
        if len(digits) > 10 and digits.startswith("91"):
            digits = digits[-10:]
        if not MOBILE_10_RE.match(digits):
            raise ValueError("Please enter a valid 10-digit mobile number.")
        return digits


class ProjectWishlistRequest(BaseModel):
    project_id: int
    user_key: str = Field(..., min_length=2, max_length=120)


class ProjectLeadCreateRequest(BaseModel):
    project_id: int
    contact_name: str = Field(..., min_length=2, max_length=255)
    phone_code: str = "+91"
    contact_mobile: str
    contact_email: Optional[str] = None
    assigned_user_id: Optional[int] = None
    assigned_builder_id: Optional[int] = None
    source: str = "MANUAL_CRM"
    notes: Optional[str] = None


class ProjectLeadUpdateRequest(BaseModel):
    contact_name: Optional[str] = None
    contact_email: Optional[str] = None
    notes: Optional[str] = None


class ProjectLeadRescheduleRequest(BaseModel):
    followup_at: datetime
    note: Optional[str] = None


class ProjectLeadStatusRequest(BaseModel):
    lead_status: int  # 1=In-Progress, 2=Disqualified, 4=Qualified, 5=Opportunity Converted
    disqualified_reason: Optional[str] = None
    deal_at: Optional[datetime] = None
    registry_at: Optional[datetime] = None
    note: Optional[str] = None


class ProjectLeadTransferRequest(BaseModel):
    assigned_user_id: Optional[int] = None
    assigned_builder_id: Optional[int] = None
    note: Optional[str] = None


class ProjectLeadImportItem(BaseModel):
    project_id: int
    contact_name: str
    contact_mobile: str
    contact_email: Optional[str] = None
    source: str = "BULK_IMPORT"


def _validate_project_payload(payload: ProjectUpsertRequest) -> None:
    if not MOBILE_10_RE.match(payload.builder_mobile.strip()):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Builder mobile must be an exact 10-digit number.",
        )
    clean_refs = [u.strip() for u in payload.reference_images if u and u.strip()]
    if len(clean_refs) < 3:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please choose minimum 3 reference files !!",
        )
    valid_plans = [p for p in payload.flors_data if p.name and p.name.strip()]
    if len(valid_plans) != payload.no_of_bhk:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Floor plan count ({len(valid_plans)}) must match No. of BHK ({payload.no_of_bhk}).",
        )


def _assert_lead_unlocked(lead: TblLeadProject) -> None:
    if lead.lead_open == 0 or lead.lead_status == 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Lead is closed or converted to opportunity; actions are locked. Reopen lead first.",
        )


# ---------------------------------------------------------------------------
# ADMIN PROJECT CRUD & UPLOAD
# ---------------------------------------------------------------------------

@router.get("/projects/builders", status_code=status.HTTP_200_OK)
async def list_project_builders(db: AsyncSession = Depends(get_db)) -> List[Dict[str, Any]]:
    """Lists active staff/builders for the Builder dropdown (prioritizing dept=7 or all active)."""
    stmt = select(Employee).where(Employee.is_active == True).order_by(Employee.name.asc())  # noqa: E712
    rows = list((await db.execute(stmt)).scalars().all())
    return [
        {
            "id": e.id,
            "employee_id": e.employee_id,
            "name": e.name,
            "mobile": e.mobile,
            "department_id": e.department_id,
            "role_id": e.role_id,
        }
        for e in rows
    ]


@router.post("/projects/upload-file", status_code=status.HTTP_200_OK)
async def upload_project_file(
    file: UploadFile = File(...),
    kind: str = Query("image", description="image | brochure | document"),
) -> Dict[str, Any]:
    """Uploads project reference images (optimized WebP/R2) or PDF brochure/document."""
    if kind == "image":
        return await optimize_and_store_property_image(file)

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty file.")
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 10MB limit.")

    ext = os.path.splitext(file.filename or "")[1].lower() or ".pdf"
    if ext not in {".pdf", ".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(status_code=400, detail="Unsupported file format. Use PDF, JPG, PNG, or WEBP.")

    os.makedirs("uploads/projects", exist_ok=True)
    fname = f"proj_{uuid.uuid4().hex[:12]}{ext}"
    fpath = os.path.join("uploads", "projects", fname)
    with open(fpath, "wb") as f:
        f.write(content)

    return {"url": f"/uploads/projects/{fname}", "filename": fname, "size_bytes": len(content)}


@router.get("/projects", status_code=status.HTTP_200_OK)
async def list_projects_admin(
    segment: Optional[int] = Query(None),
    is_active: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    stmt = select(TblProject)
    if segment is not None:
        stmt = stmt.where(TblProject.segment == segment)
    if is_active is not None:
        stmt = stmt.where(TblProject.is_active == is_active)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                TblProject.project_name.ilike(q),
                TblProject.location.ilike(q),
                TblProject.city.ilike(q),
                TblProject.rera_number.ilike(q),
                TblProject.builder_name.ilike(q),
            )
        )
    stmt = stmt.order_by(desc(TblProject.project_id))
    rows = list((await db.execute(stmt)).scalars().all())
    return {"total": len(rows), "items": [_serialize_project(p) for p in rows]}


@router.get("/projects/{project_id}", status_code=status.HTTP_200_OK)
async def get_project_admin(project_id: int, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    proj = (await db.execute(select(TblProject).where(TblProject.project_id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found.")
    return _serialize_project(proj)


@router.post("/projects", status_code=status.HTTP_201_CREATED)
async def create_project(payload: ProjectUpsertRequest, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    _validate_project_payload(payload)

    clean_name = payload.project_name.strip()
    dup = (
        await db.execute(select(TblProject).where(func.lower(TblProject.project_name) == clean_name.lower()))
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=409, detail="Project name must be unique !!")

    base_slug = _slugify(clean_name)
    slug = base_slug
    if (await db.execute(select(TblProject).where(TblProject.project_slug == slug))).scalar_one_or_none():
        slug = f"{base_slug}-{uuid.uuid4().hex[:4]}"

    proj = TblProject(
        segment=payload.segment,
        project_name=clean_name,
        project_slug=slug,
        rera_number=payload.rera_number,
        launching_date=payload.launching_date,
        possession_date=payload.possession_date,
        possession_status=payload.possession_status,
        about_project=payload.about_project,
        builder_id=payload.builder_id,
        builder_name=payload.builder_name.strip(),
        builder_mobile=payload.builder_mobile.strip(),
        builder_est_year=payload.builder_est_year,
        builder_total_projects=payload.builder_total_projects,
        about_builder=payload.about_builder,
        city=payload.city.strip() or "Alwar",
        location=payload.location.strip(),
        sublocality=payload.sublocality,
        location_lat=payload.location_lat,
        location_long=payload.location_long,
        category=payload.category,
        property_type=payload.property_type,
        sub_category=payload.sub_category,
        price_from=payload.price_from,
        price_to=payload.price_to,
        total_area=payload.total_area,
        total_units=payload.total_units,
        min_size=payload.min_size,
        max_size=payload.max_size,
        no_of_bhk=payload.no_of_bhk,
        flors_data=[p.model_dump() for p in payload.flors_data],
        specifications=payload.specifications,
        nearby_facilities=payload.nearby_facilities,
        reference_images=[u.strip() for u in payload.reference_images if u and u.strip()],
        document_image=payload.document_image,
        brochre_image=payload.brochre_image,
        is_active=payload.is_active,
    )
    db.add(proj)
    await db.commit()
    await db.refresh(proj)
    return _serialize_project(proj)


@router.put("/projects/{project_id}", status_code=status.HTTP_200_OK)
async def update_project(
    project_id: int, payload: ProjectUpsertRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    _validate_project_payload(payload)
    proj = (await db.execute(select(TblProject).where(TblProject.project_id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found.")

    clean_name = payload.project_name.strip()
    dup = (
        await db.execute(
            select(TblProject).where(
                func.lower(TblProject.project_name) == clean_name.lower(),
                TblProject.project_id != project_id,
            )
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=409, detail="Project name must be unique !!")

    proj.segment = payload.segment
    proj.project_name = clean_name
    proj.rera_number = payload.rera_number
    proj.launching_date = payload.launching_date
    proj.possession_date = payload.possession_date
    proj.possession_status = payload.possession_status
    proj.about_project = payload.about_project
    proj.builder_id = payload.builder_id
    proj.builder_name = payload.builder_name.strip()
    proj.builder_mobile = payload.builder_mobile.strip()
    proj.builder_est_year = payload.builder_est_year
    proj.builder_total_projects = payload.builder_total_projects
    proj.about_builder = payload.about_builder
    proj.city = payload.city.strip() or "Alwar"
    proj.location = payload.location.strip()
    proj.sublocality = payload.sublocality
    proj.location_lat = payload.location_lat
    proj.location_long = payload.location_long
    proj.category = payload.category
    proj.property_type = payload.property_type
    proj.sub_category = payload.sub_category
    proj.price_from = payload.price_from
    proj.price_to = payload.price_to
    proj.total_area = payload.total_area
    proj.total_units = payload.total_units
    proj.min_size = payload.min_size
    proj.max_size = payload.max_size
    proj.no_of_bhk = payload.no_of_bhk
    proj.flors_data = [p.model_dump() for p in payload.flors_data]
    proj.specifications = payload.specifications
    proj.nearby_facilities = payload.nearby_facilities
    proj.reference_images = [u.strip() for u in payload.reference_images if u and u.strip()]
    proj.document_image = payload.document_image
    proj.brochre_image = payload.brochre_image
    proj.is_active = payload.is_active
    proj.updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(proj)
    return _serialize_project(proj)


@router.patch("/projects/{project_id}/status", status_code=status.HTTP_200_OK)
async def change_project_status(
    project_id: int, payload: ProjectStatusPatch, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    proj = (await db.execute(select(TblProject).where(TblProject.project_id == project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found.")
    proj.is_active = payload.is_active
    proj.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return {"project_id": proj.project_id, "is_active": proj.is_active}


# ---------------------------------------------------------------------------
# PUBLIC WEBSITE / MOBILE APP APIS
# ---------------------------------------------------------------------------

@public_router.get("/public/projects", status_code=status.HTTP_200_OK)
async def public_project_list(
    segment: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(24, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    stmt = select(TblProject).where(TblProject.is_active == 1)
    if segment is not None:
        stmt = stmt.where(TblProject.segment == segment)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                TblProject.project_name.ilike(q),
                TblProject.location.ilike(q),
                TblProject.sublocality.ilike(q),
                TblProject.city.ilike(q),
            )
        )
    stmt = stmt.order_by(desc(TblProject.segment), desc(TblProject.project_id)).limit(limit)
    rows = list((await db.execute(stmt)).scalars().all())
    return {"total": len(rows), "items": [_serialize_project(p) for p in rows]}


@public_router.get("/public/projects/{id_or_slug}", status_code=status.HTTP_200_OK)
async def public_project_detail(id_or_slug: str, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    clauses = [TblProject.project_slug == id_or_slug]
    if id_or_slug.isdigit():
        clauses.append(TblProject.project_id == int(id_or_slug))
    stmt = select(TblProject).where(TblProject.is_active == 1, or_(*clauses)).limit(1)
    proj = (await db.execute(stmt)).scalars().first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found.")
    return _serialize_project(proj)


@public_router.post("/public/projects/wishlist", status_code=status.HTTP_200_OK)
async def toggle_project_wishlist(
    payload: ProjectWishlistRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    existing = (
        await db.execute(
            select(TblProjectWishlist).where(
                TblProjectWishlist.project_id == payload.project_id,
                TblProjectWishlist.user_key == payload.user_key.strip(),
            )
        )
    ).scalar_one_or_none()
    if existing:
        await db.delete(existing)
        await db.commit()
        return {"wishlisted": False, "project_id": payload.project_id}

    item = TblProjectWishlist(project_id=payload.project_id, user_key=payload.user_key.strip())
    db.add(item)
    await db.commit()
    return {"wishlisted": True, "project_id": payload.project_id}


@public_router.get("/public/projects/wishlist", status_code=status.HTTP_200_OK)
async def my_wishlist_projects(
    user_key: str = Query(..., min_length=2), db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    w_rows = list(
        (
            await db.execute(
                select(TblProjectWishlist.project_id).where(TblProjectWishlist.user_key == user_key.strip())
            )
        )
        .scalars()
        .all()
    )
    if not w_rows:
        return {"items": []}
    projects = list(
        (
            await db.execute(
                select(TblProject).where(TblProject.project_id.in_(w_rows), TblProject.is_active == 1)
            )
        )
        .scalars()
        .all()
    )
    return {"items": [_serialize_project(p) for p in projects]}


@public_router.post("/public/projects/lead", status_code=status.HTTP_201_CREATED)
async def save_project_lead(
    payload: ProjectLeadSubmitRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    """saveProjectLead: duplicate check on (project_id, mobile), writes tbl_projectcontactlead + tbl_leads_project (PP00{id}), auto-assigns builder, logs activity & SMS."""
    proj = (
        await db.execute(select(TblProject).where(TblProject.project_id == payload.project_id))
    ).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found.")

    dup = (
        await db.execute(
            select(TblProjectContactLead).where(
                TblProjectContactLead.project_id == payload.project_id,
                TblProjectContactLead.contact_mobile == payload.contact_mobile,
            )
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already submitted an enquiry for this project with this mobile number.",
        )

    contact = TblProjectContactLead(
        project_id=payload.project_id,
        contact_name=payload.contact_name.strip(),
        phone_code=payload.phone_code.strip() or "+91",
        contact_mobile=payload.contact_mobile,
        contact_email=payload.contact_email.strip() if payload.contact_email else None,
    )
    db.add(contact)
    await db.flush()

    temp_code = f"PP00{uuid.uuid4().hex[:6]}"
    lead = TblLeadProject(
        lead_code=temp_code,
        project_id=payload.project_id,
        assigned_builder_id=proj.builder_id,
        assigned_user_id=proj.builder_id,
        contact_name=payload.contact_name.strip(),
        phone_code=payload.phone_code.strip() or "+91",
        contact_mobile=payload.contact_mobile,
        contact_email=payload.contact_email.strip() if payload.contact_email else None,
        source="WEBSITE_ENQUIRY",
        lead_status=0,
        lead_open=1,
    )
    db.add(lead)
    await db.flush()

    lead.lead_code = f"PP00{lead.id}"
    activity = TblLeadActivityProject(
        project_lead_id=lead.id,
        action_type="LEAD_CREATED",
        note=f"Enquiry submitted for {proj.project_name}. Auto-assigned to builder {proj.builder_name} (ID: {proj.builder_id}). SMS dispatched to customer & builder.",
        actor_name="System",
    )
    db.add(activity)
    await db.commit()

    if payload.marketing_consent and payload.contact_mobile:
        await SafetyGuardrailsService(db).register_consent(
            mobile=payload.contact_mobile,
            channel="WHATSAPP",
            is_opted_in=True,
            source="WEBSITE_PROJECT_ENQUIRY",
        )

    logger.info(
        "Project Lead %s created for project %s. SMS notification queued for customer %s and builder %s.",
        lead.lead_code,
        proj.project_name,
        payload.contact_mobile,
        proj.builder_mobile,
    )

    try:
        target_pks = [
            pk
            for pk in dict.fromkeys((lead.assigned_user_id, lead.assigned_builder_id))
            if isinstance(pk, int) and pk > 0
        ]
        notif_kwargs: Dict[str, Any] = {
            "category": "PROJECT",
            "event_type": "PROJECT_ENQUIRY_RECEIVED",
            "title": f"New Project Enquiry ({lead.lead_code})",
            "body": f"{lead.contact_name} ({lead.contact_mobile}) enquired about {proj.project_name}.",
            "target_screen": "ProjectLeads",
            "target_id": lead.lead_code,
            "payload": {
                "projectLeadId": lead.id,
                "leadCode": lead.lead_code,
                "projectId": proj.project_id,
            },
            "channel_id": "propira_assignments",
            "allow_self": True,
        }
        sent_rows = []
        if target_pks:
            sent_rows = await notify_staff(db, employee_pks=target_pks, **notif_kwargs)
        if not sent_rows:
            await notify_staff(db, role_codes=["SUPER_ADMIN", "ADMIN", "MD"], **notif_kwargs)
        if db.in_transaction():
            await db.commit()
    except Exception as exc:
        logger.warning("Project enquiry notification failed (%s): %s", lead.lead_code, exc)

    return {
        "enquiry_id": contact.id,
        "lead_id": lead.id,
        "lead_code": lead.lead_code,
        "assigned_builder_id": proj.builder_id,
        "message": f"Thank you! Your enquiry ({lead.lead_code}) for {proj.project_name} has been sent to {proj.builder_name}.",
    }


# ---------------------------------------------------------------------------
# PROJECT ENQUIRIES & PROJECT LEADS CRM
# ---------------------------------------------------------------------------

@router.get("/projects/enquiries/list", status_code=status.HTTP_200_OK)
async def list_project_enquiries(
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    project_id: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    stmt = select(TblProjectContactLead, TblProject.project_name).join(
        TblProject, TblProject.project_id == TblProjectContactLead.project_id
    )
    if project_id is not None:
        stmt = stmt.where(TblProjectContactLead.project_id == project_id)
    if date_from:
        try:
            d_from = datetime.fromisoformat(date_from).replace(tzinfo=timezone.utc)
            stmt = stmt.where(TblProjectContactLead.created_at >= d_from)
        except ValueError:
            pass
    if date_to:
        try:
            d_to = datetime.fromisoformat(date_to).replace(hour=23, minute=59, second=59, tzinfo=timezone.utc)
            stmt = stmt.where(TblProjectContactLead.created_at <= d_to)
        except ValueError:
            pass
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                TblProjectContactLead.contact_name.ilike(q),
                TblProjectContactLead.contact_mobile.ilike(q),
                TblProject.project_name.ilike(q),
            )
        )
    stmt = stmt.order_by(desc(TblProjectContactLead.id))
    rows = (await db.execute(stmt)).all()
    items = [
        {
            "id": enq.id,
            "project_id": enq.project_id,
            "project_name": pname,
            "contact_name": enq.contact_name,
            "phone_code": enq.phone_code,
            "contact_mobile": enq.contact_mobile,
            "contact_email": enq.contact_email,
            "created_at": enq.created_at.isoformat() if enq.created_at else None,
        }
        for enq, pname in rows
    ]
    return {"total": len(items), "items": items}


@router.get("/projects/leads/list", status_code=status.HTTP_200_OK)
async def list_project_leads(
    tab: str = Query("all", description="new|today|in_progress|disqualified|qualified|missing|all"),
    search: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    stmt = select(TblLeadProject, TblProject.project_name).join(
        TblProject, TblProject.project_id == TblLeadProject.project_id
    )
    now_utc = datetime.now(timezone.utc)
    today_start = datetime(now_utc.year, now_utc.month, now_utc.day, tzinfo=timezone.utc)
    today_end = today_start.replace(hour=23, minute=59, second=59)

    if tab == "new":
        stmt = stmt.where(TblLeadProject.lead_status == 0, TblLeadProject.lead_open == 1)
    elif tab == "today":
        stmt = stmt.where(
            TblLeadProject.followup_at >= today_start,
            TblLeadProject.followup_at <= today_end,
            TblLeadProject.lead_open == 1,
        )
    elif tab == "in_progress":
        stmt = stmt.where(TblLeadProject.lead_status == 1, TblLeadProject.lead_open == 1)
    elif tab == "disqualified":
        stmt = stmt.where(TblLeadProject.lead_status == 2)
    elif tab == "qualified":
        stmt = stmt.where(TblLeadProject.lead_status.in_([4, 5]))
    elif tab == "missing":
        stmt = stmt.where(
            TblLeadProject.followup_at < now_utc,
            TblLeadProject.lead_open == 1,
            TblLeadProject.lead_status.in_([0, 1]),
        )

    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                TblLeadProject.lead_code.ilike(q),
                TblLeadProject.contact_name.ilike(q),
                TblLeadProject.contact_mobile.ilike(q),
                TblProject.project_name.ilike(q),
            )
        )

    stmt = stmt.order_by(desc(TblLeadProject.id))
    rows = (await db.execute(stmt)).all()
    items = [
        {
            "id": l.id,
            "lead_code": l.lead_code,
            "project_id": l.project_id,
            "project_name": pname,
            "assigned_builder_id": l.assigned_builder_id,
            "assigned_user_id": l.assigned_user_id,
            "contact_name": l.contact_name,
            "phone_code": l.phone_code,
            "contact_mobile": l.contact_mobile,
            "contact_email": l.contact_email,
            "source": l.source,
            "lead_status": l.lead_status,
            "lead_open": l.lead_open,
            "disqualified_reason": l.disqualified_reason,
            "followup_at": l.followup_at.isoformat() if l.followup_at else None,
            "deal_at": l.deal_at.isoformat() if l.deal_at else None,
            "registry_at": l.registry_at.isoformat() if l.registry_at else None,
            "notes": l.notes,
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }
        for l, pname in rows
    ]
    return {"total": len(items), "items": items}


@router.post("/projects/leads", status_code=status.HTTP_201_CREATED)
async def create_project_lead_manual(
    payload: ProjectLeadCreateRequest,
    db: AsyncSession = Depends(get_db),
    actor_emp_id: Optional[str] = Depends(_get_optional_actor_emp_id),
) -> Dict[str, Any]:
    proj = (await db.execute(select(TblProject).where(TblProject.project_id == payload.project_id))).scalar_one_or_none()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found.")

    digits = re.sub(r"\D", "", payload.contact_mobile.strip())[-10:]
    if not MOBILE_10_RE.match(digits):
        raise HTTPException(status_code=422, detail="Contact mobile must be 10 digits.")

    lead = TblLeadProject(
        lead_code=f"PP00{uuid.uuid4().hex[:6]}",
        project_id=payload.project_id,
        assigned_builder_id=payload.assigned_builder_id or proj.builder_id,
        assigned_user_id=payload.assigned_user_id or proj.builder_id,
        contact_name=payload.contact_name.strip(),
        phone_code=payload.phone_code,
        contact_mobile=digits,
        contact_email=payload.contact_email,
        source=payload.source,
        notes=payload.notes,
    )
    db.add(lead)
    await db.flush()
    lead.lead_code = f"PP00{lead.id}"
    db.add(
        TblLeadActivityProject(
            project_lead_id=lead.id,
            action_type="MANUAL_CREATE",
            note=f"Lead {lead.lead_code} created manually for {proj.project_name}.",
            actor_name="Admin",
        )
    )
    await db.commit()

    resolved_actor_id = _clean_actor_emp_id(actor_emp_id)
    explicit_targets = [
        pk
        for pk in (payload.assigned_user_id, payload.assigned_builder_id)
        if isinstance(pk, int) and pk > 0
    ]
    raw_targets = explicit_targets or [lead.assigned_user_id or lead.assigned_builder_id]
    target_pks = [
        pk for pk in dict.fromkeys(raw_targets) if isinstance(pk, int) and pk > 0
    ]
    if target_pks:
        try:
            await notify_staff(
                db,
                category="PROJECT",
                event_type="PROJECT_ENQUIRY_RECEIVED",
                title=f"Project Lead Assigned ({lead.lead_code})",
                body=f"{lead.contact_name} ({proj.project_name}) has been assigned to you.",
                target_screen="ProjectLeads",
                target_id=lead.lead_code,
                payload={
                    "projectLeadId": lead.id,
                    "leadCode": lead.lead_code,
                    "projectId": proj.project_id,
                },
                channel_id="propira_assignments",
                employee_pks=target_pks,
                exclude_employee_id=resolved_actor_id,
                allow_self=resolved_actor_id is None,
            )
            if db.in_transaction():
                await db.commit()
        except Exception as exc:
            logger.warning("Manual project lead notification failed (%s): %s", lead.lead_code, exc)

    return {"id": lead.id, "lead_code": lead.lead_code}


@router.put("/projects/leads/{lead_id}", status_code=status.HTTP_200_OK)
async def update_project_lead(
    lead_id: int, payload: ProjectLeadUpdateRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    lead = (await db.execute(select(TblLeadProject).where(TblLeadProject.id == lead_id))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found.")
    _assert_lead_unlocked(lead)
    if payload.contact_name is not None:
        lead.contact_name = payload.contact_name.strip()
    if payload.contact_email is not None:
        lead.contact_email = payload.contact_email.strip()
    if payload.notes is not None:
        lead.notes = payload.notes
    lead.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return {"id": lead.id, "lead_code": lead.lead_code}


@router.post("/projects/leads/{lead_id}/reschedule", status_code=status.HTTP_200_OK)
async def reschedule_project_lead(
    lead_id: int, payload: ProjectLeadRescheduleRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    lead = (await db.execute(select(TblLeadProject).where(TblLeadProject.id == lead_id))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found.")
    _assert_lead_unlocked(lead)
    lead.followup_at = payload.followup_at
    if lead.lead_status == 0:
        lead.lead_status = 1
    lead.updated_at = datetime.now(timezone.utc)
    db.add(
        TblLeadActivityProject(
            project_lead_id=lead.id,
            action_type="RESCHEDULE_FOLLOWUP",
            note=f"Follow-up scheduled for {payload.followup_at.isoformat()}. {payload.note or ''}".strip(),
            actor_name="Admin",
        )
    )
    await db.commit()
    return {"id": lead.id, "followup_at": lead.followup_at.isoformat()}


@router.post("/projects/leads/{lead_id}/status", status_code=status.HTTP_200_OK)
async def change_project_lead_status(
    lead_id: int, payload: ProjectLeadStatusRequest, db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    lead = (await db.execute(select(TblLeadProject).where(TblLeadProject.id == lead_id))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found.")
    _assert_lead_unlocked(lead)

    now_utc = datetime.now(timezone.utc)
    if payload.lead_status == 2:
        if not payload.disqualified_reason or not payload.disqualified_reason.strip():
            raise HTTPException(status_code=422, detail="Disqualification reason is mandatory.")
        lead.disqualified_reason = payload.disqualified_reason.strip()
        lead.lead_open = 0
    elif payload.lead_status == 4:
        if not payload.deal_at or not payload.registry_at:
            raise HTTPException(status_code=422, detail="Deal Date/Time and Registry Date/Time are mandatory for Qualified.")
        reg_dt = payload.registry_at if payload.registry_at.tzinfo else payload.registry_at.replace(tzinfo=timezone.utc)
        if reg_dt <= now_utc:
            raise HTTPException(status_code=422, detail="Registry Date/Time must be strictly in the future.")
        lead.deal_at = payload.deal_at
        lead.registry_at = reg_dt
    elif payload.lead_status == 5:
        lead.lead_open = 0

    lead.lead_status = payload.lead_status
    lead.updated_at = now_utc
    db.add(
        TblLeadActivityProject(
            project_lead_id=lead.id,
            action_type="STATUS_CHANGE",
            note=f"Status changed to {payload.lead_status}. {payload.note or payload.disqualified_reason or ''}".strip(),
            actor_name="Admin",
        )
    )
    await db.commit()
    return {"id": lead.id, "lead_status": lead.lead_status, "lead_open": lead.lead_open}


@router.post("/projects/leads/{lead_id}/transfer", status_code=status.HTTP_200_OK)
async def transfer_project_lead(
    lead_id: int,
    payload: ProjectLeadTransferRequest,
    db: AsyncSession = Depends(get_db),
    actor_emp_id: Optional[str] = Depends(_get_optional_actor_emp_id),
) -> Dict[str, Any]:
    lead = (await db.execute(select(TblLeadProject).where(TblLeadProject.id == lead_id))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found.")
    _assert_lead_unlocked(lead)

    prev_user_id = lead.assigned_user_id
    prev_builder_id = lead.assigned_builder_id

    if payload.assigned_user_id is not None:
        lead.assigned_user_id = payload.assigned_user_id
    if payload.assigned_builder_id is not None:
        lead.assigned_builder_id = payload.assigned_builder_id
    lead.updated_at = datetime.now(timezone.utc)
    db.add(
        TblLeadActivityProject(
            project_lead_id=lead.id,
            action_type="CALL_TRANSFER",
            note=f"Transferred to user #{lead.assigned_user_id} / builder #{lead.assigned_builder_id}. {payload.note or ''}".strip(),
            actor_name="Admin",
        )
    )
    await db.commit()

    new_pks: List[int] = []
    if (
        payload.assigned_user_id is not None
        and payload.assigned_user_id > 0
        and payload.assigned_user_id != prev_user_id
    ):
        new_pks.append(payload.assigned_user_id)
    if (
        payload.assigned_builder_id is not None
        and payload.assigned_builder_id > 0
        and payload.assigned_builder_id != prev_builder_id
        and payload.assigned_builder_id not in new_pks
    ):
        new_pks.append(payload.assigned_builder_id)

    if new_pks:
        resolved_actor_id = _clean_actor_emp_id(actor_emp_id)
        try:
            await notify_staff(
                db,
                category="PROJECT",
                event_type="PROJECT_ENQUIRY_RECEIVED",
                title=f"Project Lead Transferred ({lead.lead_code})",
                body=f"Project lead {lead.contact_name} ({lead.lead_code}) has been transferred to you.",
                target_screen="ProjectLeads",
                target_id=lead.lead_code,
                payload={
                    "projectLeadId": lead.id,
                    "leadCode": lead.lead_code,
                    "projectId": lead.project_id,
                },
                channel_id="propira_assignments",
                employee_pks=new_pks,
                exclude_employee_id=resolved_actor_id,
                allow_self=resolved_actor_id is None,
            )
            if db.in_transaction():
                await db.commit()
        except Exception as exc:
            logger.warning("Project lead transfer notification failed (%s): %s", lead.lead_code, exc)

    return {"id": lead.id, "assigned_user_id": lead.assigned_user_id}


@router.post("/projects/leads/{lead_id}/reopen", status_code=status.HTTP_200_OK)
async def reopen_project_lead(lead_id: int, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    lead = (await db.execute(select(TblLeadProject).where(TblLeadProject.id == lead_id))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found.")
    lead.lead_open = 1
    if lead.lead_status in (2, 5):
        lead.lead_status = 1
    lead.updated_at = datetime.now(timezone.utc)
    db.add(
        TblLeadActivityProject(
            project_lead_id=lead.id,
            action_type="LEAD_REOPEN",
            note="Lead reopened by Admin.",
            actor_name="Admin",
        )
    )
    await db.commit()
    return {"id": lead.id, "lead_open": lead.lead_open, "lead_status": lead.lead_status}


@router.get("/projects/leads/{lead_id}/history", status_code=status.HTTP_200_OK)
async def get_project_lead_history(lead_id: int, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    rows = list(
        (
            await db.execute(
                select(TblLeadActivityProject)
                .where(TblLeadActivityProject.project_lead_id == lead_id)
                .order_by(desc(TblLeadActivityProject.id))
            )
        )
        .scalars()
        .all()
    )
    return {
        "items": [
            {
                "id": a.id,
                "action_type": a.action_type,
                "note": a.note,
                "actor_name": a.actor_name,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ]
    }


@router.post("/projects/leads/import", status_code=status.HTTP_201_CREATED)
async def import_project_leads(
    items: List[ProjectLeadImportItem], db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    created_codes: List[str] = []
    for item in items:
        digits = re.sub(r"\D", "", item.contact_mobile.strip())[-10:]
        if not MOBILE_10_RE.match(digits):
            continue
        lead = TblLeadProject(
            lead_code=f"PP00{uuid.uuid4().hex[:6]}",
            project_id=item.project_id,
            contact_name=item.contact_name.strip(),
            contact_mobile=digits,
            contact_email=item.contact_email,
            source=item.source,
        )
        db.add(lead)
        await db.flush()
        lead.lead_code = f"PP00{lead.id}"
        created_codes.append(lead.lead_code)
    await db.commit()
    return {"imported": len(created_codes), "lead_codes": created_codes}


@router.get("/projects/leads/export", status_code=status.HTTP_200_OK)
async def export_project_leads_csv(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> StreamingResponse:
    await require_admin_and_log_export(db, actor, module="PROJECT_LEADS", filter_summary="csv")
    rows = (
        await db.execute(
            select(TblLeadProject, TblProject.project_name)
            .join(TblProject, TblProject.project_id == TblLeadProject.project_id)
            .order_by(desc(TblLeadProject.id))
        )
    ).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Lead Code", "Project", "Name", "Mobile", "Email", "Status", "Open", "Created"])
    for l, pname in rows:
        writer.writerow([
            l.lead_code,
            pname,
            l.contact_name,
            l.contact_mobile,
            l.contact_email or "",
            l.lead_status,
            l.lead_open,
            l.created_at.isoformat() if l.created_at else "",
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="project_leads.csv"'},
    )
