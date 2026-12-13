from __future__ import annotations

import base64
import csv
import io
import re
from dataclasses import dataclass, field
from typing import Any

import httpx

from app.config import get_settings
from app.security.guards import sanitize_extracted_text


@dataclass
class ParsedPage:
    page_number: int
    text: str
    section_title: str = ""
    ocr_used: bool = False


@dataclass
class ParsedDocument:
    pages: list[ParsedPage]
    full_text: str
    page_count: int
    ocr_applied: bool
    metadata: dict[str, Any] = field(default_factory=dict)


def _ocr_image_bytes(png_bytes: bytes) -> str:
    """Run local Tesseract OCR first; fall back to multimodal Vision OCR if Tesseract binary is absent."""
    try:
        from PIL import Image
        import pytesseract

        img = Image.open(io.BytesIO(png_bytes))
        txt = pytesseract.image_to_string(img)
        if txt and txt.strip():
            return sanitize_extracted_text(txt.strip())
    except Exception:
        pass

    settings = get_settings()
    b64 = base64.b64encode(png_bytes).decode("ascii")

    # Fallback 1: Gemini 2.0 Flash Vision OCR
    if settings.google_generative_ai_api_key:
        try:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{settings.google_chat_model}:generateContent?key={settings.google_generative_ai_api_key}"
            )
            payload = {
                "contents": [
                    {
                        "parts": [
                            {"text": "Transcribe all readable text from this scanned document page verbatim. Preserve headings and tables. Return plain text only."},
                            {"inline_data": {"mime_type": "image/png", "data": b64}},
                        ]
                    }
                ]
            }
            with httpx.Client(timeout=20.0) as client:
                resp = client.post(url, json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                    extracted = "\n".join(p.get("text", "") for p in parts).strip()
                    if extracted:
                        return sanitize_extracted_text(extracted)
        except Exception:
            pass

    # Fallback 2: OpenAI gpt-4o-mini Vision OCR
    if settings.openai_api_key:
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json={
                        "model": settings.openai_chat_model,
                        "messages": [
                            {
                                "role": "user",
                                "content": [
                                    {"type": "text", "text": "Transcribe all text on this scanned document page verbatim. Return plain text only."},
                                    {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                                ],
                            }
                        ],
                        "max_tokens": 1500,
                    },
                )
                if resp.status_code == 200:
                    txt = resp.json()["choices"][0]["message"]["content"].strip()
                    if txt:
                        return sanitize_extracted_text(txt)
        except Exception:
            pass

    return ""


def _parse_pdf(raw_bytes: bytes, enable_ocr: bool) -> ParsedDocument:
    pages: list[ParsedPage] = []
    ocr_pages: list[int] = []
    doc_meta: dict[str, Any] = {}

    # Primary: PyMuPDF (fitz) for accurate page text, headings, metadata & raster OCR
    try:
        import fitz

        pdf = fitz.open(stream=raw_bytes, filetype="pdf")
        meta = pdf.metadata or {}
        for k in ("title", "author", "subject", "creator", "producer"):
            if meta.get(k):
                doc_meta[k] = str(meta[k]).strip()

        for idx in range(len(pdf)):
            page = pdf[idx]
            page_num = idx + 1
            text = sanitize_extracted_text(page.get_text("text") or "").strip()
            used_ocr = False

            if len(text) < 25 and enable_ocr and idx < 25:
                pix = page.get_pixmap(dpi=160)
                ocr_txt = _ocr_image_bytes(pix.tobytes("png"))
                if ocr_txt:
                    text = ocr_txt
                    used_ocr = True
                    ocr_pages.append(page_num)

            first_line = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
            section = first_line[:90] if 3 <= len(first_line) <= 90 else f"Page {page_num}"
            if text:
                pages.append(ParsedPage(page_number=page_num, text=text, section_title=section, ocr_used=used_ocr))

        total_pages = max(1, len(pdf))
        pdf.close()
    except Exception:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(raw_bytes))
        if reader.metadata:
            if reader.metadata.title:
                doc_meta["title"] = str(reader.metadata.title)
            if reader.metadata.author:
                doc_meta["author"] = str(reader.metadata.author)
        total_pages = max(1, len(reader.pages))
        for idx, p in enumerate(reader.pages):
            page_num = idx + 1
            text = sanitize_extracted_text(p.extract_text() or "").strip()
            if text:
                pages.append(ParsedPage(page_number=page_num, text=text, section_title=f"Page {page_num}"))

    full_text = "\n\n".join(p.text for p in pages)
    doc_meta.update(
        {
            "word_count": len(full_text.split()),
            "char_count": len(full_text),
            "ocr_pages": ocr_pages,
        }
    )
    return ParsedDocument(
        pages=pages,
        full_text=full_text,
        page_count=total_pages,
        ocr_applied=len(ocr_pages) > 0,
        metadata=doc_meta,
    )


