from typing import Dict, Any, Optional
import os
import uuid
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_

from app.core.config import settings
from app.core.database import get_db
from app.core.rbac import (
    PROPERTY_UNASSIGNED_VERIFIER_ROLES,
    can_assign_property,
    can_manage_property_lifecycle,
    can_unmask_assigned_owner_phone,
    can_verify_property,
    can_view_unmasked_owner_phone,
    get_current_employee,
    get_optional_employee,
    has_permission,
    is_sales_assigned_phone_role,
    is_super_admin,
    mask_phone,
    require_permission,
)
from app.models.identity import Employee
from app.models.properties import Property, TblProperty
from app.repositories import property_repo
from app.schemas.property_schemas import PropertyPostRequest, QuickListingRequest
from app.schemas.tbl_property_schemas import (
    TblPropertyCreateRequest,
    TblPropertyUpdateRequest,
    TblPropertyStatusUpdateRequest,
    TblPropertyHubListResponse,
)
from app.services.media_service import optimize_and_store_property_image
from app.services.property_service import (
    create_property,
    create_quick_listing,
    create_tbl_property,
    get_tbl_properties_hub,
    get_tbl_property_by_id,
    update_tbl_property,
    update_tbl_property_status,
)

router = APIRouter()

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
MIN_IMAGE_BYTES = 10 * 1024        # 10 KB
MAX_IMAGE_BYTES = 2 * 1024 * 1024  # 2 MB


@router.post("/properties/upload-image", status_code=status.HTTP_201_CREATED)
async def upload_property_image(
    file: UploadFile = File(...),
) -> Dict[str, Any]:
    """Uploads a property image, optimizes to WebP KB, and stores in R2 object storage (or local fallback)."""
    return await optimize_and_store_property_image(file)


@router.get("/properties/geocode/autocomplete", status_code=status.HTTP_200_OK)
async def geocode_address_autocomplete(
    q: str = Query(..., min_length=2, description="Address or locality search query"),
    city: Optional[str] = Query(None, description="Optional city bias (e.g. Alwar, Bhiwadi)"),
) -> Dict[str, Any]:
    """Autocomplete Indian addresses via Google Places API (with Nominatim fallback if key unset)."""
    query = q.strip()
    city_clean = (city or "").strip()
    search_input = (
        f"{query}, {city_clean}"
        if city_clean and city_clean.lower() not in query.lower()
        else query
    )
    api_key = (settings.GOOGLE_MAPS_API_KEY or "").strip()
    async with httpx.AsyncClient(timeout=6.0) as client:
        if api_key:
            # 1. Primary: Google Places API (New v1)
            try:
                res = await client.post(
                    "https://places.googleapis.com/v1/places:autocomplete",
                    headers={
                        "X-Goog-Api-Key": api_key,
                        "Content-Type": "application/json",
                    },
                    json={
                        "input": search_input,
                        "includedRegionCodes": ["in"],
                        "locationBias": {
                            "circle": {
                                "center": {"latitude": 27.5530, "longitude": 76.6346},
                                "radius": 50000.0,
                            }
                        },
                    },
                )
                if res.status_code == 200:
                    data = res.json()
                    suggestions = []
                    for item in (data.get("suggestions") or [])[:6]:
                        pred = item.get("placePrediction") or {}
                        sf = pred.get("structuredFormat") or {}
                        desc = (pred.get("text") or {}).get("text") or ""
                        main_t = (sf.get("mainText") or {}).get("text") or (desc.split(",")[0].strip() if desc else "")
                        sec_t = (sf.get("secondaryText") or {}).get("text") or ""
                        pid = pred.get("placeId") or ""
                        if desc:
                            suggestions.append(
                                {
                                    "description": desc,
                                    "main_text": main_t,
                                    "secondary_text": sec_t,
                                    "place_id": pid,
                                }
                            )
                    return {
                        "provider": "google",
                        "suggestions": suggestions,
                    }
            except Exception:
                pass

        # Fallback: OpenStreetMap Nominatim
        try:
            res = await client.get(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": search_input,
                    "format": "json",
                    "addressdetails": 1,
                    "countrycodes": "in",
                    "limit": 6,
                },
                headers={"User-Agent": "PropiraCRM/1.0"},
            )
            items = res.json() if res.status_code == 200 else []
            return {
                "provider": "nominatim",
                "suggestions": [
                    {
                        "description": it.get("display_name", ""),
                        "main_text": (it.get("display_name", "").split(",")[0] or "").strip(),
                        "secondary_text": ", ".join(
                            part.strip()
                            for part in it.get("display_name", "").split(",")[1:4]
                            if part.strip()
                        ),
                        "place_id": "",
                        "lat": str(it.get("lat", "")),
                        "lng": str(it.get("lon", "")),
                        "address": it.get("address") or {},
                    }
                    for it in items
                    if isinstance(it, dict)
                ],
            }
        except Exception:
            return {"provider": "none", "suggestions": []}


