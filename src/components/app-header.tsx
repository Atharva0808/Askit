"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import {
  IconAsk,
  IconCorpus,
  IconEval,
  IconMCP,
  IconObservability,
} from "@/components/brand";

const CONTEXT_META: Record<string, { label: string; Icon: typeof IconAsk }> = {
  "/app": { label: "Ask", Icon: IconAsk },
  "/app/documents": { label: "Documents", Icon: IconCorpus },
  "/app/mcp": { label: "Connections", Icon: IconMCP },
  "/app/eval": { label: "Quality", Icon: IconEval },
  "/app/observability": { label: "Activity", Icon: IconObservability },
};

export function AppHeader({ user }: { user: User }) {
  const pathname = usePathname();
  const current = CONTEXT_META[pathname] ?? CONTEXT_META["/app"];
  const Icon = current.Icon;
  const displayName = user.user_metadata?.full_name ?? user.email?.split("@")[0] ?? "Account";

  return (
    <header className="h-14 shrink-0 px-6 lg:px-8 flex items-center justify-between border-b border-subtle bg-canvas">
      <div className="flex items-center gap-2.5 pl-9 lg:pl-0">
        <Icon className="w-4 h-4 text-ink-muted" />
        <span className="text-[14px] font-medium text-ink">{current.label}</span>
      </div>

      <div className="flex items-center gap-2.5">
        {pathname === "/app" && (
          <Link href="/app/documents" className="btn-secondary h-8 px-3 text-[12px]">
            Upload files
          </Link>
        )}
        <div className="hidden sm:inline-flex items-center gap-2 h-8 px-2.5 rounded-[8px] border border-subtle bg-card text-[12px] text-ink-secondary">
          <span className="w-5 h-5 rounded-full bg-raised flex items-center justify-center text-[11px] text-ink font-medium">
            {displayName[0].toUpperCase()}
          </span>
          <span className="max-w-[120px] truncate">{displayName}</span>
        </div>
      </div>
    </header>
  );
}
