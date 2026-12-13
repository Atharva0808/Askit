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
    failed_requests: number;
    total_requests: number;
    cache_hit_rate: number;
  };
  infrastructure: {
    database: string;
    cache: { backend: string };
    celery_worker_broker: string;
    langfuse: string;
  };
  traces: Array<{
    id: string;
    trace_id: string;
    operation: string;
    status: string;
    query_text: string;
    total_ms: number;
    total_tokens: number;
    cache_hit: boolean;
    abstained: boolean;
  }>;
  security_events: Array<{
    id: string;
    category: string;
    action_taken: string;
    summary: string;
    created_at: string;
  }>;
};

export default function ObservabilityPage() {
  const [data, setData] = useState<TelemetryData | null>(null);
  const [offline, setOffline] = useState(false);
  const [tab, setTab] = useState<"traces" | "security">("traces");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/observability/dashboard");
      if (res.ok) {
        setData(await res.json());
        setOffline(false);
      } else {
        setOffline(true);
      }
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const k = data?.kpis;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-24 pb-16 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Insights &amp; Security</h1>
          <p className="text-sm text-ink-secondary mt-1">
            OpenTelemetry latencies, token consumption, cache efficiency, and security guardrails.
          </p>
        </div>
        <button type="button" onClick={load} className="btn-secondary text-xs py-1.5 px-3 rounded-xl">
          Refresh
        </button>
      </div>

      {offline && (
        <div className="p-3.5 rounded-xl border border-[var(--status-warn)] bg-[var(--status-warn-tint)] text-status-warn text-xs">
          Python FastAPI backend is not reachable on <code className="tabular">BACKEND_URL</code>. Start uvicorn or configure <code className="tabular">BACKEND_URL</code> in your environment.
        </div>
      )}

      {/* 10 Tracked KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Query avg", value: `${(k?.avg_query_processing_ms ?? 0).toFixed(0)} ms` },
          { label: "Retrieval", value: `${(k?.avg_retrieval_latency_ms ?? 0).toFixed(0)} ms` },
          { label: "Embedding", value: `${(k?.avg_embedding_latency_ms ?? 0).toFixed(0)} ms` },
          { label: "Reranking", value: `${(k?.avg_reranking_latency_ms ?? 0).toFixed(0)} ms` },
          { label: "LLM", value: `${(k?.avg_llm_response_ms ?? 0).toFixed(0)} ms` },
          { label: "MCP tools", value: `${(k?.avg_mcp_execution_ms ?? 0).toFixed(0)} ms` },
          { label: "Ingestion", value: `${(k?.avg_ingestion_processing_ms ?? 0).toFixed(0)} ms` },
          { label: "Tokens", value: `${k?.total_tokens_consumed ?? 0}` },
          { label: "Cache hit", value: `${((k?.cache_hit_rate ?? 0) * 100).toFixed(0)}%` },
          { label: "Failures", value: `${k?.failed_requests ?? 0}/${k?.total_requests ?? 0}` },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-subtle bg-panel p-3.5 space-y-1">
            <div className="text-[11px] text-ink-muted">{item.label}</div>
            <div className="tabular text-base font-semibold text-ink">{item.value}</div>
          </div>
        ))}
      </div>

      {/* Infrastructure Summary Pills */}
      {data?.infrastructure && (
        <div className="flex flex-wrap gap-2 text-[11px] tabular text-ink-secondary">
          <span className="px-2.5 py-1 rounded-full border border-subtle bg-panel">
            DB: {data.infrastructure.database}
          </span>
          <span className="px-2.5 py-1 rounded-full border border-subtle bg-panel">
            Cache: {data.infrastructure.cache.backend}
          </span>
          <span className="px-2.5 py-1 rounded-full border border-subtle bg-panel">
            Workers: {data.infrastructure.celery_worker_broker}
          </span>
          <span className="px-2.5 py-1 rounded-full border border-subtle bg-panel">
            Tracing: OpenTelemetry + {data.infrastructure.langfuse}
          </span>
        </div>
      )}

      {/* Traces & Security Events */}
      <section className="rounded-2xl border border-subtle bg-panel overflow-hidden">
        <div className="px-4 py-2.5 border-b border-subtle flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setTab("traces")}
            className={`px-3 py-1.5 rounded-lg font-medium ${
              tab === "traces" ? "bg-surface text-ink border border-strong" : "text-ink-secondary"
            }`}
          >
            Traces ({data?.traces.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab("security")}
            className={`px-3 py-1.5 rounded-lg font-medium ${
              tab === "security" ? "bg-surface text-ink border border-strong" : "text-ink-secondary"
            }`}
          >
            Security events ({data?.security_events.length ?? 0})
          </button>
        </div>

        {tab === "traces" ? (
          !data?.traces.length ? (
            <div className="p-8 text-center text-xs text-ink-muted">No traces recorded yet.</div>
          ) : (
            <div className="divide-y divide-subtle text-xs">
              {data.traces.map((t) => (
                <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-ink">{t.operation}</span>
                      <span className="tabular text-[11px] text-ink-muted">#{t.trace_id.slice(0, 8)}</span>
                    </div>
                    <div className="text-ink-secondary truncate mt-0.5">{t.query_text || "—"}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular text-[11px]">
                    <span className="text-ink-secondary">{t.total_ms.toFixed(0)} ms</span>
                    <span
                      className={`font-sans px-2 py-0.5 rounded-full ${
                        t.status === "ok"
                          ? "bg-[var(--status-ok-tint)] text-status-ok"
                          : "bg-[var(--status-err-tint)] text-status-err"
                      }`}
                    >
                      {t.cache_hit ? "cache" : t.abstained ? "abstained" : t.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : !data?.security_events.length ? (
          <div className="p-8 text-center text-xs text-ink-muted">No security violations detected.</div>
        ) : (
          <div className="divide-y divide-subtle text-xs">
            {data.security_events.map((ev) => (
              <div key={ev.id} className="p-4 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[var(--status-err-tint)] text-status-err font-medium">
                    {ev.category}
                  </span>
                  <span className="tabular text-ink-muted">{ev.action_taken}</span>
                </div>
                <p className="text-ink-secondary">{ev.summary}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
