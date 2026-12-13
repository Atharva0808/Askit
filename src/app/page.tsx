"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AskitMark,
  IconAsk,
  IconCorpus,
  IconEval,
  IconMCP,
  IconObservability,
} from "@/components/brand";

type PreviewScreen = "ask" | "quality" | "connections";

export default function LandingPage() {
  const [screen, setScreen] = useState<PreviewScreen>("ask");

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Hero Scene Container */}
      <div className="relative overflow-hidden border-b border-subtle">
        {/* Background Studio-Lit Optical Folio Scene positioned on right half */}
        <div
          className="pointer-events-none select-none hidden md:block absolute inset-0 z-0"
          aria-hidden="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hero-scene.jpg"
            alt=""
            className="absolute right-0 top-0 h-[760px] w-[82%] object-cover object-right opacity-90"
          />
          {/* Seamless multi-directional vignette blending image edges into #141415 */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, #141415 0%, #141415 36%, rgba(20,20,21,0.55) 58%, rgba(20,20,21,0.12) 78%, #141415 100%)",
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, #141415 0%, rgba(20,20,21,0.15) 18%, rgba(20,20,21,0.1) 66%, #141415 96%)",
            }}
          />
        </div>

        {/* Quiet Top Navigation */}
        <header className="relative z-10 max-w-[1280px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between">
          <div className="flex items-center gap-10">
            <Link href="/" className="inline-flex items-center gap-2.5 text-ink">
              <AskitMark className="w-5 h-5" />
              <span className="text-[17px] font-medium tracking-tight leading-none">Askit</span>
            </Link>

            <nav className="hidden md:flex items-center gap-7 text-[14px] text-ink-secondary">
              <a href="#preview" onClick={() => setScreen("ask")} className="hover:text-ink transition-colors">
                Citations
              </a>
              <a href="#preview" onClick={() => setScreen("connections")} className="hover:text-ink transition-colors">
                MCP tools
              </a>
              <a href="#preview" onClick={() => setScreen("quality")} className="hover:text-ink transition-colors">
                Benchmarks
              </a>
              <a href="#capabilities" className="hover:text-ink transition-colors">
                How it works
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-5">
            <Link href="/login" className="text-[14px] text-ink-secondary hover:text-ink transition-colors">
              Log in
            </Link>
            <Link href="/signup" className="btn-primary">
              Get started
            </Link>
          </div>
        </header>

        {/* Hero Copy on Calm Left Space + Pinned Folio Notes on Right */}
        <section className="relative z-10 max-w-[1280px] mx-auto px-6 lg:px-10 pt-14 md:pt-24 pb-14 md:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-8">
            <div className="lg:col-span-6 space-y-6">
              <h1 className="text-[40px] sm:text-[56px] lg:text-[64px] font-normal tracking-[-0.03em] leading-[1.04] text-ink">
                Answers that cite
                <br />
                the exact page
              </h1>
              <p className="text-[17px] sm:text-[19px] leading-[1.55] text-ink-secondary max-w-[32rem]">
                Askit reads your private documents, connects to your tools over MCP and shows where every fact came from
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link href="/signup" className="btn-primary btn-hero">
                  Start for free
                </Link>
                <a href="#preview" className="btn-secondary btn-hero">
                  See it in action
                </a>
              </div>
            </div>

            {/* Pinned Callout Tags over the Illuminated Folio Stack (Desktop) */}
            <div className="hidden lg:block lg:col-span-6 relative h-[320px] select-none" aria-hidden="true">
              <div className="absolute top-6 left-16 inline-flex items-center gap-2 px-3 py-1.5 rounded-[7px] bg-[#19191b]/90 border border-white/[0.14] shadow-lg">
                <span className="w-1.5 h-1.5 rounded-full bg-status-ok" />
                <span className="tabular text-[12px] text-ink">Verified · p.14</span>
              </div>

              <div className="absolute top-36 right-8 inline-flex items-center gap-2 px-3 py-1.5 rounded-[7px] bg-[#19191b]/90 border border-white/[0.14] shadow-lg">
                <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                <span className="tabular text-[12px] text-ink">Board_Report_Q3.pdf</span>
              </div>

              <div className="absolute bottom-8 left-28 inline-flex items-center gap-2 px-3 py-1.5 rounded-[7px] bg-[#19191b]/90 border border-white/[0.14] shadow-lg">
                <span className="tabular text-[12px] text-ink-secondary">MCP · 7 tools connected</span>
              </div>
            </div>
          </div>
        </section>

        {/* Real Product Window Rising from Bottom Edge */}
        <section id="preview" className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="rounded-t-[18px] border border-b-0 border-strong bg-sidebar shadow-[0_-20px_60px_rgba(0,0,0,0.55)] overflow-hidden">
            {/* Window Top Bar */}
            <div className="h-10 px-4 border-b border-subtle bg-[#0c0c0d] flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-white/[0.14]" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/[0.14]" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/[0.14]" />
              </div>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "ask", label: "Ask" },
                    { id: "quality", label: "Quality" },
                    { id: "connections", label: "Connections" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setScreen(t.id)}
                    className={`h-6 px-2.5 rounded-[6px] text-[11.5px] transition-colors ${
                      screen === t.id ? "bg-raised text-ink font-medium" : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <span className="tabular text-[11px] text-ink-muted hidden sm:inline">askit.app</span>
            </div>

            {/* Authentic Desktop App Proportions Inside Window */}
            <div className="grid grid-cols-1 md:grid-cols-12 min-h-[400px] bg-canvas">
              {/* Preview Left Sidebar */}
              <div className="hidden md:flex md:col-span-3 border-r border-subtle bg-sidebar p-4 flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AskitMark className="w-4 h-4" />
                      <span className="text-[14px] font-medium text-ink">Askit</span>
                    </div>
                  </div>

                  <div className="h-8 px-2.5 rounded-[8px] bg-card border border-subtle flex items-center justify-between text-[12px] text-ink-muted">
                    <span>Search</span>
                    <span className="tabular text-[10px]">⌘K</span>
                  </div>

                  <div className="space-y-1 pt-1">
                    <div className="px-2 pb-1 tabular text-[11px] text-ink-muted">Navigation</div>
                    {(
                      [
                        { id: "ask", label: "Ask", Icon: IconAsk },
                        { id: "docs", label: "Documents", Icon: IconCorpus },
                        { id: "connections", label: "Connections", Icon: IconMCP },
                        { id: "quality", label: "Quality", Icon: IconEval },
                        { id: "activity", label: "Activity", Icon: IconObservability },
                      ] as const
                    ).map((item) => {
                      const active = screen === item.id;
                      const Icon = item.Icon;
                      return (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => {
                            if (item.id === "ask" || item.id === "quality" || item.id === "connections") {
                              setScreen(item.id);
                            }
                          }}
                          className={`w-full h-8 px-2.5 rounded-[8px] flex items-center gap-2 text-[13px] transition-colors ${
                            active ? "surface-active text-ink font-medium" : "text-ink-secondary hover:text-ink"
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 text-ink-muted" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 border-t border-subtle flex items-center justify-between text-[12px] text-ink-muted">
                  <span>18 files indexed</span>
                  <span className="tabular text-status-ok">Ready</span>
                </div>
              </div>

              {/* Preview Main Content Area */}
              <div className="md:col-span-9 p-6 sm:p-8">
                {screen === "ask" && (
                  <div className="space-y-6">
                    <div className="flex justify-end">
                      <div className="rounded-[12px] bg-raised border border-subtle px-4 py-2.5 text-[13.5px] text-ink">
                        What renewal terms and notice period apply to the enterprise tier?
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      <div className="lg:col-span-7 space-y-3">
                        <p className="text-[14px] leading-[1.7] text-ink">
                          Enterprise agreements renew automatically for 12-month periods unless written cancellation notice is delivered at least 45 days before the renewal date. Price adjustments are capped at 5% per renewal cycle.
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <span className="folio-tag">
                            <span className="folio-tag-dot" />
                            Master_MSA_2026.pdf · p.14
                          </span>
                          <span className="folio-tag">
                            <span className="folio-tag-dot" />
                            Pricing_Addendum.docx · p.3
                          </span>
                        </div>
                      </div>

                      {/* Tactile Source Folio Card Moment */}
                      <div className="lg:col-span-5 surface-card p-4 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[12.5px] font-medium text-ink">Master_MSA_2026.pdf</span>
                          <span className="tabular text-[11px] text-accent">Page 14</span>
                        </div>
                        <p className="text-[12.5px] text-ink-secondary leading-relaxed">
                          &ldquo;Section 8.2 — Term &amp; Renewal. Each Order Form renews for successive twelve (12) month terms unless either party provides forty-five (45) days prior written notice...&rdquo;
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {screen === "quality" && (
                  <div className="space-y-5">
                    <div className="flex items-baseline gap-3">
                      <span className="text-[24px] font-normal text-ink">Quality</span>
                      <span className="tabular text-[18px] text-ink-muted">9 metrics</span>
                    </div>
                    <div className="grid grid-cols-3 gap-4">
                      {[
                        { label: "Faithfulness", value: "94%", sub: "+6% vs keyword only" },
                        { label: "Answer accuracy", value: "91%", sub: "12 reference cases" },
                        { label: "Context recall", value: "89%", sub: "Hybrid + reranker" },
                      ].map((s) => (
                        <div key={s.label} className="surface-card p-4 space-y-2">
                          <div className="text-[12px] text-ink-secondary">{s.label}</div>
                          <div className="tabular text-[26px] font-medium text-ink leading-none">{s.value}</div>
                          <div className="tabular text-[11px] text-status-ok">{s.sub}</div>
                        </div>
                      ))}
                    </div>
                    <div className="surface-card p-4">
                      <svg viewBox="0 0 520 110" className="w-full h-24" aria-hidden="true">
                        <path
                          d="M 10 85 C 90 80, 140 55, 220 48 C 300 40, 380 35, 510 22"
                          fill="none"
                          stroke="rgba(237,237,237,0.2)"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M 10 72 C 90 54, 150 32, 240 28 C 330 24, 410 18, 510 12"
                          fill="none"
                          stroke="#ec4899"
                          strokeWidth="2.2"
                        />
                      </svg>
                    </div>
                  </div>
                )}

                {screen === "connections" && (
                  <div className="space-y-4">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[22px] font-normal text-ink">Knowledge tools over MCP</span>
                      <span className="tabular text-[12px] text-status-ok">HTTP &amp; stdio active</span>
                    </div>
                    <div className="surface-card divide-y divide-subtle">
                      {[
                        { name: "hybrid_search", desc: "Combines semantic similarity and keyword matching with reranking" },
                        { name: "get_source_citations", desc: "Returns verbatim passages and exact page numbers for any claim" },
                        { name: "retrieve_document", desc: "Reads full parsed text and version history of shared files" },
                      ].map((t) => (
                        <div key={t.name} className="px-4 py-3 flex items-center justify-between gap-4">
                          <div>
                            <div className="tabular text-[13px] text-ink font-medium">{t.name}</div>
                            <div className="text-[12.5px] text-ink-secondary">{t.desc}</div>
                          </div>
                          <span className="tabular text-[11px] text-ink-muted">Ready</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Below the Fold: Varied Asymmetric Proportions (7 cols + 5 cols, then 5 cols + 7 cols) */}
      <section id="capabilities" className="max-w-[1200px] mx-auto px-6 lg:px-10 py-20 space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 surface-card p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-2">
              <h2 className="text-[22px] font-normal tracking-[-0.015em] text-ink">
                Reads complex files without losing structure
              </h2>
              <p className="text-[14.5px] text-ink-secondary max-w-xl leading-relaxed">
                Upload PDFs, scanned pages, Word documents, spreadsheets and Markdown. Askit preserves headings, tables and page boundaries, skips duplicates and updates changed sections incrementally.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              {[
                { label: "Formats", val: "PDF, DOCX, CSV, MD" },
                { label: "Scanned pages", val: "Automatic OCR" },
                { label: "Splitting", val: "5 structure modes" },
              ].map((item) => (
                <div key={item.label} className="p-3.5 rounded-[10px] bg-canvas border border-subtle space-y-1">
                  <div className="text-[12px] text-ink-muted">{item.label}</div>
                  <div className="text-[13px] font-medium text-ink">{item.val}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 surface-card p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-2">
              <h2 className="text-[22px] font-normal tracking-[-0.015em] text-ink">
                Built for Model Context Protocol
              </h2>
              <p className="text-[14.5px] text-ink-secondary leading-relaxed">
                Connect external MCP servers into your threads, or expose your own collections to Claude, Cursor and custom agents with per-document access control.
              </p>
            </div>

            <div className="p-4 rounded-[10px] bg-sidebar border border-subtle space-y-2 tabular text-[12px]">
              <div className="flex items-center justify-between text-ink-muted">
                <span>askit-mcp</span>
                <span className="text-status-ok">7 tools · 4 resources</span>
              </div>
              <div className="text-ink">python -m app.mcp.stdio_server</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5 surface-card p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-2">
              <h2 className="text-[22px] font-normal tracking-[-0.015em] text-ink">
                Abstains when evidence is missing
              </h2>
              <p className="text-[14.5px] text-ink-secondary leading-relaxed">
                Retrieved passages are isolated against prompt injection, verified against cited page numbers and strictly withheld across user workspaces.
              </p>
            </div>

            <div className="space-y-2 pt-1">
              {[
                { label: "Citation check", status: "Verified by page" },
                { label: "Prompt injection guard", status: "Active" },
                { label: "Workspace isolation", status: "Per-document ACL" },
              ].map((row) => (
                <div
                  key={row.label}
                  className="px-3.5 py-2.5 rounded-[9px] bg-canvas border border-subtle flex items-center justify-between text-[13px]"
                >
                  <span className="text-ink-secondary">{row.label}</span>
                  <span className="tabular text-[12px] text-ink">{row.status}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 surface-card p-7 flex flex-col justify-between space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-2 max-w-lg">
                <h2 className="text-[22px] font-normal tracking-[-0.015em] text-ink">
                  Measured across 9 quality metrics
                </h2>
                <p className="text-[14.5px] text-ink-secondary leading-relaxed">
                  Compare hybrid, semantic and keyword retrieval on your own files with faithfulness, answer accuracy, context recall and ranking curves.
                </p>
              </div>
              <span className="folio-tag">
                <span className="folio-tag-dot" />
                94% faithfulness
              </span>
            </div>

            <div className="p-4 rounded-[10px] bg-canvas border border-subtle space-y-3">
              <svg viewBox="0 0 540 96" className="w-full h-20" aria-hidden="true">
                <line x1="0" y1="24" x2="540" y2="24" stroke="rgba(237,237,237,0.05)" strokeWidth="1" />
                <line x1="0" y1="64" x2="540" y2="64" stroke="rgba(237,237,237,0.05)" strokeWidth="1" />
                <path
                  d="M 8 78 C 95 72, 165 56, 255 49 C 345 42, 430 36, 532 28"
                  fill="none"
                  stroke="rgba(237,237,237,0.22)"
                  strokeWidth="1.5"
                />
                <path
                  d="M 8 68 C 95 48, 175 28, 265 24 C 355 20, 440 15, 532 10"
                  fill="none"
                  stroke="#ec4899"
                  strokeWidth="2.2"
                />
              </svg>
              <div className="flex items-center justify-between tabular text-[11.5px] text-ink-muted">
                <span>Precision@K · Recall@K · MRR · NDCG@K</span>
                <span className="text-ink-secondary">Hybrid + Cross-Encoder</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="mt-auto border-t border-subtle py-8">
        <div className="max-w-[1200px] mx-auto px-6 lg:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[13px] text-ink-muted">
          <div className="flex items-center gap-2.5">
            <AskitMark className="w-4 h-4" />
            <span className="text-ink-secondary font-medium">Askit</span>
          </div>
          <div className="flex items-center gap-6">
            <Link href="/login" className="hover:text-ink transition-colors">
              Log in
            </Link>
            <Link href="/signup" className="hover:text-ink transition-colors">
              Get started
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
