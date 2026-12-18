"""Tests for blog comment 422 fix, testimonial/author Propira rebranding, and Owner Policy settings."""
from __future__ import annotations

import importlib
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.blogs import TblBlog, TblBlogAuthor, TblBlogCategory, TblBlogTag
from app.models.settings import SystemSetting
from app.models.testimonials import TblTestimonial

mig_0046 = importlib.import_module("app.db.migrations.0046_owner_settings_branding_and_roles")


@pytest.mark.asyncio
async def test_blog_comment_accepts_public_payload_without_422(
    test_client: AsyncClient, db_session: AsyncSession
):
    cat = TblBlogCategory(name="Market", slug="market", status=1)
    tag = TblBlogTag(name="Alwar", slug="alwar", status=1)
    author = TblBlogAuthor(
        author_name="Omshiv Editorial Desk",
        description="Team at AlwarMap.com",
        image="",
        status=1,
    )
    db_session.add_all([cat, tag, author])
    await db_session.flush()

    blog = TblBlog(
        blog_category=str(cat.blog_category_id),
        blog_title="Alwar Market 2026",
        slug="alwar-market-2026",
        author_name=author.author_id,
        short_description="Market trends",
        description="Full article body for Alwar real estate.",
        tags_id=str(tag.blog_tag_id),
        status=1,
    )
    db_session.add(blog)
    await db_session.commit()
    await db_session.refresh(blog)

    # 1. Standard payload with empty email (previously 422)
    r1 = await test_client.post(
        f"/v1/blogs/{blog.blog_id}/comments",
        json={"name": "Amit Kumar", "email": "", "comment": "Very helpful article!"},
    )
    assert r1.status_code == 201, r1.text

    # 2. Legacy alias payload (author_name / content) also accepted without 422
    r2 = await test_client.post(
        f"/v1/blogs/{blog.blog_id}/comments",
        json={"author_name": "Neha Verma", "content": "Great breakdown of Alwar rates"},
    )
    assert r2.status_code == 201, r2.text


@pytest.mark.asyncio
async def test_testimonials_rebrand_and_owner_policy_settings_migration(
    test_client: AsyncClient, db_session: AsyncSession
):
    t = TblTestimonial(
        name="Suresh Gupta",
        role="Home Buyer on AlwarMap.com",
        location="Scheme 2, Alwar",
        quote="Found my plot easily on AlwarMap.com!",
        rating=5,
        is_active=1,
        sort_order=1,
    )
    author = TblBlogAuthor(
        author_name="Omshiv Editorial Desk",
        description="AlwarMap research team",
        image="",
        status=1,
    )
    db_session.add_all([t, author])
    await db_session.commit()

    # Public testimonials API sanitizes AlwarMap.com -> Propira.com immediately
    resp = await test_client.get("/v1/public/testimonials")
    assert resp.status_code == 200, resp.text
    items = resp.json()["items"]
    assert len(items) == 1
    assert "AlwarMap" not in items[0]["quote"]
    assert "Propira.com" in items[0]["quote"]

    # Migration 0046 rebrands DB records & seeds all 4 Owner Policy settings
    await mig_0046.upgrade(db_session)
    await db_session.refresh(t)
    await db_session.refresh(author)
    assert "Propira.com" in t.quote
    assert author.author_name == "Propira Editorial Desk"

    keys = set(
        (await db_session.execute(select(SystemSetting.key))).scalars().all()
    )
    assert {"number_policy", "listing_limits", "service_area", "renewal_days"}.issubset(keys)
