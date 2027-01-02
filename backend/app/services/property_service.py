import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import or_, select

from app.models.properties import (
    Property,
    PropertySequence,
    PropResidentialFlat,
)
from app.models.property_master import PincodeMaster
from app.schemas.property_schemas import PropertyPostRequest, QuickListingRequest
from app.services.notifications.staff_notification_service import (
    notify_staff,
    resolve_tbl_property_id,
)

logger = logging.getLogger(__name__)


async def _commit_if_in_tx(db: AsyncSession) -> None:
    try:
        if db.in_transaction():
            await db.commit()
    except Exception as exc:
        logger.warning("Post-notification commit failed in property_service: %s", exc)


async def generate_property_id(db: AsyncSession) -> str:
    """Atomically allocates the next unique sequential 5-digit ID for OP-YYYY-NNNNN."""
    from app.models.properties import TblProperty

    current_year = datetime.now(timezone.utc).year

    # Check for existing sequence row
    stmt = (
        select(PropertySequence)
        .where(PropertySequence.year == current_year)
        .with_for_update()
    )
    result = await db.execute(stmt)
    seq_record = result.scalar_one_or_none()

    if not seq_record:
        seq_record = PropertySequence(year=current_year, last_sequence=0)
        db.add(seq_record)
        await db.flush()

    while True:
        seq_record.last_sequence += 1
        seq_num = seq_record.last_sequence
        candidate = f"OP-{current_year}-{seq_num:05d}"
        exists_tbl = (
            await db.execute(
                select(TblProperty.property_id)
                .where(TblProperty.propertyid_no == candidate)
                .limit(1)
            )
        ).scalar_one_or_none()
        if exists_tbl is not None:
            continue
        exists_prop = (
            await db.execute(
                select(Property.id)
                .where(Property.property_id == candidate)
                .limit(1)
            )
        ).scalar_one_or_none()
        if exists_prop is not None:
            continue
        await db.flush()
        return candidate


async def validate_pincode_serviceable(pincode: str, db: AsyncSession) -> None:
    """Ensures pincode exists in pincode_master and is serviceable."""
    stmt = select(PincodeMaster).where(
        PincodeMaster.pincode == pincode.strip(),
        PincodeMaster.is_serviceable == True,
    )
    res = await db.execute(stmt)
    if not res.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Pincode {pincode} does not exist in master registry or is not serviceable.",
        )


async def create_property(
    payload: PropertyPostRequest,
    db: AsyncSession,
    source: str = "PORTAL",
) -> Property:
    """Creates a validated property listing with 5-digit sequence."""
    await validate_pincode_serviceable(payload.pincode, db)
    prop_id = await generate_property_id(db)

    property_obj = Property(
        property_id=prop_id,
        listing_type=payload.listing_type,
        category_code=payload.category_code,
        sub_category_code=payload.sub_category_code,
        title=payload.title,
        description=payload.description,
        pincode=payload.pincode,
        city=payload.city,
        locality=payload.locality,
        latitude=payload.latitude,
        longitude=payload.longitude,
        expected_price=payload.expected_price,
        price_negotiable=payload.price_negotiable,
        owner_name=payload.owner_name,
        owner_mobile=payload.owner_mobile,
        posted_by_role=payload.posted_by_role,
        source=source,
        verified_status=0,
        is_live=False,
    )
    db.add(property_obj)
    await db.flush()

    # If flat details provided, add child flat record
    if payload.flat_details:
        flat = PropResidentialFlat(
            property_id=property_obj.id,
            bhk=payload.flat_details.bhk,
            rooms=payload.flat_details.rooms,
            bathrooms=payload.flat_details.bathrooms,
            balconies=payload.flat_details.balconies,
            super_area=payload.flat_details.super_area,
            carpet_area=payload.flat_details.carpet_area,
            total_floors=payload.flat_details.total_floors,
            property_floor=payload.flat_details.property_floor,
        )
        db.add(flat)

    await db.commit()
    await db.refresh(property_obj)

    try:
        resolved_tbl_id = await resolve_tbl_property_id(db, property_obj)
        await notify_staff(
            db,
            category="PROPERTY",
            event_type="WEBSITE_PROPERTY_SUBMITTED",
            title=f"New Property Submitted ({property_obj.property_id})",
            body=(
                f"{property_obj.title or 'New listing'} in "
                f"{property_obj.locality or property_obj.city or 'Alwar'} requires verification."
            ),
            target_screen="PropertyVerification",
            target_id=str(resolved_tbl_id) if resolved_tbl_id is not None else None,
            payload={"propertyId": resolved_tbl_id} if resolved_tbl_id is not None else None,
            channel_id="propira_assignments",
            role_codes=["SUPER_ADMIN", "ADMIN", "MD"],
        )
        await _commit_if_in_tx(db)
    except Exception as exc:
        logger.warning("Notification dispatch failed in create_property (%s): %s", property_obj.property_id, exc)

    return property_obj


async def create_quick_listing(
    payload: QuickListingRequest,
    db: AsyncSession,
) -> Property:
    """Creates an unauthenticated quick listing."""
    await validate_pincode_serviceable(payload.pincode, db)
    prop_id = await generate_property_id(db)

    property_obj = Property(
        property_id=prop_id,
        listing_type=payload.listing_type,
        category_code=payload.category_code,
        sub_category_code=payload.sub_category_code,
        title=payload.title,
        pincode=payload.pincode,
        city=payload.city,
        expected_price=payload.expected_price,
        owner_name=payload.owner_name,
        owner_mobile=payload.owner_mobile,
        source="QUICK_LISTING",
        verified_status=0,
        is_live=False,
    )
    db.add(property_obj)
    await db.commit()
    await db.refresh(property_obj)

    try:
        resolved_tbl_id = await resolve_tbl_property_id(db, property_obj)
        await notify_staff(
            db,
            category="PROPERTY",
            event_type="WEBSITE_PROPERTY_SUBMITTED",
            title=f"Quick Property Submitted ({property_obj.property_id})",
            body=(
                f"{property_obj.title or 'Quick listing'} in "
                f"{property_obj.city or 'Alwar'} requires verification."
            ),
            target_screen="PropertyVerification",
            target_id=str(resolved_tbl_id) if resolved_tbl_id is not None else None,
            payload={"propertyId": resolved_tbl_id} if resolved_tbl_id is not None else None,
            channel_id="propira_assignments",
            role_codes=["SUPER_ADMIN", "ADMIN", "MD"],
        )
        await _commit_if_in_tx(db)
    except Exception as exc:
        logger.warning("Notification dispatch failed in create_quick_listing (%s): %s", property_obj.property_id, exc)

    return property_obj


