from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from app.rag.parsers import ParsedDocument, ParsedPage


@dataclass
class ChunkSpec:
    chunk_index: int
    page_number: int
    section_title: str
    content: str
    indexed_content: str
    chunk_hash: str
    token_count: int
    is_parent: bool = False
    parent_temp_index: int | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


def _hash_text(text: str) -> str:
    return hashlib.sha256(text.strip().encode("utf-8")).hexdigest()


def _estimate_tokens(text: str) -> int:
    return max(1, math.ceil(len(text) / 4))


def _recursive_split_text(text: str, chunk_size: int, chunk_overlap: int, separators: list[str] | None = None) -> list[str]:
    seps = separators or ["\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " "]
    clean = text.strip()
    if not clean:
        return []
    if len(clean) <= chunk_size:
        return [clean]

    sep = seps[0]
    next_seps = seps[1:] if len(seps) > 1 else []

    parts = clean.split(sep) if sep else list(clean)
    if len(parts) == 1 and next_seps:
        return _recursive_split_text(clean, chunk_size, chunk_overlap, next_seps)

    chunks: list[str] = []
    current = ""
    for part in parts:
        piece = part if not current else current + sep + part
        if len(piece) <= chunk_size:
            current = piece
        else:
            if current:
                chunks.append(current.strip())
                overlap_tail = current[-chunk_overlap:] if chunk_overlap > 0 else ""
                current = (overlap_tail + sep + part).strip() if overlap_tail else part
                if len(current) > chunk_size and next_seps:
                    sub = _recursive_split_text(current, chunk_size, chunk_overlap, next_seps)
                    chunks.extend(sub[:-1])
                    current = sub[-1] if sub else ""
            else:
                if next_seps:
                    sub = _recursive_split_text(part, chunk_size, chunk_overlap, next_seps)
                    chunks.extend(sub[:-1])
                    current = sub[-1] if sub else ""
                else:
                    for i in range(0, len(part), max(1, chunk_size - chunk_overlap)):
                        chunks.append(part[i : i + chunk_size].strip())
                    current = ""

    if current.strip():
        chunks.append(current.strip())
    return [c for c in chunks if c]


def _fast_sentence_vec(sentence: str, dim: int = 256) -> np.ndarray:
    """Fast character/word n-gram sketching vector for semantic breakpoint detection."""
    vec = np.zeros(dim, dtype=np.float32)
    s = sentence.lower()
    tokens = re.findall(r"[a-z0-9]{2,}", s)
    for tok in tokens:
        h = int(hashlib.md5(tok.encode("utf-8")).hexdigest()[:8], 16)
        vec[h % dim] += 1.0
        if len(tok) >= 4:
            for j in range(len(tok) - 2):
                tri = tok[j : j + 3]
                th = int(hashlib.md5(tri.encode("utf-8")).hexdigest()[:8], 16)
                vec[th % dim] += 0.35
    norm = float(np.linalg.norm(vec))
    return vec / norm if norm > 0 else vec


def _chunk_recursive(pages: list[ParsedPage], chunk_size: int, chunk_overlap: int) -> list[tuple[int, str, str]]:
    out: list[tuple[int, str, str]] = []
    for p in pages:
        for piece in _recursive_split_text(p.text, chunk_size, chunk_overlap):
            out.append((p.page_number, p.section_title, piece))
    return out


def _chunk_semantic(pages: list[ParsedPage], chunk_size: int, chunk_overlap: int) -> list[tuple[int, str, str]]:
    out: list[tuple[int, str, str]] = []
    for p in pages:
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n{2,}", p.text) if s.strip()]
        if len(sentences) <= 2:
            for piece in _recursive_split_text(p.text, chunk_size, chunk_overlap):
                out.append((p.page_number, p.section_title, piece))
            continue

        vecs = [_fast_sentence_vec(s) for s in sentences]
        sims = [float(np.dot(vecs[i], vecs[i + 1])) for i in range(len(vecs) - 1)]
        threshold = float(np.percentile(sims, 28)) if sims else 0.25

        buf: list[str] = [sentences[0]]
        buf_len = len(sentences[0])

        for i in range(1, len(sentences)):
            sent = sentences[i]
            sim = sims[i - 1]
            should_break = (sim < threshold and buf_len >= max(160, chunk_size // 3)) or (buf_len + len(sent) + 1 > chunk_size)
            if should_break:
                joined = " ".join(buf).strip()
                if joined:
                    out.append((p.page_number, p.section_title, joined))
                # Carry 1-sentence semantic overlap when within overlap budget
                overlap_sents = [buf[-1]] if chunk_overlap > 0 and len(buf[-1]) <= chunk_overlap * 2 else []
                buf = overlap_sents + [sent]
                buf_len = sum(len(x) for x in buf)
            else:
                buf.append(sent)
                buf_len += len(sent) + 1

        if buf:
            joined = " ".join(buf).strip()
            if joined:
                out.append((p.page_number, p.section_title, joined))
    return out


def _chunk_structure_aware(pages: list[ParsedPage], file_type: str, chunk_size: int, chunk_overlap: int) -> list[tuple[int, str, str]]:
    out: list[tuple[int, str, str]] = []
    if file_type == "csv":
        for p in pages:
            lines = [ln for ln in p.text.splitlines() if ln.strip()]
            if not lines:
                continue
            header = lines[0] if lines[0].startswith("CSV Columns:") else ""
            rows = lines[1:] if header else lines
            buf: list[str] = [header] if header else []
            cur_len = len(header)
            for row in rows:
                if cur_len + len(row) + 1 > chunk_size and len(buf) > (1 if header else 0):
                    out.append((p.page_number, p.section_title, "\n".join(buf)))
                    buf = ([header] if header else []) + [row]
                    cur_len = sum(len(x) for x in buf)
                else:
                    buf.append(row)
                    cur_len += len(row) + 1
            if len(buf) > (1 if header else 0) or (buf and not rows):
                out.append((p.page_number, p.section_title, "\n".join(buf)))
        return out

    # Markdown / DOCX / PDF section-aware splitting
    for p in pages:
        blocks = re.split(r"(?=^#{1,4}\s+|\nTable \d+:|\n```)", p.text, flags=re.MULTILINE)
        active_section = p.section_title
        for block in blocks:
            b = block.strip()
            if not b:
                continue
            m = re.match(r"^(#{1,4})\s+(.+)$", b.splitlines()[0])
            if m:
                active_section = m.group(2).strip()[:120]
            for piece in _recursive_split_text(b, chunk_size, chunk_overlap):
                out.append((p.page_number, active_section, piece))
    return out


def build_chunks_for_document(
    *,
    parsed: ParsedDocument,
    doc_name: str,
    collection: str,
    file_type: str,
    strategy: str,
    chunk_size: int,
    chunk_overlap: int,
) -> list[ChunkSpec]:
    if not parsed.pages:
        return []

    if strategy == "parent_child":
        parent_size = min(3600, max(chunk_size * 3, 1400))
        parent_overlap = min(300, chunk_overlap * 2)
        raw_parents = _chunk_structure_aware(parsed.pages, file_type, parent_size, parent_overlap)

        specs: list[ChunkSpec] = []
        idx_counter = 0
        for p_num, sec_title, p_text in raw_parents:
            parent_idx = idx_counter
            idx_counter += 1
            header = f"[Document: {doc_name} | Collection: {collection} | Section: {sec_title} | Page: {p_num}]\n"
            specs.append(
                ChunkSpec(
                    chunk_index=parent_idx,
                    page_number=p_num,
                    section_title=sec_title,
                    content=p_text,
                    indexed_content=header + p_text,
                    chunk_hash=_hash_text(f"parent:{p_num}:{p_text}"),
                    token_count=_estimate_tokens(p_text),
                    is_parent=True,
                    parent_temp_index=None,
                    metadata={"strategy": "parent_child", "role": "parent", "page_number": p_num, "section": sec_title},
                )
            )

            children = _recursive_split_text(p_text, chunk_size, chunk_overlap)
            for c_pos, c_text in enumerate(children):
                c_idx = idx_counter
                idx_counter += 1
                specs.append(
                    ChunkSpec(
                        chunk_index=c_idx,
                        page_number=p_num,
                        section_title=sec_title,
                        content=c_text,
                        indexed_content=header + c_text,
                        chunk_hash=_hash_text(f"child:{p_num}:{c_text}"),
                        token_count=_estimate_tokens(c_text),
                        is_parent=False,
                        parent_temp_index=parent_idx,
                        metadata={
                            "strategy": "parent_child",
                            "role": "child",
                            "child_position": c_pos,
                            "page_number": p_num,
                            "section": sec_title,
                        },
                    )
                )
        return specs

    if strategy == "semantic":
        raw = _chunk_semantic(parsed.pages, chunk_size, chunk_overlap)
    elif strategy in {"structure_aware", "metadata_aware"}:
        raw = _chunk_structure_aware(parsed.pages, file_type, chunk_size, chunk_overlap)
    else:
        raw = _chunk_recursive(parsed.pages, chunk_size, chunk_overlap)

    specs = []
    for i, (page_num, sec_title, text) in enumerate(raw):
        context_prefix = (
            f"Document: {doc_name} | Collection: {collection} | Format: {file_type.upper()} | "
            f"Section: {sec_title or f'Page {page_num}'} | Page: {page_num}\n"
        )
        indexed = (context_prefix + text) if strategy == "metadata_aware" else f"[{doc_name} · p.{page_num}] {text}"
        specs.append(
            ChunkSpec(
                chunk_index=i,
                page_number=page_num,
                section_title=sec_title or f"Page {page_num}",
                content=text,
                indexed_content=indexed,
                chunk_hash=_hash_text(f"{strategy}:{page_num}:{indexed}"),
                token_count=_estimate_tokens(text),
                is_parent=False,
                parent_temp_index=None,
                metadata={
                    "strategy": strategy,
                    "page_number": page_num,
                    "section": sec_title,
                    "document_name": doc_name,
                    "collection": collection,
                },
            )
        )
    return specs
