"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";
import {
  AskitMark,
  IconAsk,
  IconCorpus,
  IconEval,
  IconMCP,
  IconObservability,
} from "@/components/brand";

type Chat = { id: string; title: string; updated_at: string };

const NAV_ITEMS = [
  { href: "/app", label: "Ask", Icon: IconAsk },
  { href: "/app/documents", label: "Documents", Icon: IconCorpus },
  { href: "/app/mcp", label: "Connections", Icon: IconMCP },
  { href: "/app/eval", label: "Quality", Icon: IconEval },
  { href: "/app/observability", label: "Activity", Icon: IconObservability },
];

export function AppSidebar({ user, chats }: { user: User; chats: Chat[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentChatId = searchParams.get("chatId");
  const supabase = createClient();

  const [isOpen, setIsOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOpen(window.innerWidth >= 1024);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen(true);
        setTimeout(() => searchRef.current?.focus(), 40);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filteredChats = chats
    .filter((c) => !deletedIds.has(c.id))
    .filter((c) => (c.title || "Untitled").toLowerCase().includes(searchQuery.toLowerCase()));

  async function signOut() {
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  async function deleteChat(e: React.MouseEvent, id: string) {
    e.preventDefault();
    e.stopPropagation();
    setDeletedIds((prev) => new Set(prev).add(id));
    if (currentChatId === id) router.push("/app");
    try {
      const res = await fetch(`/api/chats/${id}`, { method: "DELETE" });
      if (res.ok) router.refresh();
    } catch {
      /* ignore */
    }
  }

  async function saveRename(id: string) {
    const title = renameVal.trim();
    setRenamingId(null);
    if (!title) return;
    try {
      const res = await fetch(`/api/chats/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (res.ok) router.refresh();
    } catch {
      /* ignore */
    }
  }

  if (!isOpen) {
    return (
      <>
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed top-3 left-3 z-40 lg:hidden h-9 w-9 rounded-lg border border-subtle bg-sidebar flex items-center justify-center text-ink-secondary hover:text-ink"
          aria-label="Open navigation"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="3" y="4" width="18" height="16" rx="2.5" />
            <path d="M9 4v16" />
          </svg>
        </button>
        <aside className="hidden lg:flex w-14 shrink-0 border-r border-subtle bg-sidebar flex-col items-center py-4 gap-2">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="h-9 w-9 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-card transition-colors"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <AskitMark className="w-5 h-5" />
          </button>
          <div className="w-6 border-t border-subtle my-1" />
          {NAV_ITEMS.map(({ href, label, Icon }) => {
            const active = pathname === href && !currentChatId;
            return (
              <Link
                key={href}
                href={href}
                title={label}
                className={`h-9 w-9 rounded-lg flex items-center justify-center transition-colors ${
                  active ? "surface-active text-ink" : "text-ink-muted hover:text-ink hover:bg-card"
                }`}
              >
                <Icon className="w-4 h-4" />
              </Link>
            );
          })}
        </aside>
      </>
    );
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-40 lg:hidden"
        onClick={() => setIsOpen(false)}
      />

      <aside className="fixed lg:relative z-50 lg:z-auto w-[252px] shrink-0 border-r border-subtle bg-sidebar flex flex-col h-full select-none">
        {/* Brand Row (16px padding, exact 4px grid) */}
        <div className="px-4 pt-4 pb-3 flex items-center justify-between">
          <Link
            href="/app"
            onClick={() => window.dispatchEvent(new CustomEvent("reset-chat"))}
            className="inline-flex items-center gap-2.5 text-ink"
          >
            <AskitMark className="w-5 h-5 shrink-0" />
            <span className="text-[16px] font-medium tracking-tight leading-none">Askit</span>
          </Link>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="h-7 w-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-card transition-colors"
            aria-label="Collapse sidebar"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="4" width="18" height="16" rx="2.5" />
              <path d="M9 4v16" />
            </svg>
          </button>
        </div>

        {/* Search Input with Keycaps */}
        <div className="px-4 pb-4">
          <div className="relative flex items-center">
            <svg
              className="w-3.5 h-3.5 text-ink-muted absolute left-3 pointer-events-none"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
            </svg>
            <input
              ref={searchRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              className="w-full h-9 pl-8 pr-14 rounded-[9px] bg-card border border-subtle text-[13px] text-ink placeholder-ink-muted focus:outline-none focus:border-strong transition-colors"
            />
            <div className="absolute right-2 flex items-center gap-1 pointer-events-none">
              <span className="keycap">⌘</span>
              <span className="keycap">K</span>
            </div>
          </div>
        </div>

        {/* Primary Navigation */}
        <div className="px-3 pt-4 pb-3 border-t border-subtle">
          <div className="px-2.5 pb-2 tabular text-[12px] text-ink-muted">Navigation</div>
          <nav className="space-y-1" aria-label="Main navigation">
            {NAV_ITEMS.map(({ href, label, Icon }) => {
              const active = pathname === href && (href !== "/app" || !currentChatId);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => {
                    if (href === "/app") window.dispatchEvent(new CustomEvent("reset-chat"));
                  }}
                  className={`h-9 px-2.5 rounded-[9px] flex items-center gap-2.5 text-[14px] transition-colors ${
                    active
                      ? "surface-active text-ink font-medium"
                      : "text-ink-secondary hover:text-ink hover:bg-card border border-transparent"
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? "text-ink" : "text-ink-muted"}`} />
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Recent Threads */}
        <div className="flex-1 min-h-0 flex flex-col px-3 pt-4 pb-2 border-t border-subtle">
          <div className="px-2.5 pb-2 flex items-center justify-between">
            <span className="tabular text-[12px] text-ink-muted">Threads</span>
            <Link
              href="/app"
              onClick={() => window.dispatchEvent(new CustomEvent("reset-chat"))}
              className="h-5 px-1.5 rounded text-[12px] text-ink-muted hover:text-ink hover:bg-card transition-colors inline-flex items-center"
              title="New thread"
            >
              + New
            </Link>
          </div>

          <div className="flex-1 overflow-y-auto space-y-0.5 pr-0.5">
            {filteredChats.length === 0 ? (
              <p className="px-2.5 py-3 text-[13px] text-ink-muted">
                {searchQuery ? "No matches" : "No threads yet"}
              </p>
            ) : (
              filteredChats.map((chat) => {
                const isCurrent = pathname === "/app" && currentChatId === chat.id;
                const isRenaming = renamingId === chat.id;
                return (
                  <Link
                    key={chat.id}
                    href={`/app?chatId=${chat.id}`}
                    className={`group h-8 px-2.5 rounded-[8px] flex items-center justify-between gap-2 text-[13px] transition-colors ${
                      isCurrent
                        ? "surface-active text-ink font-medium"
                        : "text-ink-secondary hover:text-ink hover:bg-card border border-transparent"
                    }`}
                  >
                    {isRenaming ? (
                      <input
                        autoFocus
                        value={renameVal}
                        onChange={(e) => setRenameVal(e.target.value)}
                        onBlur={() => saveRename(chat.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveRename(chat.id);
                          } else if (e.key === "Escape") {
                            setRenamingId(null);
                          }
                        }}
                        onClick={(e) => e.preventDefault()}
                        className="bg-transparent outline-none text-[13px] text-ink flex-1 min-w-0"
                      />
                    ) : (
                      <span className="truncate flex-1 min-w-0">{chat.title || "Untitled"}</span>
                    )}

                    <span className="shrink-0 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setRenamingId(chat.id);
                          setRenameVal(chat.title || "");
                        }}
                        className="p-1 rounded hover:bg-raised text-ink-muted hover:text-ink"
                        aria-label="Rename"
                      >
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                          <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => deleteChat(e, chat.id)}
                        className="p-1 rounded hover:bg-raised text-ink-muted hover:text-status-err"
                        aria-label="Delete"
                      >
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                          <path d="M3 6h18M8 6V4h8v2m-9 0v14h10V6" />
                        </svg>
                      </button>
                    </span>
                  </Link>
                );
              })
            )}
          </div>
        </div>

        {/* Quiet User Footer */}
        <div className="p-3 border-t border-subtle flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-raised border border-subtle flex items-center justify-center text-[12px] font-medium text-ink shrink-0">
              {(user.user_metadata?.full_name ?? user.email ?? "A")[0].toUpperCase()}
            </div>
            <span className="text-[13px] font-medium text-ink truncate">
              {user.user_metadata?.full_name ?? user.email?.split("@")[0] ?? "Account"}
            </span>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="h-7 w-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-card transition-colors shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M16 17l5-5-5-5M21 12H9m4 9H5a2 2 0 01-2-2V5a2 2 0 012-2h8" />
            </svg>
          </button>
        </div>
      </aside>
    </>
  );
}