async def create_tbl_property(
    payload: "TblPropertyCreateRequest",
    db: AsyncSession,
    commit: bool = True,
    actor_employee_id: Optional[str] = None,
) -> "TblProperty":
    """Creates a validated property in tbl_property and tbl_payingguest."""
    from app.models.properties import TblProperty, TblPayingGuest
    import re

    prop_id_code = await generate_property_id(db)
    
    # Generate non-PII public slug from property title/locality + property code (never seller name)
    slug_source = (payload.project_name or payload.sublocality_address or "property").strip().lower()
    clean_slug = re.sub(r"[^a-z0-9]+", "-", slug_source).strip("-") or "property"
    slug = f"{clean_slug}-{prop_id_code.lower()}"

    tbl_prop = TblProperty(
        propertyid_no=prop_id_code,
        property_type=payload.property_type,
        looking_type=payload.looking_type,
        looking_subcat_type=payload.looking_subcat_type,
        looking_subcat_type_value=payload.looking_subcat_type_value,
        source_type=payload.source_type,
        source_owner_name=payload.source_owner_name,
        source_owner_email=payload.source_owner_email,
        source_owner_mobile=payload.source_owner_mobile,
        user_id=payload.user_id,
        assigned_user_id=payload.assigned_user_id,
        franchise_id=payload.franchise_id,
        franchiseemember_id=payload.franchiseemember_id,
        state_id=payload.state_id,
        city_id=payload.city_id,
        location_lat=payload.location_lat,
        location_long=payload.location_long,
        sublocality_address=payload.sublocality_address,
        location=payload.location,
        nearby_area=payload.nearby_area,
        pincode=payload.pincode,
        street_no=payload.street_no,
        slug=slug,
        expected_price=payload.expected_price,
        priceper_unitvalue=payload.priceper_unitvalue,
        priceperunit_type=payload.priceperunit_type,
        price_negociable=payload.price_negociable,
        extra_charge_apply=payload.extra_charge_apply,
        hide_images=getattr(payload, "hide_images", 0) or 0,
        transaction_type=payload.transaction_type,
        property_ownership=payload.property_ownership,
        possession_status=payload.possession_status,
        construction_age=payload.construction_age,
        want_tosell=payload.want_tosell,
        rentalallow_forid=payload.rentalallow_forid,
        whichpart_torent=payload.whichpart_torent,
        floor_torent=payload.floor_torent,
        area=payload.area,
        area_unit=payload.area_unit,
        plot_front=(payload.plot_front or "").strip() or None,
        plot_depth=(payload.plot_depth or "").strip() or None,
        plot_size=(
            (payload.plot_size or "").strip()
            or (
                f"{(payload.plot_front or '').strip()} x {(payload.plot_depth or '').strip()}"
                if (payload.plot_front or "").strip() and (payload.plot_depth or "").strip()
                else None
            )
        ),
        constructed_area=payload.constructed_area,
        constructed_areaunit=payload.constructed_areaunit,
        super_area=payload.super_area,
        superarea_unit=payload.superarea_unit,
        carpet_area=payload.carpet_area,
        carpetarea_unit=payload.carpetarea_unit,
        noof_bhk=payload.noof_bhk,
        constructed_floors=payload.constructed_floors,
        noof_floors=payload.noof_floors,
        property_which_floors=payload.property_which_floors,
        boundary=payload.boundary,
        room=payload.room,
        office=payload.office,
        kitchen=payload.kitchen,
        toilet=payload.toilet,
        baathroom=payload.baathroom,
        balcony=payload.balcony,
        shade=payload.shade,
        machinery_plant=payload.machinery_plant,
        garage_parking=payload.garage_parking,
        width_facing_road=payload.width_facing_road,
        facing=payload.facing,
        flooring=payload.flooring,
        corner=payload.corner,
        clu=payload.clu,
        clu_type=payload.clu_type,
        feature_furnished=payload.feature_furnished,
        furnished_type=payload.furnished_type,
        featurepowerbackup=payload.featurepowerbackup,
        feature_watersupply=payload.feature_watersupply,
        feature_lift=payload.feature_lift,
        feature_park=payload.feature_park,
        feature_ownparking=payload.feature_ownparking,
        feature_visitparking=payload.feature_visitparking,
        feature_intercomfac=payload.feature_intercomfac,
        feature_clubhosue=payload.feature_clubhosue,
        feature_swimming=payload.feature_swimming,
        feature_fitness=payload.feature_fitness,
        feature_gatedcomm=payload.feature_gatedcomm,
        feature_security=payload.feature_security,
        feature_electricityconnection=payload.feature_electricityconnection,
        nearby_atm=payload.nearby_atm,
        nearby_childchehe=payload.nearby_childchehe,
        nearby_shoppingmall=payload.nearby_shoppingmall,
        nearby_hospital=payload.nearby_hospital,
        nearby_school=payload.nearby_school,
        nearby_multiplex=payload.nearby_multiplex,
        nearby_departmental=payload.nearby_departmental,
        project_name=payload.project_name,
        description=payload.description,
        amenities=payload.amenities,
        images=payload.images,
        images_order=payload.images_order,
        video=payload.video,
        verified_status=0,
        is_active=0,
        sold_status=0,
        recyclebin_status=0,
        live_request_sent=0,
        placement=(getattr(payload, "placement", "NORMAL") or "NORMAL").strip().upper(),
        expiarydate=datetime.now(timezone.utc) + timedelta(days=30),
    )
    db.add(tbl_prop)
    await db.flush()

    # If PG details present, insert into tbl_payingguest
    if payload.property_type == 3 and payload.pg_details:
        pg_row = TblPayingGuest(
            property_id=tbl_prop.property_id,
            pg_name=payload.pg_details.pg_name,
            available_category=payload.pg_details.available_category,
            gender=payload.pg_details.gender,
            room_type=payload.pg_details.room_type,
            food_option=payload.pg_details.food_option,
            food_type=payload.pg_details.food_type,
            meal_type=payload.pg_details.meal_type,
            notice_period=payload.pg_details.notice_period,
            electrical_charges=payload.pg_details.electrical_charges,
            smoking=payload.pg_details.smoking,
            alcohol=payload.pg_details.alcohol,
            attached_bathroom=payload.pg_details.attached_bathroom,
            attached_balcony=payload.pg_details.attached_balcony,
            common_area=payload.pg_details.common_area,
            amenities=payload.pg_details.amenities,
        )
        db.add(pg_row)

    assigned_pk = int(tbl_prop.assigned_user_id or 0)
    prop_label = (
        tbl_prop.project_name
        or tbl_prop.sublocality_address
        or tbl_prop.location
        or tbl_prop.propertyid_no
    )
    if commit:
        await db.commit()
        await db.refresh(tbl_prop)
        if assigned_pk > 0:
            try:
                await notify_staff(
                    db,
                    category="PROPERTY",
                    event_type="PROPERTY_ASSIGNED",
                    title=f"New Property Assigned ({tbl_prop.propertyid_no})",
                    body=f"Property {prop_label} ({tbl_prop.propertyid_no}) has been assigned to you.",
                    target_screen="PropertyForm",
                    target_id=str(tbl_prop.property_id),
                    payload={"propertyId": int(tbl_prop.property_id), "mode": "edit"},
                    channel_id="propira_assignments",
                    employee_pks=[assigned_pk],
                    exclude_employee_id=actor_employee_id,
                )
                await _commit_if_in_tx(db)
            except Exception as exc:
                logger.warning("Notification dispatch failed in create_tbl_property (%s): %s", tbl_prop.propertyid_no, exc)
    else:
        await db.flush()
        if assigned_pk > 0:
            try:
                await notify_staff(
                    db,
                    category="PROPERTY",
                    event_type="PROPERTY_ASSIGNED",
                    title=f"New Property Assigned ({tbl_prop.propertyid_no})",
                    body=f"Property {prop_label} ({tbl_prop.propertyid_no}) has been assigned to you.",
                    target_screen="PropertyForm",
                    target_id=str(tbl_prop.property_id),
                    payload={"propertyId": int(tbl_prop.property_id), "mode": "edit"},
                    channel_id="propira_assignments",
                    employee_pks=[assigned_pk],
                    exclude_employee_id=actor_employee_id,
                )
            except Exception as exc:
                logger.warning("Notification dispatch failed in create_tbl_property(commit=False) (%s): %s", tbl_prop.propertyid_no, exc)
    return tbl_prop


