"""ORM model for tbl_feedback (Website/App 2-Step OTP Verified User Feedback)."""

from datetime import datetime, timezone
from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class TblFeedback(Base):
    """Stores website/app user feedback with 3-digit mobile OTP verification."""

    __tablename__ = "tbl_feedback"

    feedback_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    rating: Mapped[str] = mapped_column(String(32), nullable=False)
    email_id: Mapped[str] = mapped_column(String(264), nullable=False)
    mobile: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    otp: Mapped[str] = mapped_column(String(50), default="0", nullable=False)
    verify: Mapped[int] = mapped_column(Integer, default=0, nullable=False, index=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_date: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    modified_date: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
