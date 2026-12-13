"use client";

import { useCallback, useEffect, useState } from "react";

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
  abstained: boolean;
  latency_ms: number;
  citations_count: number;
  metrics: EvalMetrics;
};

type EvalRun = {
  id: string;
  suite_name: string;
  collection: string;
  retrieval_mode: string;
  top_k: number;
  sample_count: number;
  metrics: EvalMetrics;
  case_results: CaseResult[];
  duration_ms: number;
  created_at: string;
};

const METRIC_LABELS: Array<{ key: keyof EvalMetrics; label: string; group: "Retrieval IR" | "Ragas Generation" }> = [
  { key: "precision_at_k", label: "Precision@K", group: "Retrieval IR" },
  { key: "recall_at_k", label: "Recall@K", group: "Retrieval IR" },
  { key: "mrr", label: "MRR", group: "Retrieval IR" },
  { key: "ndcg_at_k", label: "NDCG@K", group: "Retrieval IR" },
  { key: "context_precision", label: "Context Precision", group: "Ragas Generation" },
  { key: "context_recall", label: "Context Recall", group: "Ragas Generation" },
  { key: "faithfulness", label: "Faithfulness", group: "Ragas Generation" },
  { key: "answer_relevancy", label: "Answer Relevancy", group: "Ragas Generation" },
  { key: "answer_correctness", label: "Answer Correctness", group: "Ragas Generation" },
];

