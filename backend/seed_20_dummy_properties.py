"""Seed 20 realistic dummy properties across Alwar / NCR into tbl_property for testing AI Search, Filters & Map View."""
import asyncio
from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from app.db.session import AsyncSessionLocal
from app.models.properties import TblProperty

PHOTOS = [
    "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=900&q=80",
    "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=900&q=80",
    "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=900&q=80",
    "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=900&q=80",
    "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=900&q=80",
    "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=900&q=80",
]

DUMMY_PROPERTIES = [
    # BUY - Residential (10)
    ("AM-SEED-001", "Shreeji Residency", 2, 1, 1, "Tijara Road", "Near Silver Oak", 2, 2, "1150", 4200000, 1, 1, 1, 1, 1, 1, 1, "Spacious 2 BHK apartment on Tijara Road with covered parking, lift, and gated security."),
    ("AM-SEED-002", "Aravalli Greens", 2, 1, 1, "Tijara Road", "Opp. Engineering College", 3, 3, "1620", 6400000, 1, 1, 1, 1, 1, 1, 1, "Sunlit 3 BHK flat facing Aravalli hills with clubhouse, park, and 24x7 security."),
    ("AM-SEED-003", "Royal Heritage Villa", 2, 1, 2, "Scheme No. 3", "Central Alwar", 4, 4, "2400", 13500000, 1, 0, 1, 1, 1, 1, 1, "Independent 4 BHK luxury villa in Scheme No. 3 with private garden and parking."),
    ("AM-SEED-004", "Emerald Park Floors", 2, 1, 4, "Scheme No. 2", "Near Bhagat Singh Circle", 3, 2, "1480", 5800000, 1, 1, 0, 1, 1, 0, 1, "Newly built 3 BHK builder floor in prime Scheme No. 2 locality."),
    ("AM-SEED-005", "Ashiana Imperial", 2, 1, 1, "Bhiwadi", "Alwar Bypass Road", 2, 2, "1100", 3800000, 1, 1, 1, 1, 1, 1, 1, "Ready-to-move 2 BHK flat in Bhiwadi with modern amenities and jogging park."),
    ("AM-SEED-006", "Tapukara Heights", 2, 1, 1, "Tapukara", "Near Honda Chowk", 2, 2, "1050", 3100000, 0, 1, 1, 1, 1, 1, 0, "Affordable 2 BHK apartment in Tapukara ideal for families and industrial professionals."),
    ("AM-SEED-007", "Neemrana Golden Enclave", 2, 1, 3, "Neemrana", "NH-48 Highway", 0, 0, "1800", 4800000, 0, 0, 1, 0, 1, 1, 0, "UIT approved residential plot near Neemrana Japanese Zone, ready for construction."),
    ("AM-SEED-008", "Mannaka Residency", 2, 1, 3, "Mannaka", "Alwar", 0, 0, "1500", 3600000, 0, 0, 0, 0, 1, 0, 0, "East-facing 1500 sq.ft. residential plot in fast-growing Mannaka area."),
    # BUY - Commercial & Industrial (2)
    ("AM-SEED-009", "Alwar Trade Center", 2, 2, 6, "Scheme No. 10", "Main Market Road", 0, 1, "650", 5200000, 1, 1, 0, 1, 1, 0, 1, "Prime ground-floor retail shop in Scheme No. 10 with high footfall."),
    ("AM-SEED-010", "Matsya Logistics Hub", 2, 4, 10, "Matsya Industrial Area", "RIICO Phase 2", 0, 2, "5500", 18500000, 0, 0, 0, 1, 1, 1, 0, "Industrial warehouse shed in Matsya Industrial Area with wide truck access."),
    # RENT (6)
    ("AM-SEED-011", "Silver Crest Apartments", 1, 1, 1, "Tijara Road", "Alwar", 2, 2, "1120", 14500, 1, 1, 1, 1, 1, 1, 1, "Semi-furnished 2 BHK flat for rent on Tijara Road with lift and reserved parking."),
    ("AM-SEED-012", "Scheme 3 Cozy Flat", 1, 1, 1, "Scheme No. 3", "Near Station Road", 1, 1, "680", 9500, 1, 0, 0, 1, 0, 0, 1, "Clean 1 BHK furnished flat ideal for working professionals near Scheme No. 3."),
    ("AM-SEED-013", "Alwar Bypass Duplex", 1, 1, 2, "Alwar Bypass", "Bhagwanpura", 3, 3, "1900", 24000, 1, 0, 1, 1, 1, 1, 1, "Spacious 3 BHK duplex house for rent with lawn and 24x7 water supply."),
    ("AM-SEED-014", "RIICO Business Plaza", 1, 2, 5, "RIICO", "Alwar", 0, 1, "950", 28000, 1, 1, 0, 1, 1, 0, 1, "Furnished commercial office space in RIICO with power backup and lift."),
    ("AM-SEED-015", "Bhiwadi Horizon", 1, 1, 1, "Bhiwadi", "Sector 4", 3, 2, "1450", 18500, 1, 1, 1, 1, 1, 1, 0, "3 BHK family apartment for rent in gated Bhiwadi society."),
    ("AM-SEED-016", "Behror Highway Shop", 1, 2, 6, "Behror", "NH-48", 0, 1, "500", 22000, 0, 0, 0, 1, 1, 0, 0, "Main highway facing commercial shop available for immediate rent."),
    # PG / Co-Living (4)
    ("AM-SEED-017", "Scholars Boys PG", 3, 1, 1, "Tijara Road", "Near Coaching Hub", 1, 1, "220", 6500, 1, 0, 0, 1, 1, 0, 1, "Furnished Boys PG on Tijara Road with home-style meals, WiFi, and security."),
    ("AM-SEED-018", "SafeStay Girls PG", 3, 1, 1, "Scheme No. 3", "Alwar", 1, 1, "240", 7500, 1, 0, 1, 1, 1, 1, 1, "Safe Girls PG in Scheme No. 3 with CCTV, park view, and 3-time food."),
    ("AM-SEED-019", "Tapukara Executive Co-Living", 3, 1, 1, "Tapukara", "Industrial Corridor", 1, 1, "280", 8500, 1, 1, 0, 1, 1, 1, 1, "Modern co-living rooms for engineers near Tapukara with parking and power backup."),
    ("AM-SEED-020", "Neemrana Campus PG", 3, 1, 1, "Neemrana", "University Road", 1, 1, "210", 6000, 1, 0, 0, 1, 1, 0, 1, "Clean budget PG near Neemrana colleges with WiFi and RO water."),
]


