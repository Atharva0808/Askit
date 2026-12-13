from __future__ import annotations

import json
import time
from typing import Any

import httpx
import numpy as np
from rank_bm25 import BM25Okapi
from sqlalchemy import select, text

from app.cache import cache
from app.config import get_settings
from app.db import IS_POSTGRES_PGVECTOR, db_session
from app.models import ChunkModel, DocumentModel
from app.rag.embeddings import embed_single_query
from app.rag.reranker import compress_chunk_context, cross_encoder_rerank, tokenize_stemmed
from app.schemas import ChatTurn, MetadataFilter


def rewrite_and_expand_query(
    query: str,
    history: list[ChatTurn],
    enable_rewrite: bool = True,
    enable_multi_query: bool = True,
) -> tuple[str, list[str], float]:
    """Conversation-aware query rewriting + multi-query expansion using fast Groq/Gemini/OpenAI or deterministic expansion."""
    t0 = time.perf_counter()
    clean_q = query.strip()
    if not enable_rewrite and not enable_multi_query:
        return clean_q, [clean_q], 0.0

    recent_turns = [t for t in history[-4:] if t.content.strip()]
    needs_llm = (bool(recent_turns) and enable_rewrite) or enable_multi_query

    settings = get_settings()
    if needs_llm and settings.groq_api_key:
        history_block = "\n".join(f"{t.role}: {t.content[:280]}" for t in recent_turns)
        prompt = (
            "You are a precision search query optimizer for a RAG engine.\n"
            "Given recent conversation history and the user's latest question:\n"
            "1. Rewrite the question into a self-contained, specific search query resolving pronouns.\n"
            "2. Generate 2 alternative search queries covering synonyms or technical terms.\n"
            'Respond strictly in JSON: {"rewritten": "...", "variants": ["...", "..."]}\n\n'
            f"History:\n{history_block or '(none)'}\n\nLatest Question: {clean_q}"
        )
        try:
            with httpx.Client(timeout=4.5) as client:
                resp = client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.groq_api_key}"},
                    json={
                        "model": settings.groq_model,
                        "messages": [{"role": "user", "content": prompt}],
                        "temperature": 0.1,
                        "max_tokens": 220,
                        "response_format": {"type": "json_object"},
                    },
                )
                if resp.status_code == 200:
                    raw = resp.json()["choices"][0]["message"]["content"]
                    parsed = json.loads(raw)
                    rewritten = str(parsed.get("rewritten") or clean_q).strip()
                    variants = [str(v).strip() for v in (parsed.get("variants") or []) if str(v).strip()]
                    queries = [rewritten] + (variants[:2] if enable_multi_query else [])
                    deduped = list(dict.fromkeys(queries))
                    return rewritten, deduped, round((time.perf_counter() - t0) * 1000.0, 2)
        except Exception:
            pass

    # Deterministic conversational carryover + keyword focus variant fallback
    rewritten = clean_q
    if recent_turns and len(clean_q.split()) <= 5:
        last_user = next((t.content for t in reversed(recent_turns) if t.role == "user"), "")
        if last_user:
            rewritten = f"{clean_q} ({last_user[:100]})"

    queries = [rewritten]
    if enable_multi_query:
        keywords = " ".join(dict.fromkeys(tokenize_stemmed(rewritten)))
        if keywords and keywords != rewritten.lower():
            queries.append(keywords)

    return rewritten, queries, round((time.perf_counter() - t0) * 1000.0, 2)


def _load_filtered_corpus(tenant_id: str, filters: MetadataFilter | None) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    """Load searchable chunks and parent chunk lookup for tenant with strict tenant & permission isolation."""
    with db_session() as session:
        stmt = (
            select(ChunkModel, DocumentModel)
            .join(DocumentModel, DocumentModel.id == ChunkModel.document_id)
            .where(
                DocumentModel.tenant_id == tenant_id,
                DocumentModel.is_latest.is_(True),
                DocumentModel.status == "indexed",
            )
        )
        if filters:
            if filters.collection and filters.collection not in {"all", ""}:
                stmt = stmt.where(DocumentModel.collection == filters.collection)
            if filters.document_ids:
                stmt = stmt.where(DocumentModel.id.in_(filters.document_ids))
            if filters.file_types:
                stmt = stmt.where(DocumentModel.file_type.in_([ft.lower() for ft in filters.file_types]))
            if filters.access_levels:
                stmt = stmt.where(DocumentModel.access_level.in_(filters.access_levels))

        rows = session.execute(stmt).all()

    searchable: list[dict[str, Any]] = []
    parents: dict[str, dict[str, Any]] = {}

    for chunk, doc in rows:
        entry = {
            "chunk_id": chunk.id,
            "parent_id": chunk.parent_id,
            "is_parent": chunk.is_parent,
            "document_id": doc.id,
            "document_name": doc.name,
            "collection": doc.collection,
            "file_type": doc.file_type,
            "version": doc.version,
            "access_level": doc.access_level,
            "page_number": chunk.page_number,
            "section_title": chunk.section_title or f"Page {chunk.page_number}",
            "content": chunk.content,
            "indexed_content": chunk.indexed_content,
            "embedding": chunk.embedding,
            "embedding_model": chunk.embedding_model,
            "metadata": chunk.chunk_metadata or {},
        }
        if chunk.is_parent:
            parents[chunk.id] = entry
        else:
            searchable.append(entry)

    return searchable, parents


