"""Conversational WhatsApp Seller Draft Collector.

When a seller quick-posts an incomplete property draft on Propira and replies
on WhatsApp with missing details (price, area, BHK, furnishing, facing,
description, or property photos), this service parses and saves those fields
directly into their unverified TblProperty draft (NEVER auto-publishing).
"""

from __future__ import annotations

import logging
import os
import re
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.properties import TblProperty

logger = logging.getLogger(__name__)

FACING_MAP = {
    "north-east": 5,
    "northeast": 5,
    "north east": 5,
    "north-west": 6,
    "northwest": 6,
    "north west": 6,
    "south-east": 7,
    "southeast": 7,
    "south east": 7,
    "south-west": 8,
    "southwest": 8,
    "south west": 8,
    "east": 1,
    "west": 2,
    "north": 3,
    "south": 4,
}

MIME_EXT_MAP = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}

UPLOADS_ROOT = Path(__file__).resolve().parents[3] / "uploads" / "whatsapp-listings"


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        return float(str(val or "").strip() or default)
    except (TypeError, ValueError):
        return default


def _safe_int(val: Any, default: int = 0) -> int:
    try:
        return int(float(str(val or "").strip() or default))
    except (TypeError, ValueError):
        return default


def compute_draft_completeness(prop: TblProperty) -> Tuple[int, List[str]]:
    """Compute completeness score (0-100) and missing fields for a TblProperty draft."""
    score = 0
    missing: List[str] = []

    if (prop.property_type or 0) > 0:
        score += 10
    else:
        missing.append("Purpose")

    if (prop.sublocality_address or "").strip():
        score += 15
    else:
        missing.append("Locality")

    if _safe_float(prop.area, 0.0) > 0:
        score += 15
    else:
        missing.append("Area")

    if _safe_float(prop.expected_price, 0.0) > 0:
        score += 15
    else:
        missing.append("Price")

    if (prop.project_name or "").strip():
        score += 10
    else:
        missing.append("Title")

    if str(prop.location_lat or "").strip() and str(prop.location_long or "").strip():
        score += 10
    else:
        missing.append("Map Pin")

    has_specs = bool(
        _safe_int(prop.noof_bhk, 0) > 0
        or _safe_int(prop.feature_furnished, 0) > 0
        or (str(prop.furnished_type or "").strip() not in ("", "0"))
        or (str(prop.width_facing_road or "").strip() not in ("", "0"))
        or _safe_int(prop.boundary, 0) > 0
        or _safe_int(prop.corner, 0) > 0
        or _safe_int(prop.facing, 0) > 0
        or (prop.property_type == 3)
    )
    if has_specs:
        score += 10
    else:
        missing.append("Specifications")

    if len((prop.description or "").strip()) >= 20:
        score += 5
    else:
        missing.append("Description")

    imgs = [u.strip() for u in (prop.images or "").split(",") if u.strip()]
    if imgs:
        score += 10
    else:
        missing.append("Photos")

    return min(100, score), missing