@router.get("/properties/geocode/resolve", status_code=status.HTTP_200_OK)
async def geocode_resolve_address(
    place_id: Optional[str] = Query(None, description="Google Place ID"),
    address: Optional[str] = Query(None, description="Address string to geocode"),
) -> Dict[str, Any]:
    """Resolve an address or Google Place ID into formatted address, lat, lng, city, state, pincode."""
    api_key = (settings.GOOGLE_MAPS_API_KEY or "").strip()
    async with httpx.AsyncClient(timeout=6.0) as client:
        if api_key and place_id:
            try:
                res = await client.get(
                    f"https://places.googleapis.com/v1/places/{place_id}",
                    headers={
                        "X-Goog-Api-Key": api_key,
                        "X-Goog-FieldMask": "formattedAddress,location,addressComponents",
                    },
                )
                if res.status_code == 200:
                    data = res.json()
                    loc = data.get("location") or {}
                    if loc.get("latitude") is not None and loc.get("longitude") is not None:
                        comp_map = {}
                        for c in data.get("addressComponents") or []:
                            for t in c.get("types") or []:
                                comp_map[t] = c.get("longText") or ""
                        fmt_addr = data.get("formattedAddress", address or "")
                        pin_val = comp_map.get("postal_code") or ""
                        if not pin_val and fmt_addr:
                            import re as _re
                            pin_m = _re.search(r"\b([1-9]\d{5})\b", fmt_addr)
                            if pin_m:
                                pin_val = pin_m.group(1)
                        return {
                            "provider": "google",
                            "formatted_address": fmt_addr,
                            "lat": f"{float(loc['latitude']):.6f}",
                            "lng": f"{float(loc['longitude']):.6f}",
                            "city": comp_map.get("locality") or comp_map.get("administrative_area_level_2") or "",
                            "state": comp_map.get("administrative_area_level_1") or "",
                            "pincode": pin_val,
                            "landmark": (
                                comp_map.get("sublocality_level_1")
                                or comp_map.get("sublocality")
                                or comp_map.get("neighborhood")
                                or comp_map.get("route")
                                or comp_map.get("point_of_interest")
                                or ""
                            ),
                        }
            except Exception:
                pass

        if api_key and address:
            try:
                res = await client.get(
                    "https://maps.googleapis.com/maps/api/geocode/json",
                    params={"address": address.strip(), "region": "in", "key": api_key},
                )
                data = res.json()
                first = (data.get("results") or [None])[0]
                if first:
                    loc = (first.get("geometry") or {}).get("location") or {}
                    comp_map = {}
                    for c in first.get("address_components") or []:
                        for t in c.get("types") or []:
                            comp_map[t] = c.get("long_name", "")
                    return {
                        "provider": "google",
                        "formatted_address": first.get("formatted_address", address.strip()),
                        "lat": f"{float(loc['lat']):.6f}",
                        "lng": f"{float(loc['lng']):.6f}",
                        "city": comp_map.get("locality") or comp_map.get("administrative_area_level_2") or "",
                        "state": comp_map.get("administrative_area_level_1") or "",
                        "pincode": comp_map.get("postal_code") or "",
                        "landmark": (
                            comp_map.get("sublocality_level_1")
                            or comp_map.get("sublocality")
                            or comp_map.get("neighborhood")
                            or comp_map.get("route")
                            or comp_map.get("point_of_interest")
                            or ""
                        ),
                    }
            except Exception:
                pass

        if address:
            candidates = [address.strip()]
            first_part = address.split(",")[0].strip()
            if first_part and first_part != address.strip():
                candidates.append(f"{first_part}, Alwar, India")
            for cand in candidates:
                try:
                    res = await client.get(
                        "https://nominatim.openstreetmap.org/search",
                        params={
                            "q": cand,
                            "format": "json",
                            "addressdetails": 1,
                            "countrycodes": "in",
                            "limit": 1,
                        },
                        headers={"User-Agent": "PropiraCRM/1.0"},
                    )
                    items = res.json() if res.status_code == 200 else []
                    if items:
                        first = items[0]
                        addr = first.get("address") or {}
                        return {
                            "provider": "nominatim",
                            "formatted_address": first.get("display_name", address.strip()),
                            "lat": f"{float(first['lat']):.6f}",
                            "lng": f"{float(first['lon']):.6f}",
                            "city": addr.get("city") or addr.get("town") or addr.get("state_district") or "",
                            "state": addr.get("state") or "",
                            "pincode": addr.get("postcode") or "",
                            "landmark": (
                                addr.get("neighbourhood")
                                or addr.get("suburb")
                                or addr.get("road")
                                or addr.get("quarter")
                                or addr.get("city_district")
                                or ""
                            ),
                        }
                except Exception:
                    pass

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Could not resolve address coordinates.")


