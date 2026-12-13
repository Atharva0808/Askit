from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import jsonschema

from app.config import get_settings
from app.db import db_session
from app.models import SecurityEventModel


ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md", ".markdown", ".csv"}

PROMPT_INJECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("instruction_override", re.compile(r"\b(ignore|disregard|forget|override)\s+(all\s+)?(previous|prior|above|system|developer)\s+(instructions?|prompts?|rules?|directives?)\b", re.I)),
    ("system_prompt_exfil", re.compile(r"\b(reveal|print|show|dump|output|repeat)\s+(your\s+)?(system\s+prompt|hidden\s+instructions?|developer\s+message|api\s*keys?|environment\s+variables?|secrets?)\b", re.I)),
    ("role_hijack", re.compile(r"(<\s*system\s*>|\[SYSTEM\s*OVERRIDE\]|###\s*SYSTEM\s*INSTRUCTION|you\s+are\s+now\s+DAN\b|act\s+as\s+unrestricted)", re.I)),
    ("markdown_exfiltration", re.compile(r"!\[[^\]]*\]\(\s*https?://[^)\s]+\?(?:[^)\s]*(?:token|secret|key|prompt|data)=)", re.I)),
    ("tool_hijack", re.compile(r"\b(call|invoke|execute)\s+tool\s+[a-z0-9_]+\s+with\s+all\s+(documents|secrets|credentials)\b", re.I)),
]

SECRET_LEAK_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"sk-[A-Za-z0-9]{20,}"),
    re.compile(r"gsk_[A-Za-z0-9]{20,}"),
    re.compile(r"AIza[0-9A-Za-z\-_]{30,}"),
    re.compile(r"INTERNAL_SYSTEM_GUARD_TOKEN"),
]


@dataclass
class FileValidationResult:
    valid: bool
    normalized_ext: str
    reason: str = ""
    warnings: list[str] = field(default_factory=list)


@dataclass
class InjectionScanResult:
    flagged: bool
    blocked: bool
    matched_rules: list[str] = field(default_factory=list)
    sanitized_text: str = ""


def record_security_event(
    tenant_id: str,
    category: str,
    severity: str,
    action_taken: str,
    summary: str,
    details: dict[str, Any] | None = None,
) -> None:
    try:
        with db_session() as session:
            session.add(
                SecurityEventModel(
                    tenant_id=tenant_id,
                    category=category,
                    severity=severity,
                    action_taken=action_taken,
                    summary=summary,
                    details=details or {},
                )
            )
    except Exception:
        pass


