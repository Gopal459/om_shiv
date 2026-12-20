"""Agent #16: Propira Guide Collector Agent (propira_guide_crawler).

Monitors official Rajasthan & Central government portals for new property/land-law orders,
notifications, circulars, and Acts/Rules as defined in `Propira Guide AI Agent.pdf`.

Strict Governance Rules:
  1. Never scrapes Type C (LIVE_LINK_C, e.g., Apna Khata) or Type D (MANUAL_D, CAPTCHA/login).
  2. Respects robots.txt and polite rate-limiting delays between requests.
  3. Extracts text with Hindi + English OCR (`extract_text_with_hindi_ocr`).
  4. Deduplicates by SHA-256 content hash and source_url.
  5. Stages every newly discovered document as `rule_status = 'PENDING_APPROVAL'`
     (never auto-published until Deepak ji's team approves it in Admin Panel).
  6. Generates the Daily Morning Summary (`generate_morning_digest`) of new orders,
     pending approvals, source health alerts, and open unanswered user queries.
"""

from __future__ import annotations

import asyncio
import hashlib
import html as html_lib
import logging
import os
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.documents import AIDocument
from app.models.guide_agent import GuideCrawlRun, GuideSource, GuideUnansweredQuery
from app.services.ai.llm_client import AIClientService
from app.services.ai.ocr_service import extract_text_with_hindi_ocr
from app.services.ai.safety_guardrails import SafetyGuardrailsService

logger = logging.getLogger(__name__)

BOT_USER_AGENT = "PropiraGuideBot/1.0 (+https://propira.com/docs-ai)"
GUIDE_UPLOADS_DIR = os.path.join("uploads", "guide_docs")

_HREF_REGEX = re.compile(
    r"""<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>(.*?)</a>""",
    re.IGNORECASE | re.DOTALL,
)
_TAG_STRIP_REGEX = re.compile(r"<[^>]+>")
_DATE_PATTERNS = [
    # DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    re.compile(r"\b(\d{1,2})[/\-.](\d{1,2})[/\-.](20\d{2}|19\d{2})\b"),
    # YYYY-MM-DD
    re.compile(r"\b(20\d{2}|19\d{2})-(\d{1,2})-(\d{1,2})\b"),
]


def _parse_first_date(text: str) -> Optional[date]:
    if not text:
        return None
    for idx, pat in enumerate(_DATE_PATTERNS):
        m = pat.search(text)
        if not m:
            continue
        try:
            if idx == 0:
                d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
            else:
                y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
            if 1 <= mo <= 12 and 1 <= d <= 31:
                return date(y, mo, d)
        except ValueError:
            continue
    return None


_TR_REGEX = re.compile(r"<tr\b[^>]*>(.*?)</tr>", re.IGNORECASE | re.DOTALL)
_NOISE_URL_KEYWORDS = (
    "contact", "directory", "calendar", "feedback", "sitemap", "login",
    "screen-reader", "accessibility", "rti", "tender", "photo-gallery",
)


