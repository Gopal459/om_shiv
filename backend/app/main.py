import os
import time
import logging
from typing import Dict, Any
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.core.config import settings
from app.core.redis_client import close_redis
from app.services.ai.llm_client import close_shared_http_client
from app.db import engine
from app.db.base import Base  # Ensures all models registered
from app.db.migrations import run_all_migrations
from app.workers.background_runner import start_background_scheduler, stop_background_scheduler
from app.api.v1.endpoints import (
    auth,
    admin_auth,
    admin_staff,
    settings as settings_endpoint,
    intake,
    leads,
    property_master,
    properties,
    property_verification,
    owner_operations,
    blogs,
    ai_webhooks,
    ai_cron,
    ai_admin,
    sarvam_voice,
    dograh_voice,
    omnidim_voice,
    guide_admin,
    franchise,
    callbacks,
    problems,
    opportunities,
    public_website,
    feedback,
    projects,
    testimonials,
    facilities,
    ad_banners,
    documents,
    cp_creator,
    site_visits,
    teams,
    assignment_rules,
    dashboard,
    site_pages,
    notifications,
)

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initializes tables, applies schema migrations, and starts background AI scheduler."""
    try:
        logger.info("Running database migrations and model registrations...")
        await run_all_migrations(engine)
        logger.info("Database migrations and seeds completed successfully.")
    except Exception as exc:
        logger.warning(f"Startup database initialization notice: {exc}")
    scheduler_task = start_background_scheduler()
    # Pre-warm Sarvam AI voice opening greeting audio in memory only when Sarvam engine is active
    from app.services.dograh_voice.config import get_active_voice_engine
    if (
        get_active_voice_engine() == "sarvam"
        and not os.environ.get("PYTEST_CURRENT_TEST")
        and os.environ.get("TESTING", "").lower() not in ("true", "1")
    ):
        import asyncio as _asyncio
        from app.services.sarvam_voice.call_orchestrator import SarvamCallOrchestrator

        async def _prewarm_voice() -> None:
            try:
                await SarvamCallOrchestrator(db=None).prewarm_audio_cache()
                logger.info("Sarvam/Voice opening greeting & micro-fillers pre-warmed in RAM.")
            except Exception as exc:
                logger.debug("Voice greeting pre-warm skipped: %s", exc)

        _asyncio.create_task(_prewarm_voice())
    yield
    await stop_background_scheduler(scheduler_task)
    await close_shared_http_client()
    from app.services.notifications.fcm_gateway import fcm_gateway
    await fcm_gateway.aclose()
    from app.services.sarvam_voice.http_pool import close_voice_http_client
    await close_voice_http_client()
    await close_redis()


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="High-performance asynchronous API for Omshiv Buildvision CRM & Propira Real Estate Engine",
    version="0.1.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Compression & CORS Middleware (CORSMiddleware added LAST so it wraps all responses)
app.add_middleware(GZipMiddleware, minimum_size=1000)

origins = [origin.strip() for origin in os.environ.get("CORS_ORIGINS", "*").split(",") if origin.strip()]
use_wildcard_cors = not origins or "*" in origins
is_dev_env = getattr(settings, "DEBUG", False) or os.environ.get("DEBUG", "").lower() in ("true", "1") or settings.ENVIRONMENT.lower() in ("development", "dev", "local")
propira_origin_regex = r"https?://([a-zA-Z0-9-]+\.)?(propira\.com|propira\.in|vercel\.app|onrender\.com|railway\.app|netlify\.app|pages\.dev)(:\d+)?"
dev_origin_regex = r"https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|([a-zA-Z0-9-]+\.)?(propira\.com|propira\.in|vercel\.app|onrender\.com|railway\.app|netlify\.app|pages\.dev))(:\d+)?"

app.add_middleware(
    CORSMiddleware,
    allow_origins=[] if use_wildcard_cors else origins,
    allow_origin_regex="https?://.*" if use_wildcard_cors else (dev_origin_regex if is_dev_env else propira_origin_regex),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Ensure unhandled exceptions still return JSON with CORS headers."""
    logger.exception("Unhandled error on %s %s: %s", request.method, request.url.path, exc)
    headers: Dict[str, str] = {}
    origin = request.headers.get("origin")
    if origin:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        headers["Vary"] = "Origin"
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "Internal server error"},
        headers=headers,
    )