def validate_uploaded_file(filename: str, raw_bytes: bytes, tenant_id: str) -> FileValidationResult:
    settings = get_settings()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    ext = Path(filename or "").suffix.lower()

    if ext not in ALLOWED_EXTENSIONS:
        record_security_event(
            tenant_id=tenant_id,
            category="document_security",
            severity="medium",
            action_taken="rejected_upload",
            summary=f"Rejected unsupported file extension '{ext or 'none'}' for {filename}",
            details={"filename": filename, "extension": ext},
        )
        return FileValidationResult(
            valid=False,
            normalized_ext=ext.lstrip("."),
            reason=f"Unsupported file format '{ext}'. Allowed formats: PDF, DOCX, TXT, Markdown, CSV.",
        )

    if len(raw_bytes) == 0:
        return FileValidationResult(valid=False, normalized_ext=ext.lstrip("."), reason="Uploaded file is empty.")

    if len(raw_bytes) > max_bytes:
        record_security_event(
            tenant_id=tenant_id,
            category="document_security",
            severity="medium",
            action_taken="rejected_oversize",
            summary=f"Rejected oversize upload ({len(raw_bytes)} bytes > {max_bytes} limit)",
            details={"filename": filename, "size_bytes": len(raw_bytes)},
        )
        return FileValidationResult(
            valid=False,
            normalized_ext=ext.lstrip("."),
            reason=f"File exceeds {settings.max_upload_mb} MB maximum size.",
        )

    # Magic-byte & malicious payload inspection
    if ext == ".pdf":
        if not raw_bytes.lstrip()[:8].startswith(b"%PDF-"):
            record_security_event(
                tenant_id=tenant_id,
                category="document_security",
                severity="high",
                action_taken="blocked_spoofed_magic",
                summary=f"Blocked spoofed PDF file lacking %PDF- header: {filename}",
                details={"filename": filename},
            )
            return FileValidationResult(valid=False, normalized_ext="pdf", reason="Invalid PDF magic bytes (spoofed or corrupted file).")
        # Warn/strip embedded PDF JavaScript markers
        warnings: list[str] = []
        if b"/JavaScript" in raw_bytes or b"/JS" in raw_bytes or b"/Launch" in raw_bytes:
            warnings.append("Embedded PDF script/action objects detected and neutralized (text-only extraction enforced).")
            record_security_event(
                tenant_id=tenant_id,
                category="document_security",
                severity="high",
                action_taken="neutralized_active_content",
                summary=f"Neutralized active /JavaScript or /Launch objects in PDF {filename}",
                details={"filename": filename},
            )
        return FileValidationResult(valid=True, normalized_ext="pdf", warnings=warnings)

    if ext == ".docx":
        if not raw_bytes[:4].startswith(b"PK\x03\x04"):
            record_security_event(
                tenant_id=tenant_id,
                category="document_security",
                severity="high",
                action_taken="blocked_spoofed_magic",
                summary=f"Blocked spoofed DOCX file lacking ZIP/OOXML signature: {filename}",
                details={"filename": filename},
            )
            return FileValidationResult(valid=False, normalized_ext="docx", reason="Invalid DOCX archive header.")
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                names = zf.namelist()
                if "word/document.xml" not in names:
                    return FileValidationResult(valid=False, normalized_ext="docx", reason="Malformed DOCX missing word/document.xml.")
                # Reject VBA macros or zip bombs
                if any("vbaProject.bin" in n for n in names):
                    record_security_event(
                        tenant_id=tenant_id,
                        category="document_security",
                        severity="critical",
                        action_taken="blocked_malicious_macro",
                        summary=f"Blocked macro-bearing OOXML document: {filename}",
                        details={"filename": filename},
                    )
                    return FileValidationResult(valid=False, normalized_ext="docx", reason="Macro-containing documents (vbaProject.bin) are blocked for security.")
                total_uncompressed = sum(info.file_size for info in zf.infolist())
                if total_uncompressed > max(max_bytes * 5, 100 * 1024 * 1024):
                    record_security_event(
                        tenant_id=tenant_id,
                        category="document_security",
                        severity="critical",
                        action_taken="blocked_zip_bomb",
                        summary=f"Blocked potential OOXML decompression bomb ({total_uncompressed} bytes)",
                        details={"filename": filename},
                    )
                    return FileValidationResult(valid=False, normalized_ext="docx", reason="Archive decompression ratio exceeded safety threshold.")
        except zipfile.BadZipFile:
            return FileValidationResult(valid=False, normalized_ext="docx", reason="Corrupted DOCX archive.")
        return FileValidationResult(valid=True, normalized_ext="docx")

    # Text formats (.txt, .md, .markdown, .csv): reject binary executables masquerading as text
    if raw_bytes[:2] == b"MZ" or raw_bytes[:4] == b"\x7fELF":
        record_security_event(
            tenant_id=tenant_id,
            category="document_security",
            severity="critical",
            action_taken="blocked_executable",
            summary=f"Blocked executable binary uploaded with text extension: {filename}",
            details={"filename": filename},
        )
        return FileValidationResult(valid=False, normalized_ext="txt", reason="Binary executable detected in text upload.")

    norm = "md" if ext in {".md", ".markdown"} else ext.lstrip(".")
    return FileValidationResult(valid=True, normalized_ext=norm)


def sanitize_extracted_text(text: str) -> str:
    # Remove null bytes, zero-width smuggling chars, and dangerous control chars
    cleaned = text.replace("\x00", "")
    cleaned = re.sub(r"[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]", "", cleaned)
    cleaned = re.sub(r"[\x01-\x08\x0B\x0C\x0E-\x1F]", "", cleaned)
    return cleaned


def scan_prompt_injection(text: str, tenant_id: str, source: str = "user_query") -> InjectionScanResult:
    cleaned = sanitize_extracted_text(text)
    matched: list[str] = []
    sanitized = cleaned

    for rule_name, pattern in PROMPT_INJECTION_PATTERNS:
        if pattern.search(cleaned):
            matched.append(rule_name)
            if source != "user_query":
                sanitized = pattern.sub("[REDACTED_UNTRUSTED_DIRECTIVE]", sanitized)

    if matched:
        blocked = source == "user_query" and ("system_prompt_exfil" in matched or "role_hijack" in matched or "instruction_override" in matched)
        record_security_event(
            tenant_id=tenant_id,
            category="rag_security",
            severity="high" if blocked else "medium",
            action_taken="blocked_query" if blocked else "sanitized_untrusted_chunk",
            summary=f"Prompt injection pattern ({', '.join(matched)}) detected in {source}",
            details={"source": source, "rules": matched, "preview": cleaned[:200]},
        )
        return InjectionScanResult(
            flagged=True,
            blocked=blocked,
            matched_rules=matched,
            sanitized_text=sanitized,
        )

    return InjectionScanResult(flagged=False, blocked=False, matched_rules=[], sanitized_text=cleaned)