def retrieve_hybrid(
    *,
    tenant_id: str,
    query: str,
    expanded_queries: list[str] | None = None,
    mode: str = "hybrid",
    top_k: int = 6,
    enable_reranking: bool = True,
    enable_compression: bool = True,
    filters: MetadataFilter | None = None,
) -> dict[str, Any]:
    """
    Full multi-stage retrieval:
    1. Redis cache probe
    2. Dense pgvector / cosine vector search
    3. BM25Okapi keyword search
    4. Multi-query Reciprocal Rank Fusion (RRF)
    5. Parent-Child context expansion
    6. Cross-Encoder reranking
    7. Extractive context compression
    """
    queries = expanded_queries or [query]
    cache_payload = {
        "q": queries,
        "mode": mode,
        "k": top_k,
        "rerank": enable_reranking,
        "comp": enable_compression,
        "f": filters.model_dump() if filters else {},
    }
    cache_key = cache.make_key("retrieve", tenant_id, cache_payload)
    cached_hit = cache.get(cache_key)
    if cached_hit is not None:
        return {**cached_hit, "cache_hit": True}

    t_ret_start = time.perf_counter()
    searchable, parents = _load_filtered_corpus(tenant_id, filters)
    if not searchable:
        return {
            "results": [],
            "embedding_ms": 0.0,
            "retrieval_ms": round((time.perf_counter() - t_ret_start) * 1000.0, 2),
            "reranking_ms": 0.0,
            "compression_ms": 0.0,
            "cache_hit": False,
        }

    # Determine dominant embedding model of corpus so query embedding shares identical vector space
    dominant_model = searchable[0].get("embedding_model") or None
    total_emb_ms = 0.0
    rrf_scores: dict[str, float] = {}
    best_dense: dict[str, float] = {}
    best_bm25: dict[str, float] = {}
    chunk_by_id = {c["chunk_id"]: c for c in searchable}

    # Pre-build BM25Okapi index across filtered tenant corpus
    bm25_index = None
    if mode in {"hybrid", "bm25"}:
        tokenized_corpus = [tokenize_stemmed(c["indexed_content"]) or ["_empty_"] for c in searchable]
        bm25_index = BM25Okapi(tokenized_corpus)

    # Pre-build dense matrix (or query pgvector directly on PostgreSQL when single-model)
    vec_indices: list[int] = []
    vec_rows: list[list[float]] = []
    if mode in {"hybrid", "dense"}:
        for idx, c in enumerate(searchable):
            if c["embedding"]:
                vec_indices.append(idx)
                vec_rows.append(c["embedding"])
    dense_matrix = np.array(vec_rows, dtype=np.float32) if vec_rows else None

    RRF_K = 60.0
    candidate_pool_k = min(len(searchable), max(top_k * 4, 24))

    for q_idx, sub_q in enumerate(queries):
        q_weight = 1.0 if q_idx == 0 else 0.7

        # A. Dense Vector Search
        if mode in {"hybrid", "dense"} and dense_matrix is not None:
            q_vec_list, _, emb_ms, _ = embed_single_query(sub_q, tenant_id=tenant_id, target_model=dominant_model)
            total_emb_ms += emb_ms

            if IS_POSTGRES_PGVECTOR and filters is None and len(queries) == 1:
                # Execute native PostgreSQL pgvector cosine operator <=> directly
                try:
                    vec_literal = "[" + ",".join(f"{v:.6f}" for v in q_vec_list) + "]"
                    with db_session() as session:
                        pg_rows = session.execute(
                            text(
                                """
                                SELECT c.id, 1 - (c.embedding <=> CAST(:qvec AS vector)) AS sim
                                FROM rag_chunks c
                                JOIN rag_documents d ON d.id = c.document_id
                                WHERE d.tenant_id = :tid AND d.is_latest = TRUE AND d.status = 'indexed'
                                  AND c.is_parent = FALSE AND c.embedding IS NOT NULL
                                ORDER BY c.embedding <=> CAST(:qvec AS vector)
                                LIMIT :lim
                                """
                            ),
                            {"qvec": vec_literal, "tid": tenant_id, "lim": candidate_pool_k},
                        ).all()
                    for rank, (cid, sim) in enumerate(pg_rows, start=1):
                        s = float(sim or 0.0)
                        best_dense[cid] = max(best_dense.get(cid, 0.0), s)
                        rrf_scores[cid] = rrf_scores.get(cid, 0.0) + q_weight * (1.0 / (RRF_K + rank))
                except Exception:
                    pass

            if not best_dense or q_idx > 0 or not IS_POSTGRES_PGVECTOR or filters is not None:
                q_arr = np.array(q_vec_list, dtype=np.float32)
                sims = dense_matrix @ q_arr
                top_order = np.argsort(-sims)[:candidate_pool_k]
                for rank, mat_pos in enumerate(top_order, start=1):
                    c = searchable[vec_indices[int(mat_pos)]]
                    cid = c["chunk_id"]
                    sim_val = float(sims[int(mat_pos)])
                    best_dense[cid] = max(best_dense.get(cid, 0.0), sim_val)
                    rrf_scores[cid] = rrf_scores.get(cid, 0.0) + q_weight * (1.0 / (RRF_K + rank))

        # B. BM25 Keyword Search
        if mode in {"hybrid", "bm25"} and bm25_index is not None:
            q_tokens = tokenize_stemmed(sub_q)
            if q_tokens:
                bm25_raw = bm25_index.get_scores(q_tokens)
                top_bm25_idx = np.argsort(-bm25_raw)[:candidate_pool_k]
                for rank, c_pos in enumerate(top_bm25_idx, start=1):
                    score_val = float(bm25_raw[int(c_pos)])
                    if score_val <= 0:
                        continue
                    cid = searchable[int(c_pos)]["chunk_id"]
                    best_bm25[cid] = max(best_bm25.get(cid, 0.0), score_val)
                    rrf_scores[cid] = rrf_scores.get(cid, 0.0) + q_weight * (1.0 / (RRF_K + rank))

    # Assemble fused candidate pool & perform Parent-Child context expansion
    sorted_ids = sorted(rrf_scores.keys(), key=lambda cid: rrf_scores[cid], reverse=True)[:candidate_pool_k]
    candidates: list[dict[str, Any]] = []
    seen_parent_ids: set[str] = set()

    for cid in sorted_ids:
        base = chunk_by_id[cid]
        parent_id = base.get("parent_id")
        if parent_id and parent_id in parents:
            if parent_id in seen_parent_ids:
                continue
            seen_parent_ids.add(parent_id)
            parent_chunk = parents[parent_id]
            expanded_content = parent_chunk["content"]
        else:
            expanded_content = base["content"]

        candidates.append(
            {
                **base,
                "content": expanded_content,
                "dense_score": round(best_dense.get(cid, 0.0), 4),
                "bm25_score": round(best_bm25.get(cid, 0.0), 4),
                "rrf_score": round(rrf_scores.get(cid, 0.0), 5),
                "rerank_score": round(best_dense.get(cid, 0.0), 4),
            }
        )

    retrieval_ms = round(max(0.1, (time.perf_counter() - t_ret_start) * 1000.0 - total_emb_ms), 2)

    # C. Cross-Encoder Reranking
    reranking_ms = 0.0
    if enable_reranking and candidates:
        final_chunks, reranking_ms = cross_encoder_rerank(query=query, candidates=candidates, top_k=top_k)
    else:
        final_chunks = candidates[:top_k]

    # D. Context Compression
    t_comp = time.perf_counter()
    for item in final_chunks:
        item.pop("embedding", None)
        if enable_compression:
            item["compressed_content"] = compress_chunk_context(query, item["content"], max_chars=950)
        else:
            item["compressed_content"] = item["content"]
    compression_ms = round((time.perf_counter() - t_comp) * 1000.0, 2)

    payload = {
        "results": final_chunks,
        "embedding_ms": round(total_emb_ms, 2),
        "retrieval_ms": retrieval_ms,
        "reranking_ms": reranking_ms,
        "compression_ms": compression_ms,
        "cache_hit": False,
    }
    cache.set(cache_key, payload, ttl_seconds=600)
    return payload
