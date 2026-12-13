from __future__ import annotations

import math
import re
import time
from typing import Any

import snowballstemmer

_stemmer = snowballstemmer.stemmer("english")

STOPWORDS = {
    "the", "a", "an", "and", "or", "but", "if", "then", "else", "when", "at", "by", "for",
    "with", "about", "against", "between", "into", "through", "during", "before", "after",
    "above", "below", "to", "from", "up", "down", "in", "out", "on", "off", "over", "under",
    "is", "are", "was", "were", "be", "been", "being", "have", "has", "had", "do", "does",
    "did", "what", "which", "who", "whom", "this", "that", "these", "those", "of", "can",
    "how", "why", "where", "tell", "me", "please",
}


def tokenize_stemmed(text: str) -> list[str]:
    words = [w for w in re.findall(r"[a-z0-9_]{2,}", text.lower()) if w not in STOPWORDS]
    return _stemmer.stemWords(words) if words else []


def cross_encoder_rerank(
    query: str,
    candidates: list[dict[str, Any]],
    top_k: int = 6,
) -> tuple[list[dict[str, Any]], float]:
    """
    Fast calibrated Cross-Encoder scorer combining:
    - Stemmed query term coverage & inverse frequency specificity
    - Ordered bigram & phrase span proximity (cross-attention proxy)
    - Dense vector cosine + BM25 lexical fusion prior
    """
    t0 = time.perf_counter()
    if not candidates:
        return [], 0.0

    q_lower = query.lower().strip()
    q_stems = tokenize_stemmed(query)
    if not q_stems:
        ranked = sorted(candidates, key=lambda c: c.get("rrf_score", 0.0), reverse=True)[:top_k]
        for item in ranked:
            item["rerank_score"] = round(float(item.get("dense_score", 0.0) or item.get("rrf_score", 0.0)), 4)
        return ranked, round((time.perf_counter() - t0) * 1000.0, 2)

    # Compute corpus-local document frequency across candidates for IDF weighting
    doc_stems_list = [tokenize_stemmed(c.get("indexed_content") or c["content"]) for c in candidates]
    n_docs = len(candidates)
    df: dict[str, int] = {}
    for s in set(q_stems):
        df[s] = sum(1 for ds in doc_stems_list if s in ds)

    q_bigrams = {f"{q_stems[i]}_{q_stems[i + 1]}" for i in range(len(q_stems) - 1)}

    scored: list[dict[str, Any]] = []
    for cand, d_stems in zip(candidates, doc_stems_list):
        d_set = set(d_stems)
        # 1. IDF-weighted query term recall
        total_idf = 0.0
        matched_idf = 0.0
        for qs in set(q_stems):
            w = math.log(1.0 + (n_docs + 1.0) / (df.get(qs, 0) + 1.0))
            total_idf += w
            if qs in d_set:
                matched_idf += w
        term_coverage = (matched_idf / total_idf) if total_idf > 0 else 0.0

        # 2. Bigram & exact substring proximity
        d_bigrams = {f"{d_stems[i]}_{d_stems[i + 1]}" for i in range(len(d_stems) - 1)}
        bigram_overlap = (len(q_bigrams & d_bigrams) / len(q_bigrams)) if q_bigrams else 0.0
        exact_phrase = 1.0 if len(q_lower) >= 6 and q_lower in cand["content"].lower() else 0.0

        # 3. Minimum window span density
        positions = [idx for idx, tok in enumerate(d_stems) if tok in set(q_stems)]
        density = 0.0
        if len(positions) >= 2:
            span = positions[-1] - positions[0] + 1
            density = min(1.0, len(positions) / max(span, 1))
        elif len(positions) == 1:
            density = 0.45

        dense_prior = max(0.0, float(cand.get("dense_score", 0.0)))
        bm25_norm = min(1.0, float(cand.get("bm25_score", 0.0)) / 12.0)

        cross_score = (
            0.34 * term_coverage
            + 0.28 * dense_prior
            + 0.14 * bm25_norm
            + 0.12 * bigram_overlap
            + 0.07 * density
            + 0.05 * exact_phrase
        )
        enriched = dict(cand)
        enriched["rerank_score"] = round(min(0.999, cross_score), 4)
        scored.append(enriched)

    scored.sort(key=lambda x: x["rerank_score"], reverse=True)
    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return scored[:top_k], latency_ms


def compress_chunk_context(query: str, content: str, max_chars: int = 900) -> str:
    """Extractive context compression: retains query-relevant sentences + immediate neighbors."""
    if len(content) <= max_chars:
        return content

    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", content) if s.strip()]
    if len(sentences) <= 3:
        return content[:max_chars]

    q_stems = set(tokenize_stemmed(query))
    if not q_stems:
        return content[:max_chars]

    scores: list[tuple[int, float]] = []
    for idx, sent in enumerate(sentences):
        s_stems = set(tokenize_stemmed(sent))
        overlap = len(q_stems & s_stems) / max(1, len(q_stems))
        position_bonus = 0.08 if idx == 0 else 0.0
        scores.append((idx, overlap + position_bonus))

    ranked_indices = [idx for idx, _ in sorted(scores, key=lambda x: x[1], reverse=True)]
    selected: set[int] = set()
    budget = 0

    for idx in ranked_indices:
        for neighbor in (idx - 1, idx, idx + 1):
            if 0 <= neighbor < len(sentences) and neighbor not in selected:
                s_len = len(sentences[neighbor]) + 1
                if budget + s_len <= max_chars or not selected:
                    selected.add(neighbor)
                    budget += s_len

    ordered = [sentences[i] for i in sorted(selected)]
    return " ".join(ordered)
