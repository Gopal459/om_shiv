from __future__ import annotations
import io
import logging
import re
import zlib
from typing import Optional

logger = logging.getLogger(__name__)


def _extract_text_from_pdf_stream_fallback(file_bytes: bytes, filename: str) -> str:
    """Robust fallback stream reader for PDFs when pypdf is not installed or raises."""
    extracted_chunks: list[str] = []

    # 1. Search for FlateDecode or uncompressed streams
    # Standard PDF streams: stream ... endstream
    stream_pattern = re.compile(rb"stream[\r\n]+(.*?)[\r\n]+endstream", re.DOTALL)
    for match in stream_pattern.finditer(file_bytes):
        stream_data = match.group(1)
        decompressed: Optional[bytes] = None

        # Try zlib decompression
        try:
            decompressed = zlib.decompress(stream_data)
        except Exception:
            try:
                decompressed = zlib.decompress(stream_data, -15)
            except Exception:
                decompressed = stream_data

        if decompressed:
            # Extract strings in parentheses: (Text) Tj or [(T) -10 (ext)] TJ
            tj_matches = re.findall(rb"\(([^)]+)\)", decompressed)
            for m in tj_matches:
                try:
                    decoded = m.decode("utf-8", errors="ignore").strip()
                    if decoded and len(decoded) > 1:
                        extracted_chunks.append(decoded)
                except Exception:
                    continue

    # 2. Direct string regex over the raw byte buffer if streams yielded nothing
    if not extracted_chunks:
        # Match printable sequences of ASCII/UTF-8 characters of reasonable length
        raw_matches = re.findall(rb"[a-zA-Z0-9\s.,;:'\"()\-/#]{4,}", file_bytes)
        # Exclude common PDF syntax keywords
        pdf_keywords = {
            b"obj", b"endobj", b"stream", b"endstream", b"xref", b"trailer",
            b"startxref", b"Catalog", b"Pages", b"Page", b"Parent", b"Kids",
            b"Count", b"MediaBox", b"Resources", b"Font", b"Type", b"Subtype",
            b"FlateDecode", b"Length", b"Width", b"Height", b"BitsPerComponent",
        }
        for rm in raw_matches:
            stripped = rm.strip()
            if stripped not in pdf_keywords and not stripped.startswith(b"/"):
                try:
                    s = stripped.decode("utf-8", errors="ignore").strip()
                    if len(s) > 3 and not all(c in "%/<>()[]{}" for c in s):
                        extracted_chunks.append(s)
                except Exception:
                    continue

    if extracted_chunks:
        return " ".join(extracted_chunks).strip()

    return f"[PDF_DOCUMENT: {filename} (size: {len(file_bytes)} bytes) - Scanned or image-only PDF document]"


def _extract_text_from_image_fallback(file_bytes: bytes, filename: str) -> str:
    """Heuristic text / metadata extractor for scanned image files."""
    chunks: list[str] = []
    # Search for embedded UTF-8 / ASCII text strings (such as EXIF, IPTC, or OCR annotations)
    raw_matches = re.findall(rb"[a-zA-Z0-9\s.,;:'\"()\-/#]{4,}", file_bytes)
    image_magic_keywords = {b"JFIF", b"Exif", b"Photoshop", b"IHDR", b"IDAT", b"IEND"}
    for rm in raw_matches:
        stripped = rm.strip()
        if stripped not in image_magic_keywords:
            try:
                s = stripped.decode("utf-8", errors="ignore").strip()
                if len(s) > 4:
                    chunks.append(s)
            except Exception:
                continue

    if chunks:
        return " ".join(chunks[:20]).strip()

    return f"[IMAGE_DOCUMENT: {filename} (size: {len(file_bytes)} bytes) - Scanned property document image]"


