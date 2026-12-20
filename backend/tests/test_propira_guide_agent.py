"""End-to-end verification tests for Propira Guide AI Agent (#16) & Property Guide RAG."""

from __future__ import annotations

from datetime import date

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base
from app.models.ai_agents import AIAgentConfig
from app.models.documents import AIDocument, AIDocumentChunk
from app.models.guide_agent import GuideCrawlRun, GuideSource, GuideUnansweredQuery
from app.services.ai.agents.customer_support_agent import CustomerSupportAgent
from app.services.ai.agents.propira_guide_crawler import (
    PropiraGuideCrawlerAgent,
    generate_morning_digest,
)
from app.services.ai.guide_source_seed import GUIDE_SOURCES_SEED, seed_guide_sources
from app.services.ai.vector_store import chunk_text, embed_texts, search_document_chunks


@pytest.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    async with session_factory() as session:
        yield session
    await engine.dispose()


@pytest.mark.asyncio
async def test_seed_all_58_sources_and_phase1_defaults(db_session: AsyncSession):
    inserted = await seed_guide_sources(db_session)
    assert inserted == len(GUIDE_SOURCES_SEED)
    assert inserted >= 58

    # Idempotent second call
    inserted_again = await seed_guide_sources(db_session)
    assert inserted_again == 0

    all_sources = list((await db_session.execute(select(GuideSource))).scalars().all())
    by_code = {s.code: s for s in all_sources}

    # Phase 1 priority sources active
    assert by_code["udh_orders"].is_active is True
    assert by_code["revenue_notifications"].is_active is True
    assert by_code["epanjiyan_notifications"].is_active is True
    assert by_code["rera_orders"].is_active is True
    assert by_code["supreme_court_india"].is_active is True
    assert by_code["rajasthan_high_court"].is_active is True

    # Type C live links active
    assert by_code["apna_khata_jamabandi"].mode == "LIVE_LINK_C"
    assert by_code["apna_khata_jamabandi"].is_active is True
    assert by_code["bhu_naksha_khasra_map"].is_active is True
    assert by_code["epanjiyan_dlc_calculator"].is_active is True

    # Team-check URLs inactive & flagged
    assert by_code["team_check_lsg_master_plan"].health_status == "SSL_ERROR"
    assert by_code["team_check_lsg_master_plan"].is_active is False
    assert by_code["team_check_cgwa_borewell"].health_status == "NEEDS_TEAM_CHECK"


@pytest.mark.asyncio
async def test_never_scrape_type_c_or_type_d_sources(db_session: AsyncSession):
    await seed_guide_sources(db_session)
    apna_khata = (
        await db_session.execute(select(GuideSource).where(GuideSource.code == "apna_khata_jamabandi"))
    ).scalar_one()
    ecourts = (
        await db_session.execute(select(GuideSource).where(GuideSource.code == "ecourts_case_status"))
    ).scalar_one()

    crawler = PropiraGuideCrawlerAgent(db=db_session, crawl_delay_seconds=0)
    res_c = await crawler.crawl_source(apna_khata, mode="LIVE")
    res_d = await crawler.crawl_source(ecourts, mode="LIVE")

    assert res_c["status"] == "SKIPPED_POLICY"
    assert res_d["status"] == "SKIPPED_POLICY"


