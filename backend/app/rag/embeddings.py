from __future__ import annotations

import hashlib
import math
import re
import time
from dataclasses import dataclass
from typing import Sequence

import httpx
import numpy as np
import snowballstemmer

from app.cache import cache
from app.config import get_settings

_stemmer = snowballstemmer.stemmer("english")


@dataclass
class BatchEmbeddingResult:
    vectors: list[list[float]]
    provider: str
    model: str
    version: str
    latency_ms: float


def _local_subword_embed_one(text: str, dim: int = 1536) -> list[float]:
    """High-dimensional signed feature-hashed stemmed token + bigram + char n-gram embedding (1536d, L2-normalized)."""
    vec = np.zeros(dim, dtype=np.float32)
    clean = text.lower()
    raw_tokens = re.findall(r"[a-z0-9_]{2,}", clean)
    if not raw_tokens:
        vec[0] = 1.0
        return vec.tolist()

    stems = _stemmer.stemWords(raw_tokens)
    tf: dict[str, int] = {}
    for s in stems:
        tf[s] = tf.get(s, 0) + 1

    # Unigram stemmed tokens with sublinear TF weighting
    for stem, count in tf.items():
        weight = 1.0 + math.log1p(count)
        digest = hashlib.blake2b(stem.encode("utf-8"), digest_size=8).digest()
        h = int.from_bytes(digest, "little")
        idx = h % dim
        sign = 1.0 if ((h >> 32) & 1) == 0 else -1.0
        vec[idx] += sign * weight

        # Character 4-grams for morphological & domain identifier robustness
        if len(stem) >= 4:
            for j in range(len(stem) - 3):
                gram = stem[j : j + 4]
                gd = hashlib.blake2b(gram.encode("utf-8"), digest_size=6).digest()
                gh = int.from_bytes(gd, "little")
                vec[gh % dim] += (0.35 if ((gh >> 24) & 1) == 0 else -0.35)

    # Stemmed bigrams for phrase sensitivity
    for i in range(len(stems) - 1):
        bg = f"{stems[i]}_{stems[i + 1]}"
        bd = hashlib.blake2b(bg.encode("utf-8"), digest_size=6).digest()
        bh = int.from_bytes(bd, "little")
        vec[bh % dim] += 0.65 if ((bh >> 20) & 1) == 0 else -0.65

    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec /= norm
    return [round(float(x), 6) for x in vec.tolist()]


def _normalize_dim(vec: Sequence[float], target_dim: int = 1536) -> list[float]:
    arr = np.array(vec, dtype=np.float32)
    if arr.shape[0] > target_dim:
        arr = arr[:target_dim]
    elif arr.shape[0] < target_dim:
        padded = np.zeros(target_dim, dtype=np.float32)
        padded[: arr.shape[0]] = arr
        arr = padded
    norm = float(np.linalg.norm(arr))
    if norm > 0:
        arr /= norm
    return [round(float(x), 6) for x in arr.tolist()]


def _embed_openai_batch(texts: list[str], model: str, dim: int) -> list[list[float]]:
    settings = get_settings()
    if not settings.openai_api_key:
        raise RuntimeError("OPENAI_API_KEY not configured")
    vectors: list[list[float]] = []
    batch_size = 64
    with httpx.Client(timeout=25.0) as client:
        for i in range(0, len(texts), batch_size):
            chunk = [t[:8000].replace("\n", " ") or " " for t in texts[i : i + batch_size]]
            resp = client.post(
                "https://api.openai.com/v1/embeddings",
                headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                json={"model": model, "input": chunk},
            )
            resp.raise_for_status()
            data = sorted(resp.json()["data"], key=lambda item: item["index"])
            for item in data:
                vectors.append(_normalize_dim(item["embedding"], dim))
    return vectors


