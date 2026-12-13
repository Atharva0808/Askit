from __future__ import annotations

import json
import math
import re
import time
from typing import Any

import httpx
import numpy as np
from sqlalchemy import select

from app.config import get_settings
from app.db import db_session
from app.models import ChunkModel, DocumentModel, EvaluationModel
from app.rag.embeddings import embed_texts_batch
from app.rag.generation import run_rag_query_sync
from app.rag.reranker import tokenize_stemmed
from app.schemas import EvalCaseInput, MetadataFilter, RAGQueryRequest, RunEvaluationRequest


def _split_claims(text: str) -> list[str]:
    cleaned = re.sub(r"\[\d+(?:\s*,\s*p\.?\s*\d+)?\]", "", text)
    sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", cleaned) if len(s.strip()) >= 12]
    return sents or ([cleaned.strip()] if cleaned.strip() else [])


def _compute_ir_metrics(
    retrieved_citations: list[dict[str, Any]],
    relevant_chunk_ids: set[str],
    relevant_doc_ids: set[str],
    ground_truth_stems: set[str],
    top_k: int,
) -> tuple[float, float, float, float, float]:
    """
    Computes:
    - Precision@K
    - Recall@K
    - MRR
    - NDCG@K
    - Context Precision (Ragas average precision at relevant ranks)
    """
    k = max(1, top_k)
    top_items = retrieved_citations[:k]
    if not top_items:
        return 0.0, 0.0, 0.0, 0.0, 0.0

    # Graded & binary relevance per rank
    binary_hits: list[int] = []
    graded_rels: list[float] = []

    for item in top_items:
        cid = item.get("chunk_id", "")
        did = item.get("document_id", "")
        if relevant_chunk_ids and cid in relevant_chunk_ids:
            binary_hits.append(1)
            graded_rels.append(1.0)
        elif relevant_doc_ids and did in relevant_doc_ids:
            # Verify chunk actually shares ground-truth stems
            c_stems = set(tokenize_stemmed(item.get("excerpt", "")))
            overlap = len(c_stems & ground_truth_stems) / max(1, len(ground_truth_stems))
            if overlap >= 0.25 or not relevant_chunk_ids:
                binary_hits.append(1)
                graded_rels.append(0.85 if overlap >= 0.35 else 0.65)
            else:
                binary_hits.append(0)
                graded_rels.append(0.2)
        else:
            c_stems = set(tokenize_stemmed(item.get("excerpt", "")))
            overlap = len(c_stems & ground_truth_stems) / max(1, len(ground_truth_stems))
            if overlap >= 0.4:
                binary_hits.append(1)
                graded_rels.append(round(min(1.0, overlap), 3))
            else:
                binary_hits.append(0)
                graded_rels.append(0.0)

    hits_sum = sum(binary_hits)
    total_relevant = max(1, len(relevant_chunk_ids) or len(relevant_doc_ids) or max(1, hits_sum))

    precision_at_k = hits_sum / len(top_items)
    recall_at_k = min(1.0, hits_sum / total_relevant)

    # MRR
    mrr = 0.0
    for idx, h in enumerate(binary_hits, start=1):
        if h == 1:
            mrr = 1.0 / idx
            break

    # NDCG@K
    dcg = sum(rel / math.log2(idx + 1) for idx, rel in enumerate(graded_rels, start=1))
    ideal_rels = sorted(graded_rels, reverse=True)
    if sum(ideal_rels) == 0:
        ideal_rels = [1.0] + [0.0] * (len(top_items) - 1)
    idcg = sum(rel / math.log2(idx + 1) for idx, rel in enumerate(ideal_rels, start=1))
    ndcg_at_k = (dcg / idcg) if idcg > 0 else 0.0

    # Ragas Context Precision: sum_{r=1..K} (Precision@r * v_r) / sum(v_r)
    if hits_sum > 0:
        running_hits = 0
        ap_accum = 0.0
        for r_idx, v_r in enumerate(binary_hits, start=1):
            if v_r == 1:
                running_hits += 1
                ap_accum += running_hits / r_idx
        context_precision = ap_accum / hits_sum
    else:
        context_precision = 0.0

    return (
        round(precision_at_k, 4),
        round(recall_at_k, 4),
        round(mrr, 4),
        round(ndcg_at_k, 4),
        round(context_precision, 4),
    )


