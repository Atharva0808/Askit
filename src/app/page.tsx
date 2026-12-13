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
import { SegmentedControl, SelectMenu } from "@/components/select-menu";

type ScenarioId = "legal" | "research" | "mcp";

const SCENARIOS: Record<
  ScenarioId,
  {
    label: string;
    collection: string;
    question: string;
    answerParts: Array<{ text: string; cite?: 1 | 2 }>;
    citations: [
      {
        id: 1;
        file: string;
        page: string;
        section: string;
        quoteBefore: string;
        quoteHighlight: string;
        quoteAfter: string;
        method: string;
        score: string;
      },
      {
        id: 2;
        file: string;
        page: string;
        section: string;
        quoteBefore: string;
        quoteHighlight: string;
        quoteAfter: string;
        method: string;
        score: string;
      },
    ];
  }
> = {
  legal: {
    label: "Enterprise contracts",
    collection: "legal-vault",
    question: "What renewal notice window and price cap apply to our enterprise tier?",
    answerParts: [
      {
        text: "Enterprise agreements renew automatically in 12-month cycles unless written cancellation notice is delivered at least 45 days prior to expiration",
        cite: 1,
      },
      {
        text: ". Annual fee increases upon renewal are contractually capped at 5% above the prior term rate",
        cite: 2,
      },
      { text: "." },
    ],
    citations: [
      {
        id: 1,
        file: "Master_MSA_2026.pdf",
        page: "Page 14",
        section: "§ 8.2 — Term & Automatic Renewal",
        quoteBefore: "Each Order Form shall automatically renew for successive twelve (12) month Renewal Terms ",
        quoteHighlight: "unless either party delivers written notice of non-renewal at least forty-five (45) days before the end of the then-current term",
        quoteAfter: ". Termination of an individual Order Form shall not affect active SOWs.",
        method: "Hybrid · Cross-Encoder",
        score: "0.96",
      },
      {
        id: 2,
        file: "Pricing_Addendum_Q3.docx",
        page: "Page 3",
        section: "Schedule B — Enterprise Rate Protection",
        quoteBefore: "List pricing is reviewed annually. For active Enterprise subscriptions, ",
        quoteHighlight: "unit fee adjustments at renewal shall not exceed five percent (5.0%) over the immediately preceding twelve-month subscription rate",
        quoteAfter: " provided contracted seat volume remains unchanged.",
        method: "Structure-aware span",
        score: "0.93",
      },
    ],
  },
  research: {
    label: "Scanned lab PDFs",
    collection: "clinical-ocr",
    question: "At what thermal threshold did sample batch B-19 show membrane degradation?",
    answerParts: [
      {
        text: "Batch B-19 remained stable through 160 °C and exhibited onset membrane delamination at 174.5 °C under sustained 40-minute load",
        cite: 1,
      },
      {
        text: ". Post-run spectroscopy attributed the threshold drop to residual solvent retention in layer two",
        cite: 2,
      },
      { text: "." },
    ],
    citations: [
      {
        id: 1,
        file: "Thermal_Run_B19_Scan.pdf",
        page: "Page 27 · OCR",
        section: "Table 4.1 — Differential Thermal Ramp",
        quoteBefore: "Control specimen A-04 held integrity to 192.0 °C. ",
        quoteHighlight: "Specimen B-19 recorded initial delamination at 174.5 °C (t = 41m 12s) across the upper polymer boundary",
        quoteAfter: " with pressure variance within ±0.04 bar.",
        method: "OCR + BM25 + Vector",
        score: "0.95",
      },
      {
        id: 2,
        file: "Spectroscopy_Notes.md",
        page: "Page 6",
        section: "3.4 — Residual Solvent Findings",
        quoteBefore: "FTIR peak shift at 1712 cm⁻¹ confirms ",
        quoteHighlight: "trapped NMP solvent in sub-layer L2 lowered glass-transition stability by approximately 17 °C relative to dry baseline",
        quoteAfter: ". Extending vacuum bake to 6 hours resolved the anomaly.",
        method: "Parent-child chunk",
        score: "0.91",
      },
    ],
  },
  mcp: {
    label: "Live MCP agent call",
    collection: "eng-runbooks",
    question: "Why is EU checkout latency elevated and what does our failover runbook require?",
    answerParts: [
      {
        text: "Read replica eu-west-2b is lagging by 4.8 seconds on the orders index, pushing p95 checkout reads to 890 ms",
        cite: 1,
      },
      {
        text: ". Runbook RB-12 requires draining replica traffic above 3.0 seconds lag before promoting standby eu-west-2c",
        cite: 2,
      },
      { text: "." },
    ],
    citations: [
      {
        id: 1,
        file: "mcp://telemetry/eu-west-2",
        page: "Live tool",
        section: "tool: query_replica_health",
        quoteBefore: '{ "cluster": "orders-eu", "primary": "healthy", ',
        quoteHighlight: '"replica_2b_lag_sec": 4.82, "checkout_read_p95_ms": 891, "standby_2c_lag_sec": 0.09',
        quoteAfter: ' }',
        method: "Streamable HTTP MCP",
        score: "Live",
      },
      {
        id: 2,
        file: "Failover_Runbook_RB12.pdf",
        page: "Page 9",
        section: "2.1 — Replica Lag Mitigation",
        quoteBefore: "Monitor replication_lag_seconds continuously. ",
        quoteHighlight: "When lag exceeds 3.0 seconds for two consecutive 60-second windows, cordon the degraded replica and shift read weight to standby",
        quoteAfter: " via the routing control plane.",
        method: "Hybrid · Verified cite",
        score: "0.97",
      },
    ],
  },
};

