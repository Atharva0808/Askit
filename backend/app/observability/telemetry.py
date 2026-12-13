from __future__ import annotations

import time
import uuid
from contextlib import contextmanager
from typing import Any, Generator

import structlog
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from sqlalchemy import select

from app.cache import cache
from app.config import get_settings
from app.db import IS_POSTGRES_PGVECTOR, db_session
from app.models import SecurityEventModel, TelemetryTraceModel


structlog.configure(
    processors=[
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.add_log_level,
        structlog.processors.JSONRenderer(),
    ],
    wrapper_class=structlog.BoundLogger,
    cache_logger_on_first_use=True,
)

logger = structlog.get_logger("askit")

_settings = get_settings()
_provider = TracerProvider(resource=Resource.create({"service.name": _settings.otel_service_name}))
trace.set_tracer_provider(_provider)
otel_tracer = trace.get_tracer("askit.rag.mcp")

_langfuse_client = None
if _settings.langfuse_public_key and _settings.langfuse_secret_key:
    try:
        from langfuse import Langfuse

        _langfuse_client = Langfuse(
            public_key=_settings.langfuse_public_key,
            secret_key=_settings.langfuse_secret_key,
            host=_settings.langfuse_host,
        )
    except Exception:
        _langfuse_client = None


@contextmanager
def traced_span(name: str, attributes: dict[str, Any] | None = None) -> Generator[tuple[Any, dict[str, float]], None, None]:
    timing = {"ms": 0.0}
    start = time.perf_counter()
    with otel_tracer.start_as_current_span(name) as span:
        if attributes:
            for k, v in attributes.items():
                if isinstance(v, (str, int, float, bool)):
                    span.set_attribute(k, v)
        try:
            yield span, timing
        finally:
            timing["ms"] = round((time.perf_counter() - start) * 1000.0, 2)
            span.set_attribute("duration_ms", timing["ms"])