async def get_tbl_properties_hub(
    tab: str,
    search: Optional[str],
    page: int,
    limit: int,
    db: AsyncSession,
    area: Optional[str] = None,
    can_view_owner_phone: bool = False,
    scoped_cp_id: Optional[int] = None,
    scoped_emp_int_id: Optional[int] = None,
    viewer_emp_int_id: Optional[int] = None,
    unmask_assigned_owner_phone: bool = False,
    actor: Optional[Any] = None,
) -> dict:
    """Fetches paginated tbl_property listings mapped to the 7 sidebar queues."""
    from app.models.properties import TblProperty
    from app.core.rbac import (
        can_assign_property,
        can_manage_property_lifecycle,
        can_verify_property,
        mask_phone,
    )
    from app.workers.property_expiry_worker import expire_overdue_tbl_properties
    from sqlalchemy import and_, or_, desc, func

    # Ensure overdue 30-day listings are moved offline & into Expired immediately
    await expire_overdue_tbl_properties(db, commit=True)
    now_utc = datetime.now(timezone.utc)

    stmt = select(TblProperty)
    if scoped_cp_id is not None or scoped_emp_int_id is not None:
        scope_conds = []
        if scoped_cp_id is not None:
            scope_conds.append(TblProperty.franchiseemember_id == scoped_cp_id)
        if scoped_emp_int_id is not None:
            scope_conds.append(TblProperty.assigned_user_id == scoped_emp_int_id)
        stmt = stmt.where(or_(*scope_conds))

    # Filter by Tab
    if tab == "new_assign":
        stmt = stmt.where(
            TblProperty.verified_status == 0,
            TblProperty.is_active == 0,
            TblProperty.recyclebin_status == 0,
            TblProperty.delete_request_sent == 0,
        )
    elif tab == "verify_live":
        stmt = stmt.where(
            TblProperty.verified_status == 1,
            TblProperty.is_active == 1,
            TblProperty.recyclebin_status == 0,
            TblProperty.sold_status == 0,
            or_(TblProperty.expiarydate.is_(None), TblProperty.expiarydate >= now_utc),
        )
    elif tab == "verification_done":
        stmt = stmt.where(
            TblProperty.verified_status == 1,
            TblProperty.is_active == 0,
            TblProperty.recyclebin_status == 0,
        )
    elif tab == "expired":
        stmt = stmt.where(
            or_(
                TblProperty.sold_status == 2,
                (TblProperty.expiarydate != None) & (TblProperty.expiarydate < datetime.now(timezone.utc)),
            ),
            TblProperty.recyclebin_status == 0,
        )
    elif tab == "deleted":
        stmt = stmt.where(
            or_(
                TblProperty.recyclebin_status == 1,
                TblProperty.delete_request_sent == 1,
            )
        )
    elif tab == "sold":
        stmt = stmt.where(
            or_(
                TblProperty.sold_status == 1,
                TblProperty.sold_request_sent == 1,
            )
        )
    elif tab == "request_live":
        stmt = stmt.where(
            TblProperty.live_request_sent == 1,
            TblProperty.recyclebin_status == 0,
        )

    # Alwar Prime Localities (exclude Jaipur city/areas; keep "Jaipur Road" which is in Alwar)
    alwar_prime_localities = [
        "Scheme No. 1",
        "Scheme No. 2",
        "Scheme No. 3",
        "Scheme No. 4",
        "Scheme No. 5",
        "Scheme No. 6",
        "Scheme No. 7",
        "Scheme No. 8",
        "Scheme No. 9",
        "Scheme No. 10",
        "Shivaji Park",
        "Vaishali Nagar",
        "Kala Kuan",
        "Aravali Vihar",
        "Malviya Nagar",
        "Shastri Nagar",
        "Lajpat Nagar",
        "Surya Nagar",
        "Budh Vihar",
        "Hasan Khan Mewati Nagar",
        "Motidungri",
        "Mannaka",
        "Daudpur",
        "Tijara Road",
        "Alwar Bypass",
        "Jaipur Road",
        "Road No. 2",
        "Station Road",
        "Bhagat Singh Circle",
        "Nangli Circle",
        "RIICO Industrial Area",
        "Matsya Industrial Area",
        "Tapukara",
        "Bhiwadi",
        "Neemrana",
        "Behror",
        "Tijara",
        "Ramgarh",
        "Rajgarh",
        "Kishangarh Bas",
        "Shahjahanpur",
    ]
    jaipur_blocklist = {
        "jaipur",
        "mansarovar",
        "jagatpura",
        "tonk road",
        "c-scheme",
        "c scheme",
        "ajmer road",
        "sikar road",
        "vidyadhar nagar",
        "bapu nagar",
        "jhotwara",
        "sanganer",
        "malviya nagar jaipur",
        "vaishali nagar jaipur",
        "pratap nagar jaipur",
    }
    generic_skip = {"alwar", "rajasthan", "india", "0", "none", "null", "shop", "plot", "flat", "house"}

    def _is_jaipur_area(name: str) -> bool:
        low = " ".join(name.strip().lower().split())
        if low == "jaipur road":
            return False
        if low in jaipur_blocklist:
            return True
        if "jaipur" in low and "jaipur road" not in low:
            return True
        return False

    def _is_junk_segment(name: str) -> bool:
        import re as _re
        low = " ".join(name.strip().lower().split())
        if len(low) < 3 or low in generic_skip:
            return True
        if _re.fullmatch(r"[\d\s\-/#.,]+", low):
            return True
        if _re.match(r"^(plot\s*no|no[\-\s]*\d|tower\s+[a-z0-9]|block\s+[a-z0-9]|\d+\s*(st|nd|rd|th)?\s*floor|a\s*\d+|flat\s*\d+)", low):
            return True
        return False

    # Build available_areas: always start with the 41 Alwar Prime Localities, then append any clean extra DB localities
    seen_area_keys: set[str] = {a.lower() for a in alwar_prime_localities}
    available_areas: list[str] = list(alwar_prime_localities)

    area_rows = (
        await db.execute(
            select(
                TblProperty.sublocality_address,
                TblProperty.location,
                TblProperty.nearby_area,
            ).where(*stmt._where_criteria)
        )
    ).all()
    extra_counts: dict[str, tuple[str, int]] = {}
    for sub_val, loc_val, near_val in area_rows:
        seen_in_row: set[str] = set()
        for raw_field in (sub_val, loc_val, near_val):
            s = str(raw_field or "").strip()
            if not s or s == "0":
                continue
            for seg in s.split(","):
                seg_clean = " ".join(seg.strip().split())
                if not seg_clean or _is_jaipur_area(seg_clean) or _is_junk_segment(seg_clean):
                    continue
                key = seg_clean.lower()
                if key in seen_area_keys or key in seen_in_row:
                    continue
                seen_in_row.add(key)
                prev = extra_counts.get(key)
                extra_counts[key] = (prev[0], prev[1] + 1) if prev else (seg_clean, 1)
    for label, _cnt in sorted(extra_counts.values(), key=lambda kv: (-kv[1], kv[0].lower()))[:15]:
        available_areas.append(label)

    # Optional dedicated area / locality filter (e.g. "Budh Vihar", "Scheme No. 10", "Tijara Road")
    if area and area.strip():
        import re as _re
        area_tokens = [
            " ".join(tok.strip().split())
            for tok in area.split(",")
            if tok.strip()
        ]
        if area_tokens:
            token_conds = []
            for tok in area_tokens:
                variants = [tok]
                low_tok = tok.lower()
                # Match both "Scheme No. 10" and "Scheme 10"
                m_scheme = _re.fullmatch(r"scheme\s+no\.?\s*(\d+)", low_tok)
                if m_scheme:
                    variants.append(f"Scheme {m_scheme.group(1)}")
                    variants.append(f"Scheme No {m_scheme.group(1)}")
                elif _re.fullmatch(r"scheme\s+(\d+)", low_tok):
                    num = _re.fullmatch(r"scheme\s+(\d+)", low_tok).group(1)
                    variants.append(f"Scheme No. {num}")
                    variants.append(f"Scheme No {num}")
                elif low_tok == "matsya industrial area":
                    variants.append("MIA")
                elif low_tok == "riico industrial area":
                    variants.append("RIICO")
                elif low_tok == "motidungri":
                    variants.append("Moti Dungri")
                elif low_tok == "moti dungri":
                    variants.append("Motidungri")

                for v in dict.fromkeys(variants):
                    area_term = f"%{v}%"
                    token_conds.append(
                        or_(
                            TblProperty.sublocality_address.ilike(area_term),
                            TblProperty.location.ilike(area_term),
                            TblProperty.nearby_area.ilike(area_term),
                            TblProperty.street_no.ilike(area_term),
                            TblProperty.project_name.ilike(area_term),
                            TblProperty.pincode.ilike(area_term),
                        )
                    )
            stmt = stmt.where(or_(*token_conds))

    # Optional search
    if search and search.strip():
        term = f"%{search.strip()}%"
        search_conds = [
            TblProperty.propertyid_no.ilike(term),
            TblProperty.source_owner_name.ilike(term),
            TblProperty.sublocality_address.ilike(term),
            TblProperty.location.ilike(term),
            TblProperty.nearby_area.ilike(term),
            TblProperty.street_no.ilike(term),
            TblProperty.pincode.ilike(term),
            TblProperty.project_name.ilike(term),
        ]
        if can_view_owner_phone:
            search_conds.append(TblProperty.source_owner_mobile.ilike(term))
        elif unmask_assigned_owner_phone and viewer_emp_int_id is not None:
            search_conds.append(
                and_(
                    TblProperty.assigned_user_id == viewer_emp_int_id,
                    TblProperty.source_owner_mobile.ilike(term),
                )
            )
        stmt = stmt.where(or_(*search_conds))

    # Total count
    count_stmt = select(func.count()).select_from(stmt.subquery())
    total_res = await db.execute(count_stmt)
    total = total_res.scalar_one()

    # Pagination
    offset = (page - 1) * limit
    stmt = stmt.order_by(desc(TblProperty.property_id)).offset(offset).limit(limit)
    rows = (await db.execute(stmt)).scalars().all()

    items = []
    for r in rows:
        type_str = "Rent" if r.property_type == 1 else ("Sale" if r.property_type == 2 else "PG")
        title = r.project_name or r.sublocality_address or f"{type_str} Property in Alwar"
        show_row_phone = can_view_owner_phone or (
            unmask_assigned_owner_phone
            and viewer_emp_int_id is not None
            and (r.assigned_user_id or 0) > 0
            and r.assigned_user_id == viewer_emp_int_id
        )
        items.append({
            "property_id": r.property_id,
            "propertyid_no": r.propertyid_no,
            "property_type": r.property_type,
            "looking_type": r.looking_type,
            "looking_subcat_type": r.looking_subcat_type,
            "title": title,
            "expected_price": float(r.expected_price),
            "city_id": r.city_id,
            "sublocality_address": r.sublocality_address,
            "location": r.location,
            "street_no": r.street_no,
            "nearby_area": r.nearby_area,
            "pincode": r.pincode,
            "location_lat": r.location_lat,
            "location_long": r.location_long,
            "full_address": _build_full_property_address(r),
            "area": r.area,
            "area_unit": r.area_unit,
            "width_facing_road": r.width_facing_road,
            "facing": r.facing,
            "source_owner_name": r.source_owner_name,
            "source_owner_mobile": r.source_owner_mobile if show_row_phone else mask_phone(r.source_owner_mobile),
            "owner_mobile_masked": not show_row_phone,
            "verified_status": r.verified_status,
            "is_active": r.is_active,
            "sold_status": r.sold_status,
            "recyclebin_status": r.recyclebin_status,
            "assigned_user_id": r.assigned_user_id,
            "live_request_sent": r.live_request_sent,
            "delete_request_sent": r.delete_request_sent,
            "sold_request_sent": r.sold_request_sent,
            "created_date": r.created_date.isoformat() if r.created_date else None,
            "expiarydate": r.expiarydate.isoformat() if r.expiarydate else None,
            "placement": getattr(r, "placement", "NORMAL") or "NORMAL",
            "images": r.images,
            "hide_images": getattr(r, "hide_images", 0),
            "plot_front": getattr(r, "plot_front", None),
            "plot_depth": getattr(r, "plot_depth", None),
            "plot_size": getattr(r, "plot_size", None),
            "can_verify": can_verify_property(actor, r.assigned_user_id) if actor is not None else True,
            "can_assign": can_assign_property(actor) if actor is not None else True,
            "can_manage_lifecycle": can_manage_property_lifecycle(actor, r.assigned_user_id) if actor is not None else True,
        })

    return {
        "total": total,
        "tab": tab,
        "page": page,
        "limit": limit,
        "items": items,
        "available_areas": available_areas,
    }