const BENCHMARK_METRICS = [
  { name: "Faithfulness", code: "RAGAS", hybrid: 94, keyword: 78 },
  { name: "Answer correctness", code: "RAGAS", hybrid: 91, keyword: 74 },
  { name: "Answer relevancy", code: "RAGAS", hybrid: 93, keyword: 81 },
  { name: "Context precision", code: "K=5", hybrid: 89, keyword: 71 },
  { name: "Context recall", code: "K=5", hybrid: 90, keyword: 73 },
  { name: "NDCG@K", code: "RANK", hybrid: 92, keyword: 76 },
  { name: "MRR", code: "RANK", hybrid: 91, keyword: 75 },
  { name: "Precision@K", code: "RET", hybrid: 87, keyword: 69 },
  { name: "Recall@K", code: "RET", hybrid: 90, keyword: 72 },
];

export default function LandingPage() {
  const [scenarioKey, setScenarioKey] = useState<ScenarioId>("legal");
  const [activeCite, setActiveCite] = useState<1 | 2>(1);
  const [searchMode, setSearchMode] = useState<"hybrid" | "dense" | "bm25">("hybrid");
  const [mcpTransport, setMcpTransport] = useState<"stdio" | "http">("stdio");
  const [copiedMcp, setCopiedMcp] = useState(false);

  const scenario = SCENARIOS[scenarioKey];
  const inspected = scenario.citations[activeCite - 1];

  const mcpSnippet =
    mcpTransport === "stdio"
      ? `{
  "mcpServers": {
    "askit": {
      "command": "python",
      "args": ["-m", "app.mcp.stdio_server"],
      "env": { "ASKIT_COLLECTION": "all" }
    }
  }
}`
      : `{
  "mcpServers": {
    "askit": {
      "type": "streamable-http",
      "url": "https://your-askit-domain.app/api/mcp",
      "headers": { "Authorization": "Bearer <askit_token>" }
    }
  }
}`;

  function copySnippet() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(mcpSnippet);
      setCopiedMcp(true);
      setTimeout(() => setCopiedMcp(false), 1800);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col selection:bg-accent/20">
      {/* Subtle Top Architectural Rule + Quiet Navigation */}
      <header className="sticky top-0 z-40 border-b border-subtle bg-canvas/85 backdrop-blur-md">
        <div className="max-w-[1240px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between">
          <div className="flex items-center gap-10">
            <Link href="/" className="inline-flex items-center gap-2.5 text-ink group">
              <AskitMark className="w-5 h-5 transition-transform duration-200 group-hover:rotate-12" />
              <span className="text-[16.5px] font-medium tracking-[-0.015em] leading-none">Askit</span>
            </Link>

            <nav className="hidden lg:flex items-center gap-7 text-[13.5px] text-ink-secondary whitespace-nowrap">
              <a href="#specimen" className="hover:text-ink transition-colors">
                Page verification
              </a>
              <a href="#pipeline" className="hover:text-ink transition-colors">
                Ingestion &amp; retrieval
              </a>
              <a href="#mcp" className="hover:text-ink transition-colors">
                Model Context Protocol
              </a>
              <a href="#evaluation" className="hover:text-ink transition-colors">
                9-metric ledger
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-4 shrink-0 whitespace-nowrap">
            <Link
              href="/login"
              className="text-[13.5px] text-ink-secondary hover:text-ink transition-colors px-2 py-1"
            >
              Log in
            </Link>
            <Link href="/signup" className="btn-primary whitespace-nowrap">
              Open workspace
            </Link>
          </div>
        </div>
      </header>

      {/* SECTION 1 — HERO + INTERACTIVE CITATION SPECIMEN DESK */}
      <section className="relative overflow-hidden border-b border-subtle">
        {/* Subtle Optical Studio Folio Glow on Top-Right */}
        <div
          className="pointer-events-none select-none hidden md:block absolute inset-x-0 top-0 h-[640px] z-0"
          aria-hidden="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hero-scene.jpg"
            alt=""
            className="absolute right-0 top-0 h-full w-[72%] object-cover object-right opacity-75"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(90deg, #141415 0%, #141415 40%, rgba(20,20,21,0.68) 64%, rgba(20,20,21,0.28) 84%, #141415 100%)",
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(20,20,21,0.5) 0%, rgba(20,20,21,0.15) 35%, #141415 92%)",
            }}
          />
        </div>

        <div className="relative z-10 max-w-[1240px] mx-auto px-6 lg:px-10 pt-14 md:pt-20 pb-20 md:pb-24">
          {/* Editorial Asymmetric Headline Block */}
          <div className="max-w-[760px] space-y-6">
            <div className="inline-flex items-center gap-2.5 px-3 py-1 rounded-full bg-card/90 border border-subtle text-[12px] text-ink-secondary">
              <span className="w-1.5 h-1.5 rounded-full bg-accent" />
              <span>Document RAG &amp; Official MCP Server</span>
              <span className="text-ink-muted">·</span>
              <span className="tabular text-ink-muted">pgvector + BM25 + Cross-Encoder</span>
            </div>

            <h1 className="text-[40px] sm:text-[54px] lg:text-[68px] font-normal tracking-[-0.032em] leading-[1.03] text-ink">
              Every answer, pinned to{" "}
              <span className="editorial-serif italic font-normal text-[#f3f0e8] tracking-[-0.01em] whitespace-nowrap">
                the exact page
              </span>{" "}
              it came from.
            </h1>

            <p className="text-[16.5px] sm:text-[18.5px] leading-[1.6] text-ink-secondary max-w-[600px]">
              Upload complex PDFs, scanned files and docs. Query them with hybrid retrieval, inspect the highlighted passage on the original page, or expose your knowledge directly to Claude and Cursor over MCP.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/signup" className="btn-primary btn-hero">
                Start with your files
                <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 8h9m0 0-3.5-3.5M12.5 8 9 11.5" />
                </svg>
              </Link>
              <a href="#mcp" className="btn-secondary btn-hero">
                Connect via MCP
              </a>
              <span className="hidden sm:inline-flex items-center gap-2 pl-3 tabular text-[12px] text-ink-muted">
                Abstains automatically when evidence is missing
              </span>
            </div>
          </div>

          {/* Interactive Dual-Surface Specimen Stage */}
          <div id="specimen" className="mt-14 md:mt-16">
            {/* Control Strip Above Specimen (Also showcases our custom SelectMenu & SegmentedControl!) */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tabular text-[11.5px] text-ink-muted pr-1">Try a real query:</span>
                <SelectMenu
                  value={scenarioKey}
                  onChange={(next) => {
                    setScenarioKey(next);
                    setActiveCite(1);
                  }}
                  ariaLabel="Choose interactive corpus example"
                  variant="pill"
                  menuWidth={250}
                  options={[
                    {
                      value: "legal",
                      label: "Enterprise contracts",
                      meta: "PDF + DOCX",
                      description: "Multi-document renewal & fee cap lookup",
                      dotColor: "accent",
                    },
                    {
                      value: "research",
                      label: "Scanned lab PDFs",
                      meta: "OCR",
                      description: "Table extraction across scanned thermal logs",
                      dotColor: "ok",
                    },
                    {
                      value: "mcp",
                      label: "Live MCP agent call",
                      meta: "HTTP + PDF",
                      description: "Joins live telemetry tool with failover runbook",
                      dotColor: "warn",
                    },
                  ]}
                />
              </div>

              <div className="flex items-center gap-2.5">
                <span className="hidden sm:inline tabular text-[11.5px] text-ink-muted">Retrieval:</span>
                <SegmentedControl
                  value={searchMode}
                  onChange={setSearchMode}
                  ariaLabel="Preview retrieval mode"
                  size="sm"
                  options={[
                    { value: "hybrid", label: "Hybrid" },
                    { value: "dense", label: "Semantic" },
                    { value: "bm25", label: "Keyword" },
                  ]}
                />
              </div>
            </div>

            {/* Desktop Frame */}
            <div className="rounded-[16px] border border-strong bg-sidebar shadow-[0_30px_90px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.07)] overflow-hidden">
              {/* Window Titlebar */}
              <div className="h-10 px-4 border-b border-subtle bg-[#0c0c0d] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-white/[0.14]" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/[0.14]" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/[0.14]" />
                  <span className="ml-2 tabular text-[11.5px] text-ink-muted hidden sm:inline">
                    askit / {scenario.collection}
                  </span>
                </div>
                <div className="flex items-center gap-3 tabular text-[11px] text-ink-muted">
                  <span>
                    Mode:{" "}
                    <strong className="font-normal text-ink">
                      {searchMode === "hybrid"
                        ? "Hybrid RRF + Rerank"
                        : searchMode === "dense"
                          ? "Dense pgvector"
                          : "BM25 keyword"}
                    </strong>
                  </span>
                  <span className="hidden sm:inline text-status-ok">● Grounded</span>
                </div>
              </div>

              {/* Inside Workspace: Sidebar + Thread + Physical Cotton Paper Folio */}
              <div className="grid grid-cols-1 lg:grid-cols-12 bg-canvas">
                {/* Compact App Rail */}
                <div className="hidden lg:flex lg:col-span-2 border-r border-subtle bg-sidebar p-3.5 flex-col justify-between">
                  <div className="space-y-3">
                    <div className="px-2 py-1 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <AskitMark className="w-4 h-4" />
                        <span className="text-[13.5px] font-medium text-ink">Askit</span>
                      </div>
                      <span className="keycap">⌘K</span>
                    </div>

                    <div className="space-y-0.5">
                      {[
                        { label: "Ask", Icon: IconAsk, active: true },
                        { label: "Documents", Icon: IconCorpus, active: false },
                        { label: "Connections", Icon: IconMCP, active: false },
                        { label: "Quality", Icon: IconEval, active: false },
                        { label: "Activity", Icon: IconObservability, active: false },
                      ].map((nav) => {
                        const Icon = nav.Icon;
                        return (
                          <div
                            key={nav.label}
                            className={`h-8 px-2.5 rounded-[8px] flex items-center gap-2 text-[12.5px] ${
                              nav.active ? "surface-active text-ink font-medium" : "text-ink-muted"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{nav.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-subtle px-1.5 space-y-1">
                    <div className="tabular text-[11px] text-ink-muted">Collection</div>
                    <div className="tabular text-[12px] text-ink truncate">{scenario.collection}</div>
                  </div>
                </div>

                {/* Center Grounded Thread */}
                <div className="lg:col-span-5 p-6 sm:p-7 border-b lg:border-b-0 lg:border-r border-subtle flex flex-col justify-between gap-6">
                  <div className="space-y-5">
                    {/* User Question */}
                    <div className="flex justify-end">
                      <div className="max-w-[92%] rounded-[12px] bg-raised border border-subtle px-3.5 py-2.5 text-[13.5px] text-ink leading-snug">
                        {scenario.question}
                      </div>
                    </div>

                    {/* Grounded Answer with Interactive Page Pins */}
                    <div className="space-y-3.5">
                      <div className="flex items-center gap-2 text-[12px] text-ink-muted">
                        <AskitMark className="w-3.5 h-3.5" />
                        <span>Answer synthesized from 2 verified sources</span>
                      </div>

                      <p className="text-[14.5px] leading-[1.72] text-ink">
                        {scenario.answerParts.map((part, idx) => (
                          <span key={idx}>
                            {part.text}
                            {part.cite && (
                              <button
                                type="button"
                                onClick={() => setActiveCite(part.cite!)}
                                className={`inline-flex items-center justify-center ml-1 mr-0.5 align-baseline px-1.5 h-[19px] rounded-[5px] tabular text-[11px] transition-colors ${
                                  activeCite === part.cite
                                    ? "bg-accent text-white font-medium"
                                    : "bg-raised border border-subtle text-ink-secondary hover:text-ink"
                                }`}
                                aria-label={`Inspect citation ${part.cite}`}
                              >
                                {part.cite}
                              </button>
                            )}
                          </span>
                        ))}
                      </p>

                      {/* Clickable Signature Folio Pills */}
                      <div className="pt-1 space-y-2">
                        <div className="tabular text-[11px] text-ink-muted">
                          Click a page citation to inspect the original passage:
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {scenario.citations.map((c) => {
                            const selected = activeCite === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setActiveCite(c.id)}
                                className={`h-7 px-2.5 rounded-[7px] inline-flex items-center gap-2 tabular text-[11.5px] border transition-all ${
                                  selected
                                    ? "bg-raised border-accent/60 text-ink shadow-[0_0_0_1px_rgba(236,72,153,0.25)]"
                                    : "bg-card border-subtle text-ink-secondary hover:text-ink hover:border-strong"
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    selected ? "bg-accent" : "bg-ink-muted"
                                  }`}
                                />
                                <span>{c.file}</span>
                                <span className="text-ink-muted">·</span>
                                <span className={selected ? "text-accent" : "text-ink-muted"}>
                                  {c.page}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Mini Verification Footer inside Thread */}
                  <div className="pt-3.5 border-t border-subtle flex items-center justify-between tabular text-[11.5px] text-ink-muted">
                    <span>Prompt-injection guard: passed</span>
                    <span>Citation match: 100%</span>
                  </div>
                </div>

                {/* Right Desk: Warm Cotton Archival Paper Folio Specimen */}
                <div className="lg:col-span-5 p-5 sm:p-7 bg-[#111113] flex flex-col justify-center relative">
                  <div className="mb-3 flex items-center justify-between tabular text-[11px] text-ink-muted">
                    <span>ORIGINAL SOURCE PAGE</span>
                    <span>
                      {inspected.method} · {inspected.score}
                    </span>
                  </div>

                  {/* Tactile Cotton Paper Sheet */}
                  <div key={`${scenarioKey}-${activeCite}`} className="paper-folio rounded-[11px] p-5 sm:p-6 space-y-4 enter-rise">
                    <div className="pb-3 border-b border-black/10 flex items-start justify-between gap-3">
                      <div>
                        <div className="tabular text-[11px] text-[#6b665e] uppercase tracking-[0.04em]">
                          {inspected.file}
                        </div>
                        <div className="text-[13.5px] font-medium text-[#171614] mt-0.5">
                          {inspected.section}
                        </div>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-[5px] bg-[#171614] text-[#f3f0e8] tabular text-[11px]">
                        {inspected.page}
                      </span>
                    </div>

                    <p className="text-[13.5px] leading-[1.72] text-[#3a3732] font-normal">
                      {inspected.quoteBefore}
                      <mark className="bg-[#ec4899]/20 text-[#141311] px-1 py-0.5 rounded-[3px] border-b-2 border-[#ec4899] font-medium">
                        {inspected.quoteHighlight}
                      </mark>
                      {inspected.quoteAfter}
                    </p>

                    <div className="pt-2 border-t border-black/10 flex items-center justify-between tabular text-[11px] text-[#6b665e]">
                      <span>Citation [{inspected.id}] verified verbatim</span>
                      <span>SHA-256 indexed</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2 — ARCHITECTURAL PIPELINE SCHEMATIC (INGESTION -> HYBRID RETRIEVAL -> VERIFIED ANSWER) */}
      <section id="pipeline" className="border-b border-subtle py-20 md:py-28">
        <div className="max-w-[1240px] mx-auto px-6 lg:px-10 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7 space-y-3">
              <div className="tabular text-[12px] text-accent">01 / Architecture</div>
              <h2 className="text-[30px] sm:text-[40px] font-normal tracking-[-0.025em] leading-[1.1] text-ink">
                Built for messy real-world documents,{" "}
                <span className="editorial-serif italic text-[#f3f0e8]">not toy text snippets.</span>
              </h2>
            </div>
            <p className="lg:col-span-5 text-[15px] leading-[1.6] text-ink-secondary">
              Every file passes through OCR, structure-aware chunking, dual dense + keyword indexing, and Cross-Encoder reranking before a single token is streamed.
            </p>
          </div>

          {/* 3-Stage Tactile Pipeline Blueprint */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Stage 1: Ingestion & Chunking */}
            <div className="surface-card p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between tabular text-[11.5px] text-ink-muted">
                  <span>STAGE 01</span>
                  <span>PDF · DOCX · CSV · MD · OCR</span>
                </div>
                <h3 className="text-[19px] font-medium tracking-[-0.015em] text-ink">
                  Structure-preserving ingestion
                </h3>
                <p className="text-[13.5px] text-ink-secondary leading-relaxed">
                  Automatic OCR recovers scanned pages while 5 chunking strategies preserve headings, tables, parent-child context and version diffs.
                </p>
              </div>

              {/* Custom Visual: Chunking Boundary Diagram */}
              <div className="rounded-[10px] bg-sidebar border border-subtle p-4 space-y-2.5">
                <div className="flex items-center justify-between tabular text-[11px]">
                  <span className="text-ink-secondary">§ 4.2 Payment Terms</span>
                  <span className="text-accent">Parent span · p.08</span>
                </div>
                <div className="pl-3 border-l-2 border-accent/60 space-y-1.5">
                  <div className="p-2 rounded-[6px] bg-card border border-subtle tabular text-[11px] text-ink-secondary flex justify-between">
                    <span>Child #14 · Net-30 invoice clause</span>
                    <span className="text-ink-muted">380 tok</span>
                  </div>
                  <div className="p-2 rounded-[6px] bg-card border border-subtle tabular text-[11px] text-ink-secondary flex justify-between">
                    <span>Child #15 · Late fee cap table</span>
                    <span className="text-ink-muted">310 tok</span>
                  </div>
                </div>
                <div className="pt-1 flex items-center justify-between tabular text-[10.5px] text-ink-muted">
                  <span>Duplicate SHA-256 skip</span>
                  <span className="text-status-ok">Incremental v2</span>
                </div>
              </div>
            </div>

            {/* Stage 2: Hybrid Retrieval & Reranking */}
            <div className="surface-card p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between tabular text-[11.5px] text-ink-muted">
                  <span>STAGE 02</span>
                  <span>PGVECTOR + BM25 + RERANK</span>
                </div>
                <h3 className="text-[19px] font-medium tracking-[-0.015em] text-ink">
                  Hybrid fusion &amp; Cross-Encoder
                </h3>
                <p className="text-[13.5px] text-ink-secondary leading-relaxed">
                  Multi-query expansion runs semantic vectors alongside exact BM25 keywords, fuses ranks with RRF, and rescores top candidates with a Cross-Encoder.
                </p>
              </div>

              {/* Custom Visual: Score Bars Comparison */}
              <div className="rounded-[10px] bg-sidebar border border-subtle p-4 space-y-3 tabular text-[11px]">
                <div className="flex items-center justify-between text-ink-muted">
                  <span>CANDIDATE PASSAGE</span>
                  <span>CROSS-ENCODER</span>
                </div>
                {[
                  { label: "Master_MSA.pdf · p.14", score: "0.96", width: "96%", active: true },
                  { label: "Pricing_Q3.docx · p.03", score: "0.93", width: "93%", active: true },
                  { label: "Archive_2023.pdf · p.19", score: "0.31", width: "31%", active: false },
                ].map((bar) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className={bar.active ? "text-ink" : "text-ink-muted line-through"}>
                        {bar.label}
                      </span>
                      <span className={bar.active ? "text-accent" : "text-ink-muted"}>{bar.score}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-card overflow-hidden">
                      <div
                        className={`h-full rounded-full ${bar.active ? "bg-accent" : "bg-white/15"}`}
                        style={{ width: bar.width }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Stage 3: Grounded Synthesis & Security */}
            <div className="surface-card p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between tabular text-[11.5px] text-ink-muted">
                  <span>STAGE 03</span>
                  <span>GUARDRAILS + ABSTENTION</span>
                </div>
                <h3 className="text-[19px] font-medium tracking-[-0.015em] text-ink">
                  Zero-trust synthesis &amp; abstention
                </h3>
                <p className="text-[13.5px] text-ink-secondary leading-relaxed">
                  Retrieved text is isolated as untrusted data, scanned for prompt injection, verified against real retrieved pages, and withheld if evidence falls short.
                </p>
              </div>

              {/* Custom Visual: Guardrail Ledger */}
              <div className="rounded-[10px] bg-sidebar border border-subtle divide-y divide-subtle tabular text-[11.5px]">
                {[
                  { check: "Prompt injection scan", state: "Blocked 0 threats", ok: true },
                  { check: "Tenant & document ACL", state: "Isolated", ok: true },
                  { check: "Citation page verification", state: "2 / 2 matched", ok: true },
                  { check: "Low-evidence abstention", state: "Armed (< 0.42)", ok: true },
                ].map((row) => (
                  <div key={row.check} className="px-3.5 py-2.5 flex items-center justify-between">
                    <span className="text-ink-secondary">{row.check}</span>
                    <span className="text-status-ok">{row.state}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3 — OFFICIAL MODEL CONTEXT PROTOCOL (MCP) SERVER & CLIENT */}
      <section id="mcp" className="border-b border-subtle py-20 md:py-28">
        <div className="max-w-[1240px] mx-auto px-6 lg:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Left Column: Narrative + Live Config Switcher */}
            <div className="lg:col-span-5 space-y-6">
              <div className="tabular text-[12px] text-accent">02 / Model Context Protocol</div>
              <h2 className="text-[30px] sm:text-[40px] font-normal tracking-[-0.025em] leading-[1.1] text-ink">
                One knowledge engine across{" "}
                <span className="editorial-serif italic text-[#f3f0e8]">every AI client you use.</span>
              </h2>
              <p className="text-[15px] leading-[1.6] text-ink-secondary">
                Askit implements the official Python MCP SDK with all three primitives — Tools, Resources and Prompts — over both Streamable HTTP and local stdio, plus a built-in client to mount external MCP servers inside your threads.
              </p>

              {/* Interactive Transport Switcher Card */}
              <div className="surface-card overflow-hidden">
                <div className="px-4 py-2.5 border-b border-subtle bg-sidebar flex items-center justify-between gap-2">
                  <SegmentedControl
                    value={mcpTransport}
                    onChange={setMcpTransport}
                    ariaLabel="MCP transport configuration"
                    size="sm"
                    options={[
                      { value: "stdio", label: "Local stdio" },
                      { value: "http", label: "Streamable HTTP" },
                    ]}
                  />
                  <button
                    type="button"
                    onClick={copySnippet}
                    className="tabular text-[11.5px] text-ink-secondary hover:text-ink px-2 py-1 rounded-[6px] hover:bg-raised transition-colors"
                  >
                    {copiedMcp ? "Copied" : "Copy JSON"}
                  </button>
                </div>
                <pre className="p-4 text-[12px] leading-[1.6] tabular text-ink overflow-x-auto m-0 bg-[#111113]">
                  <code>{mcpSnippet}</code>
                </pre>
              </div>
            </div>

            {/* Right Column: All 7 Exposed RAG Tools + Resources/Prompts */}
            <div className="lg:col-span-7 surface-card overflow-hidden">
              <div className="px-6 py-4 border-b border-subtle bg-sidebar flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <IconMCP className="w-4 h-4 text-accent" />
                  <span className="text-[14px] font-medium text-ink">askit-mcp-server</span>
                  <span className="tabular text-[11.5px] text-ink-muted">Official MCP SDK</span>
                </div>
                <div className="flex items-center gap-2 tabular text-[11.5px]">
                  <span className="px-2 py-0.5 rounded-[5px] bg-raised border border-subtle text-ink">
                    7 tools
                  </span>
                  <span className="px-2 py-0.5 rounded-[5px] bg-raised border border-subtle text-ink-secondary">
                    Resources
                  </span>
                  <span className="px-2 py-0.5 rounded-[5px] bg-raised border border-subtle text-ink-secondary">
                    Prompts
                  </span>
                </div>
              </div>

              <div className="divide-y divide-subtle">
                {[
                  {
                    tool: "hybrid_search",
                    sig: "(query, collection?, top_k=6)",
                    desc: "Fuses pgvector cosine similarity with Okapi BM25 and Cross-Encoder reranking.",
                  },
                  {
                    tool: "semantic_search",
                    sig: "(query, collection?, top_k=6)",
                    desc: "Dense vector retrieval for conceptual questions across versioned embeddings.",
                  },
                  {
                    tool: "search_documents",
                    sig: "(query, filters?)",
                    desc: "Exact keyword & metadata-filtered lookup across titles, sections and tables.",
                  },
                  {
                    tool: "get_source_citations",
                    sig: "(claim, document_ids?)",
                    desc: "Verifies any statement against verbatim page excerpts and scores grounding.",
                  },
                  {
                    tool: "retrieve_document",
                    sig: "(document_id, page_range?)",
                    desc: "Streams full parsed Markdown and page boundaries for MCP-authorized files.",
                  },
                  {
                    tool: "get_document_metadata",
                    sig: "(document_id)",
                    desc: "Returns version history, OCR flags, chunk strategy, page count and ACL tier.",
                  },
                  {
                    tool: "list_collections",
                    sig: "()",
                    desc: "Enumerates tenant-isolated document collections exposed to the client token.",
                  },
                ].map((item) => (
                  <div
                    key={item.tool}
                    className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5 hover:bg-raised/35 transition-colors"
                  >
                    <div className="tabular text-[12.5px] shrink-0">
                      <span className="text-ink font-medium">{item.tool}</span>
                      <span className="text-ink-muted">{item.sig}</span>
                    </div>
                    <p className="text-[13px] text-ink-secondary sm:text-right max-w-md">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4 — 9-METRIC RAG EVALUATION & OBSERVABILITY LEDGER */}
      <section id="evaluation" className="border-b border-subtle py-20 md:py-28">
        <div className="max-w-[1240px] mx-auto px-6 lg:px-10 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7 space-y-3">
              <div className="tabular text-[12px] text-accent">03 / Evaluation &amp; Telemetry</div>
              <h2 className="text-[30px] sm:text-[40px] font-normal tracking-[-0.025em] leading-[1.1] text-ink">
                Measured across nine retrieval &amp;{" "}
                <span className="editorial-serif italic text-[#f3f0e8]">grounding benchmarks.</span>
              </h2>
            </div>
            <p className="lg:col-span-5 text-[15px] leading-[1.6] text-ink-secondary">
              Don&apos;t guess whether chunk sizes or rerankers helped. Run built-in benchmarks across your collections and trace every millisecond from embedding to final token.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 7 Cols: All 9 Metrics Comparative Ledger */}
            <div className="lg:col-span-7 surface-card p-6 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-subtle">
                <span className="text-[14px] font-medium text-ink">9-metric Ragas &amp; IR scorecard</span>
                <div className="flex items-center gap-4 tabular text-[11.5px]">
                  <span className="inline-flex items-center gap-1.5 text-ink">
                    <span className="w-2 h-2 rounded-full bg-accent" />
                    Hybrid + Rerank
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-ink-muted">
                    <span className="w-2 h-2 rounded-full bg-white/25" />
                    Keyword baseline
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                {BENCHMARK_METRICS.map((m) => (
                  <div key={m.name} className="grid grid-cols-12 items-center gap-3 text-[13px]">
                    <div className="col-span-5 sm:col-span-4 flex items-center gap-2 truncate">
                      <span className="text-ink truncate">{m.name}</span>
                      <span className="hidden sm:inline tabular text-[10px] text-ink-muted">{m.code}</span>
                    </div>
                    <div className="col-span-5 sm:col-span-6 space-y-1">
                      <div className="h-1.5 rounded-full bg-sidebar overflow-hidden">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${m.hybrid}%` }} />
                      </div>
                      <div className="h-1 rounded-full bg-sidebar overflow-hidden">
                        <div className="h-full rounded-full bg-white/20" style={{ width: `${m.keyword}%` }} />
                      </div>
                    </div>
                    <div className="col-span-2 text-right tabular text-[12px]">
                      <span className="text-ink font-medium">{m.hybrid}%</span>
                      <span className="text-status-ok text-[11px] ml-1">+{m.hybrid - m.keyword}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right 5 Cols: Per-Query Waterfall Latency Trace + Telemetry */}
            <div className="lg:col-span-5 surface-card p-6 flex flex-col justify-between space-y-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-medium text-ink">Full-request execution trace</span>
                  <span className="tabular text-[11.5px] text-status-ok">OpenTelemetry · Redis</span>
                </div>
                <p className="text-[13.5px] text-ink-secondary leading-relaxed">
                  Inspect query rewrite, embedding, hybrid search, Cross-Encoder reranking, MCP tool calls and token consumption on every request.
                </p>
              </div>

              {/* Waterfall Span Visualization */}
              <div className="rounded-[10px] bg-sidebar border border-subtle p-4 space-y-3 tabular text-[11.5px]">
                <div className="flex items-center justify-between text-ink-muted pb-1 border-b border-subtle">
                  <span>SPAN</span>
                  <span>DURATION · 412 ms</span>
                </div>
                {[
                  { name: "query_rewrite", ms: "38 ms", left: "0%", width: "10%", color: "bg-white/35" },
                  { name: "embed_batch", ms: "44 ms", left: "10%", width: "12%", color: "bg-white/45" },
                  { name: "pgvector + bm25", ms: "62 ms", left: "22%", width: "16%", color: "bg-accent/70" },
                  { name: "cross_encoder", ms: "74 ms", left: "38%", width: "19%", color: "bg-accent" },
                  { name: "llm_stream + cite", ms: "194 ms", left: "57%", width: "43%", color: "bg-status-ok" },
                ].map((span) => (
                  <div key={span.name} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-ink-secondary">{span.name}</span>
                      <span className="text-ink">{span.ms}</span>
                    </div>
                    <div className="relative h-1.5 rounded-full bg-card overflow-hidden">
                      <div
                        className={`absolute top-0 bottom-0 rounded-full ${span.color}`}
                        style={{ left: span.left, width: span.width }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-1">
                {[
                  { k: "Redis cache", v: "Sub-15 ms hits" },
                  { k: "Observability", v: "Langfuse + OTel" },
                  { k: "Background", v: "Celery workers" },
                ].map((cell) => (
                  <div key={cell.k} className="p-3 rounded-[9px] bg-canvas border border-subtle">
                    <div className="text-[11px] text-ink-muted">{cell.k}</div>
                    <div className="tabular text-[12px] text-ink font-medium mt-0.5">{cell.v}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5 — CLOSING INVITATION */}
      <section className="py-20 md:py-24">
        <div className="max-w-[1240px] mx-auto px-6 lg:px-10">
          <div className="surface-card p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8 bg-gradient-to-b from-[#1c1c1f] to-[#151517]">
            <div className="space-y-2.5 max-w-xl">
              <h2 className="text-[28px] sm:text-[36px] font-normal tracking-[-0.025em] leading-[1.12] text-ink">
                Ready to verify every answer{" "}
                <span className="editorial-serif italic text-[#f3f0e8]">down to the page?</span>
              </h2>
              <p className="text-[15px] text-ink-secondary">
                Upload your first document collection, run a 9-metric quality benchmark, or connect Askit to your MCP client in under two minutes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link href="/signup" className="btn-primary btn-hero">
                Create free account
              </Link>
              <Link href="/login" className="btn-secondary btn-hero">
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Editorial Footer */}
      <footer className="mt-auto border-t border-subtle py-8">
        <div className="max-w-[1240px] mx-auto px-6 lg:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[13px] text-ink-muted">
          <div className="flex items-center gap-2.5">
            <AskitMark className="w-4 h-4" />
            <span className="text-ink font-medium">Askit</span>
            <span>·</span>
            <span>Verifiable Document RAG &amp; Model Context Protocol</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#specimen" className="hover:text-ink transition-colors">
              Citations
            </a>
            <a href="#mcp" className="hover:text-ink transition-colors">
              MCP
            </a>
            <a href="#evaluation" className="hover:text-ink transition-colors">
              Benchmarks
            </a>
            <Link href="/login" className="hover:text-ink transition-colors">
              Log in
            </Link>
            <Link href="/signup" className="text-ink hover:underline underline-offset-4">
              Open workspace
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
