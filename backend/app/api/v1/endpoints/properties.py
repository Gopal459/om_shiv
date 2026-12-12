from typing import Dict, Any, Optional
import os
import uuid
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_

from app.core.config import settings
from app.core.database import get_db
from app.models.properties import Property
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
) -> Dict[str, Any]:
    """Autocomplete Indian addresses via Google Places API (with Nominatim fallback if key unset)."""
    query = q.strip()
    api_key = (settings.GOOGLE_MAPS_API_KEY or "").strip()
    async with httpx.AsyncClient(timeout=6.0) as client:
        if api_key:
            try:
                res = await client.get(
                    "https://maps.googleapis.com/maps/api/place/autocomplete/json",
                    params={
                        "input": query,
                        "components": "country:in",
                        "key": api_key,
                    },
                )
                data = res.json()
                if data.get("status") in ("OK", "ZERO_RESULTS"):
                    return {
                        "provider": "google",
                        "suggestions": [
                            {
                                "description": p.get("description", ""),
                                "place_id": p.get("place_id", ""),
                            }
                            for p in data.get("predictions", [])[:6]
                        ],
                    }
            except Exception:
                pass

        # Fallback: OpenStreetMap Nominatim
        try:
            res = await client.get(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": query,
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
                    "https://maps.googleapis.com/maps/api/place/details/json",
                    params={
                        "place_id": place_id,
                        "fields": "formatted_address,geometry,address_components",
                        "key": api_key,
                    },
                )
                data = res.json()
                result = data.get("result") or {}
                loc = (result.get("geometry") or {}).get("location") or {}
                if loc.get("lat") is not None and loc.get("lng") is not None:
                    comp_map = {}
                    for c in result.get("address_components") or []:
                        for t in c.get("types") or []:
                            comp_map[t] = c.get("long_name", "")
                    return {
                        "provider": "google",
                        "formatted_address": result.get("formatted_address", address or ""),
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
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Retrieves paginated property listings mapped to the 7 admin sidebar tabs."""
    return await get_tbl_properties_hub(tab=tab, search=search, page=page, limit=limit, db=db)


@router.post("/properties/create", status_code=status.HTTP_201_CREATED)
async def post_tbl_property(
    payload: TblPropertyCreateRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Creates a validated property in tbl_property and optional tbl_payingguest."""
    prop = await create_tbl_property(payload, db=db)
    return {
        "property_id": prop.property_id,
        "propertyid_no": prop.propertyid_no,
        "property_type": prop.property_type,
        "looking_type": prop.looking_type,
        "looking_subcat_type": prop.looking_subcat_type,
        "expected_price": float(prop.expected_price),
        "source_owner_name": prop.source_owner_name,
        "source_owner_mobile": prop.source_owner_mobile,
        "verified_status": prop.verified_status,
        "is_active": prop.is_active,
        "slug": prop.slug,
        "created_date": prop.created_date.isoformat() if prop.created_date else None,
    }


@router.get("/properties/tbl/{id}", status_code=status.HTTP_200_OK)
async def get_tbl_property(
    id: int,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Retrieves full 124-column details + PG details for a property."""
    prop = await get_tbl_property_by_id(id, db=db)
    if not prop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Property {id} not found.",
        )
    return prop


@router.put("/properties/tbl/{id}", status_code=status.HTTP_200_OK)
async def put_tbl_property(
    id: int,
    payload: TblPropertyUpdateRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Updates property fields in tbl_property."""
    prop = await update_tbl_property(id, payload, db=db)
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
) -> Dict[str, Any]:
    """Updates status flags (assigned user, verified, live, sold, recycle)."""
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
) -> Dict[str, Any]:
    """Retrieves property details by alphanumeric OP-YYYY-NNNNN or numeric id."""
    prop = await property_repo.get_by_id_or_code(db, id)
    if not prop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Property {id} not found.",
        )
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
        "owner_name": prop.owner_name,
        # Mask owner mobile for privacy if public viewer
        "owner_mobile": prop.owner_mobile[:2] + "XXXXXX" + prop.owner_mobile[-2:],
        "verified_status": prop.verified_status,
        "is_live": prop.is_live,
        "is_recycled": prop.is_recycled,
        "created_at": prop.created_at.isoformat(),
    }
