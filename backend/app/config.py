from __future__ import annotations

from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BACKEND_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
STORAGE_DIR = DATA_DIR / "uploads"
STORAGE_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), str(ROOT_DIR / ".env.local"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Askit RAG & MCP Engine"
    environment: str = "development"

    # Database (PostgreSQL + pgvector in Docker/prod; persistent SQLite + vectorized index fallback locally)
    database_url: str = f"sqlite:///{(DATA_DIR / 'askit_rag.db').as_posix()}"

    # Redis & Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"
    cache_ttl_seconds: int = 900

    # LLM & Embedding Providers
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    openai_api_key: str = ""
    openai_chat_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    google_generative_ai_api_key: str = ""
    google_chat_model: str = "gemini-2.0-flash"
    google_embedding_model: str = "gemini-embedding-001"
    embedding_dimension: int = 1536

    # Security & MCP Auth
    backend_internal_secret: str = "askit-local-bridge-secret"
    mcp_api_key: str = "askit-mcp-dev-key"
    require_mcp_auth: bool = False
    max_upload_mb: int = 25

    # Observability (OpenTelemetry + Langfuse)
    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = "https://cloud.langfuse.com"
    otel_service_name: str = "askit-rag-mcp"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