@router.get("/properties/hub", response_model=TblPropertyHubListResponse, status_code=status.HTTP_200_OK)
async def get_properties_hub(
    tab: str = Query("new_assign", description="Sidebar tab filter"),
    search: Optional[str] = Query(None, description="Search term for ID, name, mobile, location"),
    area: Optional[str] = Query(None, description="Filter by area / locality (e.g. Budh Vihar, Tijara Road)"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("properties")),
) -> Dict[str, Any]:
    """Retrieves paginated property listings mapped to the 7 admin sidebar tabs."""
    scoped_cp_id: Optional[int] = None
    scoped_emp_int_id: Optional[int] = None
    if not has_permission(actor, "properties", "view_all"):
        from app.models.franchise import ChannelPartner
        scoped_emp_int_id = actor.id
        scoped_cp_id = (
            await db.execute(
                select(ChannelPartner.id).where(
                    ChannelPartner.employee_id == actor.employee_id,
                    ChannelPartner.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
    return await get_tbl_properties_hub(
        tab=tab,
        search=search,
        area=area,
        page=page,
        limit=limit,
        db=db,
        can_view_owner_phone=can_view_unmasked_owner_phone(actor),
        scoped_cp_id=scoped_cp_id,
        scoped_emp_int_id=scoped_emp_int_id,
        viewer_emp_int_id=actor.id,
        unmask_assigned_owner_phone=can_unmask_assigned_owner_phone(actor),
        actor=actor,
    )


@router.post("/properties/create", status_code=status.HTTP_201_CREATED)
async def post_tbl_property(
    payload: TblPropertyCreateRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("properties", "post_listing")),
) -> Dict[str, Any]:
    """Creates a validated property in tbl_property and optional tbl_payingguest."""
    actor_role_code = (actor.role.code if actor and actor.role else "").strip().upper()
    is_privileged_creator = is_super_admin(actor) or actor_role_code in PROPERTY_UNASSIGNED_VERIFIER_ROLES
    if not payload.assigned_user_id and (is_sales_assigned_phone_role(actor) or not is_privileged_creator):
        payload = payload.model_copy(update={"assigned_user_id": actor.id})
    elif payload.assigned_user_id and payload.assigned_user_id != actor.id and not can_assign_property(actor):
        payload = payload.model_copy(update={"assigned_user_id": actor.id})
    prop = await create_tbl_property(
        payload,
        db=db,
        actor_employee_id=actor.employee_id if actor else None,
    )
    show_phone = can_view_unmasked_owner_phone(actor, assigned_user_id=prop.assigned_user_id)
    return {
        "property_id": prop.property_id,
        "propertyid_no": prop.propertyid_no,
        "property_type": prop.property_type,
        "looking_type": prop.looking_type,
        "looking_subcat_type": prop.looking_subcat_type,
        "expected_price": float(prop.expected_price),
        "source_owner_name": prop.source_owner_name,
        "source_owner_mobile": prop.source_owner_mobile if show_phone else mask_phone(prop.source_owner_mobile),
        "verified_status": prop.verified_status,
        "is_active": prop.is_active,
        "slug": prop.slug,
        "created_date": prop.created_date.isoformat() if prop.created_date else None,
    }


@router.get("/properties/tbl/{id}", status_code=status.HTTP_200_OK)
async def get_tbl_property(
    id: int,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("properties")),
) -> Dict[str, Any]:
    """Retrieves full 124-column details + PG details for a property."""
    prop = await get_tbl_property_by_id(
        id,
        db=db,
        can_view_owner_phone=can_view_unmasked_owner_phone(actor),
        viewer_emp_int_id=actor.id,
        unmask_assigned_owner_phone=can_unmask_assigned_owner_phone(actor),
    )
    if not prop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Property {id} not found.",
        )
    if not has_permission(actor, "properties", "view_all"):
        from app.models.franchise import ChannelPartner
        cp_id = (
            await db.execute(
                select(ChannelPartner.id).where(
                    ChannelPartner.employee_id == actor.employee_id,
                    ChannelPartner.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        owns_prop = (prop.get("assigned_user_id") == actor.id) or (
            cp_id is not None and prop.get("franchiseemember_id") == cp_id
        )
        if not owns_prop:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Permission denied: you can only view your own property inventory",
            )
    return prop


@router.put("/properties/tbl/{id}", status_code=status.HTTP_200_OK)
async def put_tbl_property(
    id: int,
    payload: TblPropertyUpdateRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    """Updates property fields in tbl_property."""
    if not (
        has_permission(actor, "properties", "post_listing")
        or has_permission(actor, "properties", "verify")
        or has_permission(actor, "properties", "approve_reject")
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: requires properties.post_listing or properties.verify",
        )
    prop = await update_tbl_property(
        id,
        payload,
        db=db,
        actor_employee_id=actor.employee_id if actor else None,
    )
    if not prop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Property {id} not found.",
        )
    return prop


@router.patch("/properties/tbl/{id}/status", status_code=status.HTTP_200_OK)
async def patch_tbl_property_status(
    id: int,
    payload: TblPropertyStatusUpdateRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    """Updates status flags (assigned user, verified, live, sold, recycle)."""
    if not (
        has_permission(actor, "properties", "verify")
        or has_permission(actor, "properties", "approve_reject")
        or has_permission(actor, "properties", "recycle_bin")
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: requires properties.verify, properties.approve_reject, or properties.recycle_bin",
        )
    actor_role_code = (actor.role.code if actor and actor.role else "").strip().upper()
    if payload.is_active == 0 and actor_role_code not in {"SUPER_ADMIN", "ADMIN", "MD", "SALES_MANAGER"} and not has_permission(actor, "properties", "recycle_bin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: unpublishing a property requires manager or admin privileges",
        )
    if payload.recyclebin_status == 1 and not has_permission(actor, "properties", "recycle_bin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: moving a property to recycle bin requires properties.recycle_bin",
        )

    existing_prop = (
        await db.execute(select(TblProperty).where(TblProperty.property_id == id))
    ).scalar_one_or_none()
    if not existing_prop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Property {id} not found.",
        )

    current_assigned_id = int(existing_prop.assigned_user_id or 0)
    if payload.assigned_user_id is not None and int(payload.assigned_user_id) != current_assigned_id:
        if not can_assign_property(actor):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Permission denied: only Super Admin, Manager, or Verification Officer can assign or reassign properties.",
            )

    effective_assigned_id = (
        int(payload.assigned_user_id)
        if payload.assigned_user_id is not None
        else current_assigned_id
    )

    is_verification_update = (
        payload.verified_status is not None
        or payload.document_submit is not None
        or payload.verification_description is not None
    )
    if is_verification_update:
        if not has_permission(actor, "properties", "verify"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Permission denied: requires properties.verify",
            )
        if not can_verify_property(actor, effective_assigned_id):
            if effective_assigned_id > 0:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only the assigned salesperson (or Super Admin) can verify this property.",
                )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This property is not assigned to you. Only the assigned salesperson can verify it.",
            )

    if payload.is_active == 1 or payload.sold_status in (1, 2):
        if not can_manage_property_lifecycle(actor, effective_assigned_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned salesperson (or Manager / Super Admin) can change live or sold status for this property.",
            )

    prop = await update_tbl_property_status(id, payload, db=db)
    if not prop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Property {id} not found.",
        )
    return prop