def record_telemetry_trace(
    *,
    tenant_id: str,
    operation: str,
    status: str = "ok",
    trace_id: str | None = None,
    query_text: str = "",
    total_ms: float = 0.0,
    embedding_ms: float = 0.0,
    retrieval_ms: float = 0.0,
    reranking_ms: float = 0.0,
    llm_ms: float = 0.0,
    mcp_ms: float = 0.0,
    ingestion_ms: float = 0.0,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    cache_hit: bool = False,
    abstained: bool = False,
    error_detail: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> str:
    tid = trace_id or uuid.uuid4().hex[:16]
    total_tokens = prompt_tokens + completion_tokens

    logger.info(
        "telemetry_trace",
        trace_id=tid,
        tenant_id=tenant_id,
        operation=operation,
        status=status,
        total_ms=round(total_ms, 2),
        retrieval_ms=round(retrieval_ms, 2),
        embedding_ms=round(embedding_ms, 2),
        reranking_ms=round(reranking_ms, 2),
        llm_ms=round(llm_ms, 2),
        mcp_ms=round(mcp_ms, 2),
        ingestion_ms=round(ingestion_ms, 2),
        total_tokens=total_tokens,
        cache_hit=cache_hit,
        abstained=abstained,
    )

    if _langfuse_client is not None:
        try:
            lf_trace = _langfuse_client.trace(
                id=tid,
                name=operation,
                user_id=tenant_id,
                input=query_text[:500] if query_text else None,
                metadata={
                    "total_ms": total_ms,
                    "embedding_ms": embedding_ms,
                    "retrieval_ms": retrieval_ms,
                    "reranking_ms": reranking_ms,
                    "llm_ms": llm_ms,
                    "mcp_ms": mcp_ms,
                    "cache_hit": cache_hit,
                    **(metadata or {}),
                },
            )
            if total_tokens > 0:
                lf_trace.generation(
                    name="rag_generation",
                    usage={"input": prompt_tokens, "output": completion_tokens, "total": total_tokens},
                )
        except Exception:
            pass

    try:
        with db_session() as session:
            session.add(
                TelemetryTraceModel(
                    trace_id=tid,
                    tenant_id=tenant_id,
                    operation=operation,
                    status=status,
                    query_text=query_text[:1000],
                    total_ms=round(total_ms, 2),
                    embedding_ms=round(embedding_ms, 2),
                    retrieval_ms=round(retrieval_ms, 2),
                    reranking_ms=round(reranking_ms, 2),
                    llm_ms=round(llm_ms, 2),
                    mcp_ms=round(mcp_ms, 2),
                    ingestion_ms=round(ingestion_ms, 2),
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    total_tokens=total_tokens,
                    cache_hit=cache_hit,
                    abstained=abstained,
                    error_detail=error_detail,
                    trace_metadata=metadata or {},
                )
            )
    except Exception:
        pass

    return tid


def get_observability_dashboard(tenant_id: str, limit: int = 50) -> dict[str, Any]:
    with db_session() as session:
        traces = list(
            session.scalars(
                select(TelemetryTraceModel)
                .where(TelemetryTraceModel.tenant_id == tenant_id)
                .order_by(TelemetryTraceModel.created_at.desc())
                .limit(limit)
            )
        )
        sec_events = list(
            session.scalars(
                select(SecurityEventModel)
                .where(SecurityEventModel.tenant_id == tenant_id)
                .order_by(SecurityEventModel.created_at.desc())
                .limit(30)
            )
        )

    def _avg(vals: list[float]) -> float:
        non_zero = [v for v in vals if v > 0]
        return round(sum(non_zero) / len(non_zero), 2) if non_zero else 0.0

    query_traces = [t for t in traces if t.operation == "rag_query"]
    ingest_traces = [t for t in traces if t.operation in {"document_ingest", "document_reindex"}]
    mcp_traces = [t for t in traces if t.operation == "mcp_tool_call" or t.mcp_ms > 0]
    failed = [t for t in traces if t.status != "ok"]

    cache_stats = cache.stats()
    trace_cache_hits = sum(1 for t in query_traces if t.cache_hit)
    effective_hit_rate = (
        round(trace_cache_hits / len(query_traces), 4)
        if query_traces and cache_stats["hits"] == 0
        else cache_stats["hit_rate"]
    )

    from app.worker.celery_app import is_celery_broker_alive

    return {
        "kpis": {
            "avg_query_processing_ms": _avg([t.total_ms for t in query_traces]),
            "avg_retrieval_latency_ms": _avg([t.retrieval_ms for t in query_traces]),
            "avg_embedding_latency_ms": _avg([t.embedding_ms for t in traces]),
            "avg_reranking_latency_ms": _avg([t.reranking_ms for t in query_traces]),
            "avg_llm_response_ms": _avg([t.llm_ms for t in query_traces]),
            "avg_mcp_execution_ms": _avg([t.mcp_ms for t in mcp_traces]),
            "avg_ingestion_processing_ms": _avg([t.ingestion_ms for t in ingest_traces]),
            "total_tokens_consumed": sum(t.total_tokens for t in traces),
            "prompt_tokens_consumed": sum(t.prompt_tokens for t in traces),
            "completion_tokens_consumed": sum(t.completion_tokens for t in traces),
            "failed_requests": len(failed),
            "total_requests": len(traces),
            "cache_hit_rate": effective_hit_rate,
        },
        "infrastructure": {
            "database": "postgresql_pgvector" if IS_POSTGRES_PGVECTOR else "sqlalchemy_local_vector_store",
            "pgvector_native": IS_POSTGRES_PGVECTOR,
            "cache": cache_stats,
            "celery_worker_broker": "connected" if is_celery_broker_alive() else "inline_background_fallback",
            "opentelemetry": "active",
            "langfuse": "connected" if _langfuse_client is not None else "local_otel_ledger",
            "structured_logging": "structlog_json",
        },
        "traces": [
            {
                "id": t.id,
                "trace_id": t.trace_id,
                "operation": t.operation,
                "status": t.status,
                "query_text": t.query_text,
                "total_ms": t.total_ms,
                "embedding_ms": t.embedding_ms,
                "retrieval_ms": t.retrieval_ms,
                "reranking_ms": t.reranking_ms,
                "llm_ms": t.llm_ms,
                "mcp_ms": t.mcp_ms,
                "ingestion_ms": t.ingestion_ms,
                "total_tokens": t.total_tokens,
                "cache_hit": t.cache_hit,
                "abstained": t.abstained,
                "error_detail": t.error_detail,
                "metadata": t.trace_metadata,
                "created_at": t.created_at.isoformat() if t.created_at else "",
            }
            for t in traces
        ],
        "security_events": [
            {
                "id": s.id,
                "category": s.category,
                "severity": s.severity,
                "action_taken": s.action_taken,
                "summary": s.summary,
                "details": s.details,
                "created_at": s.created_at.isoformat() if s.created_at else "",
            }
            for s in sec_events
        ],
    }
