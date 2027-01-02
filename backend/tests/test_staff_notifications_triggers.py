"""Integration tests for CRM Push Notification Triggers #1–#6 (Properties, Verifications, Leads & SLA)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import unittest
from unittest.mock import AsyncMock, patch

from sqlalchemy import select

import app.db.base  # noqa: F401
from app.api.v1.endpoints.leads import (
    LeadAssignPatch,
    LeadBulkReassign,
    LeadCreateManual,
    bulk_reassign_leads,
    create_manual_lead,
    reassign_lead,
)
from app.api.v1.endpoints.properties import (
    patch_tbl_property_status,
    post_tbl_property,
    put_tbl_property,
)
from app.api.v1.endpoints.public_website import (
    PublicPropertySubmitRequest,
    submit_public_property,
)
from app.models.identity import Department, Employee, Role
from app.models.leads import AssignmentRule, Lead
from app.models.messenger_session import TblMessengerSession
from app.models.notifications import StaffNotification
from app.models.properties import Property, TblProperty
from app.models.property_master import PincodeMaster
from app.schemas.property_schemas import PropertyPostRequest, QuickListingRequest
from app.schemas.tbl_property_schemas import (
    TblPropertyCreateRequest,
    TblPropertyStatusUpdateRequest,
    TblPropertyUpdateRequest,
)
from app.services.ai.agents.meta_lead_agent import MetaLeadAgent
from app.services.ai.orchestrator import AIOrchestrator
from app.services.ai.seller_draft_collector import SellerDraftCollector
from app.services.intake_service import IntakeService
from app.services.property_service import (
    create_property,
    create_quick_listing,
    create_tbl_property,
    update_tbl_property,
    update_tbl_property_status,
)
from app.services.verification_service import assign_verifier, verify_and_approve
from app.workers.sla_worker import process_sla_escalations
from tests.notif_test_utils import make_sqlite_async_session


class TestStaffNotificationTriggers(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.db = make_sqlite_async_session()
        self.staff = await self._seed_staff_and_masters()

    async def asyncTearDown(self) -> None:
        await self.db.close()
        self.db.engine.dispose()

    async def _seed_staff_and_masters(self) -> dict[str, Employee]:
        dept = Department(name="Sales & Verification", code="SALES_VERIF", is_active=True)
        self.db.add(dept)
        await self.db.flush()

        role_super_admin = Role(
            department_id=dept.id,
            name="Super Admin",
            code="SUPER_ADMIN",
            permissions={"leads": ["create", "reassign", "view_all"], "properties": ["view_all", "verify", "approve_reject"]},
            is_active=True,
        )
        role_manager = Role(
            department_id=dept.id,
            name="Sales Manager",
            code="SALES_MANAGER",
            permissions={"leads": ["create", "reassign", "view_all"]},
            is_active=True,
        )
        role_sales = Role(
            department_id=dept.id,
            name="Sales Executive",
            code="SALES_EXECUTIVE",
            permissions={"leads": ["create"], "properties": ["post_listing"]},
            is_active=True,
        )
        role_verifier = Role(
            department_id=dept.id,
            name="Verification Officer",
            code="VERIFICATION_OFFICER",
            permissions={"properties": ["verify"]},
            is_active=True,
        )
        self.db.add_all([role_super_admin, role_manager, role_sales, role_verifier])
        await self.db.flush()

        admin = Employee(
            employee_id="EMP-ADMIN-01",
            name="Super Admin",
            mobile="9829001001",
            department_id=dept.id,
            role_id=role_super_admin.id,
            is_active=True,
        )
        manager = Employee(
            employee_id="EMP-MGR-01",
            name="Sales Manager",
            mobile="9829001002",
            department_id=dept.id,
            role_id=role_manager.id,
            is_active=True,
            is_on_leave=True,  # keep auto-assign focused on active sales reps
        )
        sales1 = Employee(
            employee_id="EMP-SALES-01",
            name="Sales Rep One",
            mobile="9829001003",
            department_id=dept.id,
            role_id=role_sales.id,
            reporting_to="EMP-MGR-01",
            is_active=True,
        )
        sales2 = Employee(
            employee_id="EMP-SALES-02",
            name="Sales Rep Two",
            mobile="9829001004",
            department_id=dept.id,
            role_id=role_sales.id,
            reporting_to=None,  # tests SUPER_ADMIN escalation fallback when reporting_to is unset
            is_active=True,
        )
        verifier = Employee(
            employee_id="EMP-VERIF-01",
            name="Field Verifier",
            mobile="9829001005",
            department_id=dept.id,
            role_id=role_verifier.id,
            is_active=True,
        )
        self.db.add_all([admin, manager, sales1, sales2, verifier])
        self.db.add(
            PincodeMaster(
                pincode="301001",
                city="Alwar",
                district="Alwar",
                state="Rajasthan",
                is_serviceable=True,
            )
        )
        await self.db.commit()
        for emp in (admin, manager, sales1, sales2, verifier):
            await self.db.refresh(emp)

        return {
            "admin": admin,
            "manager": manager,
            "sales1": sales1,
            "sales2": sales2,
            "verifier": verifier,
        }

    async def _fetch_committed_notifications(self) -> list[StaffNotification]:
        """Read notifications from an independent session to verify rows are durably committed."""
        async with self.db.new_session() as verify_db:
            rows = (
                await verify_db.scalars(
                    select(StaffNotification).order_by(StaffNotification.id.asc())
                )
            ).all()
            return list(rows)

    async def test_property_manual_assign_via_status_patch_and_auto_assign_notifies_sales_rep(self) -> None:
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]

        # 1. create_tbl_property with assigned_user_id notifies sales1 once with integer propertyId
        created_prop = await create_tbl_property(
            TblPropertyCreateRequest(
                property_type=2,
                looking_type=1,
                looking_subcat_type=1,
                source_type=2,
                source_owner_name="Ramesh Gupta",
                source_owner_mobile="9829111222",
                assigned_user_id=sales1.id,
                sublocality_address="Vaishali Nagar",
                location="Vaishali Nagar, Alwar",
                pincode="301001",
                expected_price=4500000,
                transaction_type=1,
            ),
            db=self.db,
        )

        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].employee_id, sales1.employee_id)
        self.assertEqual(rows[0].category, "PROPERTY")
        self.assertEqual(rows[0].event_type, "PROPERTY_ASSIGNED")
        self.assertEqual(rows[0].target_screen, "PropertyForm")
        self.assertEqual(rows[0].target_id, str(created_prop.property_id))
        self.assertIsInstance(rows[0].payload_json["propertyId"], int)
        self.assertEqual(rows[0].payload_json["propertyId"], created_prop.property_id)
        self.assertEqual(rows[0].payload_json["mode"], "edit")
        self.assertEqual(rows[0].payload_json["channelId"], "propira_assignments")

        # 2. Saving unrelated status fields with unchanged assigned_user_id must NOT re-fire PROPERTY_ASSIGNED
        await update_tbl_property_status(
            created_prop.property_id,
            TblPropertyStatusUpdateRequest(
                assigned_user_id=sales1.id,
                placement="TOP",
                hide_images=1,
            ),
            db=self.db,
        )
        # Also saving unrelated fields via update_tbl_property with unchanged assigned_user_id must NOT re-fire
        await update_tbl_property(
            created_prop.property_id,
            TblPropertyUpdateRequest(
                assigned_user_id=sales1.id,
                description="Updated description without changing assignee",
            ),
            db=self.db,
        )
        rows_unchanged = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_unchanged), 1)

        # 3. Manual reassignment via update_tbl_property_status to sales2 fires PROPERTY_ASSIGNED for sales2
        await update_tbl_property_status(
            created_prop.property_id,
            TblPropertyStatusUpdateRequest(assigned_user_id=sales2.id),
            db=self.db,
        )
        rows_after_patch = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_after_patch), 2)
        self.assertEqual(rows_after_patch[1].employee_id, sales2.employee_id)
        self.assertEqual(rows_after_patch[1].event_type, "PROPERTY_ASSIGNED")
        self.assertEqual(rows_after_patch[1].payload_json["propertyId"], created_prop.property_id)

        # 4. Reassignment via update_tbl_property back to sales1 fires PROPERTY_ASSIGNED for sales1
        await update_tbl_property(
            created_prop.property_id,
            TblPropertyUpdateRequest(assigned_user_id=sales1.id),
            db=self.db,
        )
        rows_after_put = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_after_put), 3)
        self.assertEqual(rows_after_put[2].employee_id, sales1.employee_id)
        self.assertEqual(rows_after_put[2].event_type, "PROPERTY_ASSIGNED")

        # 5. Auto-assign via WhatsApp SellerDraftCollector notifies auto-assigned sales rep
        unassigned_draft = TblProperty(
            propertyid_no="OP-2027-90001",
            property_type=2,
            looking_type=1,
            sublocality_address="Scheme 2",
            source_owner_name="Draft Seller",
            source_owner_mobile="919829555111",
            verified_status=0,
            is_active=0,
            assigned_user_id=0,
        )
        self.db.add(unassigned_draft)
        await self.db.commit()

        collector = SellerDraftCollector(self.db)
        draft_res = await collector.process_seller_reply(
            mobile="919829555111",
            text="3 BHK, 1450 sq ft, 55 lakh, east facing",
        )
        self.assertIsNotNone(draft_res)

        rows_after_draft = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_after_draft), 4)
        self.assertEqual(rows_after_draft[3].event_type, "PROPERTY_ASSIGNED")
        self.assertIn(
            rows_after_draft[3].employee_id,
            {sales1.employee_id, sales2.employee_id},
        )
        self.assertEqual(rows_after_draft[3].payload_json["propertyId"], unassigned_draft.property_id)

        # 6. Auto-assign via AIOrchestrator._create_seller_draft notifies auto-assigned sales rep
        orchestrator = AIOrchestrator(self.db)
        session_obj = TblMessengerSession(
            psid="WHATSAPP:919829555222",
            intent="SELL",
            collected_data={},
            messages=[],
        )
        self.db.add(session_obj)
        await self.db.flush()
        orch_draft = await orchestrator._create_seller_draft(
            session_obj,
            {
                "owner_name": "Sunita Devi",
                "phone": "919829555222",
                "property_type": "Plot",
                "location": "Moti Dungri",
                "size_sqft": "1800",
                "expected_price_inr": 3600000,
            },
        )
        await self.db.commit()
        self.assertTrue(orch_draft["created"])

        rows_after_orch = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_after_orch), 5)
        self.assertEqual(rows_after_orch[4].event_type, "PROPERTY_ASSIGNED")
        self.assertEqual(rows_after_orch[4].payload_json["propertyId"], orch_draft["property_id"])

    async def test_public_property_submit_coalesces_sales_rep_and_admin_alerts(self) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]

        with patch(
            "app.api.v1.endpoints.public_website.cache_delete_prefix",
            new=AsyncMock(),
        ):
            res = await submit_public_property(
                payload=PublicPropertySubmitRequest(
                    property_type=2,
                    looking_type=1,
                    looking_subcat_type=1,
                    owner_name="Mahesh Khandelwal",
                    locality="Lajpat Nagar",
                    city="Alwar",
                    pincode="301001",
                    area="1350",
                    expected_price=4800000,
                    quick_submit=True,
                ),
                db=self.db,
                token_data={"mobile": "9829777888"},
            )

        self.assertTrue(res["submitted"])
        tbl_id = int(res["property_id"])

        rows = await self._fetch_committed_notifications()
        # Exactly 2 notifications: 1 PROPERTY_ASSIGNED to auto-assigned sales rep, 1 WEBSITE_PROPERTY_SUBMITTED to SUPER_ADMIN
        self.assertEqual(len(rows), 2)

        by_event = {r.event_type: r for r in rows}
        self.assertEqual(set(by_event.keys()), {"PROPERTY_ASSIGNED", "WEBSITE_PROPERTY_SUBMITTED"})

        sales_notif = by_event["PROPERTY_ASSIGNED"]
        self.assertIn(sales_notif.employee_id, {sales1.employee_id, sales2.employee_id})
        self.assertEqual(sales_notif.target_screen, "PropertyForm")
        self.assertEqual(sales_notif.payload_json["propertyId"], tbl_id)
        self.assertEqual(sales_notif.payload_json["mode"], "edit")

        admin_notif = by_event["WEBSITE_PROPERTY_SUBMITTED"]
        self.assertEqual(admin_notif.employee_id, admin.employee_id)
        self.assertNotEqual(admin_notif.employee_id, sales_notif.employee_id)
        self.assertEqual(admin_notif.target_screen, "PropertyVerification")
        self.assertEqual(admin_notif.payload_json["propertyId"], tbl_id)

    async def test_property_status_dedup_prevents_double_alert(self) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]

        tbl_prop = TblProperty(
            propertyid_no="OP-2027-00444",
            property_type=2,
            looking_type=1,
            looking_subcat_type=1,
            source_type=2,
            transaction_type=1,
            source_owner_name="Vikas Jain",
            source_owner_mobile="9829444555",
            sublocality_address="Arya Nagar",
            location="Arya Nagar, Alwar",
            pincode="301001",
            expected_price=6200000,
            assigned_user_id=sales1.id,
            verified_status=0,
            is_active=0,
        )
        legacy_prop = Property(
            property_id="OP-2027-00444",
            listing_type=2,
            category_code=1,
            sub_category_code=1,
            title="3 BHK Flat in Arya Nagar",
            pincode="301001",
            city="Alwar",
            locality="Arya Nagar",
            expected_price=6200000,
            owner_name="Vikas Jain",
            owner_mobile="9829444555",
            verified_status=0,
            is_live=False,
        )
        self.db.add_all([tbl_prop, legacy_prop])
        await self.db.commit()
        await self.db.refresh(tbl_prop)

        mock_send = AsyncMock(
            return_value={"sent": 1, "failed": 0, "skipped": False, "unregistered_tokens": []}
        )
        with patch(
            "app.services.notifications.staff_notification_service.fcm_gateway.send_to_tokens",
            mock_send,
        ):
            # Step 1: verify_and_approve runs first
            await verify_and_approve(
                property_id_or_code="OP-2027-00444",
                area_confirmed=True,
                photos_genuine_confirmed=True,
                ownership_confirmed=True,
                approver_emp_id=admin.employee_id,
                db=self.db,
            )

            # Step 2: update_tbl_property_status runs within 60s (just like PropertyVerificationScreen)
            await update_tbl_property_status(
                tbl_prop.property_id,
                TblPropertyStatusUpdateRequest(
                    verified_status=1,
                    document_submit=1,
                    verification_description="7-step verified",
                ),
                db=self.db,
            )
            await update_tbl_property_status(
                tbl_prop.property_id,
                TblPropertyStatusUpdateRequest(is_active=1),
                db=self.db,
            )

        rows = [
            r
            for r in await self._fetch_committed_notifications()
            if r.event_type == "PROPERTY_STATUS_CHANGED"
        ]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].employee_id, sales1.employee_id)
        self.assertEqual(rows[0].target_screen, "PropertyForm")
        self.assertEqual(rows[0].payload_json["propertyId"], tbl_prop.property_id)
        self.assertEqual(rows[0].payload_json["channelId"], "propira_alerts")
        self.assertTrue(rows[0].dedup_key.startswith(f"prop_status:{tbl_prop.property_id}:"))

    async def test_verification_assignment_and_portal_property_triggers(self) -> None:
        admin = self.staff["admin"]
        verifier = self.staff["verifier"]

        tbl_prop = TblProperty(
            propertyid_no="OP-2027-00555",
            property_type=2,
            looking_type=1,
            sublocality_address="Manu Marg",
            source_owner_name="Deepak Soni",
            source_owner_mobile="9829666111",
            expected_price=7500000,
        )
        legacy_prop = Property(
            property_id="OP-2027-00555",
            listing_type=2,
            category_code=1,
            sub_category_code=2,
            title="Villa in Manu Marg",
            pincode="301001",
            city="Alwar",
            expected_price=7500000,
            owner_name="Deepak Soni",
            owner_mobile="9829666111",
        )
        self.db.add_all([tbl_prop, legacy_prop])
        await self.db.commit()
        await self.db.refresh(tbl_prop)

        # Trigger #2: assign_verifier notifies verifier with resolved integer TblProperty.property_id
        await assign_verifier(
            property_id_or_code="OP-2027-00555",
            verifier_emp_id=verifier.employee_id,
            assigned_by=admin.employee_id,
            db=self.db,
        )

        # Trigger #4: create_property & create_quick_listing notify SUPER_ADMIN (unlinked legacy Property -> target_id is None)
        unlinked_portal = await create_property(
            PropertyPostRequest(
                listing_type=2,
                category_code=1,
                sub_category_code=1,
                title="2 BHK Apartment",
                pincode="301001",
                city="Alwar",
                expected_price=3200000,
                owner_name="Kiran Rao",
                owner_mobile="9829666222",
            ),
            db=self.db,
        )
        await create_quick_listing(
            QuickListingRequest(
                listing_type=2,
                category_code=1,
                sub_category_code=3,
                title="Residential Plot",
                pincode="301001",
                city="Alwar",
                expected_price=2100000,
                owner_name="Nitin Garg",
                owner_mobile="9829666333",
            ),
            db=self.db,
        )
        # Unlinked legacy Property assigned to verifier -> target_id is None and no propertyId key
        await assign_verifier(
            property_id_or_code=unlinked_portal.property_id,
            verifier_emp_id=verifier.employee_id,
            assigned_by=admin.employee_id,
            db=self.db,
        )

        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 4)

        verif_notif = rows[0]
        self.assertEqual(verif_notif.employee_id, verifier.employee_id)
        self.assertEqual(verif_notif.event_type, "PROPERTY_VERIFICATION_ASSIGNED")
        self.assertEqual(verif_notif.target_screen, "PropertyVerification")
        self.assertEqual(verif_notif.target_id, str(tbl_prop.property_id))
        self.assertEqual(verif_notif.payload_json["propertyId"], tbl_prop.property_id)

        self.assertEqual(rows[1].employee_id, admin.employee_id)
        self.assertEqual(rows[1].event_type, "WEBSITE_PROPERTY_SUBMITTED")
        self.assertEqual(rows[1].target_screen, "PropertyVerification")
        self.assertIsNone(rows[1].target_id)
        self.assertNotIn("propertyId", rows[1].payload_json or {})

        self.assertEqual(rows[2].employee_id, admin.employee_id)
        self.assertEqual(rows[2].event_type, "WEBSITE_PROPERTY_SUBMITTED")
        self.assertEqual(rows[2].target_screen, "PropertyVerification")
        self.assertIsNone(rows[2].target_id)
        self.assertNotIn("propertyId", rows[2].payload_json or {})

        self.assertEqual(rows[3].employee_id, verifier.employee_id)
        self.assertEqual(rows[3].event_type, "PROPERTY_VERIFICATION_ASSIGNED")
        self.assertEqual(rows[3].target_screen, "PropertyVerification")
        self.assertIsNone(rows[3].target_id)
        self.assertNotIn("propertyId", rows[3].payload_json or {})

    async def test_properties_endpoints_suppress_self_notifications_for_actor(self) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]
        verifier = self.staff["verifier"]

        # 1. Sales rep posting listing via POST /v1/properties/create (auto-sets assigned_user_id=sales1.id)
        # must NOT self-notify sales1 with PROPERTY_ASSIGNED
        create_res = await post_tbl_property(
            payload=TblPropertyCreateRequest(
                property_type=2,
                looking_type=1,
                looking_subcat_type=1,
                source_type=2,
                source_owner_name="Self Post Owner",
                source_owner_mobile="9829123123",
                assigned_user_id=0,
                sublocality_address="Scheme 8",
                location="Scheme 8, Alwar",
                pincode="301001",
                expected_price=3900000,
                transaction_type=1,
            ),
            db=self.db,
            actor=sales1,
        )
        prop_id = int(create_res["property_id"])
        self.assertEqual(await self._fetch_committed_notifications(), [])

        # 2. Sales2 reassigning property to themselves via PUT /v1/properties/tbl/{id} suppresses self-notification
        await put_tbl_property(
            id=prop_id,
            payload=TblPropertyUpdateRequest(assigned_user_id=sales2.id),
            db=self.db,
            actor=sales2,
        )
        self.assertEqual(await self._fetch_committed_notifications(), [])

        # 3. Admin reassigning property to sales1 via PATCH /v1/properties/tbl/{id}/status DOES notify sales1
        await patch_tbl_property_status(
            id=prop_id,
            payload=TblPropertyStatusUpdateRequest(assigned_user_id=sales1.id),
            db=self.db,
            actor=admin,
        )
        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].employee_id, sales1.employee_id)
        self.assertEqual(rows[0].event_type, "PROPERTY_ASSIGNED")

        # 4. Admin assigning a property to themselves and verifying it via PATCH /v1/properties/tbl/{id}/status
        # suppresses both self-PROPERTY_ASSIGNED and self-PROPERTY_STATUS_CHANGED
        await patch_tbl_property_status(
            id=prop_id,
            payload=TblPropertyStatusUpdateRequest(
                assigned_user_id=admin.id,
                verified_status=1,
            ),
            db=self.db,
            actor=admin,
        )
        self.assertEqual(len(await self._fetch_committed_notifications()), 1)

        # Whereas verifier approving status on a property assigned to sales2 DOES notify sales2
        prop2 = await create_tbl_property(
            TblPropertyCreateRequest(
                property_type=2,
                looking_type=1,
                looking_subcat_type=1,
                source_type=2,
                source_owner_name="Second Owner",
                source_owner_mobile="9829123124",
                assigned_user_id=sales2.id,
                sublocality_address="Scheme 10",
                location="Scheme 10, Alwar",
                pincode="301001",
                expected_price=4100000,
                transaction_type=1,
            ),
            db=self.db,
            actor_employee_id=admin.employee_id,
        )
        await patch_tbl_property_status(
            id=prop2.property_id,
            payload=TblPropertyStatusUpdateRequest(verified_status=1),
            db=self.db,
            actor=verifier,
        )
        rows_final = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_final), 3)
        self.assertEqual(rows_final[2].employee_id, sales2.employee_id)
        self.assertEqual(rows_final[2].event_type, "PROPERTY_STATUS_CHANGED")

    async def test_meta_lead_agent_intake_notifies_assigned_rep(self) -> None:
        sales1 = self.staff["sales1"]

        rule = AssignmentRule(
            name="Default Meta Ads Assignee",
            priority=1,
            is_active=True,
            target_type="EMPLOYEE",
            target_employee_id=sales1.employee_id,
        )
        self.db.add(rule)
        await self.db.commit()

        agent = MetaLeadAgent(self.db)
        with patch("app.services.sarvam_voice.conversion_service.schedule_outbound_ai_call"):
            res = await agent.process_meta_lead(
                {
                    "full_name": "Rohan Meta",
                    "mobile": "9829300099",
                    "city": "Alwar",
                    "locality": "Vaishali Nagar",
                },
                channel="META_LEAD_ADS",
            )
            self.assertTrue(res["created"])
            lead_id = res["lead_id"]

            # Duplicate Meta webhook for same mobile must NOT emit a second notification
            dup_res = await agent.process_meta_lead(
                {
                    "full_name": "Rohan Meta",
                    "mobile": "9829300099",
                    "city": "Alwar",
                },
                channel="META_LEAD_ADS",
            )
            self.assertTrue(dup_res["is_duplicate"])

        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].employee_id, sales1.employee_id)
        self.assertEqual(rows[0].category, "LEAD")
        self.assertEqual(rows[0].event_type, "LEAD_ASSIGNED")
        self.assertEqual(rows[0].target_screen, "LeadDetail")
        self.assertEqual(rows[0].target_id, lead_id)
        self.assertEqual(rows[0].payload_json["leadId"], lead_id)

    async def test_lead_intake_and_reassignment_notifies_assignee(self) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]

        intake = IntakeService()

        # 1. Automated intake notifies assigned rep once
        res1 = await intake.create_or_dedup_lead(
            db=self.db,
            source="WEBSITE_INQUIRY",
            full_name="Ankit Meena",
            mobile="9829300001",
            lead_type="BUYER",
            assigned_to=sales1.employee_id,
        )
        lead_id_1 = res1["lead_id"]
        self.assertIsNotNone(lead_id_1)

        # Duplicate intake for the same mobile must NOT fire a duplicate LEAD_ASSIGNED
        dup_res = await intake.create_or_dedup_lead(
            db=self.db,
            source="WEBSITE_INQUIRY",
            full_name="Ankit Meena",
            mobile="9829300001",
            lead_type="BUYER",
            assigned_to=sales1.employee_id,
        )
        self.assertTrue(dup_res["is_duplicate"])

        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].employee_id, sales1.employee_id)
        self.assertEqual(rows[0].category, "LEAD")
        self.assertEqual(rows[0].event_type, "LEAD_ASSIGNED")
        self.assertEqual(rows[0].target_screen, "LeadDetail")
        self.assertEqual(rows[0].target_id, lead_id_1)
        self.assertEqual(rows[0].payload_json["leadId"], lead_id_1)

        # 2. Manual lead creation notifies assigned rep
        manual_res = await create_manual_lead(
            payload=LeadCreateManual(
                contact_name="Pooja Rathore",
                mobile="9829300002",
                lead_type="BUY",
                assigned_to=sales1.employee_id,
            ),
            db=self.db,
            actor=admin,
        )
        lead_id_2 = manual_res["lead_unique_id"]

        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1].employee_id, sales1.employee_id)
        self.assertEqual(rows[1].event_type, "LEAD_ASSIGNED")
        self.assertEqual(rows[1].payload_json["leadId"], lead_id_2)

        # 3. Single lead reassign notifies new assignee with LEAD_REASSIGNED
        await reassign_lead(
            id=lead_id_1,
            payload=LeadAssignPatch(assigned_to=sales2.employee_id, remark="Area handover"),
            db=self.db,
            actor=admin,
        )
        # Re-submitting same assignee on single reassign should NOT double-notify
        await reassign_lead(
            id=lead_id_1,
            payload=LeadAssignPatch(assigned_to=sales2.employee_id, remark="No change"),
            db=self.db,
            actor=admin,
        )

        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[2].employee_id, sales2.employee_id)
        self.assertEqual(rows[2].event_type, "LEAD_REASSIGNED")
        self.assertEqual(rows[2].target_screen, "LeadDetail")
        self.assertEqual(rows[2].payload_json["leadId"], lead_id_1)

        # 4. Bulk lead reassign notifies target employee cleanly without double-notifying
        await bulk_reassign_leads(
            payload=LeadBulkReassign(
                lead_ids=[lead_id_2, lead_id_2],  # duplicate ID in list must not double-notify
                assigned_to=sales2.employee_id,
                remark="Team rebalance",
            ),
            db=self.db,
            actor=admin,
        )

        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 4)
        self.assertEqual(rows[3].employee_id, sales2.employee_id)
        self.assertEqual(rows[3].event_type, "LEAD_REASSIGNED")
        self.assertEqual(rows[3].payload_json["leadId"], lead_id_2)

    async def test_sla_worker_sends_rep_reminder_and_manager_escalation_once(self) -> None:
        admin = self.staff["admin"]
        manager = self.staff["manager"]
        sales1 = self.staff["sales1"]  # reporting_to = EMP-MGR-01
        sales2 = self.staff["sales2"]  # reporting_to = None -> fallback SUPER_ADMIN

        now = datetime.now(timezone.utc)

        lead_3h = Lead(
            lead_id="OB-2027-000801",
            full_name="Reminder Client",
            mobile="919829800001",
            stage="NEW",
            is_untouched=True,
            assigned_to=sales1.employee_id,
            untouched_timer_start=now - timedelta(hours=4),
        )
        lead_24h = Lead(
            lead_id="OB-2027-000802",
            full_name="Escalated 24h Client",
            mobile="919829800002",
            stage="NEW",
            is_untouched=True,
            assigned_to=sales1.employee_id,
            untouched_timer_start=now - timedelta(hours=26),
        )
        lead_hot = Lead(
            lead_id="OB-2027-000803",
            full_name="Hot Escalated Client",
            mobile="919829800003",
            stage="NEW",
            temperature="HOT",
            is_untouched=True,
            assigned_to=sales1.employee_id,
            untouched_timer_start=now - timedelta(hours=4),
        )
        lead_fallback = Lead(
            lead_id="OB-2027-000804",
            full_name="No Manager Fallback Client",
            mobile="919829800004",
            stage="NEW",
            is_untouched=True,
            assigned_to=sales2.employee_id,
            untouched_timer_start=now - timedelta(hours=26),
        )
        self.db.add_all([lead_3h, lead_24h, lead_hot, lead_fallback])
        await self.db.commit()

        # First SLA worker run
        first_res = await process_sla_escalations(db=self.db, bypass_quiet_hours=True)
        self.assertEqual(first_res["reminders_sent"], 1)
        self.assertEqual(first_res["escalations_sent"], 2)
        self.assertEqual(first_res["hot_escalations_sent"], 1)

        rows_first = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_first), 4)

        by_lead = {r.target_id: r for r in rows_first}

        # 3h untouched reminder -> assigned sales rep
        rem = by_lead["OB-2027-000801"]
        self.assertEqual(rem.employee_id, sales1.employee_id)
        self.assertEqual(rem.event_type, "SLA_UNTOUCHED_REMINDER")
        self.assertEqual(rem.target_screen, "LeadDetail")
        self.assertEqual(rem.payload_json["leadId"], "OB-2027-000801")
        self.assertEqual(rem.payload_json["channelId"], "propira_alerts")
        self.assertEqual(rem.dedup_key, "sla:SLA_UNTOUCHED_REMINDER:OB-2027-000801")

        # 24h untouched escalation -> reporting_to manager
        esc = by_lead["OB-2027-000802"]
        self.assertEqual(esc.employee_id, manager.employee_id)
        self.assertEqual(esc.event_type, "SLA_MANAGER_ESCALATION")
        self.assertEqual(esc.target_screen, "LeadDetail")
        self.assertEqual(esc.payload_json["leadId"], "OB-2027-000802")
        self.assertEqual(esc.payload_json["channelId"], "propira_alerts")
        self.assertEqual(esc.dedup_key, "sla:SLA_MANAGER_ESCALATION:OB-2027-000802")

        # HOT untouched > 3h escalation -> reporting_to manager
        hot = by_lead["OB-2027-000803"]
        self.assertEqual(hot.employee_id, manager.employee_id)
        self.assertEqual(hot.event_type, "SLA_HOT_LEAD_ESCALATION")
        self.assertEqual(hot.dedup_key, "sla:SLA_HOT_LEAD_ESCALATION:OB-2027-000803")

        # Rep without reporting_to -> fallback to SUPER_ADMIN
        fb = by_lead["OB-2027-000804"]
        self.assertEqual(fb.employee_id, admin.employee_id)
        self.assertEqual(fb.event_type, "SLA_MANAGER_ESCALATION")
        self.assertEqual(fb.dedup_key, "sla:SLA_MANAGER_ESCALATION:OB-2027-000804")

        # Second SLA worker run -> 0 duplicate notifications created via permanent dedup_key!
        await process_sla_escalations(db=self.db, bypass_quiet_hours=True)
        rows_second = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_second), 4)


if __name__ == "__main__":
    unittest.main()