def _extract_links_from_html(html: str, base_url: str) -> List[Tuple[str, str]]:
    """Extract (absolute_url, clean_title) pairs strictly for downloadable PDF documents.

    Prefers table-row context (<tr>) so generic buttons like 'Click to View' or 'Download'
    inherit the real government order/circular title from the same row.
    """
    found: List[Tuple[str, str]] = []
    seen: set[str] = set()
    generic_anchors = {"download", "click to view", "click here", "view", "pdf", "open", "here", "link", "details"}

    # Pass 1: Extract PDFs inside HTML tables (most Rajasthan govt portals list orders in <tr> rows)
    for tr_match in _TR_REGEX.finditer(html or ""):
        row_html = tr_match.group(1) or ""
        if ".pdf" not in row_html.lower():
            continue
        row_plain = html_lib.unescape(re.sub(r"\s+", " ", _TAG_STRIP_REGEX.sub(" ", row_html))).strip()
        # Strip trailing generic CTA text from row title
        row_clean = re.sub(r"\b(Click\s+to\s+View|Download|View\s+PDF|View)\b", "", row_plain, flags=re.IGNORECASE)
        row_clean = re.sub(r"\s+", " ", row_clean).strip(" -|:")

        for a_match in _HREF_REGEX.finditer(row_html):
            raw_href = (a_match.group(1) or "").strip()
            if not raw_href or ".pdf" not in raw_href.lower():
                continue
            abs_url = urljoin(base_url, raw_href)
            if abs_url in seen or any(nw in abs_url.lower() for nw in _NOISE_URL_KEYWORDS):
                continue
            anchor_text = html_lib.unescape(re.sub(r"\s+", " ", _TAG_STRIP_REGEX.sub(" ", a_match.group(2) or ""))).strip()
            title = (
                row_clean[:220]
                if (not anchor_text or anchor_text.lower() in generic_anchors or len(anchor_text) <= 5) and len(row_clean) > 6
                else (anchor_text or os.path.basename(urlparse(abs_url).path))
            )
            seen.add(abs_url)
            found.append((abs_url, title))

    # Pass 2: Any remaining standalone .pdf links outside tables
    for match in _HREF_REGEX.finditer(html or ""):
        raw_href = (match.group(1) or "").strip()
        if not raw_href or raw_href.lower().startswith(("javascript:", "mailto:", "tel:")):
            continue
        if ".pdf" not in raw_href.lower():
            continue
        abs_url = urljoin(base_url, raw_href)
        if abs_url in seen or any(nw in abs_url.lower() for nw in _NOISE_URL_KEYWORDS):
            continue
        anchor_text = re.sub(r"\s+", " ", _TAG_STRIP_REGEX.sub(" ", match.group(2) or "")).strip()
        if not anchor_text or anchor_text.lower() in generic_anchors or len(anchor_text) <= 3:
            anchor_text = os.path.splitext(os.path.basename(urlparse(abs_url).path))[0].replace("%20", " ").replace("_", " ")
        seen.add(abs_url)
        found.append((abs_url, anchor_text or "Government PDF Document"))

    return found


def _matches_keywords(text: str, keywords: List[str]) -> bool:
    if not keywords:
        return True
    low = (text or "").lower()
    return any((kw or "").lower() in low for kw in keywords if kw)


