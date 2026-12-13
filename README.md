# Askit — Production RAG & Model Context Protocol Workbench

Askit is a self-hosted **Retrieval-Augmented Generation (RAG)** and **Model Context Protocol (MCP)** platform engineered with **Next.js + TypeScript + Tailwind CSS** on the frontend and **Python + FastAPI + Pydantic + PostgreSQL (`pgvector`) + Okapi BM25 + Redis + Celery + Official Python MCP SDK + OpenTelemetry / Langfuse** on the backend.

---

## Architecture & Capabilities

### 1. Document Ingestion & Lifecycle (`/app/documents`)
- **Formats**: `PDF`, `DOCX`, `TXT`, `Markdown`, `CSV`.
- **Scanned Document OCR**: Automatic low-density page detection with PyMuPDF rasterization + Tesseract / multimodal Vision OCR fallback.
- **Metadata & Deduplication**: SHA-256 content-hash duplicate detection, automatic `v1 → v2` document versioning, Celery background jobs, and incremental re-indexing (chunk-hash vector reuse).

### 2. Intelligent Chunking & Embedding Pipeline
- **5 Chunking Modes**: `structure_aware`, `parent_child`, `semantic` (cosine valley breakpoint), `metadata_aware`, and `recursive`, with configurable `chunk_size` and `chunk_overlap`.
- **Multi-Provider Batch Embeddings**: OpenAI (`text-embedding-3-small`), Google (`gemini-embedding-001`), and deterministic `local-subword-1536` fallback with embedding model versioning.

### 3. Hybrid Retrieval & Grounded Answer Generation (`/app`)
- **Hybrid Search**: PostgreSQL `pgvector` dense cosine search + stemmed `BM25Okapi` fused via **Reciprocal Rank Fusion (RRF)**.
- **Query Intelligence**: Conversation-aware query rewriting, multi-query expansion, **Cross-Encoder reranking**, and extractive context compression.
- **Grounded Streaming**: Inline `[ID, p.Page]` citations, post-generation citation validation, and strict **abstention** when evidence is insufficient.

### 4. Official Python MCP Server & Client (`/app/mcp`)
- **Custom RAG MCP Server** (`Streamable HTTP` at `/mcp` & `/api/mcp` + `stdio` via `python -m app.mcp.stdio_server`):
  - **7 Tools**: `search_documents`, `semantic_search`, `hybrid_search`, `retrieve_document`, `get_document_metadata`, `list_collections`, `get_source_citations`
  - **4 Resources**: `askit://collections`, `askit://documents`, `askit://documents/{document_id}`, `askit://telemetry/summary`
  - **3 Prompts**: `grounded_qa`, `comparative_synthesis`, `citation_security_audit`
- **MCP Client**: Connect external Streamable HTTP MCP servers, discover tools/resources/prompts, enforce least-privilege tool allowlists, and validate JSON-Schemas.

### 5. 9-Metric RAG Evaluation (`/app/eval`) & Observability/Security (`/app/observability`)
- **Metrics**: `Precision@K`, `Recall@K`, `MRR`, `NDCG@K`, `Context Precision`, `Context Recall`, `Faithfulness`, `Answer Relevancy`, `Answer Correctness`.
- **Security**: Magic-byte & macro/zip-bomb file validation, tenant & document-level permissions (`private`, `workspace`, `mcp_exposed`), prompt-injection detection on queries and untrusted retrieved chunks, and citation verification.
- **Observability**: OpenTelemetry spans, Langfuse exporter, `structlog` JSON logging, Redis cache hit-rate tracking, and 10 latency/token KPIs.

---

## Running Locally

### Option A: Full Production Stack with Docker Compose
```bash
docker compose up --build
```
Starts `postgres` (`pgvector:pg16`), `redis`, `backend` (`:8000`), `celery-worker`, and `frontend` (`:3000`).

### Option B: Local Development (Windows / macOS / Linux)
1. **Start the Python FastAPI + MCP Backend (`:8000`)**:
   ```powershell
   cd backend
   .\.venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```
2. **Start the Next.js Workbench (`:3000`)**:
   ```powershell
   npm run dev
   ```
3. **Run Backend Test Suite**:
   ```powershell
   $env:PYTHONPATH="backend"
   .\backend\.venv\Scripts\pytest backend/tests/test_rag_mcp_engine.py
   ```
