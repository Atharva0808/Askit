from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator


ChunkStrategy = Literal[
    "recursive",
    "semantic",
    "structure_aware",
    "parent_child",
    "metadata_aware",
]

RetrievalMode = Literal["hybrid", "dense", "bm25"]
AccessLevel = Literal["private", "workspace", "mcp_exposed"]
EmbeddingProviderName = Literal["auto", "openai", "google", "local"]


class IngestOptions(BaseModel):
    collection: str = Field(default="default", min_length=1, max_length=80)
    chunk_strategy: ChunkStrategy = "structure_aware"
    chunk_size: int = Field(default=800, ge=128, le=3000)
    chunk_overlap: int = Field(default=120, ge=0, le=800)
    embedding_provider: EmbeddingProviderName = "auto"
    embedding_version: str = Field(default="v1", max_length=32)
    access_level: AccessLevel = "mcp_exposed"
    enable_ocr: bool = True
    background: bool = True

    @field_validator("chunk_overlap")
    @classmethod
    def validate_overlap(cls, v: int, info) -> int:
        size = info.data.get("chunk_size", 800)
        if v >= size:
            return max(0, size // 4)
        return v


class ReindexRequest(BaseModel):
    chunk_strategy: ChunkStrategy | None = None
    chunk_size: int | None = Field(default=None, ge=128, le=3000)
    chunk_overlap: int | None = Field(default=None, ge=0, le=800)
    embedding_provider: EmbeddingProviderName | None = None
    embedding_version: str | None = None
    incremental: bool = True
    background: bool = False


class DocumentOut(BaseModel):
    id: str
    name: str
    collection: str
    file_type: str
    file_size: int
    content_hash: str
    version: int
    parent_version_id: str | None = None
    is_latest: bool = True
    access_level: str
    status: str
    job_id: str = ""
    error_message: str | None = None
    page_count: int
    chunk_strategy: str
    chunk_size: int
    chunk_overlap: int
    chunk_count: int
    embedding_provider: str
    embedding_model: str
    embedding_version: str
    ocr_applied: bool
    ingestion_ms: float
    doc_metadata: dict[str, Any] = {}
    created_at: datetime
    updated_at: datetime


class ChunkOut(BaseModel):
    id: str
    document_id: str
    parent_id: str | None = None
    is_parent: bool = False
    chunk_index: int
    page_number: int
    section_title: str
    content: str
    token_count: int
    chunk_hash: str
    embedding_model: str
    embedding_version: str
    chunk_metadata: dict[str, Any] = {}


class ChatTurn(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str


class MetadataFilter(BaseModel):
    collection: str | None = None
    document_ids: list[str] | None = None
    file_types: list[str] | None = None
    access_levels: list[str] | None = None


class RAGQueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=8000)
    history: list[ChatTurn] = Field(default_factory=list)
    retrieval_mode: RetrievalMode = "hybrid"
    top_k: int = Field(default=6, ge=1, le=20)
    enable_query_rewrite: bool = True
    enable_multi_query: bool = True
    enable_reranking: bool = True
    enable_compression: bool = True
    enable_mcp_tools: bool = True
    strict_abstention: bool = True
    filters: MetadataFilter = Field(default_factory=MetadataFilter)
    stream: bool = True


class CitationOut(BaseModel):
    citation_id: int
    chunk_id: str
    document_id: str
    document_name: str
    collection: str
    page_number: int
    section_title: str = ""
    excerpt: str
    dense_score: float = 0.0
    bm25_score: float = 0.0
    rrf_score: float = 0.0
    rerank_score: float = 0.0
    verified: bool = True


class PipelineTimings(BaseModel):
    query_rewrite_ms: float = 0.0
    embedding_ms: float = 0.0
    retrieval_ms: float = 0.0
    reranking_ms: float = 0.0
    compression_ms: float = 0.0
    mcp_ms: float = 0.0
    llm_ms: float = 0.0
    total_ms: float = 0.0


class RAGQueryResponse(BaseModel):
    trace_id: str
    answer: str
    abstained: bool = False
    abstention_reason: str | None = None
    rewritten_query: str
    expanded_queries: list[str] = []
    citations: list[CitationOut] = []
    mcp_calls: list[dict[str, Any]] = []
    security_flags: list[str] = []
    cache_hit: bool = False
    timings: PipelineTimings
    token_usage: dict[str, int] = {}


class MCPConnectionCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    url: str = Field(..., min_length=4, max_length=1024)
    auth_token: str = ""
    allowed_tools: list[str] = Field(default_factory=list)


class MCPToolExecuteRequest(BaseModel):
    connection_id: str = "builtin"
    tool_name: str
    arguments: dict[str, Any] = Field(default_factory=dict)


class MCPResourceReadRequest(BaseModel):
    connection_id: str = "builtin"
    uri: str


class MCPPromptGetRequest(BaseModel):
    connection_id: str = "builtin"
    prompt_name: str
    arguments: dict[str, str] = Field(default_factory=dict)


class EvalCaseInput(BaseModel):
    question: str
    ground_truth: str
    relevant_document_ids: list[str] = Field(default_factory=list)
    relevant_chunk_ids: list[str] = Field(default_factory=list)


class RunEvaluationRequest(BaseModel):
    suite_name: str = "Corpus Benchmark Run"
    collection: str = "all"
    retrieval_mode: RetrievalMode = "hybrid"
    top_k: int = Field(default=5, ge=1, le=15)
    enable_reranking: bool = True
    auto_generate_cases: bool = True
    sample_size: int = Field(default=4, ge=1, le=12)
    cases: list[EvalCaseInput] = Field(default_factory=list)