class PropiraGuideCrawlerAgent:
    """Agent #16: Polite Government Source Collector & Morning Digest Generator."""

    def __init__(
        self,
        db: AsyncSession,
        ai_client: Optional[AIClientService] = None,
        guardrails: Optional[SafetyGuardrailsService] = None,
        crawl_delay_seconds: float = 2.0,
        max_items_per_source: int = 5,
    ):
        self.db = db
        self.ai_client = ai_client or AIClientService()
        self.guardrails = guardrails or SafetyGuardrailsService(db)
        self.agent_name = "propira_guide_crawler"
        self.crawl_delay_seconds = crawl_delay_seconds
        self.max_items_per_source = max_items_per_source
        self._robots_cache: Dict[str, Optional[RobotFileParser]] = {}

    async def _is_allowed_by_robots(self, client: httpx.AsyncClient, url: str) -> bool:
        """Check robots.txt politely; allow if robots.txt is missing/404."""
        parsed = urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        if origin not in self._robots_cache:
            rp = RobotFileParser()
            robots_url = f"{origin}/robots.txt"
            try:
                res = await client.get(robots_url, timeout=8.0)
                if res.status_code == 200 and res.text:
                    rp.parse(res.text.splitlines())
                    self._robots_cache[origin] = rp
                else:
                    self._robots_cache[origin] = None
            except Exception:
                self._robots_cache[origin] = None

        cached = self._robots_cache.get(origin)
        if cached is None:
            return True
        try:
            return cached.can_fetch(BOT_USER_AGENT, url)
        except Exception:
            return True

    def _is_source_due(self, source: GuideSource, force: bool = False) -> bool:
        if force or not source.last_checked_at:
            return True
        now = datetime.now(timezone.utc)
        last = source.last_checked_at
        if last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        elapsed = now - last
        freq = (source.frequency or "WEEKLY").upper()
        if freq == "DAILY":
            return elapsed >= timedelta(hours=20)
        if freq == "WEEKLY":
            return elapsed >= timedelta(days=6)
        if freq == "MONTHLY":
            return elapsed >= timedelta(days=28)
        return False

    async def _doc_exists(self, source_url: str, content_hash: Optional[str] = None) -> bool:
        stmt = select(AIDocument.id).where(AIDocument.source_url == source_url)
        if (await self.db.execute(stmt)).scalar_one_or_none() is not None:
            return True
        if content_hash:
            stmt2 = select(AIDocument.id).where(AIDocument.content_hash == content_hash)
            if (await self.db.execute(stmt2)).scalar_one_or_none() is not None:
                return True
        return False

    async def _stage_document(
        self,
        source: GuideSource,
        doc_url: str,
        anchor_title: str,
        raw_bytes: bytes,
        mode: str,
    ) -> Dict[str, Any]:
        """Extract text (Hindi+English OCR), detect metadata, and stage as PENDING_APPROVAL."""
        content_hash = hashlib.sha256(raw_bytes).hexdigest()
        if await self._doc_exists(doc_url, content_hash=content_hash):
            return {"status": "DUPLICATE", "url": doc_url}

        parsed_path = urlparse(doc_url).path
        filename = os.path.basename(parsed_path) or f"{source.code}_{content_hash[:8]}.pdf"
        if "." not in filename:
            filename = f"{filename}.pdf" if raw_bytes.startswith(b"%PDF") else f"{filename}.html"
        ext = filename.rsplit(".", 1)[-1].lower()[:16]

        extracted_text, ocr_used = await extract_text_with_hindi_ocr(raw_bytes, filename)
        if ext in ("html", "htm", "aspx", "php"):
            extracted_text = re.sub(r"\s+", " ", _TAG_STRIP_REGEX.sub(" ", extracted_text)).strip()

        # Sanitize NUL bytes and binary control chars (PostgreSQL UTF-8 rejects \x00)
        extracted_text = extracted_text.replace("\x00", "")
        extracted_text = re.sub(r"[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", extracted_text)
        # If fallback stream parser dumped mostly non-printable/garbage symbols, replace with clean OCR notice
        printable_ratio = (
            sum(1 for ch in extracted_text[:2000] if ch.isalnum() or ch.isspace() or ("\u0900" <= ch <= "\u097f"))
            / max(len(extracted_text[:2000]), 1)
        )
        if printable_ratio < 0.45:
            extracted_text = (
                f"[Scanned PDF requiring Hindi/English OCR review — file saved locally: {filename}. "
                f"Install Tesseract (hin+eng) + PyMuPDF or paste text in Admin Approval Queue before publishing.]"
            )

        # Court sources strictly require matching the configured keywords
        if source.parser_type == "court_keyword_feed":
            combined_search = f"{anchor_title} {filename} {extracted_text[:4000]}"
            if not _matches_keywords(combined_search, source.keywords_filter or []):
                return {"status": "FILTERED_OUT", "url": doc_url}

        # Metadata extraction (deterministic date + clean title/subject)
        issue_dt = (
            _parse_first_date(anchor_title)
            or _parse_first_date(filename)
            or _parse_first_date(extracted_text[:1500])
        )
        has_devanagari = bool(re.search(r"[\u0900-\u097F]", extracted_text[:1000]))
        lang = "hi-en" if has_devanagari else "en"

        generic_anchors = {"download", "click here", "view", "pdf", "open", "here", "link", "details"}
        base_anchor = (anchor_title or "").strip()
        if not base_anchor or base_anchor.lower() in generic_anchors or len(base_anchor) <= 3:
            stem = os.path.splitext(filename)[0].replace("_", " ").replace("-", " ").strip()
            clean_title = f"{source.department} — {stem}"[:255]
        else:
            clean_title = base_anchor[:255]
        subject = clean_title[:500]

        if mode == "SHADOW":
            return {
                "status": "SHADOW_STAGED",
                "title": clean_title,
                "url": doc_url,
                "department": source.department,
                "issue_date": issue_dt.isoformat() if issue_dt else None,
                "ocr_used": ocr_used,
            }

        # LIVE mode: persist raw file + create PENDING_APPROVAL record (never auto-live)
        os.makedirs(GUIDE_UPLOADS_DIR, exist_ok=True)
        safe_fname = f"{source.code}_{content_hash[:12]}_{re.sub(r'[^a-zA-Z0-9._-]', '_', filename)[:80]}"
        saved_path = os.path.join(GUIDE_UPLOADS_DIR, safe_fname)
        try:
            with open(saved_path, "wb") as f:
                f.write(raw_bytes)
        except Exception as exc:
            logger.warning("Could not persist raw guide file %s: %s", saved_path, exc)
            saved_path = None

        async with self.db.begin_nested():
            doc = AIDocument(
                title=clean_title,
                filename=filename[:255],
                file_type=ext,
                file_size=len(raw_bytes),
                category=source.category_name[:64],
                chunk_count=0,
                vector_store="pending_approval",
                status="PENDING_APPROVAL",
                department=source.department[:128],
                subject=subject,
                issue_date=issue_dt,
                effective_date=issue_dt,
                source_url=doc_url,
                source_id=source.id,
                content_hash=content_hash,
                rule_status="PENDING_APPROVAL",
                ocr_used=ocr_used,
                language=lang,
                raw_file_path=saved_path,
                raw_extracted_text=extracted_text[:100_000],
            )
            self.db.add(doc)
            await self.db.flush()

        return {
            "status": "STAGED_PENDING_APPROVAL",
            "document_id": doc.id,
            "title": doc.title,
            "url": doc_url,
            "department": doc.department,
            "issue_date": issue_dt.isoformat() if issue_dt else None,
            "ocr_used": ocr_used,
        }

    async def crawl_source(
        self,
        source: GuideSource,
        mode: str = "SHADOW",
        http_client: Optional[httpx.AsyncClient] = None,
    ) -> Dict[str, Any]:
        """Politely check a single MONITOR_A or ONE_TIME_B source."""
        now = datetime.now(timezone.utc)
        if source.mode in ("LIVE_LINK_C", "MANUAL_D"):
            return {
                "source_code": source.code,
                "status": "SKIPPED_POLICY",
                "reason": f"Mode {source.mode} is never scraped per Propira governance rules.",
                "new_items": 0,
                "duplicates": 0,
            }

        close_client = http_client is None
        client = http_client or httpx.AsyncClient(
            headers={"User-Agent": BOT_USER_AGENT},
            follow_redirects=True,
            timeout=20.0,
        )
        new_items: List[Dict[str, Any]] = []
        duplicates = 0
        errors: List[str] = []

        try:
            allowed = await self._is_allowed_by_robots(client, source.url)
            if not allowed:
                source.last_checked_at = now
                source.last_error = "Disallowed by robots.txt"
                return {
                    "source_code": source.code,
                    "status": "ROBOTS_BLOCKED",
                    "new_items": 0,
                    "duplicates": 0,
                }

            res = await client.get(source.url, timeout=20.0)
            source.last_checked_at = now
            if res.status_code >= 400:
                source.health_status = "UNREACHABLE"
                source.last_error = f"HTTP {res.status_code}"
                return {
                    "source_code": source.code,
                    "status": "HTTP_ERROR",
                    "error": f"HTTP {res.status_code}",
                    "new_items": 0,
                    "duplicates": 0,
                }

            source.health_status = "OK"
            source.last_success_at = now
            source.last_error = None

            # Case 1: Single direct PDF (e.g., Alwar Oran List PDF)
            content_type = (res.headers.get("content-type") or "").lower()
            if source.parser_type == "single_pdf" or "application/pdf" in content_type or res.content.startswith(b"%PDF"):
                staged = await self._stage_document(source, source.url, source.name, res.content, mode)
                if staged["status"] == "DUPLICATE":
                    duplicates += 1
                elif staged["status"] in ("STAGED_PENDING_APPROVAL", "SHADOW_STAGED"):
                    new_items.append(staged)
            else:
                # Case 2: HTML index page with PDF / order links
                links = _extract_links_from_html(res.text, str(res.url))
                checked_count = 0
                for link_url, anchor_title in links:
                    if checked_count >= self.max_items_per_source:
                        break
                    if await self._doc_exists(link_url):
                        duplicates += 1
                        continue
                    if source.parser_type == "court_keyword_feed" and ".pdf" not in link_url.lower():
                        if not _matches_keywords(anchor_title, source.keywords_filter or []):
                            continue

                    if self.crawl_delay_seconds > 0:
                        await asyncio.sleep(self.crawl_delay_seconds)

                    try:
                        doc_res = await client.get(link_url, timeout=20.0)
                        if doc_res.status_code >= 400 or not doc_res.content:
                            continue
                        checked_count += 1
                        staged = await self._stage_document(
                            source, link_url, anchor_title, doc_res.content, mode
                        )
                        if staged["status"] == "DUPLICATE":
                            duplicates += 1
                        elif staged["status"] in ("STAGED_PENDING_APPROVAL", "SHADOW_STAGED"):
                            new_items.append(staged)
                    except Exception as exc:
                        errors.append(f"{link_url}: {exc}")

            return {
                "source_code": source.code,
                "status": "OK",
                "new_items": len(new_items),
                "duplicates": duplicates,
                "items": new_items,
                "errors": errors,
            }
        except httpx.ConnectError as exc:
            err_str = str(exc)
            source.last_checked_at = now
            source.health_status = "SSL_ERROR" if "ssl" in err_str.lower() or "cert" in err_str.lower() else "UNREACHABLE"
            source.last_error = err_str[:400]
            return {
                "source_code": source.code,
                "status": source.health_status,
                "error": err_str[:300],
                "new_items": 0,
                "duplicates": 0,
            }
        except Exception as exc:
            source.last_checked_at = now
            source.health_status = "UNREACHABLE"
            source.last_error = str(exc)[:400]
            return {
                "source_code": source.code,
                "status": "ERROR",
                "error": str(exc)[:300],
                "new_items": 0,
                "duplicates": 0,
            }
        finally:
            if close_client:
                await client.aclose()

    async def run_monitor_cycle(
        self,
        source_codes: Optional[List[str]] = None,
        force: bool = False,
        run_type: str = "SCHEDULED",
        mode_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Run a crawl cycle across active MONITOR_A / ONE_TIME_B sources."""
        mode = (mode_override or await self.guardrails.get_agent_mode(self.agent_name)).upper()
        if mode == "DISABLED":
            return {"status": "DISABLED", "sources_checked": 0, "new_items_found": 0}

        stmt = select(GuideSource).where(
            GuideSource.mode.in_(["MONITOR_A", "ONE_TIME_B"]),
        )
        if source_codes:
            stmt = stmt.where(GuideSource.code.in_(source_codes))
        else:
            stmt = stmt.where(GuideSource.is_active.is_(True))

        sources = list((await self.db.execute(stmt.order_by(GuideSource.category_no, GuideSource.id))).scalars().all())
        due_sources = [s for s in sources if self._is_source_due(s, force=force)]

        run = GuideCrawlRun(
            run_type=run_type,
            mode=mode,
            started_at=datetime.now(timezone.utc),
        )
        self.db.add(run)
        await self.db.flush()

        total_new = 0
        total_dups = 0
        total_errors = 0
        per_source: List[Dict[str, Any]] = []

        async with httpx.AsyncClient(
            headers={"User-Agent": BOT_USER_AGENT},
            follow_redirects=True,
            timeout=20.0,
        ) as client:
            for src in due_sources:
                res = await self.crawl_source(src, mode=mode, http_client=client)
                per_source.append(res)
                total_new += int(res.get("new_items", 0))
                total_dups += int(res.get("duplicates", 0))
                if res.get("status") not in ("OK", "SKIPPED_POLICY", "ROBOTS_BLOCKED"):
                    total_errors += 1

        run.sources_checked = len(due_sources)
        run.new_items_found = total_new
        run.skipped_duplicates = total_dups
        run.errors_count = total_errors
        run.details_json = {"results": per_source}
        run.finished_at = datetime.now(timezone.utc)

        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=None,
            channel="GOVT_PORTALS",
            mode=mode,
            trigger_event=f"guide_crawl_{run_type.lower()}",
            input_summary=f"sources={len(due_sources)}, force={force}",
            output_response=f"new={total_new}, dups={total_dups}, errors={total_errors}",
            tools_called=["propira_guide_crawler"],
            status="SUCCESS" if total_errors == 0 else "PARTIAL",
        )
        await self.db.flush()

        return {
            "run_id": run.id,
            "mode": mode,
            "sources_checked": run.sources_checked,
            "new_items_found": total_new,
            "skipped_duplicates": total_dups,
            "errors_count": total_errors,
            "results": per_source,
        }


async def generate_morning_digest(db: AsyncSession) -> Dict[str, Any]:
    """Build and persist the Daily Morning Summary (Rule #8 from PDF)."""
    now = datetime.now(timezone.utc)
    since_24h = now - timedelta(hours=24)

    new_docs = list(
        (
            await db.execute(
                select(AIDocument)
                .where(AIDocument.created_at >= since_24h, AIDocument.source_id.is_not(None))
                .order_by(AIDocument.id.desc())
            )
        ).scalars().all()
    )
    pending_count = (
        await db.execute(
            select(func.count(AIDocument.id)).where(AIDocument.rule_status == "PENDING_APPROVAL")
        )
    ).scalar_one() or 0
    active_count = (
        await db.execute(
            select(func.count(AIDocument.id)).where(AIDocument.rule_status == "ACTIVE")
        )
    ).scalar_one() or 0
    superseded_count = (
        await db.execute(
            select(func.count(AIDocument.id)).where(AIDocument.rule_status == "SUPERSEDED")
        )
    ).scalar_one() or 0
    unhealthy_sources = list(
        (
            await db.execute(
                select(GuideSource).where(GuideSource.health_status != "OK")
            )
        ).scalars().all()
    )
    open_unanswered = (
        await db.execute(
            select(func.count(GuideUnansweredQuery.id)).where(GuideUnansweredQuery.status == "OPEN")
        )
    ).scalar_one() or 0

    lines: List[str] = [
        f"Propira Property Guide — Morning Summary ({now.strftime('%d %b %Y')})",
        "--------------------------------------------------",
        f"1. Aaj naye orders / PDFs (last 24h): {len(new_docs)}",
    ]
    if new_docs:
        for d in new_docs[:10]:
            dt_str = d.issue_date.isoformat() if d.issue_date else "Date N/A"
            lines.append(f"   • [{d.department or d.category}] {d.title} ({dt_str}) — Status: {d.rule_status}")
    else:
        lines.append("   • Koi naya order/PDF pichle 24 ghante mein nahi aaya.")

    lines.extend(
        [
            f"2. Approval Pending (Deepak ji ki team ke liye): {pending_count} files",
            f"3. Guide Knowledge Base: {active_count} Active (चालू) rules | {superseded_count} Superseded (पुराने) rules",
            f"4. Open Unanswered User Queries: {open_unanswered}",
            f"5. Source Health Alerts / Team Check Required: {len(unhealthy_sources)}",
        ]
    )
    for src in unhealthy_sources[:8]:
        lines.append(f"   • {src.name} ({src.health_status}): {src.url}")

    digest_text = "\n".join(lines)

    run = GuideCrawlRun(
        run_type="DIGEST",
        mode="LIVE",
        sources_checked=0,
        new_items_found=len(new_docs),
        skipped_duplicates=0,
        errors_count=len(unhealthy_sources),
        details_json={
            "pending_approvals": pending_count,
            "active_rules": active_count,
            "superseded_rules": superseded_count,
            "open_unanswered_queries": open_unanswered,
            "unhealthy_sources_count": len(unhealthy_sources),
        },
        morning_digest_text=digest_text,
        started_at=now,
        finished_at=now,
    )
    db.add(run)
    await db.flush()

    return {
        "digest_id": run.id,
        "generated_at": now.isoformat(),
        "new_last_24h": len(new_docs),
        "pending_approvals": pending_count,
        "active_rules": active_count,
        "superseded_rules": superseded_count,
        "open_unanswered_queries": open_unanswered,
        "unhealthy_sources_count": len(unhealthy_sources),
        "morning_digest_text": digest_text,
    }
