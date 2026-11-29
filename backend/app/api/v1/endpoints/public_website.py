from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.properties import TblProperty

router = APIRouter()

AREA_UNIT_LABELS: Dict[int, str] = {
    0: "Sq.Ft.",
    1: "Sq.Ft.",
    2: "Sq.Yd.",
    3: "Gaj",
    4: "Sq.Meter",
    5: "Acre",
    6: "Bigha",
}

SUBCAT_LABELS: Dict[int, str] = {
    1: "Apartment",
    2: "Villa / House",
    3: "Residential Plot",
    4: "Builder Floor",
    5: "Commercial Office",
    6: "Retail Shop",
    7: "Commercial Plot",
    8: "Agricultural Land",
    9: "Farmhouse Land",
    10: "Industrial Warehouse / Shed",
    11: "Industrial Plot",
}


def _live_filters(now_utc: datetime):
    return [
        TblProperty.is_active == 1,
        TblProperty.verified_status == 1,
        TblProperty.sold_status == 0,
        TblProperty.recyclebin_status == 0,
        TblProperty.deleted_at.is_(None),
        or_(TblProperty.expiarydate.is_(None), TblProperty.expiarydate >= now_utc),
    ]


def _serialize_public_property(prop: TblProperty, include_description: bool = False) -> Dict[str, Any]:
    """Serialize a verified property for public website consumption without exposing PII."""
    subcat_name = SUBCAT_LABELS.get(prop.looking_subcat_type, "Property")
    bhk_prefix = f"{prop.noof_bhk} BHK " if prop.noof_bhk and prop.noof_bhk > 0 else ""
    title = prop.project_name or f"{bhk_prefix}{subcat_name}".strip()
    slug = prop.slug or f"{prop.propertyid_no.lower()}-{prop.property_id}"

    data: Dict[str, Any] = {
        "property_id": prop.property_id,
        "propertyid_no": prop.propertyid_no,
        "slug": slug,
        "title": title,
        "property_type": prop.property_type,
        "looking_type": prop.looking_type,
        "looking_subcat_type": prop.looking_subcat_type,
        "project_name": prop.project_name,
        "location": prop.location,
        "sublocality_address": prop.sublocality_address,
        "nearby_area": prop.nearby_area,
        "noof_bhk": prop.noof_bhk,
        "baathroom": prop.baathroom,
        "balcony": prop.balcony,
        "area": prop.area,
        "area_unit_label": AREA_UNIT_LABELS.get(prop.area_unit, "Sq.Ft."),
        "expected_price": float(prop.expected_price or 0),
        "price_negociable": prop.price_negociable,
        "possession_status": prop.possession_status,
        "is_exclusive": prop.is_exclusive,
        "images": prop.images,
        "amenities": prop.amenities,
        "created_date": prop.created_date.isoformat() if prop.created_date else None,
    }
    if include_description:
        data["description"] = prop.description
        data["facing"] = prop.facing
        data["property_ownership"] = prop.property_ownership
        data["width_facing_road"] = prop.width_facing_road
        data["feature_furnished"] = prop.feature_furnished
        data["furnished_type"] = prop.furnished_type
        data["featurepowerbackup"] = prop.featurepowerbackup
        data["feature_watersupply"] = prop.feature_watersupply
        data["feature_lift"] = prop.feature_lift
        data["feature_park"] = prop.feature_park
        data["feature_ownparking"] = prop.feature_ownparking
        data["feature_gatedcomm"] = prop.feature_gatedcomm
        data["feature_security"] = prop.feature_security
    return data


@router.get("/properties", status_code=status.HTTP_200_OK)
async def list_public_properties(
    property_type: Optional[int] = Query(None, description="1=Rent, 2=Buy/Sell, 3=PG"),
    looking_type: Optional[int] = Query(None, description="1=Residential, 2=Commercial, 3=Agri, 4=Industrial"),
    looking_subcat_type: Optional[int] = Query(None),
    featured: Optional[bool] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(12, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return live, verified, non-PII properties for the public AlwarMap.com website."""
    now_utc = datetime.now(timezone.utc)
    conditions = _live_filters(now_utc)

    if property_type is not None:
        conditions.append(TblProperty.property_type == property_type)
    if looking_type is not None:
        conditions.append(TblProperty.looking_type == looking_type)
    if looking_subcat_type is not None:
        conditions.append(TblProperty.looking_subcat_type == looking_subcat_type)
    if featured is True:
        conditions.append(TblProperty.is_exclusive == 1)
    if search and search.strip():
        q = f"%{search.strip()}%"
        conditions.append(
            or_(
                TblProperty.project_name.ilike(q),
                TblProperty.location.ilike(q),
                TblProperty.sublocality_address.ilike(q),
                TblProperty.nearby_area.ilike(q),
                TblProperty.propertyid_no.ilike(q),
            )
        )

    total_stmt = select(func.count(TblProperty.property_id)).where(*conditions)
    total = (await db.execute(total_stmt)).scalar_one() or 0

    stmt = (
        select(TblProperty)
        .where(*conditions)
        .order_by(TblProperty.is_exclusive.desc(), TblProperty.property_id.desc())
        .offset(offset)
        .limit(limit)
    )
    rows: List[TblProperty] = list((await db.execute(stmt)).scalars().all())
    return {
        "total": total,
        "items": [_serialize_public_property(r, include_description=False) for r in rows],
    }


@router.get("/properties/{id_or_slug}", status_code=status.HTTP_200_OK)
async def get_public_property_detail(
    id_or_slug: str,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Return full public detail for a single live, verified property by ID, code, or slug."""
    now_utc = datetime.now(timezone.utc)
    conditions = _live_filters(now_utc)

    match_clauses = [
        TblProperty.slug == id_or_slug,
        TblProperty.propertyid_no == id_or_slug,
    ]
    if id_or_slug.isdigit():
        match_clauses.append(TblProperty.property_id == int(id_or_slug))

    stmt = select(TblProperty).where(*conditions, or_(*match_clauses)).limit(1)
    prop = (await db.execute(stmt)).scalars().first()
    if not prop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found.")

    return _serialize_public_property(prop, include_description=True)