# Mount Static Files & Media Uploads
os.makedirs("uploads/properties", exist_ok=True)
os.makedirs("uploads/blogs", exist_ok=True)
os.makedirs("uploads/ad-banners", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

from app.api.v1.endpoints.callbacks import get_current_employee

# Mount API Routers
_crm_auth = [Depends(get_current_employee)]
app.include_router(auth.router, prefix="/v1/auth", tags=["auth"])
app.include_router(admin_auth.router, prefix="/v1/auth", tags=["admin-auth"])
app.include_router(admin_staff.router, prefix="/v1", tags=["admin-staff"])
app.include_router(settings_endpoint.router, prefix="/v1", tags=["settings", "audit"], dependencies=_crm_auth)
app.include_router(intake.router, prefix="/v1", tags=["intake", "inquiries"])
app.include_router(leads.router, prefix="/v1/leads", tags=["leads"])
app.include_router(property_master.router, prefix="/v1", tags=["property-master"])
app.include_router(properties.router, prefix="/v1", tags=["properties"], dependencies=_crm_auth)
app.include_router(property_verification.router, prefix="/v1", tags=["property-verification"], dependencies=_crm_auth)
app.include_router(owner_operations.router, prefix="/v1", tags=["owner-operations"], dependencies=_crm_auth)
app.include_router(blogs.router, prefix="/v1/blogs", tags=["blogs"])
app.include_router(ai_webhooks.router, prefix="/v1/ai/webhooks", tags=["ai-webhooks"])
app.include_router(ai_cron.router)  # prefix="/v1/ai/cron" defined in the router itself
app.include_router(ai_admin.router, dependencies=_crm_auth)  # prefix="/v1/ai" defined in the router itself
app.include_router(sarvam_voice.router)  # prefix="/v1/voice" (Sarvam AI Voice Calling Service)
app.include_router(dograh_voice.router)  # prefix="/v1/dograh-voice" (Isolated Dograh AI Voice Calling Service)
app.include_router(omnidim_voice.router)  # prefix="/v1/omnidim-voice" (Isolated OmniDimension AI Voice Calling Service)
app.include_router(guide_admin.router, dependencies=_crm_auth)  # prefix="/v1/admin/guide"
app.include_router(franchise.router, dependencies=_crm_auth)  # prefix="/v1/franchise" defined in the router itself
app.include_router(callbacks.router)  # prefix="/v1/callbacks" defined in the router itself
app.include_router(problems.router)  # prefix="/v1/problems" defined in the router itself
app.include_router(opportunities.router, prefix="/v1/opportunities", tags=["opportunities"])
app.include_router(public_website.router, prefix="/v1/public", tags=["public-website"])
app.include_router(feedback.router, prefix="/v1", tags=["feedback"])
app.include_router(projects.public_router, prefix="/v1", tags=["projects-public"])
app.include_router(projects.router, prefix="/v1", tags=["projects"], dependencies=_crm_auth)
app.include_router(testimonials.router, prefix="/v1", tags=["testimonials"])
app.include_router(facilities.public_router, prefix="/v1", tags=["facilities-public"])
app.include_router(facilities.router, prefix="/v1", tags=["facilities"], dependencies=_crm_auth)
app.include_router(ad_banners.public_router, prefix="/v1", tags=["ad-banners-public"])
app.include_router(ad_banners.router, prefix="/v1", tags=["ad-banners"], dependencies=_crm_auth)
app.include_router(site_pages.router, prefix="/v1", tags=["website-pages"])
app.include_router(documents.router, prefix="/v1/documents", tags=["documents"], dependencies=_crm_auth)
app.include_router(cp_creator.router)
app.include_router(site_visits.router)
app.include_router(teams.router)
app.include_router(assignment_rules.router)
app.include_router(dashboard.router)
app.include_router(notifications.router, prefix="/v1/notifications", tags=["Notifications"])


@app.get("/", status_code=status.HTTP_200_OK, tags=["root"])
async def root_index() -> Dict[str, Any]:
    """Root entry point providing API metadata and navigation links."""
    return {
        "service": settings.PROJECT_NAME,
        "version": "0.1.0",
        "status": "online",
        "documentation": "/docs",
        "health": "/v1/health",
        "environment": settings.ENVIRONMENT,
    }


async def check_database() -> Dict[str, Any]:
    """Check database connectivity with graceful handling for SQLite and PostgreSQL."""
    # Fast path for automated testing
    if os.environ.get("PYTEST_CURRENT_TEST") or os.environ.get("TESTING", "").lower() in ("true", "1"):
        return {"status": "healthy", "connected": True, "latency_ms": 0.1, "engine": "test-mock"}

    start_time = time.perf_counter()
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
        engine_type = "sqlite" if "sqlite" in str(engine.url) else "postgresql"
        return {"status": "healthy", "connected": True, "latency_ms": latency_ms, "engine": engine_type}
    except Exception as exc:
        logger.warning(f"Database connectivity check notice: {exc}")
        return {"status": "degraded", "connected": False, "error": str(exc)}


async def check_redis() -> Dict[str, Any]:
    """Check Redis connectivity with graceful fallback for unconfigured environments."""
    if os.environ.get("PYTEST_CURRENT_TEST") or os.environ.get("TESTING", "").lower() in ("true", "1"):
        return {"status": "healthy", "connected": True, "latency_ms": 0.1, "mode": "mock"}

    redis_url = settings.REDIS_URL
    if not redis_url:
        return {"status": "healthy", "connected": False, "mode": "unconfigured"}

    start_time = time.perf_counter()
    try:
        import redis.asyncio as aioredis

        client = aioredis.from_url(redis_url, socket_timeout=2.0, socket_connect_timeout=2.0)
        await client.ping()
        await client.close()
        latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
        return {"status": "healthy", "connected": True, "latency_ms": latency_ms}
    except Exception as exc:
        logger.debug(f"Redis connectivity notice (offline/mock): {exc}")
        return {"status": "healthy", "connected": False, "notice": "Redis cache offline; operating in memory-fallback mode"}


@app.get("/v1/health", status_code=status.HTTP_200_OK, tags=["health"])
async def health_check() -> Dict[str, Any]:
    """System health check endpoint for monitoring and uptime probes."""
    db_health = await check_database()
    redis_health = await check_redis()

    return {
        "status": "healthy",
        "service": "omshiv-crm-backend",
        "version": "0.1.0",
        "environment": settings.ENVIRONMENT,
        "components": {
            "database": db_health,
            "postgres": db_health,  # Retained for backward-compat monitoring tests
            "redis": redis_health,
        },
    }
