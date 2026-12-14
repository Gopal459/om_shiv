import json
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rbac import require_permission
from app.models.settings import SystemSetting
from app.api.v1.endpoints.callbacks import get_current_employee
from app.services.property_master_service import (
    get_property_schema,
    add_master_option,
    get_pincode_details,
)

router = APIRouter()

DEFAULT_MASTERS: Dict[str, Any] = {
    "cities": ["Alwar", "Bhiwadi", "Neemrana", "Tapukara", "Tijara", "Behror", "Khairthal"],
    "localities": {
        "Alwar": [
            "Scheme No. 1", "Scheme No. 2", "Scheme No. 3", "Scheme No. 4",
            "Scheme No. 8", "Scheme No. 10", "MIA", "RIICO", "Tijara Road",
            "Moti Doongri", "Shanti Kunj", "Kala Kuan", "Naya Bass", "Malviya Nagar",
        ],
        "Bhiwadi": ["Alwar Bypass", "UIT Sector 2", "UIT Sector 3", "RIICO Industrial Area", "Tapukara"],
        "Neemrana": ["RIICO Japanese Zone", "NH-48 Corridor", "Shahjahanpur"],
    },
    "categories": [
        {"code": "RESIDENTIAL_PLOT", "label": "Residential Plot"},
        {"code": "FLAT_APARTMENT", "label": "Flat / Apartment"},
        {"code": "VILLA_KOTHI", "label": "Villa / Kothi"},
        {"code": "COMMERCIAL", "label": "Commercial Shop / Office"},
        {"code": "INDUSTRIAL", "label": "Industrial Plot / Shed"},
        {"code": "AGRICULTURAL_LAND", "label": "Agricultural Land"},
        {"code": "PG_HOSTEL", "label": "PG / Hostel"},
    ],
}


class MastersUpdatePayload(BaseModel):
    cities: List[str]
    localities: Dict[str, List[str]]
    categories: List[Dict[str, str]]


@router.get("/public/masters", status_code=status.HTTP_200_OK)
async def get_public_masters(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    """Unified City, Locality, and Category masters shared by website filters and CRM forms."""
    setting = (
        await db.execute(select(SystemSetting).where(SystemSetting.key == "crm_website_masters"))
    ).scalar_one_or_none()
    if setting and setting.value:
        try:
            data = json.loads(setting.value)
            if isinstance(data, dict):
                return {
                    "cities": data.get("cities", DEFAULT_MASTERS["cities"]),
                    "localities": data.get("localities", DEFAULT_MASTERS["localities"]),
                    "categories": data.get("categories", DEFAULT_MASTERS["categories"]),
                }
        except Exception:
            pass
    return DEFAULT_MASTERS


@router.put("/admin/masters", status_code=status.HTTP_200_OK)
async def update_admin_masters(
    payload: MastersUpdatePayload,
    db: AsyncSession = Depends(get_db),
    _actor=Depends(require_permission("settings", "edit_settings")),
) -> Dict[str, Any]:
    """Update City, Locality, and Category masters used by both website and CRM."""
    data = {
        "cities": [c.strip() for c in payload.cities if c.strip()],
        "localities": {k.strip(): [v.strip() for v in vals if v.strip()] for k, vals in payload.localities.items() if k.strip()},
        "categories": payload.categories,
    }
    setting = (
        await db.execute(select(SystemSetting).where(SystemSetting.key == "crm_website_masters"))
    ).scalar_one_or_none()
    if setting:
        setting.value = json.dumps(data)
    else:
        db.add(SystemSetting(key="crm_website_masters", value=json.dumps(data), description="Unified City, Locality & Category Masters"))
    await db.commit()
    return data


class MasterOptionCreate(BaseModel):
    group_code: str = Field(..., description="Target group code, e.g. FACING, AREA_UNITS")
    code: str = Field(..., description="Unique alphanumeric code inside group")
    label: str = Field(..., description="Human readable label")
    display_order: int = Field(0, description="Display sorting order")
    applicable_categories: List[int] = Field(default_factory=list, description="Category scoping list (empty = all)")


@router.get("/public/property-schema", status_code=status.HTTP_200_OK)
async def public_property_schema(
    db: AsyncSession = Depends(get_db),
) -> Dict[str, List[Dict[str, Any]]]:
    """Retrieves all dynamic property attributes and options for frontend forms."""
    return await get_property_schema(db)


@router.post(
    "/admin/property-master/options",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(get_current_employee)],
)
async def create_property_master_option(
    payload: MasterOptionCreate,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Admin endpoint to dynamically add new property options without hardcoded changes."""
    option = await add_master_option(
        db=db,
        group_code=payload.group_code,
        code=payload.code,
        label=payload.label,
        display_order=payload.display_order,
        applicable_categories=payload.applicable_categories,
    )
    return {
        "id": option.id,
        "group_id": option.group_id,
        "code": option.code,
        "label": option.label,
        "display_order": option.display_order,
        "applicable_categories": option.applicable_categories,
    }


@router.get("/public/pincodes/{pincode}", status_code=status.HTTP_200_OK)
async def lookup_pincode(
    pincode: str,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Validates and retrieves postal pincode details."""
    pin_record = await get_pincode_details(db, pincode)
    if not pin_record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Pincode {pincode} is not found or currently unserviceable.",
        )
    return {
        "pincode": pin_record.pincode,
        "city": pin_record.city,
        "district": pin_record.district,
        "state": pin_record.state,
        "is_serviceable": pin_record.is_serviceable,
    }
