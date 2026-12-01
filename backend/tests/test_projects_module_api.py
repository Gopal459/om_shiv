"""Tests for Real Estate Projects Module: validations, saveProjectLead, and Project Leads CRM."""

from datetime import datetime, timedelta, timezone
import pytest
from httpx import AsyncClient


def _base_project_payload(name: str = "Alwar Heights Phase 1") -> dict:
    return {
        "segment": 2,
        "project_name": name,
        "rera_number": "RAJ/P/2026/001",
        "launching_date": "2026-01-15",
        "possession_date": "2027-12-31",
        "possession_status": "Under Construction",
        "about_project": "Premium gated township in Alwar.",
        "builder_id": 1,
        "builder_name": "Omshiv Builders",
        "builder_mobile": "9876543210",
        "builder_est_year": "2015",
        "builder_total_projects": 6,
        "city": "Alwar",
        "location": "Tijara Road",
        "sublocality": "Sector 4",
        "category": "Residential",
        "property_type": "Apartment / Flat",
        "price_from": 3500000,
        "price_to": 6500000,
        "total_area": "5 Acres",
        "total_units": 120,
        "min_size": "1100",
        "max_size": "1850",
        "no_of_bhk": 2,
        "flors_data": [
            {"name": "2 BHK Classic", "size": "1100", "unit": "Sq.Ft", "price": "3500000"},
            {"name": "3 BHK Grand", "size": "1850", "unit": "Sq.Ft", "price": "6500000"},
        ],
        "specifications": {"flooring": "Vitrified", "fittings": "Jaquar", "walls": "Acrylic Emulsion"},
        "nearby_facilities": ["School", "Hospital", "Park"],
        "reference_images": [
            "/uploads/properties/img1.webp",
            "/uploads/properties/img2.webp",
            "/uploads/properties/img3.webp",
        ],
        "is_active": 1,
    }


@pytest.mark.asyncio
async def test_project_validations_and_lead_lifecycle(test_client: AsyncClient):
    # 1. Min 3 reference images validation
    bad_imgs = _base_project_payload("Invalid Images Project")
    bad_imgs["reference_images"] = ["/uploads/a.webp", "/uploads/b.webp"]
    r_imgs = await test_client.post("/v1/projects", json=bad_imgs)
    assert r_imgs.status_code == 422
    assert "minimum 3 reference files" in r_imgs.json()["detail"]

    # 2. Floor plan count must match no_of_bhk
    bad_fp = _base_project_payload("Invalid Floor Plan Project")
    bad_fp["no_of_bhk"] = 3
    r_fp = await test_client.post("/v1/projects", json=bad_fp)
    assert r_fp.status_code == 422

    # 3. Create valid project
    payload = _base_project_payload("Alwar Royal Residency")
    r_create = await test_client.post("/v1/projects", json=payload)
    assert r_create.status_code == 201
    proj = r_create.json()
    pid = proj["project_id"]
    assert proj["project_slug"] == "alwar-royal-residency"

    # 4. Unique project name validation
    r_dup = await test_client.post("/v1/projects", json=payload)
    assert r_dup.status_code == 409
    assert r_dup.json()["detail"] == "Project name must be unique !!"

    # 5. Public list & detail
    pub_list = await test_client.get("/v1/public/projects")
    assert pub_list.status_code == 200
    assert any(p["project_id"] == pid for p in pub_list.json()["items"])

    # 6. saveProjectLead -> PP00{id} + duplicate block
    lead_res = await test_client.post(
        "/v1/public/projects/lead",
        json={
            "project_id": pid,
            "contact_name": "Amit Verma",
            "phone_code": "+91",
            "contact_mobile": "9988776655",
            "contact_email": "amit@example.com",
        },
    )
    assert lead_res.status_code == 201
    lead_data = lead_res.json()
    assert lead_data["lead_code"].startswith("PP00")
    assert lead_data["assigned_builder_id"] == 1
    lid = lead_data["lead_id"]

    dup_lead = await test_client.post(
        "/v1/public/projects/lead",
        json={
            "project_id": pid,
            "contact_name": "Amit Verma",
            "contact_mobile": "9988776655",
        },
    )
    assert dup_lead.status_code == 409

    # 7. Qualified status requires strictly future registry_at
    past_dt = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    future_dt = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()
    now_dt = datetime.now(timezone.utc).isoformat()
    bad_qual = await test_client.post(
        f"/v1/projects/leads/{lid}/status",
        json={"lead_status": 4, "deal_at": now_dt, "registry_at": past_dt},
    )
    assert bad_qual.status_code == 422

    ok_qual = await test_client.post(
        f"/v1/projects/leads/{lid}/status",
        json={"lead_status": 4, "deal_at": now_dt, "registry_at": future_dt},
    )
    assert ok_qual.status_code == 200

    # 8. Opportunity converted (status=5) locks further status changes until reopened
    conv = await test_client.post(
        f"/v1/projects/leads/{lid}/status",
        json={"lead_status": 5},
    )
    assert conv.status_code == 200
    assert conv.json()["lead_open"] == 0

    locked_res = await test_client.post(
        f"/v1/projects/leads/{lid}/reschedule",
        json={"followup_at": future_dt},
    )
    assert locked_res.status_code == 400

    reopen_res = await test_client.post(f"/v1/projects/leads/{lid}/reopen")
    assert reopen_res.status_code == 200
    assert reopen_res.json()["lead_open"] == 1
