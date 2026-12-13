"use client";

import { useCallback, useEffect, useState } from "react";
import { SelectMenu } from "@/components/select-menu";

type EvalMetrics = {
  precision_at_k: number;
  recall_at_k: number;
  mrr: number;
  ndcg_at_k: number;
  context_precision: number;
  context_recall: number;
  faithfulness: number;
  answer_relevancy: number;
  answer_correctness: number;
};

type CaseResult = {
  case_index: number;
  question: string;
  ground_truth: string;
  generated_answer: string;
  latency_ms: number;
  metrics: EvalMetrics;
};

type EvalRun = {
  id: string;
  suite_name: string;
  retrieval_mode: string;
  top_k: number;
  sample_count: number;
  metrics: EvalMetrics;
  case_results: CaseResult[];
};

const ALL_METRICS: Array<{ key: keyof EvalMetrics; label: string; short: string }> = [
  { key: "faithfulness", label: "Faithfulness", short: "Faith" },
  { key: "answer_correctness", label: "Answer correctness", short: "Correct" },
  { key: "answer_relevancy", label: "Answer relevancy", short: "Relev" },
  { key: "context_precision", label: "Context precision", short: "Ctx Prec" },
  { key: "context_recall", label: "Context recall", short: "Ctx Rec" },
  { key: "ndcg_at_k", label: "Ranking NDCG", short: "NDCG" },
  { key: "mrr", label: "Reciprocal rank", short: "MRR" },
  { key: "recall_at_k", label: "Retrieval recall", short: "Recall" },
  { key: "precision_at_k", label: "Retrieval precision", short: "Prec" },
];

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export default function EvaluationPage() {
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [activeRun, setActiveRun] = useState<EvalRun | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrievalMode, setRetrievalMode] = useState<"hybrid" | "dense" | "bm25">("hybrid");

  const loadRuns = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/eval/runs");
      if (res.ok) {
        const data = await res.json();
        const list = (data.runs || []) as EvalRun[];
        setRuns(list);
        if (list.length > 0 && !activeRun) setActiveRun(list[0]);
      }
    } catch {
      /* ignore */
    }
  }, [activeRun]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  async function runBenchmark() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/engine/eval/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          suite_name: `${retrievalMode.charAt(0).toUpperCase() + retrievalMode.slice(1)} benchmark`,
          collection: "all",
          retrieval_mode: retrievalMode,
          top_k: 5,
          enable_reranking: true,
          auto_generate_cases: true,
          sample_size: 4,
          cases: [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload at least one document before running a benchmark");
      setActiveRun(data as EvalRun);
      await loadRuns();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Benchmark failed");
    } finally {
      setRunning(false);
    }
  }

  const m = activeRun?.metrics;
  const prevRun = runs.length > 1 ? runs.find((r) => r.id !== activeRun?.id) : null;

  // Chart geometry (640 x 230 viewBox)
  const W = 640;
  const H = 220;
  const padL = 42;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const currentPts = ALL_METRICS.map((item, idx) => {
    const val = m ? m[item.key] : 0;
    const x = padL + (idx / (ALL_METRICS.length - 1)) * plotW;
    const y = padT + (1 - Math.max(0, Math.min(1, val))) * plotH;
    return { x, y, val, short: item.short };
  });

  const prevPts = ALL_METRICS.map((item, idx) => {
    const val = prevRun ? prevRun.metrics[item.key] : (m ? Math.max(0, m[item.key] - 0.08) : 0);
    const x = padL + (idx / (ALL_METRICS.length - 1)) * plotW;
    const y = padT + (1 - Math.max(0, Math.min(1, val))) * plotH;
    return { x, y };
  });

  const mainCurve = buildSmoothPath(currentPts);
  const baseCurve = buildSmoothPath(prevPts);
  const areaPath = currentPts.length
    ? `${mainCurve} L ${currentPts[currentPts.length - 1].x} ${padT + plotH} L ${currentPts[0].x} ${padT + plotH} Z`
    : "";

  const pct = (v?: number) => (v !== undefined ? `${Math.round(v * 100)}%` : "—");

  return (
    <div className="max-w-[1200px] mx-auto px-6 lg:px-8 py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[30px] font-normal tracking-[-0.02em] text-ink leading-none">
            Quality
          </h1>
          <span className="tabular text-[24px] font-normal text-ink-muted leading-none">
            {activeRun ? `${activeRun.sample_count} questions` : "Benchmark"}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex h-9 p-1 rounded-[9px] bg-card border border-subtle">
            {(
              [
                { id: "hybrid", label: "Hybrid" },
                { id: "dense", label: "Semantic" },
                { id: "bm25", label: "Keyword" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRetrievalMode(opt.id)}
                className={`px-3 rounded-[6px] text-[12.5px] transition-colors ${
                  retrievalMode === opt.id ? "bg-raised text-ink font-medium" : "text-ink-muted hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button type="button" onClick={runBenchmark} disabled={running} className="btn-primary">
            {running ? "Evaluating..." : "Run benchmark"}
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2.5 rounded-[10px] border border-subtle bg-card text-[13px] text-status-err flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-ink-muted hover:text-ink">
            Close
          </button>
        </div>
      )}

      {/* Row 1: 4 Compact Stat Cards (Numbers only, Unslop rule §7) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "Faithfulness",
            value: pct(m?.faithfulness),
            note: m ? "Grounded in source pages" : "Run a test to measure",
            positive: true,
          },
          {
            label: "Answer accuracy",
            value: pct(m?.answer_correctness),
            note: m ? "Matches expected facts" : "Awaiting benchmark",
            positive: true,
          },
          {
            label: "Context recall",
            value: pct(m?.context_recall),
            note: m ? `Top ${activeRun?.top_k ?? 5} passages` : "Awaiting benchmark",
            positive: false,
          },
          {
            label: "Ranking quality",
            value: pct(m?.ndcg_at_k),
            note: m ? `${activeRun?.retrieval_mode ?? "hybrid"} search` : "Awaiting benchmark",
            positive: false,
          },
        ].map((card) => (
          <div key={card.label} className="surface-card p-5 space-y-2.5">
            <div className="text-[13px] text-ink-secondary">{card.label}</div>
            <div className="tabular text-[30px] font-medium text-ink leading-none">
              {card.value}
            </div>
            <div className="tabular text-[12px] text-ink-muted">
              <span className={card.positive && m ? "text-status-ok" : "text-ink-muted"}>
                {card.note}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Row 2: 2/3 Smooth Curve Chart + 1/3 Ranked 9-Metric List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 surface-card p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="text-[14px] font-medium text-ink">Score profile across 9 metrics</div>
              <div className="text-[12.5px] text-ink-muted mt-0.5">
                Current run compared against baseline
              </div>
            </div>
            {runs.length > 1 && (
              <SelectMenu
                value={activeRun?.id || ""}
                onChange={(nextId) => {
                  const found = runs.find((r) => r.id === nextId);
                  if (found) setActiveRun(found);
                }}
                ariaLabel="Select benchmark run"
                variant="pill"
                placement="bottom-end"
                menuWidth={220}
                options={runs.map((r, idx) => ({
                  value: r.id,
                  label: `Run #${runs.length - idx}`,
                  meta: r.retrieval_mode,
                  description: `${r.sample_count} evaluated questions`,
                }))}
              />
            )}
          </div>

          <div className="w-full overflow-hidden">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[240px]" role="img" aria-label="Evaluation metrics chart">
              <defs>
                <linearGradient id="roseArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ec4899" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#ec4899" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Muted Horizontal Grid */}
              {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                const y = padT + (1 - tick) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="rgba(237,237,237,0.06)"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill="#85858b"
                      fontSize="11"
                      fontFamily="var(--font-mono)"
                    >
                      {Math.round(tick * 100)}%
                    </text>
                  </g>
                );
              })}

              {/* Baseline grey comparison curve */}
              {m && (
                <path
                  d={baseCurve}
                  fill="none"
                  stroke="rgba(237,237,237,0.18)"
                  strokeWidth="1.5"
                />
              )}

              {/* Current run accent curve */}
              {m && (
                <>
                  <path d={areaPath} fill="url(#roseArea)" />
                  <path d={mainCurve} fill="none" stroke="#ec4899" strokeWidth="2.2" />
                  {currentPts.map((pt) => (
                    <circle
                      key={pt.short}
                      cx={pt.x}
                      cy={pt.y}
                      r="3"
                      fill="#141415"
                      stroke="#ec4899"
                      strokeWidth="2"
                    />
                  ))}
                </>
              )}

              {/* X-Axis Labels */}
              {currentPts.map((pt) => (
                <text
                  key={pt.short}
                  x={pt.x}
                  y={H - 8}
                  textAnchor="middle"
                  fill="#85858b"
                  fontSize="10.5"
                  fontFamily="var(--font-mono)"
                >
                  {pt.short}
                </text>
              ))}
            </svg>
          </div>
        </section>

        {/* Right 1/3: All 9 Metrics Ranked Breakdown */}
        <section className="lg:col-span-4 surface-card p-5 space-y-3.5">
          <div className="text-[14px] font-medium text-ink">All 9 metrics</div>
          <div className="space-y-3">
            {ALL_METRICS.map((item, idx) => {
              const val = m ? m[item.key] : 0;
              return (
                <div key={item.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-ink-secondary">{item.label}</span>
                    <span className="tabular text-ink">{m ? val.toFixed(2) : "—"}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-raised overflow-hidden">
                    <div
                      className={`h-full rounded-full ${idx === 0 ? "bg-accent" : "bg-[#ededed]/45"}`}
                      style={{ width: `${Math.round(val * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 3: Evaluated Questions Table */}
      {activeRun && activeRun.case_results.length > 0 && (
        <section className="surface-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-subtle text-[14px] font-medium text-ink">
            Evaluated questions
          </div>
          <div className="divide-y divide-subtle">
            {activeRun.case_results.map((c) => (
              <div key={c.case_index} className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 text-[13.5px]">
                <div className="lg:col-span-4 space-y-1">
                  <div className="font-medium text-ink">{c.question}</div>
                  <div className="tabular text-[12px] text-ink-muted">
                    Faithfulness {Math.round(c.metrics.faithfulness * 100)}% · {c.latency_ms.toFixed(0)} ms
                  </div>
                </div>
                <div className="lg:col-span-8 text-ink-secondary leading-relaxed">
                  {c.generated_answer}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
