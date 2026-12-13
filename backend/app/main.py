from __future__ import annotations

from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select

from app.auth import resolve_tenant_id
from app.cache import cache
from app.config import get_settings
from app.db import IS_POSTGRES_PGVECTOR, db_session, init_db
from app.eval.evaluator import execute_evaluation_suite
from app.mcp.client_manager import (
    execute_mcp_client_tool,
    get_mcp_client_prompt,
    get_mcp_hub_catalog,
    read_mcp_client_resource,
    register_or_refresh_mcp_connection,
)
from app.mcp.server import current_mcp_allowed_tools, current_mcp_tenant, mcp_server
from app.models import ChunkModel, DocumentModel, EvaluationModel, MCPConnectionModel
from app.observability.telemetry import get_observability_dashboard
from app.rag.generation import run_rag_query_sync, stream_rag_query_sse
from app.rag.ingestion import stage_document_upload
from app.rag.retrieval import retrieve_hybrid
from app.schemas import (
    ChunkOut,
    DocumentOut,
    IngestOptions,
    MCPConnectionCreate,
    MCPPromptGetRequest,
    MCPResourceReadRequest,
    MCPToolExecuteRequest,
    MetadataFilter,
    RAGQueryRequest,
    ReindexRequest,
    RunEvaluationRequest,
)
from app.worker.celery_app import dispatch_ingestion_job


