from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
import re
from typing import Any, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import WebsiteUser
from app.models.properties import TblProperty
from app.services.notifications.whatsapp_gateway import WhatsAppGateway

logger = logging.getLogger(__name__)


def _parse_budget_number(raw: Any) -> Optional[float]:
    if raw is None:
        return None
    s = str(raw).strip().lower().replace(",", "")
    if not s or s == "flexible":
        return None
    m = re.search(r"(\d+(?:\.\d+)?)", s)
    if not m:
        return None
    val = float(m.group(1))
    if "cr" in s or "crore" in s:
        return val * 10_000_000
    if "l" in s or "lac" in s or "lakh" in s:
        return val * 100_000
    if "k" in s:
        return val * 1_000
    return val


def _alert_matches_property(alert: Dict[str, Any], prop: TblProperty) -> bool:
    locality_q = str(alert.get("locality") or "").strip().lower()
    req_q = str(alert.get("requirement") or "").strip().lower()
    haystack = " ".join(
        str(x or "")
        for x in (
            prop.sublocality_address,
            prop.nearby_area,
            prop.project_name,
            prop.description,
        )
    ).lower()

    if locality_q:
        tokens = [t for t in re.split(r"[\s,]+", locality_q) if len(t) >= 3]
        if tokens and not any(tok in haystack for tok in tokens):
            return False

    budget_num = _parse_budget_number(alert.get("budget"))
    prop_price = float(prop.expected_price or 0)
    if budget_num and budget_num > 0 and prop_price > 0:
        if prop_price > budget_num * 1.15:
            return False

    bhk_match = re.search(r"\b(\d+)\s*bhk\b", req_q)
    if bhk_match and (prop.noof_bhk or 0) > 0:
        if int(bhk_match.group(1)) != int(prop.noof_bhk):
            return False

    return True


async def notify_matching_website_alerts(prop: TblProperty, db: AsyncSession) -> int:
    """Match a newly live property against saved WebsiteUser alerts and notify users."""
    if prop.verified_status != 1 or prop.is_active != 1 or prop.deleted_at is not None:
        return 0

    rows = list(
        (
            await db.execute(
                select(WebsiteUser).where(
                    WebsiteUser.is_active.is_(True),
                    WebsiteUser.alerts_json.is_not(None),
                )
            )
        )
        .scalars()
        .all()
    )
    if not rows:
        return 0

    gateway = WhatsAppGateway()
    notified_count = 0
    now_iso = datetime.now(timezone.utc).isoformat()
    prop_title = (prop.project_name or prop.sublocality_address or prop.propertyid_no or "New Property").strip()
    prop_locality = (prop.sublocality_address or prop.nearby_area or "Alwar").strip()
    price_val = float(prop.expected_price or 0)
    price_text = f"₹ {int(price_val):,}" if price_val > 0 else "Price on Request"

    for u in rows:
        try:
            alerts = json.loads(u.alerts_json or "[]")
            if not isinstance(alerts, list) or not alerts:
                continue
        except Exception:
            continue

        user_changed = False
        user_notified_this_prop = False
        prefs: Dict[str, Any] = {}
        try:
            raw_prefs = getattr(u, "notification_prefs_json", None)
            if raw_prefs:
                parsed_p = json.loads(raw_prefs)
                if isinstance(parsed_p, dict):
                    prefs = parsed_p
        except Exception:
            prefs = {}
        allow_in_app = prefs.get("in_app_alerts", True) is not False
        allow_whatsapp = prefs.get("whatsapp_alerts", True) is not False

        for alert in alerts:
            if not isinstance(alert, dict):
                continue
            notified_ids = alert.get("notified_property_ids")
            if not isinstance(notified_ids, list):
                notified_ids = []
            if prop.property_id in notified_ids:
                continue
            if not _alert_matches_property(alert, prop):
                continue

            notified_ids.append(prop.property_id)
            alert["notified_property_ids"] = notified_ids[-50:]
            if allow_in_app:
                matches = alert.get("matches")
                if not isinstance(matches, list):
                    matches = []
                matches.insert(
                    0,
                    {
                        "property_id": prop.property_id,
                        "property_code": prop.propertyid_no or "",
                        "title": prop_title,
                        "locality": prop_locality,
                        "expected_price": price_val,
                        "matched_at": now_iso,
                    },
                )
                alert["matches"] = matches[:20]
            user_changed = True
            user_notified_this_prop = True

        if user_changed:
            u.alerts_json = json.dumps(alerts)
            notified_count += 1
            if user_notified_this_prop and allow_whatsapp and u.mobile:
                msg = (
                    f"Propira Alert Match! {prop_title} in {prop_locality} ({price_text}) "
                    f"is now live. Ref: {prop.propertyid_no or prop.property_id}."
                )
                try:
                    await gateway.send_message(u.mobile, msg)
                except Exception as exc:
                    logger.warning("Failed sending alert WhatsApp to %s: %s", u.mobile, exc)

    if notified_count > 0:
        await db.commit()
    return notified_count