async def get_tbl_property_by_id(
    property_id: int,
    db: AsyncSession,
    can_view_owner_phone: bool = False,
    viewer_emp_int_id: Optional[int] = None,
    unmask_assigned_owner_phone: bool = False,
) -> Optional[dict]:
    """Retrieves full 124-column details + PG details for a property."""
    from app.models.properties import TblProperty, TblPayingGuest
    from app.core.rbac import mask_phone
    
    stmt = select(TblProperty).where(TblProperty.property_id == property_id)
    res = await db.execute(stmt)
    prop = res.scalar_one_or_none()
    if not prop:
        return None

    pg_stmt = select(TblPayingGuest).where(TblPayingGuest.property_id == prop.property_id)
    pg_res = await db.execute(pg_stmt)
    pg = pg_res.scalar_one_or_none()

    data = {c.name: getattr(prop, c.name) for c in prop.__table__.columns}
    # Convert datetimes and Decimals
    for k, v in data.items():
        if isinstance(v, datetime):
            data[k] = v.isoformat()
        elif hasattr(v, "__float__"):
            data[k] = float(v)

    if pg:
        pg_data = {c.name: getattr(pg, c.name) for c in pg.__table__.columns}
        for k, v in pg_data.items():
            if isinstance(v, datetime):
                pg_data[k] = v.isoformat()
        data["pg_details"] = pg_data
    else:
        data["pg_details"] = None

    show_phone = can_view_owner_phone or (
        unmask_assigned_owner_phone
        and viewer_emp_int_id is not None
        and (prop.assigned_user_id or 0) > 0
        and prop.assigned_user_id == viewer_emp_int_id
    )
    if not show_phone:
        if data.get("source_owner_mobile"):
            data["source_owner_mobile"] = mask_phone(data["source_owner_mobile"])
        if data.get("owner_mobile"):
            data["owner_mobile"] = mask_phone(data["owner_mobile"])
        data["owner_mobile_masked"] = True
    else:
        data["owner_mobile_masked"] = False

    return data


