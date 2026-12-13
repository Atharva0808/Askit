# Askit — Production RAG & Model Context Protocol Workbench

## Positioning
Askit is a dedicated **Retrieval-Augmented Generation (RAG)** and **Model Context Protocol (MCP)** engineering platform. Every feature unrelated to grounded document intelligence or deterministic MCP orchestration (generic SaaS plugin walls, voice gimmicks, cursor toys, ungrounded chat) has been removed in favor of verifiable retrieval, page-level citations, protocol-compliant MCP primitives, quantitative evaluation, security guardrails, and full-pipeline observability.

## Core Capabilities

### 1. Document Ingestion & Corpus Lifecycle
- Multi-format parsing: **PDF** (page-preserving), **DOCX** (heading & table aware), **TXT**, **Markdown**, **CSV**.
- **OCR fallback** for scanned PDFs and low-density pages (PyMuPDF rasterization + Tesseract / multimodal OCR).
- Rich metadata extraction, **SHA-256 duplicate detection**, **automatic document versioning** (`v1`, `v2`, ...), **background processing** via Celery workers, and **incremental re-indexing** (chunk-level hash reuse).

### 2. Intelligent Chunking & Multi-Provider Embeddings
- Five selectable chunking engines: **Recursive**, **Semantic** (embedding cosine breakpoint), **Structure-aware** (Markdown/DOCX/CSV hierarchy), **Parent-child** (fine child retrieval → coarse parent context), and **Metadata-aware** (contextual header injection), with configurable `chunk_size` and `chunk_overlap`.
- Multi-provider batch embedding pipeline (**OpenAI**, **Google Gemini**, and **Local Subword Projection** fallback) with embedding model versioning stored in **PostgreSQL + pgvector**.

### 3. Hybrid Retrieval, Cross-Encoder Reranking & Cited Generation
- **Dense pgvector** search + **BM25Okapi** keyword search fused via **Reciprocal Rank Fusion (RRF)**.
- Metadata filtering, conversation-aware **query rewriting**, **multi-query expansion**, **Cross-Encoder reranking**, and **context compression**.
- Streaming grounded generation with **page-level citations** (`[1, p.4]`), post-generation citation verification, and **automatic abstention** when retrieval evidence is insufficient.

### 4. Official MCP Server & Client (Tools, Resources, Prompts)
- Built on the **Official Python MCP SDK** supporting **Streamable HTTP** (`/mcp`) and **stdio** (`python -m app.mcp.stdio_server`).
- Exposes 7 RAG tools (`search_documents`, `semantic_search`, `hybrid_search`, `retrieve_document`, `get_document_metadata`, `list_collections`, `get_source_citations`), contextual **Resources**, and reusable **Prompts** with client authentication, tool-level permissions, and JSON-Schema validation.
- Integrated **MCP Client** to connect external MCP servers, discover tools/resources/prompts, validate payloads, manage connection lifecycles, and trace execution.

### 5. Quantitative RAG Evaluation, Security & Observability
- **9-Metric Benchmark Suite** (Ragas-aligned + IR metrics): `Precision@K`, `Recall@K`, `MRR`, `NDCG@K`, `Context Precision`, `Context Recall`, `Faithfulness`, `Answer Relevancy`, `Answer Correctness`.
- **Defense-in-Depth Security**: File magic-byte & size validation, malicious payload sanitization, strict tenant & document-level isolation, prompt-injection detection on queries and untrusted retrieved chunks, citation validation, and least-privilege MCP tool authorization.
- **Full-Stack Telemetry**: OpenTelemetry + Langfuse + Redis caching + structured `structlog` traces across query, embedding, retrieval, reranking, LLM, MCP, cache hit rate, and ingestion latencies.
