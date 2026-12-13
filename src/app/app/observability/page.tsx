"use client";

import { useCallback, useEffect, useState } from "react";

type TelemetryData = {
  kpis: {
    avg_query_processing_ms: number;
    avg_retrieval_latency_ms: number;
    avg_embedding_latency_ms: number;
    avg_reranking_latency_ms: number;
    avg_llm_response_ms: number;
    avg_mcp_execution_ms: number;
    avg_ingestion_processing_ms: number;
    total_tokens_consumed: number;
    prompt_tokens_consumed: number;
    completion_tokens_consumed: number;
    failed_requests: number;
    total_requests: number;
    cache_hit_rate: number;
  };
  infrastructure: {
    database: string;
    pgvector_native: boolean;
    cache: { backend: string; redis_connected: boolean; hits: number; misses: number; hit_rate: number };
    celery_worker_broker: string;
    opentelemetry: string;
    langfuse: string;
    structured_logging: string;
  };
  traces: Array<{
    id: string;
    trace_id: string;
    operation: string;
    status: string;
    query_text: string;
    total_ms: number;
    embedding_ms: number;
    retrieval_ms: number;
    reranking_ms: number;
    llm_ms: number;
    mcp_ms: number;
    ingestion_ms: number;
    total_tokens: number;
    cache_hit: boolean;
    abstained: boolean;
    error_detail?: string | null;
    created_at: string;
  }>;
  security_events: Array<{
    id: string;
    category: string;
    severity: string;
    action_taken: string;
    summary: string;
    created_at: string;
  }>;
};