mcp_http_app = mcp_server.streamable_http_app(streamable_http_path="/", stateless_http=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    async with AsyncExitStack() as stack:
        if hasattr(mcp_http_app, "router") and getattr(mcp_http_app.router, "lifespan_context", None):
            await stack.enter_async_context(mcp_http_app.router.lifespan_context(mcp_http_app))
        yield


app = FastAPI(
    title="Askit Production RAG & MCP Engine",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def bind_mcp_context(request: Request, call_next):
    if request.url.path.startswith("/mcp"):
        settings = get_settings()
        api_key = request.headers.get("x-mcp-api-key") or ""
        auth_hdr = request.headers.get("authorization") or ""
        if auth_hdr.lower().startswith("bearer "):
            api_key = api_key or auth_hdr[7:].strip()
        if settings.require_mcp_auth and api_key != settings.mcp_api_key:
            from fastapi.responses import JSONResponse

            return JSONResponse(status_code=401, content={"error": "Invalid or missing MCP API key"})

        tid = request.headers.get("x-tenant-id") or "local-workspace"
        allowed_raw = request.headers.get("x-mcp-allowed-tools") or ""
        allowed = [x.strip() for x in allowed_raw.split(",") if x.strip()]
        tok1 = current_mcp_tenant.set(tid)
        tok2 = current_mcp_allowed_tools.set(allowed)
        try:
            return await call_next(request)
        finally:
            current_mcp_tenant.reset(tok1)
            current_mcp_allowed_tools.reset(tok2)
    return await call_next(request)


def _doc_to_out(d: DocumentModel) -> DocumentOut:
    return DocumentOut(
        id=d.id,
        name=d.name,
        collection=d.collection,
        file_type=d.file_type,
        file_size=d.file_size,
        content_hash=d.content_hash,
        version=d.version,
        parent_version_id=d.parent_version_id,
        is_latest=d.is_latest,
        access_level=d.access_level,
        status=d.status,
        job_id=d.job_id or "",
        error_message=d.error_message,
        page_count=d.page_count,
        chunk_strategy=d.chunk_strategy,
        chunk_size=d.chunk_size,
        chunk_overlap=d.chunk_overlap,
        chunk_count=d.chunk_count,
        embedding_provider=d.embedding_provider,
        embedding_model=d.embedding_model,
        embedding_version=d.embedding_version,
        ocr_applied=d.ocr_applied,
        ingestion_ms=d.ingestion_ms,
        doc_metadata=d.doc_metadata or {},
        created_at=d.created_at,
        updated_at=d.updated_at,
    )


@app.get("/api/v1/health")
def health_check() -> dict[str, Any]:
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "pgvector_native": IS_POSTGRES_PGVECTOR,
        "cache": cache.stats(),
        "providers": {
            "groq": bool(settings.groq_api_key),
            "groq_model": settings.groq_model,
            "openai": bool(settings.openai_api_key),
            "google": bool(settings.google_generative_ai_api_key),
            "local_embeddings": True,
        },
        "mcp_transports": ["streamable_http", "stdio"],
    }


@app.get("/api/v1/collections")
def list_collections(tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    with db_session() as session:
        rows = session.execute(
            select(
                DocumentModel.collection,
                func.count(DocumentModel.id),
                func.sum(DocumentModel.chunk_count),
            )
            .where(DocumentModel.tenant_id == tenant_id, DocumentModel.is_latest.is_(True))
            .group_by(DocumentModel.collection)
        ).all()
    items = [
        {"name": name, "document_count": int(d_cnt or 0), "chunk_count": int(c_cnt or 0)}
        for name, d_cnt, c_cnt in rows
    ]
    if not any(i["name"] == "default" for i in items):
        items.insert(0, {"name": "default", "document_count": 0, "chunk_count": 0})
    return {"collections": items}


@app.get("/api/v1/documents")
def list_documents(
    collection: str = Query(default="all"),
    include_versions: bool = Query(default=False),
    tenant_id: str = Depends(resolve_tenant_id),
) -> dict[str, Any]:
    with db_session() as session:
        stmt = select(DocumentModel).where(DocumentModel.tenant_id == tenant_id)
        if not include_versions:
            stmt = stmt.where(DocumentModel.is_latest.is_(True))
        if collection not in {"all", ""}:
            stmt = stmt.where(DocumentModel.collection == collection)
        stmt = stmt.order_by(DocumentModel.updated_at.desc())
        docs = list(session.scalars(stmt))
    return {"documents": [_doc_to_out(d).model_dump() for d in docs]}


@app.post("/api/v1/documents/ingest")
async def ingest_document(
    file: UploadFile | None = File(default=None),
    text_content: str | None = Form(default=None),
    name: str | None = Form(default=None),
    collection: str = Form(default="default"),
    chunk_strategy: str = Form(default="structure_aware"),
    chunk_size: int = Form(default=800),
    chunk_overlap: int = Form(default=120),
    embedding_provider: str = Form(default="auto"),
    embedding_version: str = Form(default="v1"),
    access_level: str = Form(default="mcp_exposed"),
    enable_ocr: bool = Form(default=True),
    background: bool = Form(default=False),
    tenant_id: str = Depends(resolve_tenant_id),
) -> dict[str, Any]:
    if file is not None:
        raw_bytes = await file.read()
        filename = name or file.filename or "uploaded.txt"
    elif text_content is not None and text_content.strip():
        raw_bytes = text_content.encode("utf-8")
        filename = name or "note.md"
        if "." not in filename:
            filename += ".md"
    else:
        raise HTTPException(status_code=400, detail="Provide either a file upload or non-empty text_content.")

    try:
        opts = IngestOptions(
            collection=collection.strip() or "default",
            chunk_strategy=chunk_strategy,  # type: ignore[arg-type]
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
            embedding_provider=embedding_provider,  # type: ignore[arg-type]
            embedding_version=embedding_version,
            access_level=access_level,  # type: ignore[arg-type]
            enable_ocr=enable_ocr,
            background=background,
        )
        return stage_document_upload(
            tenant_id=tenant_id,
            filename=filename,
            raw_bytes=raw_bytes,
            options=opts,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/v1/documents/{document_id}")
def get_document_detail(document_id: str, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    with db_session() as session:
        doc = session.scalar(
            select(DocumentModel).where(DocumentModel.id == document_id, DocumentModel.tenant_id == tenant_id)
        )
        if doc is None:
            raise HTTPException(status_code=404, detail="Document not found.")
        versions = list(
            session.scalars(
                select(DocumentModel)
                .where(
                    DocumentModel.tenant_id == tenant_id,
                    DocumentModel.collection == doc.collection,
                    DocumentModel.name == doc.name,
                )
                .order_by(DocumentModel.version.desc())
            )
        )
    return {
        "document": _doc_to_out(doc).model_dump(),
        "preview_text": (doc.raw_text or "")[:4000],
        "versions": [
            {"id": v.id, "version": v.version, "is_latest": v.is_latest, "content_hash": v.content_hash[:12], "created_at": v.created_at.isoformat()}
            for v in versions
        ],
    }


@app.get("/api/v1/documents/{document_id}/chunks")
def get_document_chunks(
    document_id: str,
    limit: int = Query(default=60, ge=1, le=200),
    tenant_id: str = Depends(resolve_tenant_id),
) -> dict[str, Any]:
    with db_session() as session:
        doc = session.scalar(
            select(DocumentModel).where(DocumentModel.id == document_id, DocumentModel.tenant_id == tenant_id)
        )
        if doc is None:
            raise HTTPException(status_code=404, detail="Document not found.")
        chunks = list(
            session.scalars(
                select(ChunkModel)
                .where(ChunkModel.document_id == document_id)
                .order_by(ChunkModel.chunk_index.asc())
                .limit(limit)
            )
        )
    return {
        "document_id": document_id,
        "document_name": doc.name,
        "chunks": [
            ChunkOut(
                id=c.id,
                document_id=c.document_id,
                parent_id=c.parent_id,
                is_parent=c.is_parent,
                chunk_index=c.chunk_index,
                page_number=c.page_number,
                section_title=c.section_title,
                content=c.content,
                token_count=c.token_count,
                chunk_hash=c.chunk_hash[:16],
                embedding_model=c.embedding_model,
                embedding_version=c.embedding_version,
                chunk_metadata=c.chunk_metadata or {},
            ).model_dump()
            for c in chunks
        ],
    }


@app.post("/api/v1/documents/{document_id}/reindex")
def reindex_document(
    document_id: str,
    req: ReindexRequest,
    tenant_id: str = Depends(resolve_tenant_id),
) -> dict[str, Any]:
    with db_session() as session:
        doc = session.scalar(
            select(DocumentModel).where(DocumentModel.id == document_id, DocumentModel.tenant_id == tenant_id)
        )
        if doc is None:
            raise HTTPException(status_code=404, detail="Document not found.")
        if req.chunk_strategy:
            doc.chunk_strategy = req.chunk_strategy
        if req.chunk_size:
            doc.chunk_size = req.chunk_size
        if req.chunk_overlap is not None:
            doc.chunk_overlap = min(req.chunk_overlap, max(0, doc.chunk_size // 3))
        if req.embedding_provider:
            doc.embedding_provider = req.embedding_provider
        if req.embedding_version:
            doc.embedding_version = req.embedding_version
        doc.status = "queued"

    job_id = dispatch_ingestion_job(document_id=document_id, background=req.background, incremental=req.incremental)
    with db_session() as session:
        doc = session.get(DocumentModel, document_id)
        out = _doc_to_out(doc).model_dump() if doc else {}
    return {"job_id": job_id, "document": out}


@app.patch("/api/v1/documents/{document_id}")
def update_document_permissions(
    document_id: str,
    payload: dict[str, Any],
    tenant_id: str = Depends(resolve_tenant_id),
) -> dict[str, Any]:
    with db_session() as session:
        doc = session.scalar(
            select(DocumentModel).where(DocumentModel.id == document_id, DocumentModel.tenant_id == tenant_id)
        )
        if doc is None:
            raise HTTPException(status_code=404, detail="Document not found.")
        if "name" in payload and str(payload["name"]).strip():
            doc.name = str(payload["name"]).strip()
        if "collection" in payload and str(payload["collection"]).strip():
            doc.collection = str(payload["collection"]).strip()
        if "access_level" in payload and payload["access_level"] in {"private", "workspace", "mcp_exposed"}:
            doc.access_level = payload["access_level"]
        session.flush()
        out = _doc_to_out(doc).model_dump()
    cache.invalidate_tenant(tenant_id)
    return {"document": out}


@app.delete("/api/v1/documents/{document_id}")
def delete_document(document_id: str, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    storage_file = ""
    with db_session() as session:
        doc = session.scalar(
            select(DocumentModel).where(DocumentModel.id == document_id, DocumentModel.tenant_id == tenant_id)
        )
        if doc is None:
            raise HTTPException(status_code=404, detail="Document not found.")
        storage_file = doc.storage_path
        session.execute(delete(ChunkModel).where(ChunkModel.document_id == document_id))
        session.delete(doc)

    if storage_file:
        try:
            p = Path(storage_file)
            if p.exists():
                p.unlink()
        except Exception:
            pass
    cache.invalidate_tenant(tenant_id)
    return {"deleted": True, "document_id": document_id}


@app.post("/api/v1/rag/retrieve")
def debug_retrieve(req: RAGQueryRequest, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    return retrieve_hybrid(
        tenant_id=tenant_id,
        query=req.query,
        mode=req.retrieval_mode,
        top_k=req.top_k,
        enable_reranking=req.enable_reranking,
        enable_compression=req.enable_compression,
        filters=req.filters,
    )


@app.post("/api/v1/rag/query")
async def rag_query(req: RAGQueryRequest, tenant_id: str = Depends(resolve_tenant_id)):
    if req.stream:
        return StreamingResponse(
            stream_rag_query_sse(tenant_id=tenant_id, req=req),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )
    resp = await run_rag_query_sync(tenant_id=tenant_id, req=req)
    return resp.model_dump()


@app.get("/api/v1/mcp/catalog")
def mcp_catalog(tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    return get_mcp_hub_catalog(tenant_id=tenant_id)


@app.post("/api/v1/mcp/connections")
async def create_mcp_connection(req: MCPConnectionCreate, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    return await register_or_refresh_mcp_connection(
        tenant_id=tenant_id,
        name=req.name,
        url=req.url,
        auth_token=req.auth_token,
        allowed_tools=req.allowed_tools,
    )


@app.post("/api/v1/mcp/connections/{connection_id}/refresh")
async def refresh_mcp_connection(connection_id: str, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    with db_session() as session:
        conn = session.scalar(
            select(MCPConnectionModel).where(
                MCPConnectionModel.id == connection_id,
                MCPConnectionModel.tenant_id == tenant_id,
            )
        )
        if conn is None:
            raise HTTPException(status_code=404, detail="MCP connection not found.")
        name, url, token, allowed = conn.name, conn.url, conn.auth_token, conn.allowed_tools

    return await register_or_refresh_mcp_connection(
        tenant_id=tenant_id,
        name=name,
        url=url,
        auth_token=token,
        allowed_tools=allowed,
        connection_id=connection_id,
    )


@app.patch("/api/v1/mcp/connections/{connection_id}")
def update_mcp_connection_permissions(
    connection_id: str,
    payload: dict[str, Any],
    tenant_id: str = Depends(resolve_tenant_id),
) -> dict[str, Any]:
    with db_session() as session:
        conn = session.scalar(
            select(MCPConnectionModel).where(
                MCPConnectionModel.id == connection_id,
                MCPConnectionModel.tenant_id == tenant_id,
            )
        )
        if conn is None:
            raise HTTPException(status_code=404, detail="MCP connection not found.")
        if "allowed_tools" in payload and isinstance(payload["allowed_tools"], list):
            conn.allowed_tools = [str(x) for x in payload["allowed_tools"]]
        if "enabled" in payload:
            conn.enabled = bool(payload["enabled"])
        session.flush()
        return {"id": conn.id, "allowed_tools": conn.allowed_tools, "enabled": conn.enabled}


@app.delete("/api/v1/mcp/connections/{connection_id}")
def delete_mcp_connection(connection_id: str, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    with db_session() as session:
        conn = session.scalar(
            select(MCPConnectionModel).where(
                MCPConnectionModel.id == connection_id,
                MCPConnectionModel.tenant_id == tenant_id,
            )
        )
        if conn is None:
            raise HTTPException(status_code=404, detail="MCP connection not found.")
        session.delete(conn)
    return {"deleted": True, "id": connection_id}


@app.post("/api/v1/mcp/execute-tool")
async def mcp_execute_tool(req: MCPToolExecuteRequest, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    try:
        return await execute_mcp_client_tool(
            tenant_id=tenant_id,
            connection_id=req.connection_id,
            tool_name=req.tool_name,
            arguments=req.arguments,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"MCP execution error: {exc}") from exc


@app.post("/api/v1/mcp/read-resource")
async def mcp_read_resource(req: MCPResourceReadRequest, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    try:
        return await read_mcp_client_resource(tenant_id=tenant_id, connection_id=req.connection_id, uri=req.uri)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/v1/mcp/get-prompt")
async def mcp_get_prompt(req: MCPPromptGetRequest, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    try:
        return await get_mcp_client_prompt(
            tenant_id=tenant_id,
            connection_id=req.connection_id,
            prompt_name=req.prompt_name,
            arguments=req.arguments,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/v1/eval/runs")
def list_evaluation_runs(tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    with db_session() as session:
        runs = list(
            session.scalars(
                select(EvaluationModel)
                .where(EvaluationModel.tenant_id == tenant_id)
                .order_by(EvaluationModel.created_at.desc())
                .limit(20)
            )
        )
    return {
        "runs": [
            {
                "id": r.id,
                "suite_name": r.suite_name,
                "collection": r.collection,
                "retrieval_mode": r.retrieval_mode,
                "top_k": r.top_k,
                "sample_count": r.sample_count,
                "metrics": {
                    "precision_at_k": r.precision_at_k,
                    "recall_at_k": r.recall_at_k,
                    "mrr": r.mrr,
                    "ndcg_at_k": r.ndcg_at_k,
                    "context_precision": r.context_precision,
                    "context_recall": r.context_recall,
                    "faithfulness": r.faithfulness,
                    "answer_relevancy": r.answer_relevancy,
                    "answer_correctness": r.answer_correctness,
                },
                "case_results": r.case_results or [],
                "duration_ms": r.duration_ms,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in runs
        ]
    }


@app.post("/api/v1/eval/run")
async def run_evaluation(req: RunEvaluationRequest, tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    try:
        return await execute_evaluation_suite(tenant_id=tenant_id, req=req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/v1/observability/dashboard")
def observability_dashboard(tenant_id: str = Depends(resolve_tenant_id)) -> dict[str, Any]:
    return get_observability_dashboard(tenant_id=tenant_id, limit=50)


# Mount Official Python MCP SDK Streamable HTTP endpoint at /mcp
app.mount("/mcp", mcp_http_app)