export default function EvaluationPage() {
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [activeRun, setActiveRun] = useState<EvalRun | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Suite configuration
  const [suiteName, setSuiteName] = useState("Hybrid RRF + Cross-Encoder Benchmark");
  const [collection, setCollection] = useState("all");
  const [retrievalMode, setRetrievalMode] = useState<"hybrid" | "dense" | "bm25">("hybrid");
  const [topK, setTopK] = useState(5);
  const [sampleSize, setSampleSize] = useState(3);
  const [useCustomCase, setUseCustomCase] = useState(false);
  const [customQuestion, setCustomQuestion] = useState("");
  const [customGroundTruth, setCustomGroundTruth] = useState("");

  const loadRuns = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/eval/runs");
      if (res.ok) {
        const data = await res.json();
        const list = (data.runs || []) as EvalRun[];
        setRuns(list);
        if (list.length > 0 && !activeRun) {
          setActiveRun(list[0]);
        }
      }
    } catch {
      /* ignore */
    }
  }, [activeRun]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  async function handleRunSuite(e: React.FormEvent) {
    e.preventDefault();
    setRunning(true);
    setError(null);
    try {
      const cases =
        useCustomCase && customQuestion.trim() && customGroundTruth.trim()
          ? [{ question: customQuestion.trim(), ground_truth: customGroundTruth.trim() }]
          : [];

      const res = await fetch("/api/engine/eval/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          suite_name: suiteName.trim() || "Corpus Evaluation",
          collection,
          retrieval_mode: retrievalMode,
          top_k: topK,
          enable_reranking: true,
          auto_generate_cases: cases.length === 0,
          sample_size: sampleSize,
          cases,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Evaluation run failed");
      setActiveRun(data as EvalRun);
      await loadRuns();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {error && (
        <div
          role="alert"
          className="p-3 rounded border border-[var(--status-err)] bg-[var(--status-err-tint)] text-status-err text-xs flex items-center justify-between"
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Benchmark Runner Configuration */}
        <form onSubmit={handleRunSuite} className="lg:col-span-4 rounded-lg border border-subtle bg-panel p-4 sm:p-5 space-y-4 h-fit">
          <div>
            <h2 className="text-sm font-semibold text-ink">Run 9-metric benchmark</h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Synthesizes corpus ground-truth pairs or evaluates custom Q&amp;A references.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="ev-name" className="block text-ink-secondary mb-1">
                Benchmark suite title
              </label>
              <input
                id="ev-name"
                type="text"
                value={suiteName}
                onChange={(e) => setSuiteName(e.target.value)}
                className="field-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="ev-mode" className="block text-ink-secondary mb-1">
                  Retrieval mode
                </label>
                <select
                  id="ev-mode"
                  value={retrievalMode}
                  onChange={(e) => setRetrievalMode(e.target.value as "hybrid" | "dense" | "bm25")}
                  className="field-input"
                >
                  <option value="hybrid">Hybrid RRF</option>
                  <option value="dense">Dense pgvector</option>
                  <option value="bm25">BM25 keyword</option>
                </select>
              </div>
              <div>
                <label htmlFor="ev-k" className="block text-ink-secondary mb-1">
                  Top-K cutoff
                </label>
                <input
                  id="ev-k"
                  type="number"
                  min={1}
                  max={15}
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="field-input tabular"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="ev-col" className="block text-ink-secondary mb-1">
                  Collection
                </label>
                <input
                  id="ev-col"
                  type="text"
                  value={collection}
                  onChange={(e) => setCollection(e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="ev-samples" className="block text-ink-secondary mb-1">
                  Auto sample count
                </label>
                <input
                  id="ev-samples"
                  type="number"
                  min={1}
                  max={10}
                  value={sampleSize}
                  onChange={(e) => setSampleSize(Number(e.target.value))}
                  disabled={useCustomCase}
                  className="field-input tabular"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 pt-1 cursor-pointer text-ink-secondary">
              <input
                type="checkbox"
                checked={useCustomCase}
                onChange={(e) => setUseCustomCase(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>Evaluate custom reference question</span>
            </label>

            {useCustomCase && (
              <div className="space-y-2 pt-1">
                <input
                  type="text"
                  value={customQuestion}
                  onChange={(e) => setCustomQuestion(e.target.value)}
                  placeholder="Evaluation question..."
                  className="field-input"
                />
                <textarea
                  rows={3}
                  value={customGroundTruth}
                  onChange={(e) => setCustomGroundTruth(e.target.value)}
                  placeholder="Expected reference ground-truth answer..."
                  className="field-input"
                />
              </div>
            )}
          </div>

          <button type="submit" disabled={running} className="btn-primary w-full">
            {running ? "Evaluating 9 metrics..." : "Execute benchmark"}
          </button>

          {runs.length > 0 && (
            <div className="pt-3 border-t border-subtle space-y-1.5">
              <div className="text-xs font-medium text-ink-muted">Historical runs</div>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {runs.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRun(r)}
                    className={`w-full text-left px-2.5 py-2 rounded border text-xs flex items-center justify-between ${
                      activeRun?.id === r.id
                        ? "border-accent bg-accent-tint text-ink"
                        : "border-subtle bg-canvas text-ink-secondary hover:text-ink"
                    }`}
                  >
                    <span className="truncate">{r.suite_name}</span>
                    <span className="tabular text-[11px] text-ink-muted shrink-0 ml-2">
                      {r.retrieval_mode} · n={r.sample_count}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>

        {/* 9-Metric Quantitative Results Ledger */}
        <div className="lg:col-span-8 space-y-5">
          {!activeRun ? (
            <div className="rounded-lg border border-subtle bg-panel p-10 text-center space-y-2 text-xs">
              <p className="text-sm font-medium text-ink">No evaluation runs recorded yet</p>
              <p className="text-ink-secondary max-w-md mx-auto">
                Index at least one document in Corpus &amp; ingestion, then click Execute benchmark to compute Precision@K, Recall@K, MRR, NDCG@K, Context Precision, Context Recall, Faithfulness, Answer Relevancy, and Answer Correctness.
              </p>
            </div>
          ) : (
            <>
              <section className="rounded-lg border border-subtle bg-panel p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-subtle">
                  <div>
                    <h2 className="text-base font-semibold text-ink">{activeRun.suite_name}</h2>
                    <p className="tabular text-xs text-ink-muted mt-0.5">
                      Mode: {activeRun.retrieval_mode} · K={activeRun.top_k} · Samples: {activeRun.sample_count} ·{" "}
                      Duration: {activeRun.duration_ms.toFixed(0)} ms
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {METRIC_LABELS.map(({ key, label, group }) => {
                    const val = activeRun.metrics[key] ?? 0;
                    const pct = Math.round(val * 100);
                    return (
                      <div key={key} className="p-3 rounded border border-subtle bg-canvas space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-ink">{label}</span>
                          <span className="tabular font-semibold text-accent">{val.toFixed(3)}</span>
                        </div>
                        <div className="h-1.5 w-full rounded bg-surface overflow-hidden">
                          <div className="h-full bg-accent rounded" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="text-[10px] text-ink-muted">{group}</div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Per-Question Breakdown */}
              <section className="rounded-lg border border-subtle bg-panel overflow-hidden">
                <div className="px-4 py-3 border-b border-subtle bg-surface text-xs font-semibold text-ink">
                  Per-question diagnostic breakdown ({activeRun.case_results.length})
                </div>
                <div className="divide-y divide-subtle">
                  {activeRun.case_results.map((cr) => (
                    <div key={cr.case_index} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-semibold text-ink">
                          Q{cr.case_index}: {cr.question}
                        </p>
                        <span className="tabular text-[11px] text-ink-muted shrink-0">
                          {cr.latency_ms.toFixed(0)} ms · {cr.citations_count} cites
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-2.5 rounded border border-subtle bg-canvas">
                          <div className="text-[11px] text-ink-muted mb-1">Ground truth reference</div>
                          <p className="text-ink-secondary leading-relaxed">{cr.ground_truth}</p>
                        </div>
                        <div className="p-2.5 rounded border border-subtle bg-canvas">
                          <div className="text-[11px] text-ink-muted mb-1">Generated answer</div>
                          <p className="text-ink leading-relaxed">{cr.generated_answer}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-3 pt-1 tabular text-[11px] text-ink-secondary">
                        <span>P@K: {cr.metrics.precision_at_k.toFixed(2)}</span>
                        <span>R@K: {cr.metrics.recall_at_k.toFixed(2)}</span>
                        <span>MRR: {cr.metrics.mrr.toFixed(2)}</span>
                        <span>NDCG: {cr.metrics.ndcg_at_k.toFixed(2)}</span>
                        <span>Faithfulness: {cr.metrics.faithfulness.toFixed(2)}</span>
                        <span>Correctness: {cr.metrics.answer_correctness.toFixed(2)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