def extract_property_fields_from_text(text: str) -> Dict[str, Any]:
    """Deterministically parse Hinglish/English seller replies into structured property fields."""
    raw = (text or "").strip()
    if not raw:
        return {}
    lower = raw.lower()
    extracted: Dict[str, Any] = {}

    # 1. Price (Cr / Crore / Lakh / Lac / L / K / raw INR with price/rs/₹)
    cr_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:cr|crore|crores)\b", lower)
    lakh_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|l)\b", lower)
    k_match = re.search(r"(?:price|rent|rs\.?|₹)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*k\b", lower)
    raw_price_match = re.search(
        r"(?:price|rate|demand|rent|rs\.?|₹)\s*[:\-]?\s*([0-9,]{5,12})\b", lower
    )
    if cr_match:
        extracted["expected_price"] = int(round(float(cr_match.group(1)) * 10_000_000))
    elif lakh_match:
        extracted["expected_price"] = int(round(float(lakh_match.group(1)) * 100_000))
    elif k_match:
        extracted["expected_price"] = int(round(float(k_match.group(1)) * 1_000))
    elif raw_price_match:
        digits = raw_price_match.group(1).replace(",", "")
        if digits.isdigit() and int(digits) >= 1000:
            extracted["expected_price"] = int(digits)

    # 2. Area & Unit
    area_match = re.search(
        r"(\d+(?:\.\d+)?)\s*(sq\.?\s*ft\.?|sqft|square\s*feet|sq\.?\s*yd\.?|sqyd|gaj|sq\.?\s*m\.?|sqm)\b",
        lower,
    )
    if area_match:
        area_num = area_match.group(1)
        unit_raw = area_match.group(2).replace(" ", "").replace(".", "")
        if unit_raw in ("gaj", "sqyd"):
            unit_norm = "Sq.Yd"
        elif unit_raw in ("sqm",):
            unit_norm = "Sq.M"
        else:
            unit_norm = "Sq.Ft"
        extracted["area"] = area_num
        extracted["area_unit"] = unit_norm

    # 3. BHK
    bhk_match = re.search(r"\b([1-9])\s*bhk\b", lower)
    if bhk_match:
        extracted["noof_bhk"] = int(bhk_match.group(1))

    # 4. Bathrooms
    bath_match = re.search(r"\b([1-9])\s*(?:bath|baths|bathroom|bathrooms|washroom|washrooms)\b", lower)
    if bath_match:
        extracted["baathroom"] = int(bath_match.group(1))

    # 5. Furnishing
    if re.search(r"\bfully[\s\-]*furnished\b", lower):
        extracted["furnished_type"] = "Fully Furnished"
        extracted["feature_furnished"] = 1
    elif re.search(r"\bsemi[\s\-]*furnished\b", lower):
        extracted["furnished_type"] = "Semi-Furnished"
        extracted["feature_furnished"] = 1
    elif re.search(r"\bun[\s\-]*furnished\b", lower):
        extracted["furnished_type"] = "Unfurnished"
        extracted["feature_furnished"] = 0

    # 6. Facing
    for key, code in FACING_MAP.items():
        if re.search(rf"\b{re.escape(key)}(?:\s+facing)?\b", lower):
            extracted["facing"] = code
            extracted["facing_label"] = key.title()
            break

    # 7. Floor
    floor_match = re.search(r"\b(ground|\d{1,2})(?:st|nd|rd|th)?\s*floor\b", lower)
    if floor_match:
        fl = floor_match.group(1)
        extracted["property_which_floors"] = "0" if fl == "ground" else fl

    # 8. Road width
    road_match = re.search(r"\b(\d{1,3})\s*(?:ft|feet)\s*(?:wide\s*)?road\b", lower)
    if road_match:
        extracted["width_facing_road"] = road_match.group(1)

    return extracted


