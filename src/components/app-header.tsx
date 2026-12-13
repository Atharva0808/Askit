"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";

const ROUTE_TITLES: Record<string, { title: string; subtitle: string }> = {
  "/app": {
    title: "Ask corpus",
    subtitle: "Hybrid pgvector + BM25 retrieval with page-cited streaming synthesis",
  },
  "/app/documents": {
    title: "Corpus & ingestion",
    subtitle: "Multi-format OCR parsing, 5-mode chunking, SHA-256 deduplication & versioning",
  },
  "/app/mcp": {
    title: "Model Context Protocol hub",
    subtitle: "Official Python MCP Server primitives & external MCP Client orchestrator",
  },
  "/app/eval": {
    title: "RAG evaluation & benchmarks",
    subtitle: "Quantitative IR & Ragas metrics across Precision@K, NDCG@K, and Faithfulness",
  },
  "/app/observability": {
    title: "Observability & security",
    subtitle: "OpenTelemetry traces, Redis cache telemetry, and prompt-injection audit log",
  },
};

export function AppHeader({ user }: { user: User }) {
  const pathname = usePathname();
  const [engineOnline, setEngineOnline] = useState<boolean | null>(null);
  const [modelName, setModelName] = useState("GPT-OSS 120B");

  useEffect(() => {
    let active = true;
    fetch("/api/engine/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data && data.status === "ok") {
          setEngineOnline(true);
          if (data.providers?.groq_model) {
            const raw = String(data.providers.groq_model);
            setModelName(raw.includes("gpt-oss-120b") ? "GPT-OSS 120B" : raw);
          }
        } else {
          setEngineOnline(false);
        }
      })
      .catch(() => {
        if (active) setEngineOnline(false);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const meta = ROUTE_TITLES[pathname] ?? ROUTE_TITLES["/app"];

  return (
    <header className="h-13 shrink-0 border-b border-subtle bg-panel px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="min-w-0 pl-9 lg:pl-0 py-2.5">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-semibold text-ink tracking-tight truncate">{meta.title}</h1>
          <span className="hidden md:inline text-xs text-ink-muted truncate">{meta.subtitle}</span>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <span
          className={`tabular text-[11px] px-2.5 py-1 rounded border ${
            engineOnline === false
              ? "border-[var(--status-err)] bg-[var(--status-err-tint)] text-status-err"
              : "border-subtle bg-surface text-ink-secondary"
          }`}
          title={
            engineOnline === false
              ? "Start FastAPI engine on port 8000"
              : `Signed in as ${user.email ?? "workspace"}`
          }
        >
          {engineOnline === false ? "FastAPI offline" : `FastAPI · ${modelName}`}
        </span>

        {pathname !== "/app/documents" && (
          <Link href="/app/documents" className="btn-secondary py-1.5 px-3 text-xs hidden sm:inline-flex">
            Ingest files
          </Link>
        )}
      </div>
    </header>
  );
}
