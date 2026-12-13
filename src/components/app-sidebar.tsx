"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";
import { AskitMark } from "@/components/brand";

type Chat = { id: string; title: string; updated_at: string };

export function AppSidebar({ user, chats }: { user: User; chats: Chat[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentChatId = searchParams.get("chatId");
  const supabase = createClient();

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => setIsOpen(window.innerWidth >= 1024);
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);

  const filteredChats = chats
    .filter((c) => !deletedIds.has(c.id))
    .filter((c) => (c.title || "New chat").toLowerCase().includes(searchQuery.toLowerCase()));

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
          className="fixed top-4 left-4 z-40 lg:hidden p-2 rounded-xl border border-subtle bg-panel/90 text-ink-secondary hover:text-ink backdrop-blur-md"
          aria-label="Open sidebar"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <aside className="hidden lg:flex w-[52px] shrink-0 border-r border-subtle bg-panel flex-col items-center py-4 gap-3">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="p-2 rounded-xl text-ink-secondary hover:text-ink hover:bg-hover transition-colors"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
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

      <aside className="fixed lg:relative z-50 lg:z-auto w-[264px] shrink-0 border-r border-subtle bg-panel flex flex-col h-full">
        {/* Brand Row */}
        <div className="px-4 pt-5 pb-3 flex items-center justify-between">
          <Link
            href="/app"
            onClick={() => window.dispatchEvent(new CustomEvent("reset-chat"))}
            className="inline-flex items-center gap-2.5 text-ink font-semibold tracking-tight"
          >
            <AskitMark className="w-5 h-5" />
            <span className="text-base font-semibold">Askit</span>
          </Link>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-hover transition-colors"
            aria-label="Collapse sidebar"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
            </svg>
          </button>
        </div>

        {/* New Chat + Search */}
        <div className="px-3 pb-3 space-y-2">
          <Link
            href="/app"
            onClick={() => window.dispatchEvent(new CustomEvent("reset-chat"))}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface hover:bg-hover border border-subtle hover:border-strong text-ink text-xs font-medium transition-colors w-full"
          >
            <svg className="w-3.5 h-3.5 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" d="M12 5v14M5 12h14" />
            </svg>
            New chat
          </Link>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats..."
            className="field-input py-1.5 px-3 text-xs rounded-xl"
          />
        </div>

        {/* Recent Chats */}
        <div className="flex-1 min-h-0 flex flex-col px-2.5 pb-2 gap-1">
          <div className="px-2 py-1 text-[11px] font-medium text-ink-muted">Recent</div>

          <div className="flex-1 overflow-y-auto space-y-0.5 pr-0.5">
            {filteredChats.length === 0 ? (
              <p className="text-xs text-ink-muted px-2 py-6 text-center">
                {searchQuery ? "No matching chats" : "No chats yet"}
              </p>
            ) : (
              filteredChats.map((chat) => {
                const isCurrent = pathname === "/app" && currentChatId === chat.id;
                const isRenaming = renamingId === chat.id;
                return (
                  <Link
                    key={chat.id}
                    href={`/app?chatId=${chat.id}`}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors ${
                      isCurrent
                        ? "bg-surface text-ink font-medium border border-strong"
                        : "text-ink-secondary hover:text-ink hover:bg-white/[0.04] border border-transparent"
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
                        className="bg-transparent outline-none text-xs text-ink flex-1 min-w-0"
                      />
                    ) : (
                      <span className="truncate flex-1 min-w-0">{chat.title || "New chat"}</span>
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
                        className="p-1 rounded-md hover:bg-hover text-ink-muted hover:text-ink"
                        aria-label="Rename chat"
                      >
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => deleteChat(e, chat.id)}
                        className="p-1 rounded-md hover:bg-hover text-ink-muted hover:text-status-err"
                        aria-label="Delete chat"
                      >
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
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

        {/* Account Footer */}
        <div className="p-3 border-t border-subtle">
          <div className="p-2.5 rounded-xl bg-surface border border-subtle flex items-center gap-2.5">
            {user.user_metadata?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.user_metadata.avatar_url}
                alt=""
                className="w-7 h-7 rounded-full shrink-0 object-cover"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-hover border border-strong flex items-center justify-center text-ink text-xs font-semibold shrink-0">
                {(user.email ?? "A")[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-ink truncate">
                {user.user_metadata?.full_name ?? user.email?.split("@")[0] ?? "User"}
              </p>
              <p className="text-[11px] text-ink-muted truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="p-1.5 rounded-lg text-ink-muted hover:text-status-err hover:bg-hover transition-colors"
              title="Sign out"
              aria-label="Sign out"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 17l5-5-5-5M21 12H9m4 9H5a2 2 0 01-2-2V5a2 2 0 012-2h8" />
              </svg>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