async def seed() -> None:
    now = datetime.now(timezone.utc)
    expiry = now + timedelta(days=180)
    inserted = 0

    async with AsyncSessionLocal() as db:
        for idx, row in enumerate(DUMMY_PROPERTIES):
            (
                prop_no,
                proj_name,
                ptype,
                ltype,
                subcat,
                loc,
                subloc,
                bhk,
                bath,
                area,
                price,
                park,
                lift,
                park_area,
                sec,
                gated,
                furn,
                is_excl,
                desc,
            ) = row

            existing = (
                await db.execute(
                    select(TblProperty).where(TblProperty.propertyid_no == prop_no)
                )
            ).scalar_one_or_none()
            if existing:
                continue

            img1 = PHOTOS[idx % len(PHOTOS)]
            img2 = PHOTOS[(idx + 2) % len(PHOTOS)]
            p = TblProperty(
                propertyid_no=prop_no,
                slug=f"{prop_no.lower()}-{loc.lower().replace(' ', '-')}",
                project_name=proj_name,
                property_type=ptype,
                looking_type=ltype,
                looking_subcat_type=subcat,
                location=loc,
                sublocality_address=subloc,
                nearby_area=loc,
                noof_bhk=bhk,
                baathroom=bath,
                balcony=1 if bhk else 0,
                area=area,
                expected_price=float(price),
                price_negociable=1,
                possession_status=1,
                is_exclusive=is_excl,
                is_active=1,
                verified_status=1,
                sold_status=0,
                recyclebin_status=0,
                expiarydate=expiry,
                images=f"{img1},{img2}",
                description=desc,
                feature_ownparking=park,
                feature_lift=lift,
                feature_park=park_area,
                feature_security=sec,
                feature_gatedcomm=gated,
                feature_furnished=furn,
                furnished_type="Furnished" if furn else "Semi-Furnished",
                featurepowerbackup=1,
                feature_watersupply=1,
                created_date=now,
            )
            db.add(p)
            inserted += 1
        await db.commit()
    print(f"Seeded {inserted} dummy properties into tbl_property.")


if __name__ == "__main__":
    asyncio.run(seed())