async def update_tbl_property(
    property_id: int,
    payload: "TblPropertyUpdateRequest",
    db: AsyncSession,
    actor_employee_id: Optional[str] = None,
) -> Optional[dict]:
    """Updates property fields with conditional logic."""
    from app.models.properties import TblProperty, TblPayingGuest
    stmt = select(TblProperty).where(TblProperty.property_id == property_id)
    prop = (await db.execute(stmt)).scalar_one_or_none()
    if not prop:
        return None

    prev_assigned_user_id = int(prop.assigned_user_id or 0)

    update_dict = payload.model_dump(exclude_unset=True, exclude={"pg_details"})
    if "assigned_user_id" in update_dict and update_dict["assigned_user_id"] is None:
        update_dict.pop("assigned_user_id", None)
    if "placement" in update_dict and update_dict["placement"] is not None:
        p_norm = str(update_dict["placement"]).strip().upper()
        if p_norm not in ("ALWAYSTOP", "TOP", "NORMAL"):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="placement must be ALWAYSTOP, TOP, or NORMAL",
            )
        update_dict["placement"] = p_norm
    for k, v in update_dict.items():
        if hasattr(prop, k):
            setattr(prop, k, v)
    if "plot_front" in update_dict or "plot_depth" in update_dict:
        pf = (getattr(prop, "plot_front", None) or "").strip()
        pd = (getattr(prop, "plot_depth", None) or "").strip()
        prop.plot_front = pf or None
        prop.plot_depth = pd or None
        if "plot_size" not in update_dict:
            prop.plot_size = f"{pf} x {pd}" if (pf and pd) else None
    prop.modified_date = datetime.now(timezone.utc)

    if payload.pg_details is not None:
        pg_stmt = select(TblPayingGuest).where(TblPayingGuest.property_id == property_id)
        pg = (await db.execute(pg_stmt)).scalar_one_or_none()
        pg_dict = payload.pg_details.model_dump(exclude_unset=True)
        if pg:
            for k, v in pg_dict.items():
                if hasattr(pg, k):
                    setattr(pg, k, v)
            pg.updated_at = datetime.now(timezone.utc)
        else:
            pg = TblPayingGuest(property_id=property_id, **pg_dict)
            db.add(pg)

    await db.commit()
    new_assigned_user_id = int(prop.assigned_user_id or 0)
    if new_assigned_user_id > 0 and new_assigned_user_id != prev_assigned_user_id:
        try:
            prop_label = prop.project_name or prop.sublocality_address or prop.location or prop.propertyid_no
            await notify_staff(
                db,
                category="PROPERTY",
                event_type="PROPERTY_ASSIGNED",
                title=f"Property Assigned ({prop.propertyid_no})",
                body=f"Property {prop_label} ({prop.propertyid_no}) has been assigned to you.",
                target_screen="PropertyForm",
                target_id=str(prop.property_id),
                payload={"propertyId": int(prop.property_id), "mode": "edit"},
                channel_id="propira_assignments",
                employee_pks=[new_assigned_user_id],
                exclude_employee_id=actor_employee_id,
            )
            await _commit_if_in_tx(db)
        except Exception as exc:
            logger.warning("Notification dispatch failed in update_tbl_property (%s): %s", prop.propertyid_no, exc)
    try:
        from app.core.redis_client import cache_delete_prefix
        await cache_delete_prefix("pub:")
    except Exception:
        pass
    return await get_tbl_property_by_id(property_id, db)


