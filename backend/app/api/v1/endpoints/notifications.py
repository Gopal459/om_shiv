"""REST API endpoints for staff FCM device token lifecycle and In-App Notification Inbox."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rbac import get_current_employee
from app.models.identity import Employee
from app.models.notifications import StaffDeviceToken, StaffNotification
from app.services.notifications.fcm_gateway import fcm_gateway
from app.services.notifications.staff_notification_service import notify_staff

router = APIRouter()


# --- Pydantic v2 Schemas ---


class RegisterTokenRequest(BaseModel):
    fcm_token: str = Field(..., min_length=1, max_length=512)
    platform: Literal["android", "ios", "web"] = Field(default="android")
    device_name: Optional[str] = Field(default=None, max_length=120)
    app_version: Optional[str] = Field(default=None, max_length=32)

    @field_validator("fcm_token")
    @classmethod
    def validate_fcm_token(cls, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            raise ValueError("fcm_token must not be blank")
        return cleaned

    @field_validator("platform", mode="before")
    @classmethod
    def normalize_platform(cls, value: Any) -> Any:
        if value is None:
            return "android"
        if isinstance(value, str):
            return value.strip().lower() or "android"
        return value

    @field_validator("device_name", "app_version", mode="before")
    @classmethod
    def normalize_optional_str(cls, value: Any) -> Any:
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value


class RegisterTokenResponse(BaseModel):
    success: bool = True
    token_id: int
    fcm_configured: bool


class UnregisterTokenRequest(BaseModel):
    fcm_token: str = Field(..., min_length=1, max_length=512)

    @field_validator("fcm_token")
    @classmethod
    def validate_fcm_token(cls, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            raise ValueError("fcm_token must not be blank")
        return cleaned


class UnregisterTokenResponse(BaseModel):
    success: bool = True


class NotificationOut(BaseModel):
    id: int
    employee_id: str
    category: str
    event_type: str
    title: str
    body: str
    target_screen: Optional[str] = None
    target_id: Optional[str] = None
    payload: Dict[str, Any] = Field(default_factory=dict)
    is_read: bool
    read_at: Optional[datetime] = None
    push_sent: bool
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: List[NotificationOut]
    total: int
    unread_count: int


class UnreadCountResponse(BaseModel):
    unread_count: int


class MarkReadResponse(BaseModel):
    success: bool = True
    unread_count: int


class MarkAllReadResponse(BaseModel):
    success: bool = True
    marked_count: int
    unread_count: int = 0


class TestNotificationResponse(BaseModel):
    success: bool = True
    notification_id: Optional[int] = None
    fcm_configured: bool


# --- Internal Helpers ---


def _serialize_notification(item: StaffNotification) -> NotificationOut:
    raw_payload = item.payload_json or {}
    return NotificationOut(
        id=item.id,
        employee_id=item.employee_id,
        category=item.category,
        event_type=item.event_type,
        title=item.title,
        body=item.body,
        target_screen=item.target_screen,
        target_id=item.target_id,
        payload=dict(raw_payload) if isinstance(raw_payload, dict) else {},
        is_read=bool(item.is_read),
        read_at=item.read_at,
        push_sent=bool(item.push_sent),
        created_at=item.created_at,
    )


async def _count_unread(db: AsyncSession, employee_id: str) -> int:
    unread = await db.scalar(
        select(func.count(StaffNotification.id)).where(
            StaffNotification.employee_id == employee_id,
            StaffNotification.is_read == False,
        )
    )
    return int(unread or 0)


# --- Endpoints ---


@router.post(
    "/register-token",
    response_model=RegisterTokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Register or reassign an FCM push token to the authenticated staff member",
)
async def register_device_token(
    payload: RegisterTokenRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> RegisterTokenResponse:
    now = datetime.now(timezone.utc)
    existing = await db.scalar(
        select(StaffDeviceToken).where(StaffDeviceToken.fcm_token == payload.fcm_token)
    )
    if existing is not None:
        existing.employee_id = actor.employee_id
        existing.platform = payload.platform
        if payload.device_name is not None:
            existing.device_name = payload.device_name
        if payload.app_version is not None:
            existing.app_version = payload.app_version
        existing.is_active = True
        existing.last_seen_at = now
        existing.updated_at = now
        token_row = existing
    else:
        token_row = StaffDeviceToken(
            employee_id=actor.employee_id,
            fcm_token=payload.fcm_token,
            platform=payload.platform,
            device_name=payload.device_name,
            app_version=payload.app_version,
            is_active=True,
            last_seen_at=now,
            created_at=now,
            updated_at=now,
        )
        db.add(token_row)

    await db.commit()
    await db.refresh(token_row)
    return RegisterTokenResponse(
        success=True,
        token_id=token_row.id,
        fcm_configured=bool(fcm_gateway.is_configured()),
    )


@router.post(
    "/unregister-token",
    response_model=UnregisterTokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Deactivate an FCM push token on logout for the authenticated staff member",
)
async def unregister_device_token(
    payload: UnregisterTokenRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> UnregisterTokenResponse:
    token_row = await db.scalar(
        select(StaffDeviceToken).where(
            StaffDeviceToken.fcm_token == payload.fcm_token,
            StaffDeviceToken.employee_id == actor.employee_id,
        )
    )
    if token_row is not None and token_row.is_active:
        token_row.is_active = False
        token_row.updated_at = datetime.now(timezone.utc)
        await db.commit()

    return UnregisterTokenResponse(success=True)


@router.get(
    "",
    response_model=NotificationListResponse,
    status_code=status.HTTP_200_OK,
    summary="List persistent CRM notifications for the authenticated staff member",
)
async def list_notifications(
    unread_only: bool = Query(False),
    category: Optional[str] = Query(None),
    limit: int = Query(30, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> NotificationListResponse:
    filters = [StaffNotification.employee_id == actor.employee_id]
    if unread_only:
        filters.append(StaffNotification.is_read == False)
    if category and category.strip():
        categories = [c.strip().upper() for c in category.split(",") if c.strip()]
        if len(categories) == 1:
            filters.append(func.upper(StaffNotification.category) == categories[0])
        elif categories:
            filters.append(func.upper(StaffNotification.category).in_(categories))

    total = int(
        (await db.scalar(select(func.count(StaffNotification.id)).where(*filters))) or 0
    )
    rows = (
        await db.scalars(
            select(StaffNotification)
            .where(*filters)
            .order_by(StaffNotification.created_at.desc(), StaffNotification.id.desc())
            .offset(offset)
            .limit(limit)
        )
    ).all()
    unread_count = await _count_unread(db, actor.employee_id)

    return NotificationListResponse(
        items=[_serialize_notification(row) for row in rows],
        total=total,
        unread_count=unread_count,
    )


@router.get(
    "/unread-count",
    response_model=UnreadCountResponse,
    status_code=status.HTTP_200_OK,
    summary="Get unread notification badge count for the authenticated staff member",
)
async def get_unread_notification_count(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> UnreadCountResponse:
    unread_count = await _count_unread(db, actor.employee_id)
    return UnreadCountResponse(unread_count=unread_count)


@router.post(
    "/read-all",
    response_model=MarkAllReadResponse,
    status_code=status.HTTP_200_OK,
    summary="Mark all unread notifications as read for the authenticated staff member",
)
async def mark_all_notifications_read(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> MarkAllReadResponse:
    now = datetime.now(timezone.utc)
    result = await db.execute(
        update(StaffNotification)
        .where(
            StaffNotification.employee_id == actor.employee_id,
            StaffNotification.is_read == False,
        )
        .values(is_read=True, read_at=now)
        .execution_options(synchronize_session="fetch")
    )
    await db.commit()
    marked_count = int(result.rowcount or 0)
    return MarkAllReadResponse(
        success=True,
        marked_count=marked_count,
        unread_count=0,
    )


@router.post(
    "/test",
    response_model=TestNotificationResponse,
    status_code=status.HTTP_200_OK,
    summary="Dispatch a self-test push and inbox notification to the authenticated staff member",
)
async def send_test_notification(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> TestNotificationResponse:
    created = await notify_staff(
        db,
        category="SYSTEM",
        event_type="TEST_PUSH",
        title="Propira Push Test",
        body=f"Push notifications are active for {actor.name} ({actor.employee_id}).",
        target_screen="Notifications",
        employee_ids=[actor.employee_id],
        allow_self=True,
        channel_id="propira_assignments",
    )
    await db.commit()
    notif_id = created[0].id if created else None
    return TestNotificationResponse(
        success=True,
        notification_id=notif_id,
        fcm_configured=bool(fcm_gateway.is_configured()),
    )


@router.post(
    "/{notification_id}/read",
    response_model=MarkReadResponse,
    status_code=status.HTTP_200_OK,
    summary="Mark a single notification as read for the authenticated staff member",
)
async def mark_notification_read(
    notification_id: int,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> MarkReadResponse:
    notif = await db.scalar(
        select(StaffNotification).where(
            StaffNotification.id == notification_id,
            StaffNotification.employee_id == actor.employee_id,
        )
    )
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found",
        )

    if not notif.is_read:
        notif.is_read = True
        notif.read_at = datetime.now(timezone.utc)
        await db.commit()

    unread_count = await _count_unread(db, actor.employee_id)
    return MarkReadResponse(success=True, unread_count=unread_count)