class SellerDraftCollector:
    """Finds and updates a seller's active incomplete draft from WhatsApp text or photos."""

    def __init__(self, db: AsyncSession):
        self.db = db

    async def find_active_incomplete_draft(self, mobile: str) -> Optional[TblProperty]:
        """Find the latest unverified incomplete TblProperty draft owned by this mobile."""
        digits = re.sub(r"\D", "", str(mobile or ""))
        last10 = digits[-10:] if len(digits) >= 10 else digits
        variants = list({mobile, digits, last10, f"91{last10}", f"+91{last10}", f"0{last10}"} - {""})
        if not variants:
            return None

        stmt = (
            select(TblProperty)
            .where(
                TblProperty.source_owner_mobile.in_(variants),
                TblProperty.verified_status == 0,
                TblProperty.deleted_at.is_(None),
                TblProperty.recyclebin_status == 0,
            )
            .order_by(TblProperty.property_id.desc())
            .limit(1)
        )
        prop = (await self.db.execute(stmt)).scalar_one_or_none()
        if not prop:
            return None
        score, missing = compute_draft_completeness(prop)
        if not missing and score >= 100:
            return None
        return prop

    @staticmethod
    async def save_whatsapp_photo(property_code: str, media_bytes: bytes, mime_type: str = "image/jpeg") -> str:
        """Optimize inbound WhatsApp image to WebP and store in Cloudflare R2 (with local /uploads/properties fallback)."""
        import asyncio
        from app.services.media_service import _optimize_to_webp, _upload_to_r2

        ext = MIME_EXT_MAP.get((mime_type or "").lower().split(";")[0].strip(), "jpg")
        safe_code = re.sub(r"[^a-zA-Z0-9_-]", "", property_code or "draft")
        optimized_bytes, out_ext = await asyncio.to_thread(_optimize_to_webp, media_bytes, f".{ext}")
        filename = f"wa_{safe_code}_{uuid.uuid4().hex[:10]}{out_ext}"
        content_type = "image/webp" if out_ext == ".webp" else f"image/{out_ext.lstrip('.')}"
        object_key = f"properties/{filename}"

        # Prefer Cloudflare R2 so Admin Panel & Website render real images everywhere
        if not os.environ.get("PYTEST_CURRENT_TEST"):
            r2_url = await asyncio.to_thread(_upload_to_r2, object_key, optimized_bytes, content_type)
            if r2_url:
                return r2_url

        # Local fallback (used in tests or when R2 keys are not set)
        local_dir = Path(__file__).resolve().parents[3] / "uploads" / "properties"
        local_dir.mkdir(parents=True, exist_ok=True)
        dest = local_dir / filename
        dest.write_bytes(optimized_bytes)
        return f"/uploads/properties/{filename}"

    async def build_guided_prompt(self, mobile: str) -> Optional[Dict[str, Any]]:
        """Build a step-by-step WhatsApp prompt telling the seller exactly what to send next."""
        prop = await self.find_active_incomplete_draft(mobile)
        if not prop:
            return None
        score, missing = compute_draft_completeness(prop)
        code = prop.propertyid_no or f"PROP-{prop.property_id}"
        title = prop.project_name or prop.sublocality_address or "your property"

        steps: List[str] = []
        if "Price" in missing or "Area" in missing or "Specifications" in missing:
            steps.append("• Reply with details (e.g. `3BHK, 1250 sq ft, 45 lakh, semi-furnished, east facing`)")
        if "Photos" in missing:
            steps.append("• Send 2–3 property photos directly in this chat")
        if "Map Pin" in missing:
            steps.append("• Share property Location Pin (tap 📎 → Location)")
        if "Description" in missing:
            steps.append("• Share 1–2 lines about nearby landmarks/highlights")
        if not steps:
            steps.append(f"• Share any remaining details: {', '.join(missing[:3])}")

        reply_text = (
            f"Great! Let's complete your listing {title} ({code}) right here on WhatsApp (currently {score}% complete):\n\n"
            + "\n".join(steps)
            + "\n\nSend them one by one or together — I'll update your listing automatically!"
        )
        return {
            "property_id": prop.property_id,
            "property_code": code,
            "completeness_score": score,
            "missing_fields": missing,
            "reply_text": reply_text,
        }

    async def process_seller_reply(
        self,
        *,
        mobile: str,
        text: str,
        media_bytes: Optional[bytes] = None,
        media_mime: Optional[str] = None,
        media_url: Optional[str] = None,
        location_lat: Optional[float] = None,
        location_long: Optional[float] = None,
    ) -> Optional[Dict[str, Any]]:
        """Update the seller's active incomplete draft if the message provides fields or photos.

        Returns None if the seller has no active incomplete draft or message has no property updates.
        """
        prop = await self.find_active_incomplete_draft(mobile)
        if not prop:
            return None

        before_score, before_missing = compute_draft_completeness(prop)
        extracted = extract_property_fields_from_text(text)
        updated_labels: List[str] = []

        # Apply extracted structured fields (never touching verified_status or is_active)
        if "expected_price" in extracted:
            prop.expected_price = extracted["expected_price"]
            updated_labels.append("Price")
        if "area" in extracted:
            prop.area = str(extracted["area"])
            if extracted.get("area_unit"):
                prop.area_unit = str(extracted["area_unit"])
            updated_labels.append("Area")
        if "noof_bhk" in extracted:
            prop.noof_bhk = int(extracted["noof_bhk"])
            updated_labels.append(f"{extracted['noof_bhk']} BHK")
        if "baathroom" in extracted:
            prop.baathroom = int(extracted["baathroom"])
            updated_labels.append("Bathrooms")
        if "furnished_type" in extracted:
            prop.furnished_type = extracted["furnished_type"]
            prop.feature_furnished = int(extracted["feature_furnished"])
            updated_labels.append("Furnishing")
        if "facing" in extracted:
            prop.facing = int(extracted["facing"])
            updated_labels.append(f"{extracted.get('facing_label', '')} Facing".strip())
        if "property_which_floors" in extracted:
            prop.property_which_floors = str(extracted["property_which_floors"])
            updated_labels.append("Floor")
        if "width_facing_road" in extracted:
            prop.width_facing_road = str(extracted["width_facing_road"])
            updated_labels.append("Road Width")

        # Save inbound photo if provided
        saved_photo_url: Optional[str] = None
        if media_bytes:
            saved_photo_url = await self.save_whatsapp_photo(
                prop.propertyid_no or f"prop-{prop.property_id}",
                media_bytes,
                media_mime or "image/jpeg",
            )
        elif media_url:
            saved_photo_url = media_url.strip()

        if saved_photo_url:
            existing_imgs = [u.strip() for u in (prop.images or "").split(",") if u.strip()]
            if saved_photo_url not in existing_imgs:
                existing_imgs.append(saved_photo_url)
                prop.images = ",".join(existing_imgs)
            updated_labels.append("Photo")

        # Save inbound WhatsApp Location Pin (Map Pin)
        if location_lat is not None and location_long is not None:
            prop.location_lat = str(location_lat)
            prop.location_long = str(location_long)
            updated_labels.append("Map Pin")

        # If description is missing and seller sent a descriptive sentence (>= 25 chars)
        clean_text = (text or "").strip()
        if (
            "Description" in before_missing
            and len(clean_text) >= 25
            and not clean_text.startswith("[")
            and not re.search(r"\b(buy|rent|chahiye|looking for|search)\b", clean_text.lower())
        ):
            prop.description = clean_text[:1000]
            updated_labels.append("Description")

        if not updated_labels:
            return None

        # Safety invariant: NEVER auto-publish seller drafts
        prop.verified_status = 0
        prop.is_active = 0

        # Auto-assign to available Salesperson if still unassigned
        assigned_emp = None
        if not getattr(prop, "assigned_user_id", 0):
            try:
                from app.services.assignment_service import auto_assign_property_to_sales

                assigned_emp = await auto_assign_property_to_sales(prop, self.db)
            except Exception as exc:
                logger.warning("Auto-assignment skipped in SellerDraftCollector: %s", exc)

        await self.db.commit()
        await self.db.refresh(prop)

        if assigned_emp is not None and int(prop.assigned_user_id or 0) > 0:
            try:
                from app.services.notifications.staff_notification_service import notify_staff

                prop_label = prop.project_name or prop.sublocality_address or prop.propertyid_no or f"PROP-{prop.property_id}"
                await notify_staff(
                    self.db,
                    category="PROPERTY",
                    event_type="PROPERTY_ASSIGNED",
                    title=f"New Property Draft Assigned ({prop.propertyid_no or prop.property_id})",
                    body=f"WhatsApp seller draft {prop_label} has been assigned to you.",
                    target_screen="PropertyForm",
                    target_id=str(prop.property_id),
                    payload={"propertyId": int(prop.property_id), "mode": "edit"},
                    channel_id="propira_assignments",
                    employee_pks=[int(prop.assigned_user_id)],
                    allow_self=True,
                )
                if self.db.in_transaction():
                    await self.db.commit()
            except Exception as exc:
                logger.warning("Property assignment notification failed in SellerDraftCollector: %s", exc)

        after_score, after_missing = compute_draft_completeness(prop)
        code = prop.propertyid_no or f"PROP-{prop.property_id}"
        title = prop.project_name or prop.sublocality_address or "your property"
        saved_str = ", ".join(dict.fromkeys(updated_labels))

        if not after_missing or after_score >= 90:
            reply_text = (
                f"Thank you! Updated {saved_str} for {title} ({code}) — now {after_score}% complete. "
                f"Your listing is ready for Propira Verification Team review and will go LIVE once verified!"
            )
        else:
            next_needed = ", ".join(after_missing[:3])
            reply_text = (
                f"Saved {saved_str} for {title} ({code}) — listing is now {after_score}% complete! "
                f"Please share the remaining details right here on WhatsApp: {next_needed}."
            )

        return {
            "property_id": prop.property_id,
            "property_code": code,
            "updated_fields": list(dict.fromkeys(updated_labels)),
            "before_score": before_score,
            "completeness_score": after_score,
            "missing_fields": after_missing,
            "saved_photo_url": saved_photo_url,
            "reply_text": reply_text,
        }