async def update_tbl_property_status(
    property_id: int,
    payload: "TblPropertyStatusUpdateRequest",
    db: AsyncSession,
    actor_employee_id: Optional[str] = None,
) -> Optional[dict]:
    """Updates status flags (assigned staff, verified, live, sold, recycle)."""
    from app.models.properties import TblProperty
    stmt = select(TblProperty).where(TblProperty.property_id == property_id)
    prop = (await db.execute(stmt)).scalar_one_or_none()
    if not prop:
        return None

    prev_assigned_user_id = int(prop.assigned_user_id or 0)
    prev_verified_status = int(prop.verified_status or 0)
    prev_is_active = int(prop.is_active or 0)
    prev_recyclebin_status = int(prop.recyclebin_status or 0)
    prev_sold_status = int(prop.sold_status or 0)

    status_dict = payload.model_dump(exclude_unset=True)
    # Enforce 7-step verification + mandatory filter metadata before making property Live
    if status_dict.get("is_active") == 1:
        from fastapi import HTTPException, status as http_status
        if prop.verified_status != 1:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail="Property must complete verification before it can be made Live.",
            )
        if prop.source_type not in (1, 2, 3):
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail="Property must have 'Listed By' (Owner / Agent / Builder) set before going Live.",
            )
        if prop.property_type == 2 and prop.looking_subcat_type != 8 and prop.transaction_type not in (1, 2):
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail="Sale property must have Transaction Type (Resale / New Property) set before going Live.",
            )
        if prop.property_type == 3:
            from app.models.properties import TblPayingGuest
            pg_row = (
                await db.execute(select(TblPayingGuest).where(TblPayingGuest.property_id == prop.property_id))
            ).scalar_one_or_none()
            if (
                not pg_row
                or pg_row.gender not in (1, 2, 3)
                or pg_row.room_type not in (1, 2, 3)
                or pg_row.food_option not in (1, 2)
            ):
                raise HTTPException(
                    status_code=http_status.HTTP_400_BAD_REQUEST,
                    detail="PG listing must have Gender, Room Type, and Food Option set before going Live.",
                )

    if "assigned_user_id" in status_dict:
        prop.assigned_user_id = status_dict["assigned_user_id"]
        prop.assigned_user_date_time = datetime.now(timezone.utc)
    if "verified_status" in status_dict:
        prop.verified_status = status_dict["verified_status"]
        if status_dict["verified_status"] == 1:
            prop.document_approve_date = datetime.now(timezone.utc)
    if "document_submit" in status_dict:
        prop.document_submit = status_dict["document_submit"]
    if "verification_description" in status_dict:
        prop.verification_description = status_dict["verification_description"]
    if "is_active" in status_dict:
        prop.is_active = status_dict["is_active"]
        if status_dict["is_active"] == 1:
            # 30-day listing validity window starts/renews whenever made Live
            prop.expiarydate = datetime.now(timezone.utc) + timedelta(days=30)
            if "sold_status" not in status_dict:
                prop.sold_status = 0
    if "sold_status" in status_dict:
        prop.sold_status = status_dict["sold_status"]
        if status_dict["sold_status"] in (1, 2):
            # Sold or Expired listings must immediately go offline
            prop.is_active = 0
    if "placement" in status_dict and status_dict["placement"] is not None:
        p_norm = str(status_dict["placement"]).strip().upper()
        if p_norm not in ("ALWAYSTOP", "TOP", "NORMAL"):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="placement must be ALWAYSTOP, TOP, or NORMAL",
            )
        prop.placement = p_norm
    if "sold_request_sent" in status_dict:
        prop.sold_request_sent = status_dict["sold_request_sent"]
    if "delete_request_sent" in status_dict:
        prop.delete_request_sent = status_dict["delete_request_sent"]
    if "recyclebin_status" in status_dict:
        prop.recyclebin_status = status_dict["recyclebin_status"]
        if status_dict["recyclebin_status"] == 1:
            # Soft-deleted properties must immediately go offline
            prop.is_active = 0
            prop.deleted_at = datetime.now(timezone.utc)
        else:
            prop.deleted_at = None
    if "recyclebin_reason" in status_dict:
        prop.recyclebin_reason = status_dict["recyclebin_reason"]
    if "live_request_sent" in status_dict:
        prop.live_request_sent = status_dict["live_request_sent"]
    if "hide_images" in status_dict:
        prop.hide_images = status_dict["hide_images"]

    prop.modified_date = datetime.now(timezone.utc)
    await db.commit()

    new_assigned_user_id = int(prop.assigned_user_id or 0)
    new_verified_status = int(prop.verified_status or 0)
    new_is_active = int(prop.is_active or 0)
    new_recyclebin_status = int(prop.recyclebin_status or 0)
    new_sold_status = int(prop.sold_status or 0)
    prop_label = prop.project_name or prop.sublocality_address or prop.location or prop.propertyid_no

    if new_assigned_user_id > 0 and new_assigned_user_id != prev_assigned_user_id:
        try:
            await notify_staff(
                db,
                category="PROPERTY",
                event_type="PROPERTY_ASSIGNED",
                title=f"Property Assigned ({prop.propertyid_no})",
                body=f"Property {prop_label} ({prop.propertyid_no}) has been assigned to you.",
                target_screen="PropertyForm",
                target_id=str(prop.property_id),
                payload={"propertyId": int(prop.property_id), "mode": "edit"},
                channel_id="propira_assignments",
                employee_pks=[new_assigned_user_id],
                exclude_employee_id=actor_employee_id,
            )
            await _commit_if_in_tx(db)
        except Exception as exc:
            logger.warning("Assignment notification failed in update_tbl_property_status (%s): %s", prop.propertyid_no, exc)

    status_label: Optional[str] = None
    status_title = ""
    status_body = ""
    if new_recyclebin_status == 1 and prev_recyclebin_status != 1:
        status_label = "REJECTED"
        status_title = f"Property Rejected ({prop.propertyid_no})"
        status_body = f"Property {prop_label} ({prop.propertyid_no}) was moved to recycle bin."
    elif new_sold_status == 1 and prev_sold_status != 1:
        status_label = "SOLD"
        status_title = f"Property Marked Sold ({prop.propertyid_no})"
        status_body = f"Property {prop_label} ({prop.propertyid_no}) has been marked as Sold."
    elif (new_is_active == 1 and prev_is_active != 1) or (new_verified_status == 1 and prev_verified_status != 1):
        status_label = "APPROVED"
        if new_is_active == 1:
            status_title = f"Property Approved & Live ({prop.propertyid_no})"
            status_body = f"Property {prop_label} ({prop.propertyid_no}) is now verified and LIVE."
        else:
            status_title = f"Property Verified ({prop.propertyid_no})"
            status_body = f"Verification completed for {prop_label} ({prop.propertyid_no})."

    if status_label and new_assigned_user_id > 0:
        try:
            await notify_staff(
                db,
                category="PROPERTY",
                event_type="PROPERTY_STATUS_CHANGED",
                title=status_title,
                body=status_body,
                target_screen="PropertyForm",
                target_id=str(prop.property_id),
                payload={"propertyId": int(prop.property_id), "mode": "edit"},
                channel_id="propira_alerts",
                employee_pks=[new_assigned_user_id],
                exclude_employee_id=actor_employee_id,
                dedup_key=f"prop_status:{prop.property_id}:{status_label}",
                dedup_window_seconds=60,
            )
            await _commit_if_in_tx(db)
        except Exception as exc:
            logger.warning("Status notification failed in update_tbl_property_status (%s): %s", prop.propertyid_no, exc)

    if prop.verified_status == 1 and prop.is_active == 1 and prop.deleted_at is None:
        try:
            from app.services.alert_matcher import notify_matching_website_alerts
            await notify_matching_website_alerts(prop, db)
        except Exception:
            pass
        # Flow 2: Notify seller on WhatsApp when their listing goes Live
        if status_dict.get("is_active") == 1 and prop.source_owner_mobile:
            try:
                from app.api.v1.endpoints.public_website import _sanitize_public_slug
                from app.services.ai.agents.whatsapp_agent import WhatsAppAgent

                prop_title = prop.project_name or prop.sublocality_address or f"Property {prop.propertyid_no}"
                safe_slug = _sanitize_public_slug(prop, prop_title)
                wa_agent = WhatsAppAgent(db)
                await wa_agent.send_listing_live_message(
                    mobile=prop.source_owner_mobile,
                    property_code=prop.propertyid_no,
                    title=prop_title,
                    slug=safe_slug,
                )
            except Exception as exc:
                logger.warning("WhatsApp listing-live notification failed for %s: %s", prop.propertyid_no, exc)
    try:
        from app.core.redis_client import cache_delete_prefix
        await cache_delete_prefix("pub:")
    except Exception:
        pass
    return await get_tbl_property_by_id(property_id, db)


