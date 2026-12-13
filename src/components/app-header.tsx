"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  IconAsk,
  IconCorpus,
  IconEval,
  IconMCP,
  IconObservability,
} from "@/components/brand";

const NAV_LINKS = [
  { href: "/app", label: "Chat", Icon: IconAsk },
  { href: "/app/documents", label: "Documents", Icon: IconCorpus },
  { href: "/app/mcp", label: "MCP", Icon: IconMCP },
  { href: "/app/eval", label: "Evaluate", Icon: IconEval },
  { href: "/app/observability", label: "Insights", Icon: IconObservability },
];

export function AppHeader({ user }: { user: User }) {
  const pathname = usePathname();
  const [modelName, setModelName] = useState("GPT-OSS 120B");

  useEffect(() => {
    let active = true;
    fetch("/api/engine/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.providers?.groq_model) return;
        const raw = String(data.providers.groq_model);
        setModelName(raw.includes("gpt-oss-120b") ? "GPT-OSS 120B" : raw);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const firstName = user.user_metadata?.full_name?.split(" ")[0];

  return (
    <div className="pointer-events-none absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-30 w-full max-w-3xl px-3 sm:px-4">
      <header className="pointer-events-auto h-11 rounded-2xl border border-subtle bg-[#0f0f12]/90 backdrop-blur-md px-3 sm:px-4 flex items-center justify-between gap-2 shadow-lg">
        <div className="flex items-center gap-2.5 min-w-0 pl-8 lg:pl-0">
          <span className="text-xs sm:text-sm font-semibold text-ink tracking-tight truncate">
            {firstName ? `Hi, ${firstName}` : "Askit"}
          </span>
          <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md bg-surface border border-subtle text-[11px] font-mono text-ink-secondary shrink-0">
            {modelName}
          </span>
        </div>

        <nav className="flex items-center gap-0.5 sm:gap-1 shrink-0" aria-label="Primary navigation">
          {NAV_LINKS.map(({ href, label, Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                prefetch={true}
                title={label}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  active
                    ? "bg-white/[0.09] text-ink border border-white/[0.12]"
                    : "text-ink-secondary hover:text-ink hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? "text-accent" : ""}`} />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            );
          })}
        </nav>
      </header>
    </div>
  );
}
