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
  latency_ms: number;
  citations_count: number;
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
  duration_ms: number;
};

const METRICS: Array<{ key: keyof EvalMetrics; label: string }> = [
  { key: "precision_at_k", label: "Precision@K" },
  { key: "recall_at_k", label: "Recall@K" },
  { key: "mrr", label: "MRR" },
  { key: "ndcg_at_k", label: "NDCG@K" },
  { key: "context_precision", label: "Context Precision" },
  { key: "context_recall", label: "Context Recall" },
  { key: "faithfulness", label: "Faithfulness" },
  { key: "answer_relevancy", label: "Answer Relevancy" },
  { key: "answer_correctness", label: "Answer Correctness" },
];

export default function EvaluationPage() {
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [activeRun, setActiveRun] = useState<EvalRun | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        if (list.length > 0 && !activeRun) setActiveRun(list[0]);
      }
    } catch {
      /* ignore */
    }
  }, [activeRun]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  async function handleRun(e: React.FormEvent) {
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
          suite_name: `Benchmark (${retrievalMode.toUpperCase()})`,
          collection: "all",
          retrieval_mode: retrievalMode,
          top_k: topK,
          enable_reranking: true,
          auto_generate_cases: cases.length === 0,
          sample_size: sampleSize,
          cases,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Evaluation failed");
      setActiveRun(data as EvalRun);
      await loadRuns();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-24 pb-16 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Evaluation</h1>
        <p className="text-sm text-ink-secondary mt-1">
          Measure retrieval accuracy, grounding, and answer quality across 9 RAG &amp; Ragas metrics.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-[var(--status-err)] bg-[var(--status-err-tint)] text-status-err text-xs flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      <form onSubmit={handleRun} className="rounded-2xl border border-subtle bg-panel p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-ink-secondary mb-1">Retrieval mode</label>
            <select
              value={retrievalMode}
              onChange={(e) => setRetrievalMode(e.target.value as "hybrid" | "dense" | "bm25")}
              className="field-input"
            >
              <option value="hybrid">Hybrid (Vector + BM25)</option>
              <option value="dense">Dense semantic</option>
              <option value="bm25">BM25 keyword</option>
            </select>
          </div>
          <div>
            <label className="block text-ink-secondary mb-1">Top-K</label>
            <input
              type="number"
              min={1}
              max={15}
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="field-input tabular"
            />
          </div>
          <div>
            <label className="block text-ink-secondary mb-1">Test samples</label>
            <input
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

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={useCustomCase}
              onChange={(e) => setUseCustomCase(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Use custom reference Q&amp;A</span>
          </label>
          <button type="submit" disabled={running} className="btn-primary text-xs">
            {running ? "Evaluating..." : "Run benchmark"}
          </button>
        </div>

        {useCustomCase && (
          <div className="space-y-2.5 pt-2 border-t border-subtle">
            <input
              type="text"
              value={customQuestion}
              onChange={(e) => setCustomQuestion(e.target.value)}
              placeholder="Question..."
              className="field-input"
            />
            <textarea
              rows={2}
              value={customGroundTruth}
              onChange={(e) => setCustomGroundTruth(e.target.value)}
              placeholder="Expected ground-truth answer..."
              className="field-input"
            />
          </div>
        )}
      </form>

      {activeRun ? (
        <div className="space-y-5">
          {runs.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {runs.slice(0, 5).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setActiveRun(r)}
                  className={`px-3 py-1.5 rounded-full text-xs whitespace-nowrap border ${
                    activeRun.id === r.id
                      ? "border-[var(--accent-border)] bg-accent-tint text-accent"
                      : "border-subtle bg-panel text-ink-secondary hover:text-ink"
                  }`}
                >
                  {r.suite_name} · n={r.sample_count}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {METRICS.map(({ key, label }) => {
              const val = activeRun.metrics[key] ?? 0;
              return (
                <div key={key} className="rounded-2xl border border-subtle bg-panel p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-secondary">{label}</span>
                    <span className="tabular font-semibold text-ink">{val.toFixed(3)}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-surface overflow-hidden">
                    <div
                      className="h-full bg-accent rounded-full"
                      style={{ width: `${Math.round(val * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-subtle bg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-subtle text-xs font-medium text-ink">
              Test cases ({activeRun.case_results.length})
            </div>
            <div className="divide-y divide-subtle">
              {activeRun.case_results.map((c) => (
                <div key={c.case_index} className="p-4 space-y-2 text-xs">
                  <div className="font-medium text-ink">
                    Q{c.case_index}: {c.question}
                  </div>
                  <p className="text-ink-secondary leading-relaxed">{c.generated_answer}</p>
                  <div className="tabular text-[11px] text-ink-muted flex flex-wrap gap-3">
                    <span>Faithfulness: {c.metrics.faithfulness.toFixed(2)}</span>
                    <span>Context Recall: {c.metrics.context_recall.toFixed(2)}</span>
                    <span>Correctness: {c.metrics.answer_correctness.toFixed(2)}</span>
                    <span>{c.latency_ms.toFixed(0)} ms</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-subtle bg-panel p-10 text-center text-xs text-ink-muted">
          Upload at least one document, then run a benchmark to score all 9 RAG metrics.
        </div>
      )}
    </div>
  );
}