_LINKED_SUBCAT_LABELS = {
    1: "Flat / Apartment",
    2: "Independent House / Villa",
    3: "Residential Plot",
    4: "Builder Floor",
    5: "Commercial Office",
    6: "Commercial Shop",
    7: "Commercial Plot",
    8: "Agricultural Land",
    9: "Farmhouse Land",
    10: "Industrial Factory / Shed",
    11: "Industrial Plot",
}
_LINKED_LOOKING_LABELS = {
    1: "Residential",
    2: "Commercial",
    3: "Agricultural",
    4: "Industrial",
}
_LINKED_AREA_UNIT_LABELS = {
    1: "Sq.Ft",
    2: "Gaj",
    3: "Gaj",
    4: "Sq.Meter",
    5: "Acre",
    6: "Bigha",
}
_LINKED_FACING_LABELS = {
    1: "East",
    2: "West",
    3: "North",
    4: "South",
    5: "North-East",
    6: "North-West",
    7: "South-East",
    8: "South-West",
}


def _build_full_property_address(prop: Any) -> str:
    """Combine street_no, sublocality_address, location, nearby_area, and pincode without duplicates."""
    def _clean(val: Any) -> str:
        s = str(val or "").strip()
        return "" if s in ("", "0", "None", "null") else s

    street = _clean(getattr(prop, "street_no", None))
    subloc = _clean(getattr(prop, "sublocality_address", None))
    loc = _clean(getattr(prop, "location", None))
    nearby = _clean(getattr(prop, "nearby_area", None))
    pin = _clean(getattr(prop, "pincode", None))

    parts: list[str] = []

    def _add_unique(segment: str) -> None:
        if not segment:
            return
        seg_low = segment.lower()
        joined_low = ", ".join(parts).lower()
        if seg_low in joined_low:
            return
        # If the new segment already contains an existing shorter segment, replace it
        parts[:] = [p for p in parts if p.lower() not in seg_low]
        parts.append(segment)

    if street:
        _add_unique(street)
    # Prefer the fuller address between location and sublocality_address, or include both if distinct
    if subloc and loc:
        if loc.lower() in subloc.lower():
            _add_unique(subloc)
        elif subloc.lower() in loc.lower():
            _add_unique(loc)
        else:
            _add_unique(subloc)
            _add_unique(loc)
    else:
        _add_unique(loc or subloc)

    if nearby:
        _add_unique(nearby)
    if pin and len(pin) == 6 and pin.isdigit():
        _add_unique(pin)

    return ", ".join(parts) if parts else "Alwar, Rajasthan"