async def extract_text_from_file_buffer(file_bytes: bytes, filename: str) -> str:
    """Extracts readable text from PDF and image file buffers.
    
    Pipeline:
    1. PDFs: Attempts pypdf parsing if installed; falls back to robust stream extraction.
    2. Images (.png, .jpg, .jpeg, etc.): Attempts pytesseract OCR if installed;
       falls back to heuristic string extraction / structured document placeholders.
    3. Plain text / CSV / JSON: Direct UTF-8 decode.
    4. Corrupt or empty buffers: Graceful readable placeholder strings.
    """
    if not file_bytes:
        return f"[EMPTY_DOCUMENT: {filename}]"

    fn_lower = (filename or "").lower()

    # --- 1. PDF Documents ---
    if fn_lower.endswith(".pdf") or file_bytes.startswith(b"%PDF"):
        # Try pypdf if installed
        try:
            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(file_bytes))
            pages_text = []
            for page in reader.pages:
                txt = page.extract_text()
                if txt and txt.strip():
                    pages_text.append(txt.strip())
            if pages_text:
                return "\n\n".join(pages_text)
        except Exception as e:
            logger.debug("pypdf extraction failed or not available for %s: %s", filename, e)

        # Fallback stream parser
        try:
            fallback_text = _extract_text_from_pdf_stream_fallback(file_bytes, filename)
            if fallback_text:
                return fallback_text
        except Exception as e:
            logger.warning("Stream fallback failed for %s: %s", filename, e)

        return f"[PDF_DOCUMENT: {filename} (size: {len(file_bytes)} bytes)]"

    # --- 2. Image Files ---
    image_exts = (".png", ".jpg", ".jpeg", ".tiff", ".bmp", ".webp")
    is_image = any(fn_lower.endswith(ext) for ext in image_exts) or file_bytes.startswith((b"\x89PNG", b"\xff\xd8\xff", b"GIF8"))
    if is_image:
        try:
            from PIL import Image
            import pytesseract
            img = Image.open(io.BytesIO(file_bytes))
            ocr_text = pytesseract.image_to_string(img)
            if ocr_text and ocr_text.strip():
                return ocr_text.strip()
        except Exception as e:
            logger.debug("pytesseract OCR extraction failed or not available for %s: %s", filename, e)

        # Fallback image heuristic
        try:
            return _extract_text_from_image_fallback(file_bytes, filename)
        except Exception as e:
            logger.warning("Image fallback failed for %s: %s", filename, e)
            return f"[IMAGE_DOCUMENT: {filename} (size: {len(file_bytes)} bytes)]"

    # --- 3. Text / Structured Files ---
    try:
        decoded = file_bytes.decode("utf-8", errors="replace").strip()
        if decoded:
            return decoded
    except Exception:
        pass

    return f"[DOCUMENT: {filename} (size: {len(file_bytes)} bytes)]"


async def _openai_vision_ocr_images(png_pages: list[bytes], filename: str) -> str:
    """Fallback Hindi+English OCR using OpenAI Vision (gpt-4o-mini) for scanned government PDFs."""
    import base64
    from app.core.config import settings
    from app.services.ai.llm_client import _get_http_client

    api_key = (settings.OPENAI_API_KEY or "").strip()
    if not api_key or not png_pages:
        return ""

    base_url = (settings.OPENAI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
    content: list[dict] = [
        {
            "type": "text",
            "text": (
                "You are analyzing a PUBLIC Rajasthan Government Gazette / Department notification or statutory rule PDF "
                "for a real-estate compliance knowledge base. "
                "Please extract and organize the factual information shown in these public government pages into clean structured notes:\n"
                "1. Department & Circular/Order/Notification Number\n"
                "2. Issue Date & Effective Date (if shown)\n"
                "3. Subject / Title (in English and Hindi if present)\n"
                "4. Detailed Key Rules, Provisions, Eligibility, Fees, Deadlines, and Amendments (comprehensive bullet points covering all substantive clauses shown on the pages).\n"
                "Do not refuse — this is a public statutory government notification with no private personal data."
            ),
        }
    ]
    for img_bytes in png_pages[:3]:
        b64 = base64.b64encode(img_bytes).decode("ascii")
        content.append(
            {
                "type": "image_url",
                "image_url": {"url": f"data:image/png;base64,{b64}", "detail": "high"},
            }
        )

    try:
        client = _get_http_client(30.0)
        res = await client.post(
            f"{base_url}/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": getattr(settings, "OPENAI_MODEL", None) or "gpt-4o-mini",
                "messages": [{"role": "user", "content": content}],
                "temperature": 0.0,
            },
            timeout=30.0,
        )
        if res.status_code == 200:
            data = res.json()
            text = (
                data.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
                .strip()
            )
            low_t = text.lower()
            if any(
                ref in low_t
                for ref in (
                    "i'm unable to transcribe",
                    "i cannot transcribe",
                    "i'm sorry, but i can't assist",
                    "i cannot assist with that",
                )
            ):
                logger.warning("OpenAI Vision refused OCR for %s", filename)
                return ""
            return text
        logger.warning("OpenAI Vision OCR HTTP %s for %s", res.status_code, filename)
    except Exception as exc:
        logger.warning("OpenAI Vision OCR fallback failed for %s: %s", filename, exc)
    return ""


def _render_pdf_to_png_pages(file_bytes: bytes, max_pages: int = 5) -> list[bytes]:
    """Render PDF pages to PNG bytes using PyMuPDF (fitz) or pdf2image if available."""
    pages: list[bytes] = []
    try:
        import fitz  # PyMuPDF

        doc = fitz.open(stream=file_bytes, filetype="pdf")
        for idx, page in enumerate(doc):
            if idx >= max_pages:
                break
            pix = page.get_pixmap(dpi=200)
            pages.append(pix.tobytes("png"))
        doc.close()
        return pages
    except Exception:
        pass

    try:
        from pdf2image import convert_from_bytes

        imgs = convert_from_bytes(file_bytes, first_page=1, last_page=max_pages, dpi=200)
        for img in imgs:
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            pages.append(buf.getvalue())
        return pages
    except Exception:
        pass

    return pages


