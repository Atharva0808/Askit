from __future__ import annotations

import hashlib
import re
import time
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select

from app.cache import cache
from app.config import STORAGE_DIR
from app.db import db_session
from app.models import ChunkModel, CollectionModel, DocumentModel
from app.observability.telemetry import record_telemetry_trace, traced_span
from app.rag.chunking import build_chunks_for_document
from app.rag.embeddings import embed_texts_batch
from app.rag.parsers import parse_document_bytes
from app.schemas import IngestOptions
from app.security.guards import validate_uploaded_file
from app.worker.celery_app import dispatch_ingestion_job


def _safe_filename(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", name.strip())
    return cleaned[:160] or "document.txt"


def stage_document_upload(
    *,
    tenant_id: str,
    filename: str,
    raw_bytes: bytes,
    options: IngestOptions,
) -> dict[str, Any]:
    """Validate file security, check SHA-256 duplicates, handle versioning, and stage background/sync job."""
    validation = validate_uploaded_file(filename=filename, raw_bytes=raw_bytes, tenant_id=tenant_id)
    if not validation.valid:
        raise ValueError(validation.reason)

    content_hash = hashlib.sha256(raw_bytes).hexdigest()

    with db_session() as session:
        # Ensure collection exists
        existing_col = session.scalar(
            select(CollectionModel).where(
                CollectionModel.tenant_id == tenant_id,
                CollectionModel.name == options.collection,
            )
        )
        if existing_col is None:
            session.add(CollectionModel(tenant_id=tenant_id, name=options.collection))

        # 1. Exact SHA-256 duplicate detection within same tenant & collection
        dup = session.scalar(
            select(DocumentModel).where(
                DocumentModel.tenant_id == tenant_id,
                DocumentModel.collection == options.collection,
                DocumentModel.content_hash == content_hash,
                DocumentModel.is_latest.is_(True),
                DocumentModel.status == "indexed",
            )
        )
        if dup is not None:
            return {
                "duplicate": True,
                "document_id": dup.id,
                "version": dup.version,
                "name": dup.name,
                "chunk_count": dup.chunk_count,
                "status": dup.status,
                "message": f"Exact content duplicate of '{dup.name}' (v{dup.version}, SHA-256 {content_hash[:12]}).",
            }

        # 2. Automatic document versioning if same filename exists in collection
        prior = session.scalar(
            select(DocumentModel)
            .where(
                DocumentModel.tenant_id == tenant_id,
                DocumentModel.collection == options.collection,
                DocumentModel.name == filename,
                DocumentModel.is_latest.is_(True),
            )
            .order_by(DocumentModel.version.desc())
        )
        next_version = 1
        parent_version_id = None
        if prior is not None:
            next_version = prior.version + 1
            parent_version_id = prior.id
            prior.is_latest = False

        doc = DocumentModel(
            tenant_id=tenant_id,
            name=filename,
            collection=options.collection,
            file_type=validation.normalized_ext,
            file_size=len(raw_bytes),
            content_hash=content_hash,
            version=next_version,
            parent_version_id=parent_version_id,
            is_latest=True,
            access_level=options.access_level,
            status="queued",
            chunk_strategy=options.chunk_strategy,
            chunk_size=options.chunk_size,
            chunk_overlap=options.chunk_overlap,
            embedding_provider=options.embedding_provider,
            embedding_version=options.embedding_version,
            doc_metadata={
                "enable_ocr": options.enable_ocr,
                "security_warnings": validation.warnings,
            },
        )
        session.add(doc)
        session.flush()
        doc_id = doc.id

        tenant_dir = STORAGE_DIR / re.sub(r"[^A-Za-z0-9_-]", "_", tenant_id)
        tenant_dir.mkdir(parents=True, exist_ok=True)
        file_path = tenant_dir / f"{doc_id}_v{next_version}_{_safe_filename(filename)}"
        file_path.write_bytes(raw_bytes)
        doc.storage_path = str(file_path)

    job_id = dispatch_ingestion_job(document_id=doc_id, background=options.background, incremental=False)
    with db_session() as session:
        d = session.get(DocumentModel, doc_id)
        if d is not None:
            d.job_id = job_id
            status_now = d.status
            chunks_now = d.chunk_count
        else:
            status_now = "queued"
            chunks_now = 0

    return {
        "duplicate": False,
        "document_id": doc_id,
        "job_id": job_id,
        "version": next_version,
        "name": filename,
        "chunk_count": chunks_now,
        "status": status_now,
        "message": f"Queued '{filename}' (v{next_version}) for ingestion.",
    }


def process_document_pipeline(document_id: str, incremental: bool = False) -> dict[str, Any]:
    """Full parse -> OCR -> intelligent chunking -> incremental hash reuse -> batch embedding -> pgvector index."""
    t0 = time.perf_counter()

    with db_session() as session:
        doc = session.get(DocumentModel, document_id)
        if doc is None:
            return {"error": "Document not found"}
        doc.status = "processing"
        doc.error_message = None
        tenant_id = doc.tenant_id
        storage_path = doc.storage_path
        filename = doc.name
        file_type = doc.file_type
        collection = doc.collection
        strategy = doc.chunk_strategy
        chunk_size = doc.chunk_size
        chunk_overlap = doc.chunk_overlap
        emb_provider = doc.embedding_provider
        emb_version = doc.embedding_version
        enable_ocr = bool((doc.doc_metadata or {}).get("enable_ocr", True))
        parent_version_id = doc.parent_version_id

    try:
        with traced_span("rag.ingest", {"document_id": document_id, "strategy": strategy}):
            raw_bytes = Path(storage_path).read_bytes()
            parsed = parse_document_bytes(
                filename=filename,
                file_type=file_type,
                raw_bytes=raw_bytes,
                enable_ocr=enable_ocr,
            )
            if not parsed.full_text.strip():
                raise ValueError("No readable text extracted from document (even after OCR fallback).")

            specs = build_chunks_for_document(
                parsed=parsed,
                doc_name=filename,
                collection=collection,
                file_type=file_type,
                strategy=strategy,
                chunk_size=chunk_size,
                chunk_overlap=chunk_overlap,
            )
            if not specs:
                raise ValueError("Document parsing produced zero indexable chunks.")

            # Incremental re-indexing cache: reuse vectors from unchanged chunk hashes
            reusable_vectors: dict[str, tuple[list[float], str]] = {}
            if incremental or parent_version_id:
                with db_session() as session:
                    source_doc_ids = [document_id]
                    if parent_version_id:
                        source_doc_ids.append(parent_version_id)
                    existing_chunks = list(
                        session.scalars(
                            select(ChunkModel).where(
                                ChunkModel.document_id.in_(source_doc_ids),
                                ChunkModel.embedding_version == emb_version,
                            )
                        )
                    )
                    for ec in existing_chunks:
                        if ec.embedding is not None:
                            reusable_vectors[ec.chunk_hash] = (ec.embedding, ec.embedding_model)

            # Only embed non-parent retrieval chunks (or all chunks if not parent_child) that aren't cached
            indices_to_embed: list[int] = []
            texts_to_embed: list[str] = []
            resolved_vectors: dict[int, list[float] | None] = {}
            reused_count = 0
            resolved_model = "local-subword-1536"
            resolved_provider = emb_provider
            emb_latency = 0.0

            for idx, sp in enumerate(specs):
                if sp.is_parent:
                    resolved_vectors[idx] = None
                    continue
                if sp.chunk_hash in reusable_vectors and emb_provider == "auto":
                    vec, prev_model = reusable_vectors[sp.chunk_hash]
                    resolved_vectors[idx] = vec
                    resolved_model = prev_model
                    reused_count += 1
                else:
                    indices_to_embed.append(idx)
                    texts_to_embed.append(sp.indexed_content)

            if texts_to_embed:
                batch_res = embed_texts_batch(
                    texts_to_embed,
                    provider=emb_provider,
                    version=emb_version,
                )
                resolved_model = batch_res.model
                resolved_provider = batch_res.provider
                emb_latency = batch_res.latency_ms
                for pos, spec_idx in enumerate(indices_to_embed):
                    resolved_vectors[spec_idx] = batch_res.vectors[pos]

            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

            with db_session() as session:
                doc = session.get(DocumentModel, document_id)
                if doc is None:
                    return {"error": "Document deleted during processing"}

                session.execute(delete(ChunkModel).where(ChunkModel.document_id == document_id))
                session.flush()

                # First insert parents so children can reference real parent UUIDs
                temp_idx_to_uuid: dict[int, str] = {}
                for idx, sp in enumerate(specs):
                    if sp.is_parent:
                        cm = ChunkModel(
                            document_id=document_id,
                            tenant_id=tenant_id,
                            collection=collection,
                            parent_id=None,
                            is_parent=True,
                            chunk_index=sp.chunk_index,
                            page_number=sp.page_number,
                            section_title=sp.section_title,
                            content=sp.content,
                            indexed_content=sp.indexed_content,
                            chunk_hash=sp.chunk_hash,
                            token_count=sp.token_count,
                            embedding_model=resolved_model,
                            embedding_version=emb_version,
                            embedding=None,
                            chunk_metadata=sp.metadata,
                        )
                        session.add(cm)
                        session.flush()
                        temp_idx_to_uuid[sp.chunk_index] = cm.id

                child_count = 0
                for idx, sp in enumerate(specs):
                    if sp.is_parent:
                        continue
                    child_count += 1
                    parent_uuid = (
                        temp_idx_to_uuid.get(sp.parent_temp_index)
                        if sp.parent_temp_index is not None
                        else None
                    )
                    cm = ChunkModel(
                        document_id=document_id,
                        tenant_id=tenant_id,
                        collection=collection,
                        parent_id=parent_uuid,
                        is_parent=False,
                        chunk_index=sp.chunk_index,
                        page_number=sp.page_number,
                        section_title=sp.section_title,
                        content=sp.content,
                        indexed_content=sp.indexed_content,
                        chunk_hash=sp.chunk_hash,
                        token_count=sp.token_count,
                        embedding_model=resolved_model,
                        embedding_version=emb_version,
                        embedding=resolved_vectors.get(idx),
                        chunk_metadata=sp.metadata,
                    )
                    session.add(cm)

                merged_meta = dict(doc.doc_metadata or {})
                merged_meta.update(parsed.metadata)
                merged_meta["incremental_reused_chunks"] = reused_count
                merged_meta["parent_chunks"] = len(temp_idx_to_uuid)
                merged_meta["searchable_chunks"] = child_count

                doc.raw_text = parsed.full_text[:250000]
                doc.page_count = parsed.page_count
                doc.ocr_applied = parsed.ocr_applied
                doc.chunk_count = child_count
                doc.embedding_provider = resolved_provider
                doc.embedding_model = resolved_model
                doc.status = "indexed"
                doc.ingestion_ms = elapsed_ms
                doc.doc_metadata = merged_meta

            cache.invalidate_tenant(tenant_id)
            record_telemetry_trace(
                tenant_id=tenant_id,
                operation="document_reindex" if incremental else "document_ingest",
                status="ok",
                query_text=filename,
                total_ms=elapsed_ms,
                embedding_ms=emb_latency,
                ingestion_ms=elapsed_ms,
                metadata={
                    "document_id": document_id,
                    "chunks": child_count,
                    "reused_chunks": reused_count,
                    "strategy": strategy,
                    "embedding_model": resolved_model,
                },
            )
            return {"status": "indexed", "document_id": document_id, "chunks": child_count, "ingestion_ms": elapsed_ms}

    except Exception as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        with db_session() as session:
            doc = session.get(DocumentModel, document_id)
            if doc is not None:
                doc.status = "failed"
                doc.error_message = str(exc)[:500]
                doc.ingestion_ms = elapsed_ms
        record_telemetry_trace(
            tenant_id=tenant_id,
            operation="document_ingest",
            status="error",
            query_text=filename,
            total_ms=elapsed_ms,
            ingestion_ms=elapsed_ms,
            error_detail=str(exc)[:300],
        )
        return {"status": "failed", "document_id": document_id, "error": str(exc)}