def build_linked_property_summary(
    prop: Any,
    *,
    show_owner_phone: bool = False,
) -> Dict[str, Any]:
    """Build a compact, sales-ready property dossier card from a TblProperty row."""
    import json as _json
    from app.core.config import settings
    from app.core.rbac import mask_phone

    subcat_label = _LINKED_SUBCAT_LABELS.get(int(getattr(prop, "looking_subcat_type", 0) or 0), "Property")
    category_label = _LINKED_LOOKING_LABELS.get(int(getattr(prop, "looking_type", 0) or 0), "Residential")
    prop_type = int(getattr(prop, "property_type", 2) or 2)
    prop_type_label = "Rent" if prop_type == 1 else ("PG" if prop_type == 3 else "Sale")
    loc_text = _build_full_property_address(prop)
    short_loc = (getattr(prop, "sublocality_address", None) or getattr(prop, "location", None) or "Alwar").strip()
    bhk = int(getattr(prop, "noof_bhk", 0) or 0)
    proj_name = (getattr(prop, "project_name", None) or "").strip()

    if proj_name:
        title = proj_name
    elif prop_type == 3:
        title = f"PG Stay in {short_loc}"
    elif bhk > 0 and int(getattr(prop, "looking_subcat_type", 0) or 0) not in (3, 7, 8, 11):
        title = f"{bhk} BHK {subcat_label} in {short_loc}"
    else:
        title = f"{subcat_label} in {short_loc}"

    thumbnail: Optional[str] = None
    raw_images = getattr(prop, "images", None)
    if isinstance(raw_images, str) and raw_images.strip():
        s = raw_images.strip()
        if s.startswith("["):
            try:
                parsed = _json.loads(s)
                if isinstance(parsed, list) and parsed:
                    first = str(parsed[0]).strip()
                    if first:
                        thumbnail = first
            except Exception:
                pass
        else:
            first = s.split(",")[0].strip()
            if first:
                thumbnail = first

    try:
        from app.api.v1.endpoints.public_website import _sanitize_public_slug
        safe_slug = _sanitize_public_slug(prop, title)
    except Exception:
        safe_slug = (getattr(prop, "slug", None) or getattr(prop, "propertyid_no", None) or f"prop-{prop.property_id}").strip().lower()

    public_base = (settings.PUBLIC_WEBSITE_URL or "https://propira.com").rstrip("/")
    public_url = f"{public_base}/properties/{safe_slug}"

    if int(getattr(prop, "recyclebin_status", 0) or 0) == 1:
        status_label = "Deleted"
    elif int(getattr(prop, "sold_status", 0) or 0) == 1:
        status_label = "Sold"
    elif int(getattr(prop, "sold_status", 0) or 0) == 2:
        status_label = "Expired"
    elif int(getattr(prop, "is_active", 0) or 0) == 1:
        status_label = "Live"
    else:
        status_label = "Offline / Pending"

    owner_mobile_raw = getattr(prop, "source_owner_mobile", None)
    owner_mobile = owner_mobile_raw if show_owner_phone else (mask_phone(owner_mobile_raw) if owner_mobile_raw else None)

    area_raw = str(getattr(prop, "area", "") or "").strip()
    if area_raw in ("", "0"):
        area_raw = str(getattr(prop, "super_area", "") or "").strip()
    area_unit_label = _LINKED_AREA_UNIT_LABELS.get(int(getattr(prop, "area_unit", 1) or 1), "Sq.Ft")

    return {
        "property_id": prop.property_id,
        "propertyid_no": prop.propertyid_no,
        "slug": safe_slug,
        "public_url": public_url,
        "title": title,
        "property_type": prop_type,
        "property_type_label": prop_type_label,
        "category_label": category_label,
        "subcat_label": subcat_label,
        "expected_price": float(getattr(prop, "expected_price", 0) or 0.0),
        "area": area_raw if area_raw not in ("", "0") else None,
        "area_unit_label": area_unit_label,
        "plot_front": getattr(prop, "plot_front", None),
        "plot_depth": getattr(prop, "plot_depth", None),
        "plot_size": getattr(prop, "plot_size", None),
        "noof_bhk": bhk,
        "facing_label": _LINKED_FACING_LABELS.get(int(getattr(prop, "facing", 0) or 0)),
        "width_facing_road": getattr(prop, "width_facing_road", None)
        if str(getattr(prop, "width_facing_road", "") or "").strip() not in ("", "0")
        else None,
        "location": loc_text,
        "thumbnail": thumbnail,
        "status_label": status_label,
        "is_active": int(getattr(prop, "is_active", 0) or 0),
        "owner_name": getattr(prop, "source_owner_name", None),
        "owner_mobile": owner_mobile,
    }


async def resolve_linked_property(
    db: AsyncSession,
    *,
    property_id: Optional[int] = None,
    property_code: Optional[str] = None,
    show_owner_phone: bool = False,
) -> Optional[Dict[str, Any]]:
    """Resolve a linked property from tbl_property by numeric ID or OP-YYYY-NNNNN code."""
    from app.models.properties import TblProperty

    prop = None
    if property_id and int(property_id) > 0:
        prop = (
            await db.execute(select(TblProperty).where(TblProperty.property_id == int(property_id)).limit(1))
        ).scalar_one_or_none()
    if prop is None and property_code and str(property_code).strip():
        code_clean = str(property_code).strip()
        prop = (
            await db.execute(select(TblProperty).where(TblProperty.propertyid_no == code_clean).limit(1))
        ).scalar_one_or_none()
        if prop is None and code_clean.upper().startswith("PROP-") and code_clean[5:].isdigit():
            prop = (
                await db.execute(
                    select(TblProperty).where(TblProperty.property_id == int(code_clean[5:])).limit(1)
                )
            ).scalar_one_or_none()
    if prop is None:
        return None
    return build_linked_property_summary(prop, show_owner_phone=show_owner_phone)


async def resolve_linked_property_maps(
    db: AsyncSession,
    *,
    property_ids: Optional[set[int]] = None,
    property_codes: Optional[set[str]] = None,
    show_owner_phone: bool = False,
) -> tuple[Dict[int, Dict[str, Any]], Dict[str, Dict[str, Any]]]:
    """Batch-resolve TblProperty summaries indexed by both numeric property_id and propertyid_no."""
    from app.models.properties import TblProperty

    ids_clean = {int(pid) for pid in (property_ids or set()) if pid and int(pid) > 0}
    codes_clean = {str(c).strip() for c in (property_codes or set()) if c and str(c).strip()}
    for c in list(codes_clean):
        if c.upper().startswith("PROP-") and c[5:].isdigit():
            ids_clean.add(int(c[5:]))

    by_id: Dict[int, Dict[str, Any]] = {}
    by_code: Dict[str, Dict[str, Any]] = {}
    if not ids_clean and not codes_clean:
        return by_id, by_code

    conds = []
    if ids_clean:
        conds.append(TblProperty.property_id.in_(sorted(ids_clean)))
    if codes_clean:
        conds.append(TblProperty.propertyid_no.in_(sorted(codes_clean)))

    rows = (await db.execute(select(TblProperty).where(or_(*conds)))).scalars().all()
    for p in rows:
        summary = build_linked_property_summary(p, show_owner_phone=show_owner_phone)
        by_id[p.property_id] = summary
        if p.propertyid_no:
            by_code[p.propertyid_no] = summary
    return by_id, by_code