def _compute_ragas_generation_metrics(
    question: str,
    ground_truth: str,
    answer: str,
    abstained: bool,
    retrieved_citations: list[dict[str, Any]],
) -> tuple[float, float, float, float]:
    """
    Computes Ragas-formulated metrics:
    - Context Recall: fraction of ground-truth claims supported by retrieved context
    - Faithfulness: fraction of generated answer claims supported by retrieved context
    - Answer Relevancy: alignment between question and generated answer
    - Answer Correctness: 0.6 * factual token/claim F1 + 0.4 * embedding cosine similarity vs ground_truth
    """
    combined_context = " ".join(c.get("excerpt", "") for c in retrieved_citations)
    ctx_stems = set(tokenize_stemmed(combined_context))

    # 1. Context Recall
    gt_claims = _split_claims(ground_truth)
    supported_gt = 0
    for cl in gt_claims:
        cl_stems = set(tokenize_stemmed(cl))
        if not cl_stems:
            supported_gt += 1
            continue
        cov = len(cl_stems & ctx_stems) / len(cl_stems)
        if cov >= 0.42:
            supported_gt += 1
        else:
            supported_gt += cov * 0.8
    context_recall = min(1.0, supported_gt / max(1, len(gt_claims)))

    # 2. Faithfulness
    if abstained:
        faithfulness = 1.0 if not retrieved_citations else 0.85
    else:
        ans_claims = _split_claims(answer)
        faithful_claims = 0.0
        for cl in ans_claims:
            cl_stems = set(tokenize_stemmed(cl))
            if not cl_stems:
                faithful_claims += 1.0
                continue
            cov = len(cl_stems & ctx_stems) / len(cl_stems)
            faithful_claims += 1.0 if cov >= 0.38 else cov
        faithfulness = min(1.0, faithful_claims / max(1, len(ans_claims)))

    # 3. Embedding similarity for Answer Relevancy & Answer Correctness
    emb_res = embed_texts_batch([question, ground_truth, answer], provider="local")
    q_vec = np.array(emb_res.vectors[0], dtype=np.float32)
    gt_vec = np.array(emb_res.vectors[1], dtype=np.float32)
    ans_vec = np.array(emb_res.vectors[2], dtype=np.float32)

    q_stems = set(tokenize_stemmed(question))
    ans_stems = set(tokenize_stemmed(answer))
    gt_stems = set(tokenize_stemmed(ground_truth))

    if abstained:
        answer_relevancy = 0.0
    else:
        q_overlap = len(q_stems & ans_stems) / max(1, len(q_stems))
        q_cos = max(0.0, float(np.dot(q_vec, ans_vec)))
        answer_relevancy = min(1.0, 0.55 * q_cos + 0.45 * min(1.0, q_overlap * 1.35))

    # 4. Answer Correctness (Factual F1 + Semantic Cosine)
    if not ans_stems or not gt_stems:
        f1 = 0.0
    else:
        tp = len(ans_stems & gt_stems)
        prec = tp / len(ans_stems)
        rec = tp / len(gt_stems)
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0

    gt_cos = max(0.0, float(np.dot(gt_vec, ans_vec)))
    answer_correctness = min(1.0, 0.6 * f1 + 0.4 * gt_cos)

    return (
        round(context_recall, 4),
        round(faithfulness, 4),
        round(answer_relevancy, 4),
        round(answer_correctness, 4),
    )


