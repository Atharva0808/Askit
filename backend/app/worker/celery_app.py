from __future__ import annotations

import concurrent.futures
import time
from celery import Celery

from app.config import get_settings

settings = get_settings()

celery_app = Celery(
    "askit_worker",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    broker_connection_retry_on_startup=False,
)

_local_executor = concurrent.futures.ThreadPoolExecutor(max_workers=4, thread_name_prefix="askit-bg")
_broker_alive_cache: tuple[float, bool] = (0.0, False)


def is_celery_broker_alive() -> bool:
    global _broker_alive_cache
    now = time.monotonic()
    if now - _broker_alive_cache[0] < 20.0:
        return _broker_alive_cache[1]
    try:
        import redis

        r = redis.Redis.from_url(settings.celery_broker_url, socket_connect_timeout=0.35, socket_timeout=0.4)
        r.ping()
        # Check if at least one celery worker is actively consuming, otherwise run via local threadpool
        insp = celery_app.control.inspect(timeout=0.4)
        active = insp.ping() if insp else None
        ok = bool(active)
        _broker_alive_cache = (now, ok)
        return ok
    except Exception:
        _broker_alive_cache = (now, False)
        return False


@celery_app.task(name="askit.ingest_document")
def celery_ingest_document(document_id: str) -> dict:
    from app.rag.ingestion import process_document_pipeline

    return process_document_pipeline(document_id=document_id, incremental=False)


@celery_app.task(name="askit.reindex_document")
def celery_reindex_document(document_id: str, incremental: bool = True) -> dict:
    from app.rag.ingestion import process_document_pipeline

    return process_document_pipeline(document_id=document_id, incremental=incremental)


def dispatch_ingestion_job(document_id: str, background: bool = True, incremental: bool = False) -> str:
    """Dispatches to Celery worker when running, or non-blocking threadpool worker locally."""
    if not background:
        from app.rag.ingestion import process_document_pipeline

        process_document_pipeline(document_id=document_id, incremental=incremental)
        return f"sync-{document_id[:8]}"

    if is_celery_broker_alive():
        task = (
            celery_reindex_document.delay(document_id, incremental)
            if incremental
            else celery_ingest_document.delay(document_id)
        )
        return str(task.id)

    from app.rag.ingestion import process_document_pipeline

    _local_executor.submit(process_document_pipeline, document_id, incremental)
    return f"bg-{document_id[:8]}"
