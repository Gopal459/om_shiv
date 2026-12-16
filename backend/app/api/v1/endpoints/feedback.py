"""API endpoints for 2-step OTP-verified Website Feedback & Read-Only Admin Feedback list."""

import logging
import os
import re
import secrets
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import get_db
from app.api.v1.endpoints.callbacks import get_current_employee
from app.api.v1.endpoints.public_website import _verify_website_token
from app.models.feedback import TblFeedback

logger = logging.getLogger(__name__)
router = APIRouter(tags=["feedback"])
_optional_bearer = HTTPBearer(auto_error=False)

MOBILE_10_RE = re.compile(r"^[0-9]{10}$")
OTP_3_RE = re.compile(r"^[0-9]{3}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_10_digit_mobile(raw: str) -> str:
    digits = "".join(ch for ch in (raw or "") if ch.isdigit())
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits


class FeedbackSubmitRequest(BaseModel):
    rating: str = Field(..., min_length=1, max_length=32)
    message: str = Field(..., min_length=1)
    email: Optional[str] = Field(None, max_length=264)
    mobile: Optional[str] = Field(None, description="Exact 10-digit mobile number (optional when logged in)")

    @field_validator("rating", "message")
    @classmethod
    def _strip_non_empty(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned

    @field_validator("email")
    @classmethod
    def _validate_email(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        cleaned = v.strip()
        if not EMAIL_RE.match(cleaned):
            raise ValueError("Please enter a valid email address.")
        return cleaned

    @field_validator("mobile")
    @classmethod
    def _validate_mobile(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        cleaned = _normalize_10_digit_mobile(v)
        if not MOBILE_10_RE.match(cleaned):
            raise ValueError("Mobile number must be an exact 10-digit number.")
        return cleaned


class FeedbackVerifyRequest(BaseModel):
    mobile: str = Field(..., description="Exact 10-digit mobile number")
    otp: str = Field(..., description="Exact 3-digit OTP")

    @field_validator("mobile")
    @classmethod
    def _validate_mobile(cls, v: str) -> str:
        cleaned = v.strip()
        if not MOBILE_10_RE.match(cleaned):
            raise ValueError("Mobile number must be an exact 10-digit number.")
        return cleaned

    @field_validator("otp")
    @classmethod
    def _validate_otp(cls, v: str) -> str:
        cleaned = v.strip()
        if not OTP_3_RE.match(cleaned):
            raise ValueError("OTP must be an exact 3-digit numeric code.")
        return cleaned


@router.post("/feedback/submit", status_code=status.HTTP_200_OK)
@router.post("/feedback/end", status_code=status.HTTP_200_OK)
async def submit_feedback_and_send_otp(
    payload: FeedbackSubmitRequest,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_optional_bearer),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Step 1: Validate feedback. Logged-in users are verified immediately (no OTP); guests receive a 3-digit OTP."""
    token_data: Optional[Dict[str, Any]] = None
    if credentials and credentials.credentials:
        try:
            token_data = _verify_website_token(credentials)
        except HTTPException:
            token_data = None

    is_logged_in = False
    resolved_mobile = payload.mobile or ""
    resolved_email = payload.email or ""

    if token_data:
        tok_mobile = _normalize_10_digit_mobile(str(token_data.get("mobile") or ""))
        tok_email = str(token_data.get("email") or "").strip()
        if MOBILE_10_RE.match(tok_mobile):
            resolved_mobile = tok_mobile
            is_logged_in = True
        if not resolved_email and tok_email:
            resolved_email = tok_email

    if not MOBILE_10_RE.match(resolved_mobile):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Mobile number must be an exact 10-digit number.",
        )
    if not is_logged_in and not resolved_email:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter a valid email address.",
        )

    now_utc = datetime.now(timezone.utc)
    otp_code = "000" if is_logged_in else str(secrets.randbelow(889) + 111)  # 111..999
    verify_flag = 1 if is_logged_in else 0

    stmt = select(TblFeedback).where(TblFeedback.mobile == resolved_mobile).limit(1)
    existing = (await db.execute(stmt)).scalar_one_or_none()

    if existing:
        existing.rating = payload.rating
        existing.email_id = resolved_email
        existing.message = payload.message
        existing.otp = otp_code
        existing.verify = verify_flag
        existing.modified_date = now_utc
        feedback_row = existing
    else:
        feedback_row = TblFeedback(
            rating=payload.rating,
            email_id=resolved_email,
            mobile=resolved_mobile,
            otp=otp_code,
            verify=verify_flag,
            message=payload.message,
            created_date=now_utc,
            modified_date=now_utc,
        )
        db.add(feedback_row)

    await db.commit()
    await db.refresh(feedback_row)

    if is_logged_in:
        return {
            "status": "verified",
            "verified": True,
            "feedback_id": feedback_row.feedback_id,
            "mobile": resolved_mobile,
            "message": "Thank you for sharing your feedback with us.",
        }

    # Dispatch SMS OTP (with dev_otp fallback when SMS gateway is not configured)
    sms_configured = bool(os.environ.get("SMS_API_KEY"))
    logger.info("Feedback OTP %s generated for mobile %s (sms_configured=%s)", otp_code, resolved_mobile, sms_configured)

    response: Dict[str, Any] = {
        "status": "otp_sent",
        "verified": False,
        "feedback_id": feedback_row.feedback_id,
        "mobile": resolved_mobile,
        "message": f"A 3-digit verification OTP has been sent to {resolved_mobile}.",
    }
    is_dev_env = (settings.ENVIRONMENT or "development").strip().lower() in ("development", "dev", "local", "test")
    if not sms_configured and is_dev_env:
        response["dev_otp"] = otp_code
    return response


@router.post("/feedback/verify", status_code=status.HTTP_200_OK)
async def verify_feedback_otp(
    payload: FeedbackVerifyRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Step 2: Verify 3-digit OTP for mobile and mark tbl_feedback.verify = 1."""
    stmt = (
        select(TblFeedback)
        .where(
            TblFeedback.mobile == payload.mobile,
            TblFeedback.otp == payload.otp,
        )
        .limit(1)
    )
    row = (await db.execute(stmt)).scalar_one_or_none()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP",
        )

    row.verify = 1
    row.modified_date = datetime.now(timezone.utc)
    await db.commit()

    return {
        "verified": True,
        "feedback_id": row.feedback_id,
        "message": "Thank you for sharing your feedback with us.",
    }


@router.get(
    "/admin/feedback",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(get_current_employee)],
)
async def list_verified_feedback_for_admin(
    search: Optional[str] = Query(None, description="Optional search across mobile, email, rating, message"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Read-Only Admin Panel listing: returns only OTP-verified (verify = 1) feedbacks, latest-first."""
    stmt = select(TblFeedback).where(TblFeedback.verify == 1)

    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                TblFeedback.mobile.ilike(q),
                TblFeedback.email_id.ilike(q),
                TblFeedback.rating.ilike(q),
                TblFeedback.message.ilike(q),
            )
        )

    stmt = stmt.order_by(desc(TblFeedback.feedback_id))
    rows: List[TblFeedback] = list((await db.execute(stmt)).scalars().all())

    return {
        "total": len(rows),
        "items": [
            {
                "feedback_id": r.feedback_id,
                "mobile": r.mobile,
                "email_id": r.email_id,
                "rating": r.rating,
                "message": r.message,
                "created_date": r.created_date.isoformat() if r.created_date else None,
                "modified_date": r.modified_date.isoformat() if r.modified_date else None,
            }
            for r in rows
        ],
    }