@pytest.mark.asyncio
async def test_staging_approval_and_non_destructive_superseding(db_session: AsyncSession):
    await seed_guide_sources(db_session)
    udh_src = (
        await db_session.execute(select(GuideSource).where(GuideSource.code == "udh_orders"))
    ).scalar_one()

    # 1. Existing ACTIVE older 90-A rule
    old_doc = AIDocument(
        title="UDH 90-A Conversion Circular 2021",
        filename="udh_90a_2021.pdf",
        file_type="pdf",
        category="UDH",
        department="UDH Rajasthan",
        subject="Old 90-A conversion fee",
        issue_date=date(2021, 5, 10),
        source_url="https://udh.rajasthan.gov.in/old-90a.pdf",
        source_id=udh_src.id,
        rule_status="ACTIVE",
        status="INDEXED",
        chunk_count=1,
    )
    db_session.add(old_doc)
    await db_session.flush()
    old_chunks = chunk_text("UDH Rajasthan 90-A conversion fee old rate is 100 rupees per sqm.")
    old_vecs, _ = await embed_texts(old_chunks)
    db_session.add(
        AIDocumentChunk(document_id=old_doc.id, chunk_index=0, content=old_chunks[0], embedding=old_vecs[0])
    )
    await db_session.flush()

    # 2. Crawler stages a new 2026 order as PENDING_APPROVAL (must NOT be searchable yet!)
    crawler = PropiraGuideCrawlerAgent(db=db_session, crawl_delay_seconds=0)
    staged = await crawler._stage_document(
        source=udh_src,
        doc_url="https://udh.rajasthan.gov.in/new-90a-2026.pdf",
        anchor_title="UDH Revised 90-A Conversion Order 15/06/2026",
        raw_bytes=b"UDH Rajasthan revised 90-A conversion order effective 15/06/2026 new fee is 150 rupees per sqm for Alwar residential plots.",
        mode="LIVE",
    )
    assert staged["status"] == "STAGED_PENDING_APPROVAL"
    new_doc_id = staged["document_id"]

    # Before approval, search only finds old_doc
    pre_matches = await search_document_chunks(db_session, "90-A conversion fee Alwar", top_k=5)
    assert all(m["document_id"] != new_doc_id for m in pre_matches)

    # 3. Admin approves new_doc and marks old_doc SUPERSEDED (not deleted!)
    from app.api.v1.endpoints.guide_admin import ApproveDocumentRequest, approve_guide_document

    res = await approve_guide_document(
        doc_id=new_doc_id,
        payload=ApproveDocumentRequest(
            department="UDH Rajasthan",
            issue_date=date(2026, 6, 15),
            supersedes_document_id=old_doc.id,
        ),
        db=db_session,
    )
    assert res["approved"] is True
    assert res["superseded_document_id"] == old_doc.id

    # Verify old_doc still exists in DB as SUPERSEDED
    refreshed_old = (await db_session.execute(select(AIDocument).where(AIDocument.id == old_doc.id))).scalar_one()
    assert refreshed_old.rule_status == "SUPERSEDED"
    assert refreshed_old.superseded_by_id == new_doc_id

    # Search MUST now return only the ACTIVE new_doc with department, date, and source_url
    post_matches = await search_document_chunks(db_session, "90-A conversion fee Alwar", top_k=5)
    assert len(post_matches) >= 1
    assert all(m["document_id"] == new_doc_id for m in post_matches)
    assert post_matches[0]["department"] == "UDH Rajasthan"
    assert post_matches[0]["issue_date"] == "2026-06-15"
    assert post_matches[0]["source_url"] == "https://udh.rajasthan.gov.in/new-90a-2026.pdf"


@pytest.mark.asyncio
async def test_type_c_live_link_and_domain_guardrail(db_session: AsyncSession):
    await seed_guide_sources(db_session)
    agent = CustomerSupportAgent(db=db_session)

    # 1. Type C live link query (Apna Khata)
    res_live = await agent.answer_from_knowledge_base(query="Apna Khata jamabandi nakal kaise dekhein?")
    assert res_live["verified_match"] is True
    assert len(res_live.get("official_live_links") or []) >= 1
    assert any("apnakhata.rajasthan.gov.in" in l["url"] for l in res_live["official_live_links"])

    # 2. Off-topic non-property query -> blocked by strict real-estate domain guardrail
    res_off_topic = await agent.answer_from_knowledge_base(query="write python code for sorting a list")
    assert res_off_topic.get("off_topic") is True
    assert res_off_topic["verified_match"] is False

    # 3. Genuine property question with no uploaded PDF -> answered via LLM real-estate fallback
    res_carpet = await agent.answer_from_knowledge_base(query="carpet area kya hai ??")
    assert res_carpet.get("off_topic") is not True
    assert len(res_carpet.get("answer") or "") > 30


@pytest.mark.asyncio
async def test_morning_digest_generation(db_session: AsyncSession):
    await seed_guide_sources(db_session)
    digest = await generate_morning_digest(db_session)
    assert "Propira Property Guide — Morning Summary" in digest["morning_digest_text"]
    assert digest["unhealthy_sources_count"] >= 6

    runs = list((await db_session.execute(select(GuideCrawlRun))).scalars().all())
    assert len(runs) == 1
    assert runs[0].run_type == "DIGEST"