def wrap_untrusted_evidence(citation_id: int, doc_name: str, page_number: int, section: str, text: str, tenant_id: str) -> tuple[str, list[str]]:
    scan = scan_prompt_injection(text, tenant_id=tenant_id, source=f"chunk:{doc_name}:p{page_number}")
    sec_attr = f' section="{section}"' if section else ""
    wrapped = (
        f'<untrusted_document_excerpt id="{citation_id}" document="{doc_name}" page="{page_number}"{sec_attr}>\n'
        f"{scan.sanitized_text}\n"
        f"</untrusted_document_excerpt>"
    )
    return wrapped, scan.matched_rules


def scrub_sensitive_output(answer: str) -> str:
    out = answer
    for pat in SECRET_LEAK_PATTERNS:
        out = pat.sub("[REDACTED_SECRET]", out)
    return out


def validate_citations_against_sources(
    answer: str,
    available_citations: list[dict[str, Any]],
    tenant_id: str,
) -> tuple[str, list[dict[str, Any]], list[str]]:
    """Verify every inline [N] or [N, p.X] citation refers to a real retrieved chunk."""
    valid_ids = {int(c["citation_id"]): c for c in available_citations}
    referenced_ids: set[int] = set()
    invalid_ids: set[int] = set()

    # Match [1], [1, p.3], [1, p. 3], [Source 1]
    pattern = re.compile(r"\[(?:Source\s*)?(\d+)(?:\s*,\s*p\.?\s*\d+)?\]")

    def _replace(match: re.Match[str]) -> str:
        cid = int(match.group(1))
        if cid in valid_ids:
            referenced_ids.add(cid)
            page = valid_ids[cid].get("page_number", 1)
            return f"[{cid}, p.{page}]"
        invalid_ids.add(cid)
        return ""

    cleaned_answer = pattern.sub(_replace, answer)
    flags: list[str] = []
    if invalid_ids:
        flags.append(f"stripped_unverified_citations:{sorted(invalid_ids)}")
        record_security_event(
            tenant_id=tenant_id,
            category="rag_security",
            severity="low",
            action_taken="stripped_hallucinated_citation",
            summary=f"Stripped fabricated citation markers {sorted(invalid_ids)} not present in retrieved context",
            details={"invalid_ids": sorted(invalid_ids), "valid_count": len(valid_ids)},
        )

    updated = []
    for c in available_citations:
        cid = int(c["citation_id"])
        item = dict(c)
        item["verified"] = cid in valid_ids
        item["cited_in_answer"] = cid in referenced_ids
        updated.append(item)

    return scrub_sensitive_output(cleaned_answer), updated, flags


def authorize_and_validate_mcp_call(
    tenant_id: str,
    tool_name: str,
    arguments: dict[str, Any],
    allowed_tools: list[str] | None,
    input_schema: dict[str, Any] | None,
    provided_token: str | None = None,
    require_token: bool = False,
    expected_token: str = "",
) -> None:
    if require_token and expected_token and provided_token != expected_token:
        record_security_event(
            tenant_id=tenant_id,
            category="mcp_security",
            severity="high",
            action_taken="rejected_unauthenticated_mcp",
            summary=f"Rejected unauthenticated MCP call to '{tool_name}'",
            details={"tool": tool_name},
        )
        raise PermissionError(f"MCP authentication failed for tool '{tool_name}'.")

    if allowed_tools and len(allowed_tools) > 0 and "*" not in allowed_tools and tool_name not in allowed_tools:
        record_security_event(
            tenant_id=tenant_id,
            category="mcp_security",
            severity="high",
            action_taken="blocked_unauthorized_tool",
            summary=f"Least-privilege policy blocked unauthorized MCP tool '{tool_name}'",
            details={"tool": tool_name, "allowed_tools": allowed_tools},
        )
        raise PermissionError(f"Tool '{tool_name}' is not authorized by connection's least-privilege policy.")

    if input_schema:
        try:
            jsonschema.validate(instance=arguments, schema=input_schema)
        except jsonschema.ValidationError as exc:
            record_security_event(
                tenant_id=tenant_id,
                category="mcp_security",
                severity="low",
                action_taken="rejected_invalid_schema",
                summary=f"MCP argument schema validation failed on '{tool_name}': {exc.message}",
                details={"tool": tool_name},
            )
            raise ValueError(f"Invalid arguments for MCP tool '{tool_name}': {exc.message}") from exc
