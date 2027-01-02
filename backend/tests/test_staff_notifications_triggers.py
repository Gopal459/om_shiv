"""Integration tests for CRM Push Notification Triggers #1–#11."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from sqlalchemy import select

import app.db.base  # noqa: F401
from app.api.v1.endpoints.ai_webhooks import post_whatsapp_message
from app.api.v1.endpoints.franchise import PartnerCreateRequest, create_partner
from app.api.v1.endpoints.leads import (
    LeadAssignPatch,
    LeadBulkReassign,
    LeadCreateManual,
    LeadImportBulk,
    bulk_reassign_leads,
    create_manual_lead,
    import_bulk_leads,
    reassign_lead,
)
from app.api.v1.endpoints.projects import (
    ProjectLeadCreateRequest,
    ProjectLeadSubmitRequest,
    ProjectLeadTransferRequest,
    create_project_lead_manual,
    save_project_lead,
    transfer_project_lead,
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
from app.api.v1.endpoints.site_visits import (
    SiteVisitCreate,
    SiteVisitOutcomeUpdate,
    schedule_site_visit,
    update_site_visit_outcome,
)
from app.models.identity import Department, Employee, Role
from app.models.leads import AssignmentRule, Lead
from app.models.messenger_session import TblMessengerSession
from app.models.notifications import StaffDeviceToken, StaffNotification
from app.models.opportunities import TblOpportunity
from app.models.projects import TblProject
from app.models.properties import Property, TblProperty
from app.models.property_master import PincodeMaster
from app.schemas.property_schemas import PropertyPostRequest, QuickListingRequest
from app.schemas.tbl_property_schemas import (
    TblPropertyCreateRequest,
    TblPropertyStatusUpdateRequest,
    TblPropertyUpdateRequest,
)
from app.services.ai.agents.meta_lead_agent import MetaLeadAgent
from app.services.ai.agents.sales_assistant_agent import SalesAssistantAgent
from app.services.ai.orchestrator import AIOrchestrator
from app.services.ai.seller_draft_collector import SellerDraftCollector
from app.services.ai.tools import AIToolRegistry
from app.services.callback_service import callback_service
from app.services.intake_service import IntakeService
from app.services.opportunity_service import opportunity_service
from app.services.problem_service import problem_service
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

    async def test_bulk_reassign_and_bulk_import_coalesce_more_than_three_leads_into_summary(
        self,
    ) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]

        # Create 5 leads initially assigned to sales1
        lead_ids: list[str] = []
        for idx in range(1, 6):
            res = await create_manual_lead(
                payload=LeadCreateManual(
                    contact_name=f"Batch Buyer {idx}",
                    mobile=f"982931000{idx}",
                    lead_type="BUY",
                    assigned_to=sales1.employee_id,
                ),
                db=self.db,
                actor=admin,
            )
            lead_ids.append(res["lead_unique_id"])

        baseline_rows = await self._fetch_committed_notifications()
        self.assertEqual(len(baseline_rows), 5)

        # Bulk reassign of 5 leads (>3) to sales2 -> produces 1 coalesced LeadsTab summary notification
        await bulk_reassign_leads(
            payload=LeadBulkReassign(
                lead_ids=lead_ids,
                assigned_to=sales2.employee_id,
                remark="High-volume territory transfer",
            ),
            db=self.db,
            actor=admin,
        )

        rows_after_bulk_reassign = await self._fetch_committed_notifications()
        new_reassign_notifs = rows_after_bulk_reassign[len(baseline_rows) :]
        self.assertEqual(len(new_reassign_notifs), 1)
        summary_notif = new_reassign_notifs[0]
        self.assertEqual(summary_notif.employee_id, sales2.employee_id)
        self.assertEqual(summary_notif.category, "LEAD")
        self.assertEqual(summary_notif.event_type, "LEAD_BULK_ASSIGNED")
        self.assertEqual(summary_notif.target_screen, "LeadsTab")
        self.assertEqual(summary_notif.title, "5 Leads Assigned to You")
        self.assertEqual(summary_notif.payload_json["count"], 5)
        self.assertEqual(len(summary_notif.payload_json["leadIds"]), 5)

        # Bulk import of 5 leads (>3) routed via AssignmentRule to sales1 -> produces 1 coalesced LeadsTab summary notification
        self.db.add(
            AssignmentRule(
                name="Bulk Import Default Assignee",
                priority=1,
                is_active=True,
                target_type="EMPLOYEE",
                target_employee_id=sales1.employee_id,
            )
        )
        await self.db.commit()

        import_res = await import_bulk_leads(
            payload=LeadImportBulk(
                leads=[
                    {
                        "contact_name": f"Imported Prospect {i}",
                        "mobile": f"982932000{i}",
                        "lead_type": "BUY",
                    }
                    for i in range(1, 6)
                ]
            ),
            db=self.db,
            actor=admin,
        )
        self.assertEqual(import_res["imported_count"], 5)

        rows_after_import = await self._fetch_committed_notifications()
        new_import_notifs = rows_after_import[len(rows_after_bulk_reassign) :]
        self.assertEqual(len(new_import_notifs), 1)
        imp_summary = new_import_notifs[0]
        self.assertEqual(imp_summary.employee_id, sales1.employee_id)
        self.assertEqual(imp_summary.category, "LEAD")
        self.assertEqual(imp_summary.event_type, "LEAD_BULK_ASSIGNED")
        self.assertEqual(imp_summary.target_screen, "LeadsTab")
        self.assertEqual(imp_summary.title, "5 Leads Assigned to You")
        self.assertEqual(imp_summary.payload_json["count"], 5)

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

    async def test_opportunity_create_and_transfer_notifies_assignee(self) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]

        # 1. Self-created opportunity assigned to actor itself suppresses self-notification
        await opportunity_service.create_opportunity(
            self.db,
            sales1,
            contact_name="Self Opportunity Client",
            mobile="9829610001",
            assigned_to=sales1.employee_id,
        )
        self.assertEqual(await self._fetch_committed_notifications(), [])

        # 2. Admin creating opportunity assigned to sales1 notifies sales1 with integer opportunityId
        opp = await opportunity_service.create_opportunity(
            self.db,
            admin,
            contact_name="Rajesh Agarwal",
            mobile="9829610002",
            property_type=2,
            looking_type=1,
            budget_from=4000000,
            budget_to=6000000,
            assigned_to=sales1.employee_id,
        )
        opp_id = int(opp["opportunity_id"])

        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].employee_id, sales1.employee_id)
        self.assertEqual(rows[0].category, "OPPORTUNITY")
        self.assertEqual(rows[0].event_type, "OPPORTUNITY_ASSIGNED")
        self.assertEqual(rows[0].target_screen, "OpportunitiesTab")
        self.assertEqual(rows[0].target_id, str(opp_id))
        self.assertIsInstance(rows[0].payload_json["opportunityId"], int)
        self.assertEqual(rows[0].payload_json["opportunityId"], opp_id)
        self.assertEqual(rows[0].payload_json["channelId"], "propira_assignments")

        # 2b. Routine admin edit via update_opportunity must NOT emit an extra OPPORTUNITY_ASSIGNED
        await opportunity_service.update_opportunity(
            self.db,
            admin,
            opp_id,
            fields={"budget_to": 6500000, "remark": "Updated max budget"},
        )
        rows_after_update = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_after_update), 1)

        # 3. Transferring opportunity to sales2 notifies sales2 with OPPORTUNITY_TRANSFERRED
        await opportunity_service.transfer_opportunity(
            self.db,
            admin,
            opp_id,
            assigned_to=sales2.employee_id,
            remark="Handover to closing specialist",
        )
        # Re-submitting transfer to same assignee without change must NOT double-notify
        await opportunity_service.transfer_opportunity(
            self.db,
            admin,
            opp_id,
            assigned_to=sales2.employee_id,
            remark="No assignee change",
        )

        rows_after_transfer = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_after_transfer), 2)
        self.assertEqual(rows_after_transfer[1].employee_id, sales2.employee_id)
        self.assertEqual(rows_after_transfer[1].category, "OPPORTUNITY")
        self.assertEqual(rows_after_transfer[1].event_type, "OPPORTUNITY_TRANSFERRED")
        self.assertEqual(rows_after_transfer[1].target_screen, "OpportunitiesTab")
        self.assertEqual(rows_after_transfer[1].payload_json["opportunityId"], opp_id)

    async def test_site_visit_schedule_notifies_agent(self) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]

        lead = Lead(
            lead_id="OB-2027-000901",
            full_name="Meera Joshi",
            mobile="919829900101",
            stage="CONTACTED",
            assigned_to=sales1.employee_id,
        )
        self.db.add(lead)
        await self.db.commit()

        # 1. Sales1 scheduling visit for themselves on their own lead suppresses self-notification
        await schedule_site_visit(
            payload=SiteVisitCreate(
                lead_id=lead.lead_id,
                property_id="OP-2027-00101",
                property_title="3 BHK Vaishali",
                agent_id=sales1.employee_id,
                scheduled_date="2027-01-10",
                scheduled_time="11:00",
            ),
            db=self.db,
            actor=sales1,
        )
        self.assertEqual(await self._fetch_committed_notifications(), [])

        # 2. Admin scheduling visit with field agent sales2 on sales1's lead notifies BOTH sales2 and sales1
        visit_res = await schedule_site_visit(
            payload=SiteVisitCreate(
                lead_id=lead.lead_id,
                property_id="OP-2027-00102",
                property_title="Villa in Scheme 2",
                agent_id=sales2.employee_id,
                scheduled_date="2027-01-12",
                scheduled_time="15:30",
            ),
            db=self.db,
            actor=admin,
        )
        visit_id = int(visit_res["id"])

        rows = await self._fetch_committed_notifications()
        self.assertEqual(len(rows), 2)
        self.assertEqual({r.employee_id for r in rows}, {sales1.employee_id, sales2.employee_id})
        for r in rows:
            self.assertEqual(r.category, "SITE_VISIT")
            self.assertEqual(r.event_type, "SITE_VISIT_SCHEDULED")
            self.assertEqual(r.target_screen, "SiteVisits")
            self.assertEqual(r.payload_json["channelId"], "propira_assignments")

        # 3. Field agent sales2 updating visit outcome notifies lead owner sales1 (suppressing self-alert for sales2)
        await update_site_visit_outcome(
            visit_id=visit_id,
            payload=SiteVisitOutcomeUpdate(
                status="COMPLETED",
                outcome="Client liked property",
                notes="Ready for price discussion",
            ),
            db=self.db,
            actor=sales2,
        )

        rows_after_outcome = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_after_outcome), 3)
        self.assertEqual(rows_after_outcome[2].employee_id, sales1.employee_id)
        self.assertEqual(rows_after_outcome[2].category, "SITE_VISIT")
        self.assertEqual(rows_after_outcome[2].event_type, "SITE_VISIT_UPDATED")
        self.assertEqual(rows_after_outcome[2].target_screen, "SiteVisits")

    async def test_website_inquiry_coalescing_skips_duplicate_when_auto_converted_to_lead_and_routes_problem_franchise(
        self,
    ) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]
        verifier = self.staff["verifier"]

        # Seed default lead assignment rule targeting sales1
        self.db.add(
            AssignmentRule(
                name="Website Lead Rule",
                priority=1,
                is_active=True,
                target_type="EMPLOYEE",
                target_employee_id=sales1.employee_id,
            )
        )
        tbl_prop = TblProperty(
            propertyid_no="OP-2027-00777",
            property_type=2,
            looking_type=1,
            sublocality_address="Lajpat Nagar",
            source_owner_name="Prop Owner",
            source_owner_mobile="9829100777",
            expected_price=5000000,
        )
        self.db.add(tbl_prop)
        await self.db.commit()
        await self.db.refresh(tbl_prop)

        intake = IntakeService()

        # 1. General inquiry (CONTACT_US) auto-converts to Lead -> fires LEAD_ASSIGNED only (NO duplicate WEBSITE_INQUIRY_RECEIVED)
        inq_contact = await intake.create_website_inquiry(
            db=self.db,
            inquiry_type="CONTACT_US",
            full_name="Gaurav Verma",
            mobile="9829620001",
            email="gaurav@example.com",
            details={"message": "Looking for 3 BHK"},
        )
        self.assertTrue(inq_contact.is_converted)

        rows_step1 = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_step1), 1)
        self.assertEqual(rows_step1[0].employee_id, sales1.employee_id)
        self.assertEqual(rows_step1[0].event_type, "LEAD_ASSIGNED")

        # 2. Unconverted general inquiry (e.g. NEWSLETTER with suppressed/placeholder mobile) -> fires WEBSITE_INQUIRY_RECEIVED
        inq_unconv = await intake.create_website_inquiry(
            db=self.db,
            inquiry_type="NEWSLETTER",
            full_name="Newsletter Subscriber",
            mobile="",
            email="reader@example.com",
        )
        self.assertFalse(inq_unconv.is_converted)

        rows_step2 = await self._fetch_committed_notifications()
        unconv_notifs = [r for r in rows_step2 if r.event_type == "WEBSITE_INQUIRY_RECEIVED"]
        self.assertGreaterEqual(len(unconv_notifs), 1)
        self.assertIn(admin.employee_id, {r.employee_id for r in unconv_notifs})
        self.assertEqual(unconv_notifs[0].category, "WEBSITE_FORM")
        self.assertEqual(unconv_notifs[0].target_screen, "WebsiteForms")
        self.assertEqual(unconv_notifs[0].payload_json["initialTab"], "inquiries")

        # 3. PROBLEM_REPORT routes to PROBLEM_REPORTED (WebsiteForms, initialTab="problems") to verifier
        count_before_prob = len(rows_step2)
        inq_prob = await intake.create_website_inquiry(
            db=self.db,
            inquiry_type="PROBLEM_REPORT",
            full_name="Tarun Bansal",
            mobile="9829620003",
            details={"property_code": "OP-2027-00777", "description": "Wrong map pin"},
        )
        rows_step3 = await self._fetch_committed_notifications()
        new_prob_notifs = rows_step3[count_before_prob:]
        self.assertEqual(len(new_prob_notifs), 1)
        self.assertEqual(new_prob_notifs[0].employee_id, verifier.employee_id)
        self.assertEqual(new_prob_notifs[0].category, "WEBSITE_FORM")
        self.assertEqual(new_prob_notifs[0].event_type, "PROBLEM_REPORTED")
        self.assertEqual(new_prob_notifs[0].target_screen, "WebsiteForms")
        self.assertEqual(new_prob_notifs[0].payload_json["initialTab"], "problems")

        # Triage reassignment of problem report by admin to sales2 notifies sales2
        await problem_service.update_problem_triage(
            self.db,
            admin,
            inq_prob.id,
            assigned_to=sales2.employee_id,
        )
        rows_after_triage = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_after_triage), len(rows_step3) + 1)
        self.assertEqual(rows_after_triage[-1].employee_id, sales2.employee_id)
        self.assertEqual(rows_after_triage[-1].event_type, "PROBLEM_REPORTED")
        self.assertEqual(rows_after_triage[-1].payload_json["initialTab"], "problems")

        # 4. FRANCHISEE_REQUEST routes to FRANCHISE_APPLICATION_RECEIVED (Franchise)
        count_before_franch = len(rows_after_triage)
        await intake.create_website_inquiry(
            db=self.db,
            inquiry_type="FRANCHISEE_REQUEST",
            full_name="Manoj Shekhawat",
            mobile="9829620004",
            details={"city": "Jaipur"},
        )
        rows_step4 = await self._fetch_committed_notifications()
        new_franch_notifs = rows_step4[count_before_franch:]
        self.assertEqual(len(new_franch_notifs), 1)
        self.assertEqual(new_franch_notifs[0].employee_id, admin.employee_id)
        self.assertEqual(new_franch_notifs[0].category, "FRANCHISE")
        self.assertEqual(new_franch_notifs[0].event_type, "FRANCHISE_APPLICATION_RECEIVED")
        self.assertEqual(new_franch_notifs[0].target_screen, "Franchise")

        # 5. Callback coalescing: property-linked callback auto-creates Lead for sales1 -> fires LEAD_ASSIGNED only!
        count_before_prop_cb = len(rows_step4)
        prop_cb = await callback_service.create_callback(
            self.db,
            name="Kavita Nair",
            mobile_number="9829620005",
            property_id=tbl_prop.property_id,
            property_code=tbl_prop.propertyid_no,
            message="Interested in site visit",
        )
        self.assertIsNotNone(prop_cb.converted_lead_id)
        rows_step5 = await self._fetch_committed_notifications()
        prop_cb_notifs = rows_step5[count_before_prop_cb:]
        self.assertEqual(len(prop_cb_notifs), 1)
        self.assertEqual(prop_cb_notifs[0].employee_id, sales1.employee_id)
        self.assertEqual(prop_cb_notifs[0].event_type, "LEAD_ASSIGNED")

        # 6. Plain callback (no property) -> fires CALLBACK_RECEIVED, and transfer_callback fires CALLBACK_TRANSFERRED
        count_before_plain_cb = len(rows_step5)
        plain_cb = await callback_service.create_callback(
            self.db,
            name="Suresh Yadav",
            mobile_number="9829620006",
            assigned_user_id=sales1.employee_id,
            message="Please call back after 5 PM",
        )
        rows_step6 = await self._fetch_committed_notifications()
        plain_cb_notifs = rows_step6[count_before_plain_cb:]
        self.assertEqual(len(plain_cb_notifs), 1)
        self.assertEqual(plain_cb_notifs[0].employee_id, sales1.employee_id)
        self.assertEqual(plain_cb_notifs[0].event_type, "CALLBACK_RECEIVED")
        self.assertEqual(plain_cb_notifs[0].target_screen, "WebsiteForms")
        self.assertEqual(plain_cb_notifs[0].payload_json["initialTab"], "callbacks")

        await callback_service.transfer_callback(
            self.db,
            admin,
            plain_cb.callback_id,
            assigned_user_id=sales2.employee_id,
            remark="Shift handover",
        )
        rows_step7 = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_step7), len(rows_step6) + 1)
        self.assertEqual(rows_step7[-1].employee_id, sales2.employee_id)
        self.assertEqual(rows_step7[-1].event_type, "CALLBACK_TRANSFERRED")
        self.assertEqual(rows_step7[-1].target_screen, "WebsiteForms")
        self.assertEqual(rows_step7[-1].payload_json["initialTab"], "callbacks")

    async def test_whatsapp_inbound_notifies_assigned_rep_and_coalesces_5m_burst_while_ignoring_untracked_mobile(
        self,
    ) -> None:
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]

        tracked_lead = Lead(
            lead_id="OB-2027-000950",
            full_name="Priya Khandelwal",
            mobile="919829700001",
            stage="CONTACTED",
            assigned_to=sales1.employee_id,
        )
        tracked_opp = TblOpportunity(
            opportunity_code="OPP-2027-000950",
            contact_name="Nikhil Mathur",
            mobile="919829700002",
            assigned_to=sales2.employee_id,
            created_by=sales2.employee_id,
        )
        device_tok = StaffDeviceToken(
            employee_id=sales1.employee_id,
            fcm_token="tok-sales1-whatsapp-test",
            platform="android",
            is_active=True,
        )
        self.db.add_all([tracked_lead, tracked_opp, device_tok])
        await self.db.commit()

        def _make_wa_request(body_dict: dict) -> MagicMock:
            req = MagicMock()
            req.headers = {}
            req.body = AsyncMock(return_value=json.dumps(body_dict).encode("utf-8"))
            return req

        mock_send = AsyncMock(
            return_value={"sent": 1, "failed": 0, "skipped": False, "unregistered_tokens": []}
        )
        with (
            patch(
                "app.api.v1.endpoints.ai_webhooks.WhatsAppAgent.handle_incoming_message",
                new=AsyncMock(return_value={"status": "SUCCESS", "reply_text": None}),
            ),
            patch(
                "app.api.v1.endpoints.ai_webhooks.whatsapp_gateway.mark_as_read",
                new=AsyncMock(),
            ),
            patch(
                "app.services.notifications.staff_notification_service.fcm_gateway.send_to_tokens",
                mock_send,
            ),
        ):
            # 1. Untracked mobile -> completely ignored (no SUPER_ADMIN spam!)
            await post_whatsapp_message(
                request=_make_wa_request(
                    {"mobile": "919829999888", "text": "Hello bot, show properties", "wamid": "wamid.untracked.1"}
                ),
                db=self.db,
            )
            self.assertEqual(await self._fetch_committed_notifications(), [])
            self.assertEqual(mock_send.await_count, 0)

            # 2. Tracked Lead mobile -> notifies sales1 on propira_messages channel
            await post_whatsapp_message(
                request=_make_wa_request(
                    {"mobile": "+91 98297 00001", "text": "Hi, can we visit today?", "wamid": "wamid.tracked.1"}
                ),
                db=self.db,
            )
            rows_first = await self._fetch_committed_notifications()
            self.assertEqual(len(rows_first), 1)
            self.assertEqual(rows_first[0].employee_id, sales1.employee_id)
            self.assertEqual(rows_first[0].category, "WHATSAPP")
            self.assertEqual(rows_first[0].event_type, "WHATSAPP_INBOUND_MESSAGE")
            self.assertEqual(rows_first[0].target_screen, "WhatsAppInbox")
            self.assertEqual(rows_first[0].payload_json["mobile"], "9829700001")
            self.assertEqual(rows_first[0].payload_json["channelId"], "propira_messages")
            self.assertEqual(rows_first[0].dedup_key, "wa_in:9829700001")
            self.assertEqual(mock_send.await_count, 1)

            # 3. Second burst message within 300s -> coalesces existing unread row without re-pushing FCM!
            await post_whatsapp_message(
                request=_make_wa_request(
                    {"mobile": "919829700001", "text": "5 PM works best for me", "wamid": "wamid.tracked.2"}
                ),
                db=self.db,
            )
            rows_burst = await self._fetch_committed_notifications()
            self.assertEqual(len(rows_burst), 1)
            self.assertIn("5 PM works best for me", rows_burst[0].body)
            self.assertEqual(mock_send.await_count, 1)

            # 3b. Rep opens/marks the WhatsApp notification as read -> subsequent reply within 5 minutes
            # MUST create a brand-new unread notification AND trigger a fresh FCM push!
            notif_to_read = await self.db.get(StaffNotification, rows_burst[0].id)
            assert notif_to_read is not None
            notif_to_read.is_read = True
            notif_to_read.read_at = datetime.now(timezone.utc)
            await self.db.commit()

            await post_whatsapp_message(
                request=_make_wa_request(
                    {
                        "mobile": "919829700001",
                        "text": "Also please share exact Google Maps pin",
                        "wamid": "wamid.tracked.3",
                    }
                ),
                db=self.db,
            )
            rows_after_read = await self._fetch_committed_notifications()
            self.assertEqual(len(rows_after_read), 2)
            self.assertTrue(rows_after_read[0].is_read)
            self.assertFalse(rows_after_read[1].is_read)
            self.assertEqual(rows_after_read[1].employee_id, sales1.employee_id)
            self.assertEqual(rows_after_read[1].event_type, "WHATSAPP_INBOUND_MESSAGE")
            self.assertIn("Also please share exact Google Maps pin", rows_after_read[1].body)
            self.assertEqual(mock_send.await_count, 2)

            # 4. Tracked Opportunity mobile -> notifies sales2
            await post_whatsapp_message(
                request=_make_wa_request(
                    {"mobile": "9829700002", "text": "Please send brochure PDF", "wamid": "wamid.opp.1"}
                ),
                db=self.db,
            )
            rows_opp = await self._fetch_committed_notifications()
            self.assertEqual(len(rows_opp), 3)
            self.assertEqual(rows_opp[2].employee_id, sales2.employee_id)
            self.assertEqual(rows_opp[2].payload_json["mobile"], "9829700002")

    async def test_ai_hitl_approval_staging_notifies_admins(self) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]

        lead = Lead(
            lead_id="OB-2027-000960",
            full_name="Arjun Kapoor",
            mobile="919829760001",
            stage="NEGOTIATION",
            assigned_to=sales1.employee_id,
        )
        self.db.add(lead)
        await self.db.commit()

        # 1. Direct AIToolRegistry.stage_sensitive_action notifies SUPER_ADMIN
        tools = AIToolRegistry(self.db)
        approval_id_1 = await tools.stage_sensitive_action(
            agent_name="lead_qualification",
            lead_id=lead.lead_id,
            action_type="STAGE_CHANGE_LOST",
            payload={"reason": "Budget mismatch"},
            db=self.db,
        )
        rows_1 = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_1), 1)
        self.assertEqual(rows_1[0].employee_id, admin.employee_id)
        self.assertEqual(rows_1[0].category, "AI_AGENT")
        self.assertEqual(rows_1[0].event_type, "AI_APPROVAL_REQUIRED")
        self.assertEqual(rows_1[0].target_screen, "AIAgents")
        self.assertEqual(rows_1[0].target_id, approval_id_1)
        self.assertEqual(rows_1[0].payload_json["initialTab"], "approvals")
        self.assertEqual(rows_1[0].payload_json["channelId"], "propira_messages")

        # 2. SalesAssistantAgent.request_stage_update notifies SUPER_ADMIN once (no double alert!)
        assistant = SalesAssistantAgent(self.db)
        approval_id_2 = await assistant.request_stage_update(
            lead_id=lead.lead_id,
            new_stage="WON",
            reason="Token received",
        )
        rows_2 = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_2), 2)
        self.assertEqual(rows_2[1].employee_id, admin.employee_id)
        self.assertEqual(rows_2[1].event_type, "AI_APPROVAL_REQUIRED")
        self.assertEqual(rows_2[1].target_screen, "AIAgents")
        self.assertEqual(rows_2[1].target_id, approval_id_2)
        self.assertEqual(rows_2[1].payload_json["initialTab"], "approvals")
        self.assertEqual(rows_2[1].payload_json["channelId"], "propira_messages")

    async def test_project_lead_and_franchise_enquiry_notify_staff(self) -> None:
        admin = self.staff["admin"]
        sales1 = self.staff["sales1"]
        sales2 = self.staff["sales2"]

        proj = TblProject(
            segment=1,
            project_name="Om Shiv Heights",
            project_slug="om-shiv-heights",
            builder_id=sales1.id,
            builder_name=sales1.name,
            builder_mobile="9829001003",
            city="Alwar",
            location="Alwar Bypass",
            reference_images=["/img1.webp", "/img2.webp", "/img3.webp"],
            is_active=1,
        )
        self.db.add(proj)
        await self.db.commit()
        await self.db.refresh(proj)

        # 1. Public project enquiry notifies assigned builder/rep (sales1)
        pub_res = await save_project_lead(
            payload=ProjectLeadSubmitRequest(
                project_id=proj.project_id,
                contact_name="Vivek Oberoi",
                contact_mobile="9829650001",
                contact_email="vivek@example.com",
            ),
            db=self.db,
        )
        rows_1 = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_1), 1)
        self.assertEqual(rows_1[0].employee_id, sales1.employee_id)
        self.assertEqual(rows_1[0].category, "PROJECT")
        self.assertEqual(rows_1[0].event_type, "PROJECT_ENQUIRY_RECEIVED")
        self.assertEqual(rows_1[0].target_screen, "ProjectLeads")
        self.assertEqual(rows_1[0].target_id, pub_res["lead_code"])

        # 2. Manual project lead creation by admin for sales2 notifies sales2
        manual_proj_lead = await create_project_lead_manual(
            payload=ProjectLeadCreateRequest(
                project_id=proj.project_id,
                contact_name="Sneha Agarwal",
                contact_mobile="9829650002",
                assigned_user_id=sales2.id,
            ),
            db=self.db,
            actor_emp_id=admin.employee_id,
        )
        rows_2 = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_2), 2)
        self.assertEqual(rows_2[1].employee_id, sales2.employee_id)
        self.assertEqual(rows_2[1].event_type, "PROJECT_ENQUIRY_RECEIVED")
        self.assertEqual(rows_2[1].target_screen, "ProjectLeads")

        # 3. Transferring project lead to sales1 notifies sales1
        await transfer_project_lead(
            lead_id=manual_proj_lead["id"],
            payload=ProjectLeadTransferRequest(
                assigned_user_id=sales1.id,
                note="Builder desk transfer",
            ),
            db=self.db,
            actor_emp_id=admin.employee_id,
        )
        rows_3 = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_3), 3)
        self.assertEqual(rows_3[2].employee_id, sales1.employee_id)
        self.assertEqual(rows_3[2].event_type, "PROJECT_ENQUIRY_RECEIVED")
        self.assertEqual(rows_3[2].target_screen, "ProjectLeads")

        # 4. Franchise channel partner registration notifies SUPER_ADMIN with FRANCHISE_APPLICATION_RECEIVED
        partner_res = await create_partner(
            payload=PartnerCreateRequest(
                cp_type="BROKER_CP",
                full_name="Ashok Associates",
                company_name="Ashok Realty",
                mobile="9829650099",
                city="Alwar",
            ),
            db=self.db,
        )
        rows_4 = await self._fetch_committed_notifications()
        self.assertEqual(len(rows_4), 4)
        self.assertEqual(rows_4[3].employee_id, admin.employee_id)
        self.assertEqual(rows_4[3].category, "FRANCHISE")
        self.assertEqual(rows_4[3].event_type, "FRANCHISE_APPLICATION_RECEIVED")
        self.assertEqual(rows_4[3].target_screen, "Franchise")
        self.assertEqual(rows_4[3].target_id, partner_res["partner_code"])


if __name__ == "__main__":
    unittest.main()