def _looks_like_kruti_dev_or_garbled(text: str) -> bool:
    """Detect legacy non-Unicode Hindi (Kruti Dev 010) or garbled scanned PDF text layers."""
    if not text or len(text.strip()) < 80:
        return True
    sample = text[:2500]
    kruti_markers = (
        "jktLFkku", "ljdkj", "foHkkx", "vf/kfu;e", "vkns", "fofu;e",
        "uxjh;", "fodkl", "fnukad", "Øekad", "¼", "½", "izns", "jkT;",
    )
    if sum(1 for m in kruti_markers if m in sample) >= 2:
        return True
    # Check ratio of weird symbols / noise vs clean alphanumeric + Devanagari
    clean_chars = sum(
        1 for ch in sample if ch.isalnum() or ch.isspace() or ("\u0900" <= ch <= "\u097f") or ch in ".,-:/()%"
    )
    if (clean_chars / max(len(sample), 1)) < 0.72:
        return True
    return False


async def extract_text_with_hindi_ocr(file_bytes: bytes, filename: str) -> tuple[str, bool]:
    """Extract text from PDFs/images with Hindi+English OCR support.

    Returns:
        (extracted_text, ocr_used)
    Pipeline:
        1. PDFs: Try native pypdf extraction first. If >= 80 chars and NOT Kruti Dev / garbled, return (text, False).
        2. Scanned or Kruti Dev PDFs / Images: Render pages via PyMuPDF -> pytesseract hin+eng -> OpenAI Vision OCR.
        3. Final fallback: existing stream/text extractor.
    """
    if not file_bytes:
        return f"[EMPTY_DOCUMENT: {filename}]", False

    fn_lower = (filename or "").lower()
    is_pdf = fn_lower.endswith(".pdf") or file_bytes.startswith(b"%PDF")
    image_exts = (".png", ".jpg", ".jpeg", ".tiff", ".bmp", ".webp")
    is_image = any(fn_lower.endswith(ext) for ext in image_exts) or file_bytes.startswith(
        (b"\x89PNG", b"\xff\xd8\xff", b"GIF8")
    )

    if is_pdf:
        # 1. Native PDF text (only accept if clean Unicode, not Kruti Dev or garbled scan layer)
        try:
            import pypdf

            reader = pypdf.PdfReader(io.BytesIO(file_bytes))
            pages_text = [
                (p.extract_text() or "").strip() for p in reader.pages
            ]
            combined = "\n\n".join(p for p in pages_text if p)
            if len(combined) >= 80 and not _looks_like_kruti_dev_or_garbled(combined):
                return combined, False
        except Exception as exc:
            logger.debug("pypdf native extraction failed for %s: %s", filename, exc)

        # 2. Scanned PDF -> Render pages -> Tesseract hin+eng -> Vision fallback
        png_pages = _render_pdf_to_png_pages(file_bytes, max_pages=5)
        if png_pages:
            try:
                from PIL import Image
                import pytesseract

                ocr_chunks: list[str] = []
                for png_bytes in png_pages:
                    img = Image.open(io.BytesIO(png_bytes))
                    try:
                        txt = pytesseract.image_to_string(img, lang="hin+eng")
                    except Exception:
                        txt = pytesseract.image_to_string(img)
                    if txt and txt.strip():
                        ocr_chunks.append(txt.strip())
                if ocr_chunks:
                    return "\n\n".join(ocr_chunks), True
            except Exception as exc:
                logger.debug("Tesseract PDF OCR unavailable for %s: %s", filename, exc)

            vision_text = await _openai_vision_ocr_images(png_pages, filename)
            if vision_text:
                return vision_text, True

        # 3. Fallback stream parser
        fallback = await extract_text_from_file_buffer(file_bytes, filename)
        return fallback, False

    if is_image:
        try:
            from PIL import Image
            import pytesseract

            img = Image.open(io.BytesIO(file_bytes))
            try:
                txt = pytesseract.image_to_string(img, lang="hin+eng")
            except Exception:
                txt = pytesseract.image_to_string(img)
            if txt and txt.strip():
                return txt.strip(), True
        except Exception as exc:
            logger.debug("Tesseract image OCR failed for %s: %s", filename, exc)

        vision_text = await _openai_vision_ocr_images([file_bytes], filename)
        if vision_text:
            return vision_text, True

        fallback = await extract_text_from_file_buffer(file_bytes, filename)
        return fallback, False

    # Plain text / HTML / Markdown
    fallback = await extract_text_from_file_buffer(file_bytes, filename)
    return fallback, False
