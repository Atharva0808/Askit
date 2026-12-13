-- Askit Production RAG + MCP Platform Schema (PostgreSQL + pgvector)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS vector;

-- Collections for organizing corpus tenants and domain knowledge
CREATE TABLE IF NOT EXISTS public.rag_collections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, name)
);

-- Versioned Documents with SHA-256 deduplication, permissions & ingestion state
CREATE TABLE IF NOT EXISTS public.rag_documents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  collection TEXT NOT NULL DEFAULT 'default',
  file_type TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  content_hash TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  parent_version_id UUID REFERENCES public.rag_documents(id) ON DELETE SET NULL,
  access_level TEXT NOT NULL DEFAULT 'private' CHECK (access_level IN ('private', 'workspace', 'mcp_exposed')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'indexed', 'failed')),
  error_message TEXT,
  raw_text TEXT DEFAULT '',
  page_count INTEGER NOT NULL DEFAULT 1,
  chunk_strategy TEXT NOT NULL DEFAULT 'recursive',
  chunk_size INTEGER NOT NULL DEFAULT 800,
  chunk_overlap INTEGER NOT NULL DEFAULT 120,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  embedding_provider TEXT NOT NULL DEFAULT 'auto',
  embedding_model TEXT NOT NULL DEFAULT 'text-embedding-3-small',
  embedding_version TEXT NOT NULL DEFAULT 'v1',
  ocr_applied BOOLEAN NOT NULL DEFAULT FALSE,
  ingestion_ms FLOAT NOT NULL DEFAULT 0,
  doc_metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rag_docs_tenant ON public.rag_documents(tenant_id, collection);
CREATE INDEX IF NOT EXISTS idx_rag_docs_hash ON public.rag_documents(tenant_id, content_hash);

-- Hierarchical & Metadata-Aware Chunks with pgvector(1536)
CREATE TABLE IF NOT EXISTS public.rag_chunks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id UUID NOT NULL REFERENCES public.rag_documents(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  collection TEXT NOT NULL DEFAULT 'default',
  parent_id UUID REFERENCES public.rag_chunks(id) ON DELETE CASCADE,
  is_parent BOOLEAN NOT NULL DEFAULT FALSE,
  chunk_index INTEGER NOT NULL DEFAULT 0,
  page_number INTEGER NOT NULL DEFAULT 1,
  section_title TEXT DEFAULT '',
  content TEXT NOT NULL,
  indexed_content TEXT NOT NULL,
  chunk_hash TEXT NOT NULL,
  token_count INTEGER NOT NULL DEFAULT 0,
  embedding_model TEXT NOT NULL DEFAULT 'text-embedding-3-small',
  embedding_version TEXT NOT NULL DEFAULT 'v1',
  embedding vector(1536),
  chunk_metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rag_chunks_doc ON public.rag_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_rag_chunks_tenant ON public.rag_chunks(tenant_id, collection, is_parent);
CREATE INDEX IF NOT EXISTS idx_rag_chunks_hnsw ON public.rag_chunks USING hnsw (embedding vector_cosine_ops);

-- External MCP Server Registry & Least-Privilege Tool Permissions
CREATE TABLE IF NOT EXISTS public.mcp_connections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  transport TEXT NOT NULL DEFAULT 'streamable_http',
  auth_token TEXT DEFAULT '',
  allowed_tools JSONB NOT NULL DEFAULT '[]',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'unknown',
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Quantitative RAG Evaluation & Benchmark Runs (9 Metrics)
CREATE TABLE IF NOT EXISTS public.rag_evaluations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id TEXT NOT NULL,
  suite_name TEXT NOT NULL,
  collection TEXT NOT NULL DEFAULT 'all',
  retrieval_mode TEXT NOT NULL DEFAULT 'hybrid',
  top_k INTEGER NOT NULL DEFAULT 5,
  sample_count INTEGER NOT NULL DEFAULT 0,
  precision_at_k FLOAT NOT NULL DEFAULT 0,
  recall_at_k FLOAT NOT NULL DEFAULT 0,
  mrr FLOAT NOT NULL DEFAULT 0,
  ndcg_at_k FLOAT NOT NULL DEFAULT 0,
  context_precision FLOAT NOT NULL DEFAULT 0,
  context_recall FLOAT NOT NULL DEFAULT 0,
  faithfulness FLOAT NOT NULL DEFAULT 0,
  answer_relevancy FLOAT NOT NULL DEFAULT 0,
  answer_correctness FLOAT NOT NULL DEFAULT 0,
  case_results JSONB NOT NULL DEFAULT '[]',
  duration_ms FLOAT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- OpenTelemetry / Langfuse Local Span & Metrics Ledger
CREATE TABLE IF NOT EXISTS public.telemetry_traces (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trace_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok',
  query_text TEXT DEFAULT '',
  total_ms FLOAT NOT NULL DEFAULT 0,
  embedding_ms FLOAT NOT NULL DEFAULT 0,
  retrieval_ms FLOAT NOT NULL DEFAULT 0,
  reranking_ms FLOAT NOT NULL DEFAULT 0,
  llm_ms FLOAT NOT NULL DEFAULT 0,
  mcp_ms FLOAT NOT NULL DEFAULT 0,
  ingestion_ms FLOAT NOT NULL DEFAULT 0,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  cache_hit BOOLEAN NOT NULL DEFAULT FALSE,
  abstained BOOLEAN NOT NULL DEFAULT FALSE,
  error_detail TEXT,
  trace_metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telemetry_tenant ON public.telemetry_traces(tenant_id, created_at DESC);

-- Security Audit Log (Prompt Injection, File Validation, MCP Auth, Citation Audit)
CREATE TABLE IF NOT EXISTS public.security_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  action_taken TEXT NOT NULL,
  summary TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