def generate_synthetic_eval_cases(tenant_id: str, collection: str = "all", sample_size: int = 4) -> list[EvalCaseInput]:
    """Builds realistic corpus-grounded Q&A + relevant chunk ID benchmark cases from tenant's indexed chunks."""
    with db_session() as session:
        stmt = (
            select(ChunkModel, DocumentModel)
            .join(DocumentModel, DocumentModel.id == ChunkModel.document_id)
            .where(
                DocumentModel.tenant_id == tenant_id,
                DocumentModel.is_latest.is_(True),
                DocumentModel.status == "indexed",
                ChunkModel.is_parent.is_(False),
            )
            .limit(40)
        )
        if collection not in {"all", ""}:
            stmt = stmt.where(DocumentModel.collection == collection)
        rows = session.execute(stmt).all()

    if not rows:
        return []

    # Spread samples across distinct documents/pages
    step = max(1, len(rows) // sample_size)
    chosen = [rows[i] for i in range(0, len(rows), step)][:sample_size]
    settings = get_settings()
    cases: list[EvalCaseInput] = []

    for chunk, doc in chosen:
        excerpt = chunk.content.strip()[:700]
        question = ""
        ground_truth = ""

        if settings.groq_api_key:
            try:
                with httpx.Client(timeout=6.0) as client:
                    resp = client.post(
                        "https://api.groq.com/openai/v1/chat/completions",
                        headers={"Authorization": f"Bearer {settings.groq_api_key}"},
                        json={
                            "model": settings.groq_model,
                            "messages": [
                                {
                                    "role": "user",
                                    "content": (
                                        "Generate ONE specific factual benchmark question and a concise 1-2 sentence ground-truth answer "
                                        "strictly answerable from this document excerpt.\n"
                                        'Return JSON only: {"question": "...", "ground_truth": "..."}\n\n'
                                        f"Document: {doc.name} (Page {chunk.page_number})\nExcerpt:\n{excerpt}"
                                    ),
                                }
                            ],
                            "temperature": 0.2,
                            "max_tokens": 220,
                            "response_format": {"type": "json_object"},
                        },
                    )
                    if resp.status_code == 200:
                        parsed = json.loads(resp.json()["choices"][0]["message"]["content"])
                        question = str(parsed.get("question", "")).strip()
                        ground_truth = str(parsed.get("ground_truth", "")).strip()
            except Exception:
                pass

        if not question or not ground_truth:
            sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", excerpt) if len(s.strip()) > 25]
            target_sent = sentences[0] if sentences else excerpt[:200]
            sec = chunk.section_title or f"page {chunk.page_number}"
            question = f"According to {doc.name} ({sec}), what are the key details regarding {' '.join(target_sent.split()[:7])}?"
            ground_truth = " ".join(sentences[:2]) if len(sentences) >= 2 else target_sent

        cases.append(
            EvalCaseInput(
                question=question,
                ground_truth=ground_truth,
                relevant_document_ids=[doc.id],
                relevant_chunk_ids=[chunk.id],
            )
        )

    return cases


async def execute_evaluation_suite(tenant_id: str, req: RunEvaluationRequest) -> dict[str, Any]:
    t0 = time.perf_counter()
    cases = list(req.cases)
    if not cases and req.auto_generate_cases:
        cases = generate_synthetic_eval_cases(
            tenant_id=tenant_id,
            collection=req.collection,
            sample_size=req.sample_size,
        )
    if not cases:
        raise ValueError("No benchmark cases provided and no indexed documents found to auto-generate test cases.")

    case_results: list[dict[str, Any]] = []
    filters = MetadataFilter(collection=None if req.collection in {"all", ""} else req.collection)

    for idx, c in enumerate(cases, start=1):
        q_req = RAGQueryRequest(
            query=c.question,
            retrieval_mode=req.retrieval_mode,
            top_k=req.top_k,
            enable_query_rewrite=False,
            enable_multi_query=True,
            enable_reranking=req.enable_reranking,
            enable_compression=True,
            enable_mcp_tools=False,
            strict_abstention=True,
            filters=filters,
            stream=False,
        )
        rag_resp = await run_rag_query_sync(tenant_id=tenant_id, req=q_req)
        cit_dicts = [cit.model_dump() for cit in rag_resp.citations]
        gt_stems = set(tokenize_stemmed(c.ground_truth))

        p_k, r_k, mrr, ndcg_k, ctx_p = _compute_ir_metrics(
            retrieved_citations=cit_dicts,
            relevant_chunk_ids=set(c.relevant_chunk_ids),
            relevant_doc_ids=set(c.relevant_document_ids),
            ground_truth_stems=gt_stems,
            top_k=req.top_k,
        )
        ctx_r, faith, ans_rel, ans_corr = _compute_ragas_generation_metrics(
            question=c.question,
            ground_truth=c.ground_truth,
            answer=rag_resp.answer,
            abstained=rag_resp.abstained,
            retrieved_citations=cit_dicts,
        )

        case_results.append(
            {
                "case_index": idx,
                "question": c.question,
                "ground_truth": c.ground_truth,
                "generated_answer": rag_resp.answer,
                "abstained": rag_resp.abstained,
                "latency_ms": rag_resp.timings.total_ms,
                "citations_count": len(cit_dicts),
                "metrics": {
                    "precision_at_k": p_k,
                    "recall_at_k": r_k,
                    "mrr": mrr,
                    "ndcg_at_k": ndcg_k,
                    "context_precision": ctx_p,
                    "context_recall": ctx_r,
                    "faithfulness": faith,
                    "answer_relevancy": ans_rel,
                    "answer_correctness": ans_corr,
                },
            }
        )

    def _mean(metric_key: str) -> float:
        vals = [cr["metrics"][metric_key] for cr in case_results]
        return round(sum(vals) / len(vals), 4) if vals else 0.0

    duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    agg = {
        "precision_at_k": _mean("precision_at_k"),
        "recall_at_k": _mean("recall_at_k"),
        "mrr": _mean("mrr"),
        "ndcg_at_k": _mean("ndcg_at_k"),
        "context_precision": _mean("context_precision"),
        "context_recall": _mean("context_recall"),
        "faithfulness": _mean("faithfulness"),
        "answer_relevancy": _mean("answer_relevancy"),
        "answer_correctness": _mean("answer_correctness"),
    }

    with db_session() as session:
        ev = EvaluationModel(
            tenant_id=tenant_id,
            suite_name=req.suite_name,
            collection=req.collection,
            retrieval_mode=req.retrieval_mode,
            top_k=req.top_k,
            sample_count=len(case_results),
            **agg,
            case_results=case_results,
            duration_ms=duration_ms,
        )
        session.add(ev)
        session.flush()
        ev_id = ev.id
        created_iso = ev.created_at.isoformat() if ev.created_at else ""

    return {
        "id": ev_id,
        "suite_name": req.suite_name,
        "collection": req.collection,
        "retrieval_mode": req.retrieval_mode,
        "top_k": req.top_k,
        "sample_count": len(case_results),
        "metrics": agg,
        "case_results": case_results,
        "duration_ms": duration_ms,
        "created_at": created_iso,
    }
