"""Built-in async background scheduler loop for Propira AI Cron Jobs."""

from __future__ import annotations
import asyncio
import logging
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

IST_TZ = timezone(timedelta(hours=5, minutes=30))

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.workers.ai_scheduler import (
    run_call_retry_cycle,
    run_nurturing_cycle,
    run_pii_retention_purge,
    run_property_alert_queue,
)
from app.workers.property_expiry_worker import process_property_expiries

logger = logging.getLogger(__name__)


async def run_all_ai_cron_jobs_once(include_purge: bool = False) -> Dict[str, Any]:
    """Executes one pass of all AI background cron runners safely."""
    results: Dict[str, Any] = {}

    runners = [
        ("nurturing_cycle", run_nurturing_cycle),
        ("property_alert_queue", run_property_alert_queue),
        ("call_retry_cycle", run_call_retry_cycle),
        ("property_expiries", process_property_expiries),
    ]
    if include_purge:
        runners.append(("pii_retention_purge", run_pii_retention_purge))

    for name, fn in runners:
        try:
            async with AsyncSessionLocal() as db:
                async with db.begin():
                    results[name] = await fn(db)
        except Exception as exc:
            logger.warning("[ai_background_scheduler] %s failed: %s", name, exc)
            results[name] = {"error": str(exc)}

    return results


async def _scheduler_loop() -> None:
    """Periodic asyncio loop running AI nurturing, alerts, call retries, and 24h PII purge."""
    # Initial delay so FastAPI startup finishes immediately
    await asyncio.sleep(20)
    last_nurturing = 0.0
    last_alerts = 0.0
    last_calls = 0.0
    last_expiries = 0.0
    last_purge = 0.0
    last_guide_crawl_date: Optional[str] = None

    while True:
        now = time.monotonic()
        if now - last_alerts >= 600:  # every 10 minutes
            last_alerts = now
            try:
                async with AsyncSessionLocal() as db:
                    async with db.begin():
                        await run_property_alert_queue(db)
            except Exception as exc:
                logger.warning("[ai_background_scheduler] alert queue error: %s", exc)

        if now - last_nurturing >= 900:  # every 15 minutes
            last_nurturing = now
            try:
                async with AsyncSessionLocal() as db:
                    async with db.begin():
                        await run_nurturing_cycle(db)
            except Exception as exc:
                logger.warning("[ai_background_scheduler] nurturing error: %s", exc)

        if now - last_calls >= 900:  # every 15 minutes
            last_calls = now
            try:
                async with AsyncSessionLocal() as db:
                    async with db.begin():
                        await run_call_retry_cycle(db)
            except Exception as exc:
                logger.warning("[ai_background_scheduler] call retry error: %s", exc)

        if now - last_expiries >= 900:  # every 15 minutes
            last_expiries = now
            try:
                async with AsyncSessionLocal() as db:
                    await process_property_expiries(db)
            except Exception as exc:
                logger.warning("[ai_background_scheduler] property expiry error: %s", exc)

        if now - last_purge >= 86400:  # every 24 hours
            last_purge = now
            try:
                async with AsyncSessionLocal() as db:
                    async with db.begin():
                        await run_pii_retention_purge(db, retention_days=90)
            except Exception as exc:
                logger.warning("[ai_background_scheduler] pii purge error: %s", exc)

        # Propira Guide Collector Agent #16: Auto-runs every night at 01:00 AM IST + generates Morning Summary
        now_ist = datetime.now(IST_TZ)
        today_ist_str = now_ist.strftime("%Y-%m-%d")
        if now_ist.hour == 1 and last_guide_crawl_date != today_ist_str:
            last_guide_crawl_date = today_ist_str
            try:
                from app.services.ai.agents.propira_guide_crawler import (
                    PropiraGuideCrawlerAgent,
                    generate_morning_digest,
                )

                async with AsyncSessionLocal() as db:
                    async with db.begin():
                        agent = PropiraGuideCrawlerAgent(db=db)
                        crawl_res = await agent.run_monitor_cycle(force=False, run_type="SCHEDULED")
                        await generate_morning_digest(db)
                        logger.info(
                            "[ai_background_scheduler] 1 AM IST Propira Guide crawl completed: %s",
                            crawl_res,
                        )
            except Exception as exc:
                logger.warning("[ai_background_scheduler] 1 AM IST guide crawl error: %s", exc)

        await asyncio.sleep(60)


def start_background_scheduler() -> Optional[asyncio.Task]:
    """Starts the built-in AI background scheduler unless disabled or running under pytest."""
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return None
    if not getattr(settings, "ENABLE_BACKGROUND_SCHEDULER", True):
        logger.info("AI background scheduler disabled by ENABLE_BACKGROUND_SCHEDULER=false.")
        return None
    logger.info("Starting built-in AI background scheduler (nurturing, alerts, call retries, PII purge).")
    return asyncio.create_task(_scheduler_loop())


async def stop_background_scheduler(task: Optional[asyncio.Task]) -> None:
    """Gracefully stops the built-in AI background scheduler on shutdown."""
    if task is not None and not task.done():
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
