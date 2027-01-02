import logging
import importlib
from datetime import datetime, timezone
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession
from app.db.session import AsyncSessionLocal

logger = logging.getLogger(__name__)

MIGRATION_STEPS = [
    "app.db.migrations.0001_initial_schema",
    "app.db.migrations.0002_soft_delete_columns",
    "app.db.migrations.0003_seed_identity_and_roles",
    "app.db.migrations.0004_seed_property_masters",
    "app.db.migrations.0005_tbl_leads_schema",
    "app.db.migrations.0006_tbl_property_schema",
    "app.db.migrations.0007_tbl_property_amenities_column",
    "app.db.migrations.0008_tbl_blog_schema",
    "app.db.migrations.0009_ai_agents_safety_schema",
    "app.db.migrations.0010_franchise_network_schema",
    "app.db.migrations.0011_cp_4_tier_governance",
    "app.db.migrations.0012_link_cp_employee",
    "app.db.migrations.0013_website_forms_callback_schema",
    "app.db.migrations.0014_lead_customer_type",
    "app.db.migrations.0015_opportunities_schema",
    "app.db.migrations.0016_tbl_feedback",
    "app.db.migrations.0017_projects_module_schema",
    "app.db.migrations.0018_tbl_testimonials",
    "app.db.migrations.0019_tbl_property_facilities",
    "app.db.migrations.0020_property_hide_phone_associate",
    "app.db.migrations.0021_website_users_table",
    "app.db.migrations.0022_phase1_attribution_and_exports",
    "app.db.migrations.0023_phases_2_3_4_creator_cp_schema",
    "app.db.migrations.0024_tbl_website_pages",
    "app.db.migrations.0025_tbl_messenger_sessions",
    "app.db.migrations.0026_property_hide_images",
    "app.db.migrations.0027_website_users_profile_wishlist_alerts",
    "app.db.migrations.0028_website_user_notification_prefs",
    "app.db.migrations.0029_tbl_website_faqs",
    "app.db.migrations.0030_teams_and_assignment_rules",
    "app.db.migrations.0034_employee_token_version",
    "app.db.migrations.0031_sync_default_role_permissions",
    "app.db.migrations.0032_assignment_rule_budget_and_fallback",
    "app.db.migrations.0033_add_missing_roles",
    "app.db.migrations.0035_sync_sale_role_permissions",
    "app.db.migrations.0036_site_visits_table",
    "app.db.migrations.0043_sync_sales_property_permissions",
    "app.db.migrations.0044_property_placement_and_expiry",
    "app.db.migrations.0045_clean_slugs_and_whatsapp_live_test",
    "app.db.migrations.0046_owner_settings_branding_and_roles",
    "app.db.migrations.0047_website_user_avatar_url",
    "app.db.migrations.0048_propira_guide_agent_schema",
    "app.db.migrations.0049_tbl_ad_banners",
    "app.db.migrations.0050_seed_ad_banners",
    "app.db.migrations.0051_update_about_page_content",
    "app.db.migrations.0052_update_terms_of_use_header",
    "app.db.migrations.0053_update_privacy_policy_content",
    "app.db.migrations.0054_update_disclaimer_badge",
    "app.db.migrations.0055_update_grievance_header",
    "app.db.migrations.0056_tbl_whatsapp_messages",
    "app.db.migrations.0057_voice_call_logs",
    "app.db.migrations.0058_property_plot_dimensions",
    "app.db.migrations.0059_assignment_rule_category_and_access",
    "app.db.migrations.0060_widen_assignment_rule_multiselect",
    "app.db.migrations.0061_staff_push_notifications",
]


async def _run_migrations_locked(engine: AsyncEngine) -> None:
    # 1. Ensure schema_migrations ledger table exists
    async with engine.begin() as conn:
        await conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version VARCHAR(100) PRIMARY KEY,
                    applied_at TIMESTAMP NOT NULL
                )
                """
            )
        )

    # 2. Get list of already applied migrations
    async with engine.connect() as conn:
        res = await conn.execute(text("SELECT version FROM schema_migrations"))
        applied_versions = {row[0] for row in res.fetchall()}

    # 3. Apply pending migrations
    for module_path in MIGRATION_STEPS:
        version_name = module_path.split(".")[-1]
        if version_name in applied_versions:
            continue

        logger.info(f"Applying database migration: {version_name}")
        mod = importlib.import_module(module_path)

        # Run migration upgrade function
        if hasattr(mod, "upgrade"):
            if hasattr(mod, "requires_session") and mod.requires_session:
                async with AsyncSessionLocal() as session:
                    await mod.upgrade(session)
            else:
                await mod.upgrade(engine)

        # Record as applied (schema_migrations.applied_at is TIMESTAMP WITHOUT TIME ZONE)
        async with engine.begin() as conn:
            is_sqlite = "sqlite" in str(engine.url)
            if is_sqlite:
                await conn.execute(
                    text("INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (:ver, :at)"),
                    {"ver": version_name, "at": datetime.now(timezone.utc).replace(tzinfo=None)},
                )
            else:
                await conn.execute(
                    text(
                        "INSERT INTO schema_migrations (version, applied_at) VALUES (:ver, :at) "
                        "ON CONFLICT (version) DO NOTHING"
                    ),
                    {"ver": version_name, "at": datetime.now(timezone.utc).replace(tzinfo=None)},
                )
        logger.info(f"Migration {version_name} applied successfully.")


async def run_all_migrations(engine: AsyncEngine) -> None:
    """Executes all pending database migrations sequentially, serialized across workers."""
    is_sqlite = "sqlite" in str(engine.url)
    if is_sqlite:
        await _run_migrations_locked(engine)
        return

    # Serialize concurrent Gunicorn/Uvicorn worker startups in PostgreSQL using a session advisory lock.
    async with engine.connect() as lock_conn:
        await lock_conn.execute(text("SELECT pg_advisory_lock(88202601)"))
        try:
            await _run_migrations_locked(engine)
        finally:
            await lock_conn.execute(text("SELECT pg_advisory_unlock(88202601)"))