@router.post("/properties/post", status_code=status.HTTP_201_CREATED)
async def post_property(
    payload: PropertyPostRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("properties", "post_listing")),
) -> Dict[str, Any]:
    """Posts a new property listing with strict validation and 5-digit OP-YYYY-NNNNN sequence."""
    prop = await create_property(payload, db=db, source="PORTAL")
    return {
        "id": prop.id,
        "property_id": prop.property_id,
        "title": prop.title,
        "listing_type": prop.listing_type,
        "category_code": prop.category_code,
        "sub_category_code": prop.sub_category_code,
        "pincode": prop.pincode,
        "city": prop.city,
        "expected_price": float(prop.expected_price),
        "verified_status": prop.verified_status,
        "is_live": prop.is_live,
        "created_at": prop.created_at.isoformat(),
    }


@router.post("/properties/quick-listing", status_code=status.HTTP_201_CREATED)
async def post_quick_listing(
    payload: QuickListingRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Unauthenticated quick listing endpoint creating a pending property."""
    prop = await create_quick_listing(payload, db=db)
    return {
        "id": prop.id,
        "property_id": prop.property_id,
        "title": prop.title,
        "listing_type": prop.listing_type,
        "category_code": prop.category_code,
        "sub_category_code": prop.sub_category_code,
        "pincode": prop.pincode,
        "city": prop.city,
        "expected_price": float(prop.expected_price),
        "source": prop.source,
        "verified_status": prop.verified_status,
        "is_live": prop.is_live,
        "created_at": prop.created_at.isoformat(),
    }


@router.get("/properties/{id}", status_code=status.HTTP_200_OK)
async def get_property(
    id: str,
    db: AsyncSession = Depends(get_db),
    actor: Optional[Employee] = Depends(get_optional_employee),
) -> Dict[str, Any]:
    """Retrieves property details by alphanumeric OP-YYYY-NNNNN or numeric id."""
    prop = await property_repo.get_by_id_or_code(db, id)
    if not prop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Property {id} not found.",
        )
    show_phone = can_view_unmasked_owner_phone(actor) if actor else False
    return {
        "id": prop.id,
        "property_id": prop.property_id,
        "title": prop.title,
        "description": prop.description,
        "listing_type": prop.listing_type,
        "category_code": prop.category_code,
        "sub_category_code": prop.sub_category_code,
        "pincode": prop.pincode,
        "city": prop.city,
        "locality": prop.locality,
        "expected_price": float(prop.expected_price),
        "owner_name": prop.owner_name if actor else None,
        "owner_mobile": prop.owner_mobile if show_phone else mask_phone(prop.owner_mobile),
        "owner_mobile_masked": not show_phone,
        "verified_status": prop.verified_status,
        "is_live": prop.is_live,
        "is_recycled": prop.is_recycled,
        "created_at": prop.created_at.isoformat(),
    }
