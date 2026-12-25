"""Redis-backed (with in-memory fallback) live call session store for Sarvam Voice."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.core.redis_client import cache_get_json, cache_set_json

_SESSION_TTL_SECONDS = 3600  # 1 hour max call state retention
_KEY_PREFIX = "sarvam_voice:session:"


@dataclass
class CallSessionState:
    call_sid: str
    lead_id: Optional[str] = None
    callback_id: Optional[int] = None
    inquiry_id: Optional[int] = None
    property_interest: Optional[str] = None
    mobile: str = ""
    lead_name: Optional[str] = None
    direction: str = "OUTBOUND"  # OUTBOUND | INBOUND
    provider: str = "exotel"
    caller_reason: str = "NEW_LEAD_QUALIFICATION"
    status: str = "INITIATED"  # INITIATED | RINGING | IN_PROGRESS | COMPLETED | FAILED
    started_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    ended_at: Optional[str] = None
    recording_url: Optional[str] = None
    creator_code: Optional[str] = None
    opted_out: bool = False
    escalated_to_human: bool = False
    turns: List[Dict[str, str]] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def append_turn(self, role: str, content: str) -> None:
        if content and content.strip():
            self.turns.append(
                {
                    "role": role,
                    "content": content.strip(),
                    "ts": datetime.now(timezone.utc).isoformat(),
                }
            )

    def build_transcript_text(self) -> str:
        lines: List[str] = []
        for turn in self.turns:
            speaker = "AI Agent" if turn.get("role") == "assistant" else "Customer"
            lines.append(f"{speaker}: {turn.get('content', '')}")
        return "\n".join(lines)

    def duration_seconds(self) -> int:
        try:
            start_dt = datetime.fromisoformat(self.started_at)
            end_dt = datetime.fromisoformat(self.ended_at) if self.ended_at else datetime.now(timezone.utc)
            return max(0, int((end_dt - start_dt).total_seconds()))
        except Exception:
            return 0

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "CallSessionState":
        return cls(
            call_sid=str(data.get("call_sid") or ""),
            lead_id=data.get("lead_id"),
            callback_id=data.get("callback_id"),
            inquiry_id=data.get("inquiry_id"),
            property_interest=data.get("property_interest"),
            mobile=str(data.get("mobile") or ""),
            lead_name=data.get("lead_name"),
            direction=str(data.get("direction") or "OUTBOUND"),
            provider=str(data.get("provider") or "exotel"),
            caller_reason=str(data.get("caller_reason") or "NEW_LEAD_QUALIFICATION"),
            status=str(data.get("status") or "INITIATED"),
            started_at=str(data.get("started_at") or datetime.now(timezone.utc).isoformat()),
            ended_at=data.get("ended_at"),
            recording_url=data.get("recording_url"),
            creator_code=data.get("creator_code"),
            opted_out=bool(data.get("opted_out", False)),
            escalated_to_human=bool(data.get("escalated_to_human", False)),
            turns=list(data.get("turns") or []),
            metadata=dict(data.get("metadata") or {}),
        )


class CallSessionStore:
    """Persists active call sessions in Redis (falling back to in-memory cache automatically)."""

    @staticmethod
    def _key(call_sid: str) -> str:
        return f"{_KEY_PREFIX}{call_sid}"

    async def save(self, session: CallSessionState, ttl_seconds: int = _SESSION_TTL_SECONDS) -> None:
        await cache_set_json(self._key(session.call_sid), session.to_dict(), ttl_seconds=ttl_seconds)

    async def get(self, call_sid: str) -> Optional[CallSessionState]:
        data = await cache_get_json(self._key(call_sid))
        if not isinstance(data, dict):
            return None
        return CallSessionState.from_dict(data)
