"use client";

import { useState } from "react";
import Link from "next/link";
import { AskitMark } from "@/components/brand";

type PreviewTab = "rag" | "mcp" | "eval";

export default function LandingPage() {
  const [activeTab, setActiveTab] = useState<PreviewTab>("rag");

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Minimal Header */}
      <header className="w-full border-b border-subtle">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <AskitMark className="w-6 h-6" />
            <span className="font-serif italic font-bold text-lg text-accent tracking-tight">
              Askit
            </span>
          </Link>
          <nav className="flex items-center gap-2">
            <Link
              href="/login"
              className="px-3.5 py-2 text-xs sm:text-sm text-ink-secondary hover:text-ink transition-colors"
            >
              Sign in
            </Link>
            <Link href="/signup" className="btn-primary text-xs sm:text-sm">
              Get started
            </Link>
          </nav>
        </div>
      </header>

      {/* Editorial Hero */}
      <main className="flex-1">
        <section className="max-w-5xl mx-auto px-5 sm:px-8 pt-14 sm:pt-20 pb-12 sm:pb-16">
          <div className="max-w-2xl space-y-5">
            <h1 className="font-serif italic font-bold text-4xl sm:text-5xl md:text-6xl leading-[1.08] tracking-tight text-ink">
              Ask anything.{" "}
              <span className="text-accent">Grounded in your data.</span>
            </h1>
            <p className="text-base sm:text-lg text-ink-secondary leading-relaxed max-w-xl">
              Pure RAG and Model Context Protocol intelligence. Upload documents, search with hybrid pgvector and BM25, connect MCP servers, and verify every answer with page citations.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href="/signup" className="btn-primary px-6 py-2.5 text-sm">
                Start free
              </Link>
              <Link href="/login" className="btn-secondary px-6 py-2.5 text-sm">
                Sign in
              </Link>
            </div>
          </div>

          {/* Interactive Architecture Preview */}
          <div className="mt-12 rounded-2xl border border-subtle bg-panel overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-subtle">
              <div className="flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    { id: "rag", label: "Hybrid RAG" },
                    { id: "mcp", label: "MCP Protocol" },
                    { id: "eval", label: "Evaluation" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      activeTab === tab.id
                        ? "bg-surface text-ink border border-strong"
                        : "text-ink-secondary hover:text-ink border border-transparent"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="tabular text-[11px] text-ink-muted hidden sm:inline">
                FastAPI · pgvector · Official MCP SDK
              </span>
            </div>

            {activeTab === "rag" && (
              <div className="divide-y divide-subtle text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-subtle bg-canvas">
                  {[
                    {
                      step: "Parse & OCR",
                      detail: "PDF, DOCX, Markdown, TXT, CSV with scanned-page OCR and SHA-256 deduplication.",
                    },
                    {
                      step: "5 Chunking Modes",
                      detail: "Recursive, semantic cosine, structure-aware, parent-child, and metadata-aware.",
                    },
                    {
                      step: "Hybrid Search",
                      detail: "Dense pgvector + BM25 fused via RRF, multi-query expansion, and cross-encoder reranking.",
                    },
                    {
                      step: "Cited Answers",
                      detail: "Streaming synthesis with verified page references and automatic abstention.",
                    },
                  ].map((item) => (
                    <div key={item.step} className="p-4 space-y-1.5 min-w-0">
                      <div className="font-semibold text-ink">{item.step}</div>
                      <p className="text-ink-secondary leading-relaxed">{item.detail}</p>
                    </div>
                  ))}
                </div>

                <div className="p-4 sm:p-5 text-sm text-ink-secondary leading-relaxed">
                  Reciprocal Rank Fusion combines dense{" "}
                  <code className="tabular text-xs text-ink bg-surface px-1.5 py-0.5 rounded">pgvector</code>{" "}
                  similarity with stemmed BM25 keyword relevance before cross-encoder reranking{" "}
                  <span className="tabular whitespace-nowrap text-xs px-2 py-0.5 rounded-full bg-accent-tint text-accent border border-[var(--accent-border)]">
                    [1, p.4]
                  </span>
                  .
                </div>
              </div>
            )}

            {activeTab === "mcp" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-subtle bg-canvas text-xs">
                <div className="p-5 space-y-2 min-w-0">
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
                <div className="p-5 space-y-2 min-w-0">
                  <div className="font-semibold text-ink">4 Resources</div>
                  <ul className="tabular text-[11px] text-ink-secondary space-y-1">
                    <li>askit://collections</li>
                    <li>askit://documents</li>
                    <li>askit://documents/&#123;id&#125;</li>
                    <li>askit://telemetry/summary</li>
                  </ul>
                </div>
                <div className="p-5 space-y-2 min-w-0">
                  <div className="font-semibold text-ink">3 Prompts &amp; Security</div>
                  <ul className="tabular text-[11px] text-ink-secondary space-y-1">
                    <li>grounded_qa</li>
                    <li>comparative_synthesis</li>
                    <li>citation_security_audit</li>
                    <li className="text-status-ok pt-1">Streamable HTTP &amp; stdio</li>
                  </ul>
                </div>
              </div>
            )}

            {activeTab === "eval" && (
              <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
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
                  <div
                    key={metric}
                    className="px-3.5 py-2.5 rounded-xl border border-subtle bg-canvas flex items-center justify-between"
                  >
                    <span className="text-ink-secondary">{metric}</span>
                    <span className="tabular text-[11px] text-ink-muted">0–1</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Clean Specification Rows */}
        <section className="border-t border-subtle">
          <div className="max-w-5xl mx-auto px-5 sm:px-8 divide-y divide-subtle">
            <div className="py-9 grid grid-cols-1 md:grid-cols-12 gap-4">
              <h2 className="md:col-span-4 text-base font-semibold text-ink">
                Document lifecycle &amp; versioning
              </h2>
              <p className="md:col-span-8 text-sm text-ink-secondary leading-relaxed">
                Ingest PDF, DOCX, Markdown, TXT, and CSV files with magic-byte validation, automatic OCR fallback, SHA-256 duplicate detection, automatic version increments, Celery background processing, and incremental re-indexing.
              </p>
            </div>
            <div className="py-9 grid grid-cols-1 md:grid-cols-12 gap-4">
              <h2 className="md:col-span-4 text-base font-semibold text-ink">
                Security &amp; full observability
              </h2>
              <p className="md:col-span-8 text-sm text-ink-secondary leading-relaxed">
                Prompt-injection scanning on queries and untrusted retrieved chunks, strict tenant isolation, citation verification, Redis caching, and OpenTelemetry + Langfuse latency and token telemetry.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-subtle py-6">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            <AskitMark className="w-4 h-4" />
            <span>Askit — Grounded RAG &amp; MCP</span>
          </div>
          <span className="tabular">Next.js · FastAPI · pgvector · Official MCP SDK</span>
        </div>
      </footer>
    </div>
  );
}