export default function ObservabilityPage() {
  const [data, setData] = useState<TelemetryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"traces" | "security">("traces");

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/observability/dashboard");
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  const k = data?.kpis;

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Infrastructure & Exporter Status Strip */}
      <section className="rounded-lg border border-subtle bg-panel p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <span className="text-ink-muted mr-1.5">Vector store:</span>
            <span className="tabular text-ink font-medium">{data?.infrastructure.database ?? "—"}</span>
          </div>
          <div>
            <span className="text-ink-muted mr-1.5">Cache:</span>
            <span className="tabular text-ink font-medium">{data?.infrastructure.cache.backend ?? "—"}</span>
          </div>
          <div>
            <span className="text-ink-muted mr-1.5">Workers:</span>
            <span className="tabular text-ink font-medium">{data?.infrastructure.celery_worker_broker ?? "—"}</span>
          </div>
          <div>
            <span className="text-ink-muted mr-1.5">Tracing:</span>
            <span className="tabular text-status-ok font-medium">
              OpenTelemetry + {data?.infrastructure.langfuse ?? "ledger"}
            </span>
          </div>
        </div>
        <button type="button" onClick={fetchDashboard} className="btn-secondary py-1 px-3 text-xs">
          Refresh telemetry
        </button>
      </section>

      {/* 10 Tracked Performance & Reliability KPIs */}
      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Query processing", value: `${(k?.avg_query_processing_ms ?? 0).toFixed(1)} ms` },
          { label: "Retrieval latency", value: `${(k?.avg_retrieval_latency_ms ?? 0).toFixed(1)} ms` },
          { label: "Embedding latency", value: `${(k?.avg_embedding_latency_ms ?? 0).toFixed(1)} ms` },
          { label: "Reranking latency", value: `${(k?.avg_reranking_latency_ms ?? 0).toFixed(1)} ms` },
          { label: "LLM response", value: `${(k?.avg_llm_response_ms ?? 0).toFixed(1)} ms` },
          { label: "MCP tool execution", value: `${(k?.avg_mcp_execution_ms ?? 0).toFixed(1)} ms` },
          { label: "Ingestion processing", value: `${(k?.avg_ingestion_processing_ms ?? 0).toFixed(1)} ms` },
          { label: "Token consumption", value: `${k?.total_tokens_consumed ?? 0} tok` },
          { label: "Cache hit rate", value: `${((k?.cache_hit_rate ?? 0) * 100).toFixed(1)}%` },
          { label: "Failed requests", value: `${k?.failed_requests ?? 0} / ${k?.total_requests ?? 0}` },
        ].map((metric) => (
          <div key={metric.label} className="rounded-lg border border-subtle bg-panel p-3.5 space-y-1">
            <div className="text-xs text-ink-secondary">{metric.label}</div>
            <div className="tabular text-base font-semibold text-ink">{loading ? "..." : metric.value}</div>
          </div>
        ))}
      </section>

      {/* Tabbed Trace Waterfall & Security Audit Ledger */}
      <section className="rounded-lg border border-subtle bg-panel overflow-hidden">
        <div className="px-4 py-2.5 border-b border-subtle bg-surface flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("traces")}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                activeTab === "traces"
                  ? "bg-canvas text-ink border border-strong"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              OpenTelemetry traces ({data?.traces.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("security")}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                activeTab === "security"
                  ? "bg-canvas text-ink border border-strong"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              Security guardrail events ({data?.security_events.length ?? 0})
            </button>
          </div>
          <span className="tabular text-[11px] text-ink-muted">structlog JSON</span>
        </div>

        {activeTab === "traces" ? (
          !data?.traces.length ? (
            <div className="p-8 text-center text-xs text-ink-muted">
              No execution spans recorded yet. Ingest a document, run a query, or execute an MCP tool.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-subtle bg-surface text-ink-secondary">
                    <th className="py-2.5 px-3 font-medium">Trace ID</th>
                    <th className="py-2.5 px-3 font-medium">Operation</th>
                    <th className="py-2.5 px-3 font-medium">Input / Target</th>
                    <th className="py-2.5 px-3 font-medium">Embed</th>
                    <th className="py-2.5 px-3 font-medium">Retrieve</th>
                    <th className="py-2.5 px-3 font-medium">Rerank</th>
                    <th className="py-2.5 px-3 font-medium">LLM / MCP</th>
                    <th className="py-2.5 px-3 font-medium">Total</th>
                    <th className="py-2.5 px-3 font-medium">Tokens</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle tabular">
                  {data.traces.map((t) => (
                    <tr key={t.id} className="hover:bg-hover">
                      <td className="py-2 px-3 text-[11px] text-ink-muted">#{t.trace_id.slice(0, 8)}</td>
                      <td className="py-2 px-3 font-sans text-ink">{t.operation}</td>
                      <td className="py-2 px-3 font-sans text-ink-secondary max-w-[240px] truncate">
                        {t.query_text || "—"}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-ink-secondary">{t.embedding_ms.toFixed(1)}ms</td>
                      <td className="py-2 px-3 text-[11px] text-ink-secondary">{t.retrieval_ms.toFixed(1)}ms</td>
                      <td className="py-2 px-3 text-[11px] text-ink-secondary">{t.reranking_ms.toFixed(1)}ms</td>
                      <td className="py-2 px-3 text-[11px] text-ink-secondary">
                        {(t.llm_ms || t.mcp_ms).toFixed(1)}ms
                      </td>
                      <td className="py-2 px-3 text-[11px] font-semibold text-ink">{t.total_ms.toFixed(1)}ms</td>
                      <td className="py-2 px-3 text-[11px] text-ink-secondary">{t.total_tokens}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded font-sans ${
                            t.status === "ok"
                              ? "bg-[var(--status-ok-tint)] text-status-ok"
                              : "bg-[var(--status-err-tint)] text-status-err"
                          }`}
                        >
                          {t.cache_hit ? "cache hit" : t.abstained ? "abstained" : t.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : !data?.security_events.length ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            Zero security violations detected across document uploads, retrieved excerpts, and MCP calls.
          </div>
        ) : (
          <div className="divide-y divide-subtle">
            {data.security_events.map((ev) => (
              <div key={ev.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[var(--status-err-tint)] text-status-err font-medium">
                      {ev.category}
                    </span>
                    <span className="tabular text-ink-muted">{ev.action_taken}</span>
                  </div>
                  <p className="text-ink">{ev.summary}</p>
                </div>
                <span className="tabular text-[11px] text-ink-muted shrink-0">
                  {ev.created_at ? new Date(ev.created_at).toLocaleTimeString() : ""}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
