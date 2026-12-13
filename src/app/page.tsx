"use client";

import { useState } from "react";
import Link from "next/link";
import { AskitMark } from "@/components/brand";

type PreviewTab = "rag" | "mcp" | "eval";

export default function LandingPage() {
  const [activeTab, setActiveTab] = useState<PreviewTab>("rag");

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Top Navigation */}
      <header className="w-full border-b border-subtle">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5 text-ink font-semibold tracking-tight">
            <AskitMark className="w-6 h-6" />
            <span className="text-base">Askit</span>
          </Link>
          <nav className="flex items-center gap-3">
            <Link
              href="/login"
              className="px-3.5 py-2 text-sm text-ink-secondary hover:text-ink transition-colors"
            >
              Sign in
            </Link>
            <Link href="/signup" className="btn-primary">
              Open workbench
            </Link>
          </nav>
        </div>
      </header>

      {/* Above-the-fold Hero: Headline + Interactive RAG/MCP Architecture Inspector */}
      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-5 sm:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-5 space-y-6">
              <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold tracking-[-0.03em] leading-[1.12] text-ink">
                Grounded answers over private corpora.
              </h1>
              <p className="text-base text-ink-secondary leading-relaxed max-w-md">
                Hybrid pgvector and Okapi BM25 retrieval, page-cited synthesis, and Official Model Context Protocol primitives in one self-hosted stack.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link href="/signup" className="btn-primary px-5 py-2.5 text-sm">
                  Create workspace
                </Link>
                <Link href="/login" className="btn-secondary px-5 py-2.5 text-sm">
                  Sign in to corpus
                </Link>
              </div>
            </div>

            {/* Signature Interactive Pipeline & Protocol Ledger */}
            <div className="lg:col-span-7">
              <div className="rounded-lg border border-subtle bg-panel overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-subtle bg-surface">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {(
                      [
                        { id: "rag", label: "Hybrid RAG" },
                        { id: "mcp", label: "MCP primitives" },
                        { id: "eval", label: "9-metric eval" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-2.5 sm:px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap transition-colors ${activeTab === tab.id
                          ? "bg-canvas text-ink border border-strong"
                          : "text-ink-secondary hover:text-ink border border-transparent"
                          }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <span className="tabular text-[11px] text-ink-muted hidden sm:inline">
                    FastAPI · pgvector · FastMCP
                  </span>
                </div>

                {activeTab === "rag" && (
                  <div className="divide-y divide-subtle text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-subtle bg-canvas">
                      {[
                        {
                          stage: "1. Parse & OCR",
                          spec: "PDF, DOCX, CSV, MD, TXT",
                          detail: "SHA-256 dedup & v1/v2 lineage",
                        },
                        {
                          stage: "2. Structure chunk",
                          spec: "5 chunking modes",
                          detail: "Parent-child & semantic valleys",
                        },
                        {
                          stage: "3. Hybrid RRF",
                          spec: "pgvector + BM25Okapi",
                          detail: "Multi-query + Cross-Encoder",
                        },
                        {
                          stage: "4. Cited stream",
                          spec: "[ID, p.Page] verified",
                          detail: "Abstains on weak evidence",
                        },
                      ].map((item) => (
                        <div key={item.stage} className="p-3.5 space-y-1">
                          <div className="font-semibold text-ink">{item.stage}</div>
                          <div className="tabular text-[11px] text-accent">{item.spec}</div>
                          <div className="text-ink-muted leading-snug">{item.detail}</div>
                        </div>
                      ))}
                    </div>

                    <div className="bg-panel p-4 sm:p-5 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] text-ink-muted">
                        <span>Grounded synthesis output</span>
                        <span className="tabular text-status-ok">Citations verified against spans</span>
                      </div>
                      <p className="text-sm text-ink leading-relaxed">
                        Reciprocal Rank Fusion merges dense cosine ranks from <code className="tabular text-xs bg-surface px-1.5 py-0.5 rounded border border-subtle">pgvector</code> with stemmed Okapi BM25 lexical scores before Cross-Encoder reranking and extractive sentence compression{" "}
                        <span className="tabular text-xs px-1.5 py-0.5 rounded bg-accent-tint text-accent border border-[var(--accent-border)]">
                          [1, p.4]
                        </span>
                        .
                      </p>
                    </div>
                  </div>
                )}

                {activeTab === "mcp" && (
                  <div className="p-5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-subtle">
                      <span className="text-ink font-medium">Official Python MCP SDK — Streamable HTTP &amp; stdio</span>
                      <span className="tabular text-[11px] text-accent">POST /api/mcp · python -m app.mcp.stdio_server</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3 rounded border border-subtle bg-canvas space-y-1.5">
                        <div className="font-semibold text-ink">7 RAG Tools</div>
                        <ul className="tabular text-[11px] text-ink-secondary space-y-1">
                          <li>search_documents</li>
                          <li>semantic_search</li>
                          <li>hybrid_search</li>
                          <li>retrieve_document</li>
                          <li>get_document_metadata</li>
                          <li>list_collections</li>
                          <li>get_source_citations</li>
                        </ul>
                      </div>
                      <div className="p-3 rounded border border-subtle bg-canvas space-y-1.5">
                        <div className="font-semibold text-ink">4 Resources</div>
                        <ul className="tabular text-[11px] text-ink-secondary space-y-1">
                          <li>askit://collections</li>
                          <li>askit://documents</li>
                          <li>askit://documents/&#123;id&#125;</li>
                          <li>askit://telemetry/summary</li>
                        </ul>
                      </div>
                      <div className="p-3 rounded border border-subtle bg-canvas space-y-1.5">
                        <div className="font-semibold text-ink">3 Prompts &amp; Security</div>
                        <ul className="tabular text-[11px] text-ink-secondary space-y-1">
                          <li>grounded_qa</li>
                          <li>comparative_synthesis</li>
                          <li>citation_security_audit</li>
                          <li className="text-status-ok pt-1">JSON-Schema + least-privilege</li>
                        </ul>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === "eval" && (
                  <div className="p-5 space-y-3 text-xs">
                    <div className="flex items-center justify-between pb-2 border-b border-subtle">
                      <span className="text-ink font-medium">Quantitative IR &amp; Ragas Evaluation Suite</span>
                      <span className="text-ink-muted">Computed directly against your indexed collections</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        "Precision@K",
                        "Recall@K",
                        "MRR",
                        "NDCG@K",
                        "Context Precision",
                        "Context Recall",
                        "Faithfulness",
                        "Answer Relevancy",
                        "Answer Correctness",
                      ].map((metric) => (
                        <div key={metric} className="px-3 py-2.5 rounded border border-subtle bg-canvas flex items-center justify-between">
                          <span className="text-ink-secondary">{metric}</span>
                          <span className="tabular text-[11px] text-ink-muted">[0..1]</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Architectural Specification Ledger (Left-aligned structural rows, zero repetitive card grids) */}
        <section className="border-t border-subtle">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 divide-y divide-subtle">
            <div className="py-10 grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-4">
                <h2 className="text-lg font-semibold text-ink tracking-tight">
                  Corpus ingestion &amp; 5-mode chunking
                </h2>
              </div>
              <div className="md:col-span-8 text-sm text-ink-secondary leading-relaxed space-y-2">
                <p>
                  Ingest PDF, DOCX, Markdown, TXT, and CSV files with magic-byte validation, macro/bomb rejection, and automatic scanned-page OCR fallback. Documents are deduplicated by SHA-256 content hash, versioned automatically on update, and re-indexed incrementally by reusing unchanged chunk embeddings.
                </p>
                <p className="tabular text-xs text-ink-muted">
                  Strategies: Recursive · Semantic cosine valley · Structure-aware · Parent-child · Metadata-aware
                </p>
              </div>
            </div>

            <div className="py-10 grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-4">
                <h2 className="text-lg font-semibold text-ink tracking-tight">
                  Bidirectional Model Context Protocol
                </h2>
              </div>
              <div className="md:col-span-8 text-sm text-ink-secondary leading-relaxed space-y-2">
                <p>
                  Built on the Official Python MCP SDK. Expose your tenant-isolated knowledge base to external agents over Streamable HTTP or local stdio across Tools, Resources, and Prompts, or connect external MCP servers into Askit with per-tool authorization policies and input schema enforcement.
                </p>
                <p className="tabular text-xs text-ink-muted">
                  Transports: Streamable HTTP (/api/mcp) · Local stdio · JSON-Schema validated
                </p>
              </div>
            </div>

            <div className="py-10 grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-4">
                <h2 className="text-lg font-semibold text-ink tracking-tight">
                  Defense-in-depth &amp; full-span telemetry
                </h2>
              </div>
              <div className="md:col-span-8 text-sm text-ink-secondary leading-relaxed space-y-2">
                <p>
                  Every retrieved passage is sandboxed as untrusted data, scanned for prompt-injection directives, and checked against post-generation citation verification. OpenTelemetry spans, Langfuse export, Redis caching, and Celery background workers record exact embedding, retrieval, reranking, MCP, and LLM latencies.
                </p>
                <p className="tabular text-xs text-ink-muted">
                  Stack: Next.js · FastAPI · Pydantic · PostgreSQL + pgvector · BM25 · Redis · Celery · OpenTelemetry
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-subtle py-6">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            <AskitMark className="w-4 h-4" />
            <span>Askit — Retrieval-Augmented Generation &amp; MCP Workbench</span>
          </div>
          <span className="tabular">PostgreSQL pgvector · Official Python MCP SDK</span>
        </div>
      </footer>
    </div>
  );
}