def _parse_docx(raw_bytes: bytes) -> ParsedDocument:
    import docx

    d = docx.Document(io.BytesIO(raw_bytes))
    doc_meta: dict[str, Any] = {}
    if d.core_properties.author:
        doc_meta["author"] = d.core_properties.author
    if d.core_properties.title:
        doc_meta["title"] = d.core_properties.title

    sections: list[tuple[str, list[str]]] = []
    current_heading = "Introduction"
    current_lines: list[str] = []
    headings_found: list[str] = []

    for para in d.paragraphs:
        txt = sanitize_extracted_text(para.text or "").strip()
        if not txt:
            continue
        style_name = (para.style.name if para.style else "").lower()
        if "heading" in style_name or "title" in style_name:
            if current_lines:
                sections.append((current_heading, current_lines))
                current_lines = []
            current_heading = txt[:120]
            headings_found.append(current_heading)
            current_lines.append(f"## {txt}")
        else:
            current_lines.append(txt)

    # Also extract DOCX tables into Markdown format
    for t_idx, table in enumerate(d.tables):
        rows_md: list[str] = []
        for r_idx, row in enumerate(table.rows):
            cells = [sanitize_extracted_text(c.text or "").strip().replace("\n", " ") for c in row.cells]
            if any(cells):
                rows_md.append("| " + " | ".join(cells) + " |")
                if r_idx == 0:
                    rows_md.append("| " + " | ".join("---" for _ in cells) + " |")
        if rows_md:
            current_lines.append(f"\nTable {t_idx + 1}:\n" + "\n".join(rows_md))

    if current_lines:
        sections.append((current_heading, current_lines))

    # Group ~3000 chars per logical page for consistent page-level citation references
    pages: list[ParsedPage] = []
    page_num = 1
    buf: list[str] = []
    buf_chars = 0
    page_sec = current_heading

    for sec_title, lines in sections:
        block = "\n\n".join(lines)
        if not buf:
            page_sec = sec_title
        if buf_chars + len(block) > 3200 and buf:
            pages.append(ParsedPage(page_number=page_num, text="\n\n".join(buf), section_title=page_sec))
            page_num += 1
            buf = [block]
            buf_chars = len(block)
            page_sec = sec_title
        else:
            buf.append(block)
            buf_chars += len(block)

    if buf:
        pages.append(ParsedPage(page_number=page_num, text="\n\n".join(buf), section_title=page_sec))

    full_text = "\n\n".join(p.text for p in pages)
    doc_meta.update(
        {
            "headings": headings_found[:25],
            "table_count": len(d.tables),
            "word_count": len(full_text.split()),
            "char_count": len(full_text),
        }
    )
    return ParsedDocument(pages=pages, full_text=full_text, page_count=max(1, len(pages)), ocr_applied=False, metadata=doc_meta)


def _parse_csv(raw_bytes: bytes) -> ParsedDocument:
    text = sanitize_extracted_text(raw_bytes.decode("utf-8", errors="replace"))
    reader = csv.reader(io.StringIO(text))
    rows = [r for r in reader if any(cell.strip() for cell in r)]
    if not rows:
        return ParsedDocument(pages=[], full_text="", page_count=1, ocr_applied=False, metadata={"row_count": 0})

    headers = [h.strip() or f"col_{i+1}" for i, h in enumerate(rows[0])]
    data_rows = rows[1:] if len(rows) > 1 else []

    pages: list[ParsedPage] = []
    rows_per_page = 40
    for idx in range(0, max(1, len(data_rows)), rows_per_page):
        batch = data_rows[idx : idx + rows_per_page]
        page_num = (idx // rows_per_page) + 1
        lines = ["CSV Columns: " + ", ".join(headers)]
        for r_offset, row in enumerate(batch):
            pairs = [f"{headers[c_i] if c_i < len(headers) else f'col_{c_i+1}'}: {val.strip()}" for c_i, val in enumerate(row) if val.strip()]
            lines.append(f"Row {idx + r_offset + 1} -> " + " | ".join(pairs))
        pages.append(
            ParsedPage(
                page_number=page_num,
                text="\n".join(lines),
                section_title=f"Rows {idx + 1}-{idx + len(batch)}",
            )
        )

    full_text = "\n\n".join(p.text for p in pages)
    return ParsedDocument(
        pages=pages,
        full_text=full_text,
        page_count=max(1, len(pages)),
        ocr_applied=False,
        metadata={
            "columns": headers,
            "row_count": len(data_rows),
            "word_count": len(full_text.split()),
            "char_count": len(full_text),
        },
    )


def _parse_text_or_markdown(raw_bytes: bytes, file_type: str) -> ParsedDocument:
    text = sanitize_extracted_text(raw_bytes.decode("utf-8", errors="replace")).strip()
    headings = re.findall(r"^(#{1,4})\s+(.+)$", text, flags=re.MULTILINE) if file_type == "md" else []

    # Split into ~3200-char logical pages preserving paragraph boundaries
    paragraphs = re.split(r"\n{2,}", text)
    pages: list[ParsedPage] = []
    page_num = 1
    buf: list[str] = []
    buf_len = 0
    current_heading = headings[0][1].strip() if headings else "Section 1"

    for para in paragraphs:
        p = para.strip()
        if not p:
            continue
        m = re.match(r"^#{1,4}\s+(.+)$", p)
        if m:
            current_heading = m.group(1).strip()[:120]
        if buf_len + len(p) > 3200 and buf:
            pages.append(ParsedPage(page_number=page_num, text="\n\n".join(buf), section_title=current_heading))
            page_num += 1
            buf = [p]
            buf_len = len(p)
        else:
            buf.append(p)
            buf_len += len(p)

    if buf:
        pages.append(ParsedPage(page_number=page_num, text="\n\n".join(buf), section_title=current_heading))

    return ParsedDocument(
        pages=pages,
        full_text=text,
        page_count=max(1, len(pages)),
        ocr_applied=False,
        metadata={
            "headings": [h[1].strip() for h in headings[:30]],
            "word_count": len(text.split()),
            "char_count": len(text),
        },
    )


def parse_document_bytes(filename: str, file_type: str, raw_bytes: bytes, enable_ocr: bool = True) -> ParsedDocument:
    ft = file_type.lower().lstrip(".")
    if ft == "pdf":
        return _parse_pdf(raw_bytes, enable_ocr=enable_ocr)
    if ft == "docx":
        return _parse_docx(raw_bytes)
    if ft == "csv":
        return _parse_csv(raw_bytes)
    return _parse_text_or_markdown(raw_bytes, ft)
