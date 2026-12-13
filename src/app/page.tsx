"use client";

import { useState } from "react";
import Link from "next/link";
import { AskitMark } from "@/components/brand";

type CiteKey = 1 | 2;

const SOURCES: Record<
  CiteKey,
  {
    file: string;
    page: string;
    heading: string;
    before: string;
    highlight: string;
    after: string;
  }
> = {
  1: {
    file: "Enterprise_MSA_2026.pdf",
    page: "Page 14",
    heading: "Section 8.2 — Renewal & Notice",
    before: "Subscriptions renew automatically for 12-month terms ",
    highlight: "unless written notice is given at least 45 days before the renewal date",
    after: ".",
  },
  2: {
    file: "Pricing_Schedule.docx",
    page: "Page 3",
    heading: "Schedule B — Annual Cap",
    before: "For active plans, ",
    highlight: "renewal price increases are capped at 5% per year",
    after: " when seat count stays unchanged.",
  },
};

export default function LandingPage() {
  const [selectedCite, setSelectedCite] = useState<CiteKey>(1);
  const source = SOURCES[selectedCite];

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Minimal Navigation */}
      <header className="max-w-[1040px] w-full mx-auto px-6 h-20 flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2.5 text-ink">
          <AskitMark className="w-5 h-5" />
          <span className="text-[16px] font-medium tracking-[-0.015em]">Askit</span>
        </Link>

        <div className="flex items-center gap-5">
          <Link
            href="/login"
            className="text-[13.5px] text-ink-secondary hover:text-ink transition-colors"
          >
            Log in
          </Link>
          <Link href="/signup" className="btn-primary">
            Get started
          </Link>
        </div>
      </header>

      {/* Calm, Spacious Hero */}
      <main className="flex-1">
        <section className="max-w-[1040px] mx-auto px-6 pt-14 sm:pt-20 pb-20">
          <div className="max-w-[620px] mx-auto text-center space-y-5">
            <h1 className="text-[36px] sm:text-[50px] font-medium tracking-[-0.03em] leading-[1.08] text-ink">
              Ask your documents.
              <br />
              See the exact page.
            </h1>

            <p className="text-[16px] sm:text-[17px] leading-[1.6] text-ink-secondary max-w-[480px] mx-auto">
              Upload PDFs and docs, get clear answers backed by real page citations, and connect your files to any MCP client.
            </p>

            <div className="pt-2 flex items-center justify-center gap-3">
              <Link href="/signup" className="btn-primary btn-hero">
                Start for free
              </Link>
              <Link href="/login" className="btn-secondary btn-hero">
                Sign in
              </Link>
            </div>
          </div>

          {/* Clean, Calm Product Window */}
          <div className="mt-14 sm:mt-16 rounded-[16px] border border-subtle bg-sidebar shadow-[0_24px_70px_rgba(0,0,0,0.45)] overflow-hidden">
            {/* Minimal Window Bar */}
            <div className="h-10 px-4 border-b border-subtle flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-white/[0.12]" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/[0.12]" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/[0.12]" />
              </div>
              <span className="text-[12px] text-ink-muted">Ask</span>
              <span className="w-10" />
            </div>

            {/* Quiet Two-Column Answer + Cited Page */}
            <div className="grid grid-cols-1 md:grid-cols-12 bg-canvas">
              {/* Left: Question & Answer */}
              <div className="md:col-span-7 p-6 sm:p-9 border-b md:border-b-0 md:border-r border-subtle space-y-6">
                <div className="flex justify-end">
                  <div className="rounded-[12px] bg-raised border border-subtle px-4 py-2.5 text-[13.5px] text-ink">
                    What are our renewal notice days and annual price cap?
                  </div>
                </div>

                <div className="space-y-4">
                  <p className="text-[15px] leading-[1.72] text-ink">
                    Your agreement renews automatically every 12 months unless you send written notice at least 45 days early
                    <button
                      type="button"
                      onClick={() => setSelectedCite(1)}
                      className={`inline-flex items-center justify-center ml-1.5 mr-0.5 px-1.5 h-[19px] rounded-[5px] tabular text-[11px] transition-colors ${
                        selectedCite === 1
                          ? "bg-accent text-white font-medium"
                          : "bg-raised text-ink-secondary hover:text-ink"
                      }`}
                    >
                      1
                    </button>
                    . Renewal price increases cannot exceed 5% per year
                    <button
                      type="button"
                      onClick={() => setSelectedCite(2)}
                      className={`inline-flex items-center justify-center ml-1.5 mr-0.5 px-1.5 h-[19px] rounded-[5px] tabular text-[11px] transition-colors ${
                        selectedCite === 2
                          ? "bg-accent text-white font-medium"
                          : "bg-raised text-ink-secondary hover:text-ink"
                      }`}
                    >
                      2
                    </button>
                    .
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {([1, 2] as const).map((id) => {
                      const item = SOURCES[id];
                      const active = selectedCite === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setSelectedCite(id)}
                          className={`folio-tag ${
                            active ? "border-accent/50 bg-raised text-ink" : ""
                          }`}
                        >
                          <span className="folio-tag-dot" />
                          <span className="font-sans">{item.file}</span>
                          <span className="text-ink-muted">{item.page}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Clean Cited Page Card */}
              <div className="md:col-span-5 p-6 sm:p-9 bg-sidebar/60 flex flex-col justify-center">
                <div key={selectedCite} className="surface-card p-5 space-y-3 enter-rise">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-ink truncate">
                      {source.file}
                    </span>
                    <span className="tabular text-[11.5px] text-accent shrink-0">
                      {source.page}
                    </span>
                  </div>

                  <div className="text-[12px] text-ink-muted">{source.heading}</div>

                  <p className="text-[13.5px] leading-[1.68] text-ink-secondary pt-1">
                    &ldquo;{source.before}
                    <span className="text-ink bg-accent/15 px-1 py-0.5 rounded-[4px]">{source.highlight}</span>{source.after}&rdquo;
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three Calm, Minimal Pillars — No Clutter, No Jargon */}
        <section className="border-t border-subtle py-20">
          <div className="max-w-[1040px] mx-auto px-6 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="surface-card p-6 space-y-2">
              <h2 className="text-[16px] font-medium text-ink">Reads real files</h2>
              <p className="text-[14px] leading-[1.6] text-ink-secondary">
                Drop PDFs, scanned pages, Word docs, CSVs or Markdown. Headings, tables and page numbers stay intact.
              </p>
            </div>

            <div className="surface-card p-6 space-y-2">
              <h2 className="text-[16px] font-medium text-ink">Grounded answers only</h2>
              <p className="text-[14px] leading-[1.6] text-ink-secondary">
                Combines semantic and keyword search, checks every citation, and tells you honestly when an answer isn&apos;t in your files.
              </p>
            </div>

            <div className="surface-card p-6 space-y-2">
              <h2 className="text-[16px] font-medium text-ink">Works with MCP</h2>
              <p className="text-[14px] leading-[1.6] text-ink-secondary">
                Connect external MCP tools into your chats, or share selected collections directly with Claude and Cursor.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-subtle py-8">
        <div className="max-w-[1040px] mx-auto px-6 flex items-center justify-between text-[13px] text-ink-muted">
          <div className="flex items-center gap-2">
            <AskitMark className="w-4 h-4" />
            <span className="text-ink-secondary">Askit</span>
          </div>
          <div className="flex items-center gap-5">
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
