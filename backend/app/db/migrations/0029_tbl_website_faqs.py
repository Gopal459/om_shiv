"""Migration 0029: Create tbl_website_faqs table with default Propira FAQs."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False

_DEFAULT_FAQS = [
    (
        "General",
        "How does Propira verify properties in Alwar?",
        "Our local Alwar verification team checks ownership documents (Registry, Patta, UIT, RIICO), conducts on-site visits or video verification, and confirms pricing before marking any listing as Verified.",
        1,
    ),
    (
        "Posting Property",
        "How can I post my property on Propira?",
        "Click 'Post Property' in the top bar or from your Dashboard. Use Quick-Post in under 30 seconds or complete all 3 steps with photos, map pin, and specifications. Our team verifies and publishes listings within 24 hours.",
        2,
    ),
    (
        "Buying & Renting",
        "Are there any hidden brokerage charges on Owner listings?",
        "Direct Owner listings on Propira connect you directly with the property owner. Any applicable service or advisory fee for assisted deals is clearly communicated upfront.",
        3,
    ),
    (
        "Alerts & Shortlist",
        "How do Property Requirement Alerts work?",
        "Go to Dashboard -> Enter Your Requirement, enter your preferred locality, property type, and budget. Whenever a matching verified listing goes live, we notify you via WhatsApp and in your Dashboard.",
        4,
    ),
    (
        "Legal & Loans",
        "Does Propira assist with Home Loans and Registry?",
        "Yes, Propira offers dedicated Home Loan assistance, legal title verification, and property valuation services across Alwar, Neemrana, Bhiwadi, and Tapukara.",
        5,
    ),
]


async def upgrade(engine: AsyncEngine) -> None:
    """Create tbl_website_faqs idempotently and seed starter FAQs if empty."""
    is_pg = engine.dialect.name.startswith("postgres")
    create_sql = (
        """
        CREATE TABLE IF NOT EXISTS tbl_website_faqs (
            id SERIAL PRIMARY KEY,
            question VARCHAR(400) NOT NULL,
            answer TEXT NOT NULL,
            category VARCHAR(80) NOT NULL DEFAULT 'General',
            sort_order INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """
        if is_pg
        else """
        CREATE TABLE IF NOT EXISTS tbl_website_faqs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            question VARCHAR(400) NOT NULL,
            answer TEXT NOT NULL,
            category VARCHAR(80) NOT NULL DEFAULT 'General',
            sort_order INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    async with engine.begin() as conn:
        await conn.execute(text(create_sql))
        cnt = (await conn.execute(text("SELECT COUNT(*) FROM tbl_website_faqs"))).scalar() or 0
        if cnt == 0:
            for cat, q, a, order in _DEFAULT_FAQS:
                await conn.execute(
                    text(
                        "INSERT INTO tbl_website_faqs (category, question, answer, sort_order, is_active) "
                        "VALUES (:cat, :q, :a, :ord, 1)"
                    ),
                    {"cat": cat, "q": q, "a": a, "ord": order},
                )
