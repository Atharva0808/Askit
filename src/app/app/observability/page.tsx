"use client";

import { useCallback, useEffect, useState } from "react";

type TelemetryData = {
  kpis: {
    avg_query_processing_ms: number;
    avg_retrieval_latency_ms: number;
    avg_reranking_latency_ms: number;
    avg_llm_response_ms: number;
    total_tokens_consumed: number;
    failed_requests: number;
    total_requests: number;
    cache_hit_rate: number;
  };
  infrastructure: {
    pgvector_native: boolean;
    cache: { redis_connected: boolean };
    langfuse: string;
  };
  traces: Array<{
    id: string;
    operation: string;
    status: string;
    query_text: string;
    total_ms: number;
    retrieval_ms: number;
    llm_ms: number;
    total_tokens: number;
    cache_hit: boolean;
  }>;
  security_events: Array<{
    id: string;
    category: string;
    summary: string;
  }>;
};

function smoothLine(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const mx = (a.x + b.x) / 2;
    d += ` C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`;
  }
  return d;
}

export default function ObservabilityPage() {
  const [data, setData] = useState<TelemetryData | null>(null);
  const [tab, setTab] = useState<"requests" | "security">("requests");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/observability/dashboard");
      if (res.ok) setData(await res.json());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const k = data?.kpis;
  const traces = data?.traces ?? [];
  const chartTraces = [...traces].slice(0, 12).reverse();

  const W = 640;
  const H = 220;
  const padL = 46;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxMs = Math.max(500, ...chartTraces.map((t) => t.total_ms || 0));

  const totalSeries = chartTraces.map((t, i) => ({
    x: padL + (i / Math.max(1, chartTraces.length - 1)) * plotW,
    y: padT + (1 - Math.min(1, t.total_ms / maxMs)) * plotH,
  }));
  const retrievalSeries = chartTraces.map((t, i) => ({
    x: padL + (i / Math.max(1, chartTraces.length - 1)) * plotW,
    y: padT + (1 - Math.min(1, (t.retrieval_ms || 0) / maxMs)) * plotH,
  }));

  return (
    <div className="max-w-[1200px] mx-auto px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[30px] font-normal tracking-[-0.02em] text-ink leading-none">
            Activity
          </h1>
          <span className="tabular text-[24px] font-normal text-ink-muted leading-none">
            {k?.total_requests ?? 0}
          </span>
        </div>

        <button type="button" onClick={load} className="btn-secondary">
          Refresh
        </button>
      </div>

      {/* 4 Compact Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card p-5 space-y-2.5">
          <div className="text-[13px] text-ink-secondary">Response time</div>
          <div className="tabular text-[30px] font-medium text-ink leading-none">
            {k ? `${Math.round(k.avg_query_processing_ms)} ms` : "—"}
          </div>
          <div className="tabular text-[12px] text-ink-muted">
            Retrieval {Math.round(k?.avg_retrieval_latency_ms ?? 0)} ms avg
          </div>
        </div>

        <div className="surface-card p-5 space-y-2.5">
          <div className="text-[13px] text-ink-secondary">Cache hit rate</div>
          <div className="tabular text-[30px] font-medium text-ink leading-none">
            {k ? `${Math.round(k.cache_hit_rate * 100)}%` : "—"}
          </div>
          <div className="tabular text-[12px] text-status-ok">
            {data?.infrastructure.cache.redis_connected ? "Redis cache active" : "Memory cache active"}
          </div>
        </div>

        <div className="surface-card p-5 space-y-2.5">
          <div className="text-[13px] text-ink-secondary">Tokens used</div>
          <div className="tabular text-[30px] font-medium text-ink leading-none">
            {(k?.total_tokens_consumed ?? 0).toLocaleString()}
          </div>
          <div className="tabular text-[12px] text-ink-muted">
            Across {k?.total_requests ?? 0} operations
          </div>
        </div>

        <div className="surface-card p-5 space-y-2.5">
          <div className="text-[13px] text-ink-secondary">Threats blocked</div>
          <div className="tabular text-[30px] font-medium text-ink leading-none">
            {String(data?.security_events.length ?? 0).padStart(2, "0")}
          </div>
          <div className="tabular text-[12px] text-ink-muted">
            Prompt &amp; file guardrails
          </div>
        </div>
      </div>

      {/* Row 2: 2/3 Latency Chart + 1/3 Protection & Services */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 surface-card p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="text-[14px] font-medium text-ink">Latency across recent requests</div>
              <div className="text-[12.5px] text-ink-muted mt-0.5">
                Total response time vs retrieval time
              </div>
            </div>
            <div className="flex items-center gap-4 text-[12px] text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-accent" />
                Total
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-status-ok" />
                Retrieval
              </span>
            </div>
          </div>

          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[220px]" role="img" aria-label="Request latency chart">
            {[0, 0.5, 1].map((tick) => {
              const y = padT + (1 - tick) * plotH;
              return (
                <g key={tick}>
                  <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(237,237,237,0.06)" />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill="#85858b"
                    fontSize="11"
                    fontFamily="var(--font-mono)"
                  >
                    {Math.round(tick * maxMs)}ms
                  </text>
                </g>
              );
            })}

            {retrievalSeries.length > 1 && (
              <path d={smoothLine(retrievalSeries)} fill="none" stroke="#4cc38a" strokeWidth="1.8" />
            )}
            {totalSeries.length > 1 && (
              <path d={smoothLine(totalSeries)} fill="none" stroke="#ec4899" strokeWidth="2.2" />
            )}
          </svg>
        </section>

        <section className="lg:col-span-4 surface-card p-5 space-y-4">
          <div className="text-[14px] font-medium text-ink">Protection &amp; services</div>
          <div className="divide-y divide-subtle text-[13px]">
            {[
              { name: "Prompt injection guard", state: "Active", ok: true },
              { name: "Source citation verifier", state: "Active", ok: true },
              { name: "File signature check", state: "Active", ok: true },
              {
                name: "Vector index",
                state: data?.infrastructure.pgvector_native ? "PostgreSQL pgvector" : "Local vector store",
                ok: true,
              },
              {
                name: "OpenTelemetry tracing",
                state: data?.infrastructure.langfuse === "connected" ? "Langfuse" : "Active",
                ok: true,
              },
            ].map((row) => (
              <div key={row.name} className="py-2.5 flex items-center justify-between">
                <span className="text-ink-secondary">{row.name}</span>
                <span className="inline-flex items-center gap-1.5 text-[12px] text-ink">
                  <span className={`w-1.5 h-1.5 rounded-full ${row.ok ? "bg-status-ok" : "bg-status-warn"}`} />
                  {row.state}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Row 3: Clean Recent Requests / Security Log */}
      <section className="surface-card overflow-hidden">
        <div className="px-5 py-3 border-b border-subtle flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("requests")}
            className={`h-8 px-3 rounded-[7px] text-[13px] transition-colors ${
              tab === "requests" ? "bg-raised text-ink font-medium" : "text-ink-muted hover:text-ink"
            }`}
          >
            Recent requests
          </button>
          <button
            type="button"
            onClick={() => setTab("security")}
            className={`h-8 px-3 rounded-[7px] text-[13px] transition-colors ${
              tab === "security" ? "bg-raised text-ink font-medium" : "text-ink-muted hover:text-ink"
            }`}
          >
            Security log ({data?.security_events.length ?? 0})
          </button>
        </div>

        {tab === "requests" ? (
          traces.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-ink-muted">No activity recorded yet</div>
          ) : (
            <div className="divide-y divide-subtle text-[13.5px]">
              {traces.slice(0, 15).map((t) => (
                <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="text-ink truncate block">{t.query_text || t.operation}</span>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 tabular text-[12px] text-ink-secondary">
                    <span>{t.total_tokens} tok</span>
                    <span>{Math.round(t.total_ms)} ms</span>
                    <span className="inline-flex items-center gap-1.5 font-sans">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          t.status === "ok" ? "bg-status-ok" : "bg-status-err"
                        }`}
                      />
                      {t.cache_hit ? "Cached" : "Completed"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (data?.security_events ?? []).length === 0 ? (
          <div className="py-12 text-center text-[13px] text-ink-muted">No blocked threats</div>
        ) : (
          <div className="divide-y divide-subtle text-[13.5px]">
            {data?.security_events.map((ev) => (
              <div key={ev.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                <span className="text-ink">{ev.summary}</span>
                <span className="tabular text-[12px] text-status-err shrink-0">{ev.category}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