def _embed_google_batch(texts: list[str], model: str, dim: int) -> list[list[float]]:
    settings = get_settings()
    if not settings.google_generative_ai_api_key:
        raise RuntimeError("GOOGLE_GENERATIVE_AI_API_KEY not configured")
    vectors: list[list[float]] = []
    batch_size = 50
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:batchEmbedContents?key={settings.google_generative_ai_api_key}"
    )
    with httpx.Client(timeout=25.0) as client:
        for i in range(0, len(texts), batch_size):
            chunk = texts[i : i + batch_size]
            requests_payload = [
                {
                    "model": f"models/{model}",
                    "content": {"parts": [{"text": t[:6000] or " "}]},
                }
                for t in chunk
            ]
            resp = client.post(url, json={"requests": requests_payload})
            resp.raise_for_status()
            embeddings = resp.json().get("embeddings", [])
            for emb in embeddings:
                vectors.append(_normalize_dim(emb.get("values", []), dim))
    return vectors


def embed_texts_batch(
    texts: list[str],
    provider: str = "auto",
    version: str = "v1",
    preferred_model: str | None = None,
) -> BatchEmbeddingResult:
    settings = get_settings()
    dim = settings.embedding_dimension
    start = time.perf_counter()

    if not texts:
        return BatchEmbeddingResult(vectors=[], provider="local", model="local-subword-1536", version=version, latency_ms=0.0)

    # Match explicit model when re-embedding a query against an already-indexed corpus
    if preferred_model:
        if preferred_model.startswith("local-subword"):
            vecs = [_local_subword_embed_one(t, dim) for t in texts]
            return BatchEmbeddingResult(
                vectors=vecs,
                provider="local",
                model="local-subword-1536",
                version=version,
                latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
            )
        if "gemini" in preferred_model or "embedding-00" in preferred_model:
            provider = "google"
        elif "text-embedding" in preferred_model:
            provider = "openai"

    candidates: list[tuple[str, str]] = []
    if provider == "openai":
        candidates.append(("openai", preferred_model or settings.openai_embedding_model))
    elif provider == "google":
        candidates.append(("google", preferred_model or settings.google_embedding_model))
    elif provider == "local":
        candidates.append(("local", "local-subword-1536"))
    else:
        if settings.openai_api_key:
            candidates.append(("openai", settings.openai_embedding_model))
        if settings.google_generative_ai_api_key:
            candidates.append(("google", settings.google_embedding_model))
        candidates.append(("local", "local-subword-1536"))

    # Always append local deterministic fallback so quota errors never break ingestion or search
    if not any(p == "local" for p, _ in candidates):
        candidates.append(("local", "local-subword-1536"))

    for prov_name, model_name in candidates:
        try:
            if prov_name == "openai":
                vecs = _embed_openai_batch(texts, model_name, dim)
            elif prov_name == "google":
                vecs = _embed_google_batch(texts, model_name, dim)
            else:
                vecs = [_local_subword_embed_one(t, dim) for t in texts]
            return BatchEmbeddingResult(
                vectors=vecs,
                provider=prov_name,
                model=model_name,
                version=version,
                latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
            )
        except Exception:
            continue

    vecs = [_local_subword_embed_one(t, dim) for t in texts]
    return BatchEmbeddingResult(
        vectors=vecs,
        provider="local",
        model="local-subword-1536",
        version=version,
        latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
    )


def embed_single_query(query: str, tenant_id: str, target_model: str | None = None) -> tuple[list[float], str, float, bool]:
    cache_key = cache.make_key("q_emb", tenant_id, {"q": query.strip(), "m": target_model or "auto"})
    cached = cache.get(cache_key)
    if cached is not None:
        return cached["vec"], cached["model"], 0.15, True

    res = embed_texts_batch([query], provider="auto", preferred_model=target_model)
    vec = res.vectors[0]
    cache.set(cache_key, {"vec": vec, "model": res.model}, ttl_seconds=1800)
    return vec, res.model, res.latency_ms, False
