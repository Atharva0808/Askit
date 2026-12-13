"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MarkdownRenderer } from "./markdown-renderer";
import { AskitMark, IconCorpus, IconMCP, IconShield } from "./brand";

type Citation = {
  citation_id: number;
  chunk_id: string;
  document_id: string;
  document_name: string;
  collection: string;
  page_number: number;
  section_title: string;
  excerpt: string;
  dense_score: number;
  bm25_score: number;
  rrf_score: number;
  rerank_score: number;
  verified: boolean;
};

type PipelineTimings = {
  query_rewrite_ms: number;
  embedding_ms: number;
  retrieval_ms: number;
  reranking_ms: number;
  compression_ms: number;
  mcp_ms: number;
  llm_ms: number;
  total_ms: number;
};

type MessageMeta = {
  trace_id: string;
  abstained?: boolean;
  abstention_reason?: string | null;
  rewritten_query?: string;
  expanded_queries?: string[];
  citations: Citation[];
  mcp_calls?: Array<{ server?: string; tool: string; arguments?: Record<string, unknown>; output?: unknown }>;
  security_flags?: string[];
  cache_hit?: boolean;
  timings?: PipelineTimings;
  token_usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};

type ThreadMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: MessageMeta;
};

type CollectionItem = { name: string; document_count: number; chunk_count: number };

const STARTER_PROMPTS = [
  {
    label: "Summarize my documents",
    prompt: "Summarize the core findings across my indexed documents with page citations.",
  },
  {
    label: "Compare key details",
    prompt: "Compare important facts and numbers across my documents and highlight any gaps.",
  },
  {
    label: "Extract cited specs",
    prompt: "Extract key specifications from my knowledge base with exact page references.",
  },
  {
    label: "Check MCP tools",
    prompt: "List my indexed collections and summarize what knowledge is currently available.",
  },
];

export function Chat({ initialChatId }: { initialChatId: string | null }) {
  const router = useRouter();
  const [chatId, setChatId] = useState<string | null>(initialChatId);
  const chatIdRef = useRef<string | null>(initialChatId);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [loadingThread, setLoadingThread] = useState(Boolean(initialChatId));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Retrieval options (tucked inside a clean popover in the composer)
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [selectedCollection, setSelectedCollection] = useState("all");
  const [retrievalMode, setRetrievalMode] = useState<"hybrid" | "dense" | "bm25">("hybrid");
  const [topK, setTopK] = useState(6);
  const [enableMultiQuery, setEnableMultiQuery] = useState(true);
  const [enableRerank, setEnableRerank] = useState(true);
  const [enableCompression, setEnableCompression] = useState(true);
  const [enableMcpTools, setEnableMcpTools] = useState(true);
  const [strictAbstention, setStrictAbstention] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // On-demand slide-over Evidence & Trace drawer (closed by default)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"citations" | "trace">("citations");
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [highlightedCitationId, setHighlightedCitationId] = useState<number | null>(null);
  const [quickIngesting, setQuickIngesting] = useState(false);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const quickFileRef = useRef<HTMLInputElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);

  const loadCollections = useCallback(() => {
    fetch("/api/engine/collections")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.collections) setCollections(data.collections);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadCollections();
  }, [loadCollections]);

  useEffect(() => {
    chatIdRef.current = chatId;
  }, [chatId]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    }
    if (settingsOpen) {
      document.addEventListener("mousedown", handleOutside);
      return () => document.removeEventListener("mousedown", handleOutside);
    }
  }, [settingsOpen]);

  const resetThread = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setMessages([]);
    setInput("");
    setErrorMsg(null);
    setChatId(null);
    chatIdRef.current = null;
    setSelectedMessageId(null);
    setDrawerOpen(false);
    setLoadingThread(false);
  }, []);

  useEffect(() => {
    const onReset = () => resetThread();
    window.addEventListener("reset-chat", onReset);
    return () => window.removeEventListener("reset-chat", onReset);
  }, [resetThread]);

  useEffect(() => {
    if (!initialChatId) {
      if (chatIdRef.current && messages.length === 0) resetThread();
      setLoadingThread(false);
      return;
    }
    if (initialChatId === chatIdRef.current && messages.length > 0) return;

    setChatId(initialChatId);
    chatIdRef.current = initialChatId;
    setLoadingThread(true);
    let cancelled = false;

    fetch(`/api/chats/${initialChatId}/messages`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: Array<{ id: string; role: "user" | "assistant"; content: string }>) => {
        if (cancelled || !Array.isArray(rows)) return;
        setMessages(
          rows
            .filter((m) => m.role === "user" || m.role === "assistant")
            .map((m) => ({ id: m.id, role: m.role, content: m.content }))
        );
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingThread(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialChatId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleQuickUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setQuickIngesting(true);
    setQuickNotice(null);
    setErrorMsg(null);

    const fd = new FormData();
    fd.set("file", file);
    fd.set("name", file.name);
    fd.set("collection", selectedCollection === "all" ? "default" : selectedCollection);
    fd.set("chunk_strategy", "structure_aware");
    fd.set("background", "false");

    try {
      const res = await fetch("/api/engine/documents/ingest", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Failed to ingest document");
      setQuickNotice(
        data.duplicate
          ? data.message
          : `Added "${file.name}" (${data.chunk_count} chunks indexed).`
      );
      loadCollections();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setQuickIngesting(false);
    }
  }

  async function submitQuery(overrideText?: string) {
    const q = (overrideText ?? input).trim();
    if (!q || isStreaming) return;

    setErrorMsg(null);
    setQuickNotice(null);
    setSettingsOpen(false);
    setInput("");

    if (!chatIdRef.current) {
      try {
        const res = await fetch("/api/chats", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        if (res.ok) {
          const created = await res.json();
          if (created?.id) {
            chatIdRef.current = created.id;
            setChatId(created.id);
            window.history.replaceState(null, "", `/app?chatId=${created.id}`);
          }
        }
      } catch {
        /* local mode */
      }
    }

    const userMsg: ThreadMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: q,
    };
    const assistantId = `a-${Date.now()}`;
    const assistantPlaceholder: ThreadMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      meta: { trace_id: "pending", citations: [] },
    };

    const historyPayload = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setSelectedMessageId(assistantId);
    setIsStreaming(true);

    if (chatIdRef.current) {
      fetch(`/api/chats/${chatIdRef.current}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "user", content: q, title: q.slice(0, 56) }),
      }).catch(() => {});
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/engine/rag/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          query: q,
          history: historyPayload,
          retrieval_mode: retrievalMode,
          top_k: topK,
          enable_query_rewrite: true,
          enable_multi_query: enableMultiQuery,
          enable_reranking: enableRerank,
          enable_compression: enableCompression,
          enable_mcp_tools: enableMcpTools,
          strict_abstention: strictAbstention,
          filters: {
            collection: selectedCollection === "all" ? null : selectedCollection,
          },
          stream: true,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || errData.error || `Server error (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalAnswer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith("data: ")) continue;
          try {
            const payload = JSON.parse(line.slice(6));
            if (payload.type === "meta") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        meta: {
                          trace_id: payload.trace_id,
                          rewritten_query: payload.rewritten_query,
                          expanded_queries: payload.expanded_queries,
                          citations: payload.citations || [],
                          mcp_calls: payload.mcp_calls || [],
                        },
                      }
                    : m
                )
              );
            } else if (payload.type === "token" && payload.delta) {
              finalAnswer += payload.delta;
              const snap = finalAnswer;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, content: snap } : m))
              );
            } else if (payload.type === "done" && payload.response) {
              const r = payload.response;
              finalAnswer = r.answer || finalAnswer;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content: r.answer,
                        meta: {
                          trace_id: r.trace_id,
                          abstained: r.abstained,
                          abstention_reason: r.abstention_reason,
                          rewritten_query: r.rewritten_query,
                          expanded_queries: r.expanded_queries,
                          citations: r.citations || [],
                          mcp_calls: r.mcp_calls || [],
                          security_flags: r.security_flags || [],
                          cache_hit: r.cache_hit,
                          timings: r.timings,
                          token_usage: r.token_usage,
                        },
                      }
                    : m
                )
              );
            }
          } catch {
            /* ignore partial chunk */
          }
        }
      }

      if (chatIdRef.current && finalAnswer.trim()) {
        fetch(`/api/chats/${chatIdRef.current}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "assistant", content: finalAnswer }),
        })
          .then(() => router.refresh())
          .catch(() => {});
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        const msg = err instanceof Error ? err.message : "Query execution failed";
        setErrorMsg(msg);
        setMessages((prev) => prev.filter((m) => !(m.id === assistantId && !m.content)));
      }
    } finally {
      setIsStreaming(false);
    }
  }

  const totalIndexedDocs = collections.reduce((acc, c) => acc + c.document_count, 0);
  const inspectedMessage =
    messages.find((m) => m.id === selectedMessageId && m.role === "assistant") ??
    [...messages].reverse().find((m) => m.role === "assistant");

  return (
    <div className="h-full flex flex-col bg-canvas relative overflow-hidden">
      {/* Main Conversation Stream */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-20 sm:pt-24 pb-36">
        <div className="max-w-3xl mx-auto w-full min-h-full flex flex-col">
          {loadingThread ? (
            <div className="space-y-4 py-12">
              <div className="h-4 w-44 bg-surface rounded-lg animate-pulse" />
              <div className="h-24 w-full bg-panel border border-subtle rounded-2xl animate-pulse" />
            </div>
          ) : messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <AskitMark className="w-12 h-12 sm:w-14 sm:h-14 mb-5" />
              <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-ink mb-2.5">
                How can I help you today?
              </h1>
              <p className="text-sm text-ink-secondary max-w-md mb-8 leading-relaxed">
                Ask questions grounded in your indexed documents and connected MCP servers with page-level citations.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-lg">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => submitQuery(item.prompt)}
                    className="px-4 py-3.5 rounded-2xl border border-subtle bg-panel hover:bg-surface hover:border-strong text-left transition-colors"
                  >
                    <div className="text-xs font-medium text-ink">{item.label}</div>
                    <div className="text-[11px] text-ink-muted mt-0.5 line-clamp-1">{item.prompt}</div>
                  </button>
                ))}
              </div>

              {totalIndexedDocs > 0 && (
                <p className="tabular text-[11px] text-ink-muted mt-6">
                  {totalIndexedDocs} {totalIndexedDocs === 1 ? "document" : "documents"} ready for retrieval
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {messages.map((msg) => {
                if (msg.role === "user") {
                  return (
                    <div key={msg.id} className="flex justify-end enter-rise">
                      <div className="max-w-xl rounded-2xl bg-surface border border-subtle px-4 py-2.5 text-sm text-ink">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const meta = msg.meta;
                const citations = meta?.citations ?? [];

                return (
                  <article key={msg.id} className="space-y-3 enter-rise">
                    {msg.content ? (
                      <MarkdownRenderer content={msg.content} />
                    ) : (
                      <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-panel border border-subtle text-xs text-ink-secondary">
                        <AskitMark className="w-3.5 h-3.5 animate-spin" />
                        <span>Retrieving context and verifying citations...</span>
                      </div>
                    )}

                    {/* Clean Citation & Grounding Footer */}
                    {(citations.length > 0 || meta?.timings || meta?.abstained || (meta?.security_flags?.length ?? 0) > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {meta?.abstained && (
                          <span className="px-2.5 py-1 rounded-full bg-[var(--status-warn-tint)] text-status-warn text-[11px] font-medium">
                            Abstained · Insufficient evidence
                          </span>
                        )}

                        {meta?.security_flags && meta.security_flags.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--status-err-tint)] text-status-err text-[11px]">
                            <IconShield className="w-3 h-3" />
                            Security guard active
                          </span>
                        )}

                        {citations.map((cit) => (
                          <button
                            key={cit.chunk_id}
                            type="button"
                            onClick={() => {
                              setSelectedMessageId(msg.id);
                              setHighlightedCitationId(cit.citation_id);
                              setDrawerTab("citations");
                              setDrawerOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-subtle bg-panel hover:bg-surface hover:border-strong text-[11px] text-ink-secondary hover:text-ink transition-colors"
                          >
                            <span className="tabular font-semibold text-accent">[{cit.citation_id}]</span>
                            <span className="truncate max-w-[140px]">{cit.document_name}</span>
                            <span className="tabular text-ink-muted">p.{cit.page_number}</span>
                          </button>
                        ))}

                        {meta?.timings && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMessageId(msg.id);
                              setDrawerTab("trace");
                              setDrawerOpen(true);
                            }}
                            className="tabular px-2.5 py-1 rounded-full text-[11px] text-ink-muted hover:text-ink hover:bg-panel transition-colors"
                          >
                            {meta.timings.total_ms.toFixed(0)} ms · Trace
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {quickNotice && (
            <div className="mt-4 p-3 rounded-xl border border-[var(--status-ok)] bg-[var(--status-ok-tint)] text-status-ok text-xs flex items-center justify-between">
              <span>{quickNotice}</span>
              <button type="button" onClick={() => setQuickNotice(null)} className="underline ml-3">
                Dismiss
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 p-3 rounded-xl border border-[var(--status-err)] bg-[var(--status-err-tint)] text-status-err text-xs flex items-center justify-between"
            >
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)} className="underline ml-3">
                Dismiss
              </button>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Floating Sleek Composer */}
      <div className="pointer-events-none fixed sm:absolute bottom-0 left-0 right-0 px-3 sm:px-6 pb-4 pt-6 bg-gradient-to-t from-canvas via-canvas/90 to-transparent z-20">
        <input
          ref={quickFileRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,.markdown,.csv"
          onChange={handleQuickUpload}
          className="hidden"
        />

        <div className="pointer-events-auto max-w-3xl mx-auto relative" ref={settingsRef}>
          {/* Lightweight Retrieval Popover (only visible when user clicks Tune icon) */}
          {settingsOpen && (
            <div className="absolute bottom-full left-0 mb-2 w-full sm:w-96 rounded-2xl border border-strong bg-panel p-4 shadow-2xl space-y-3 text-xs enter-rise">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ink">Retrieval options</span>
                <button type="button" onClick={() => setSettingsOpen(false)} className="text-ink-muted hover:text-ink">
                  Done
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-ink-muted mb-1">Search mode</label>
                  <select
                    value={retrievalMode}
                    onChange={(e) => setRetrievalMode(e.target.value as "hybrid" | "dense" | "bm25")}
                    className="field-input py-1.5"
                  >
                    <option value="hybrid">Hybrid (Vector + BM25)</option>
                    <option value="dense">Dense semantic</option>
                    <option value="bm25">BM25 keyword</option>
                  </select>
                </div>

                <div>
                  <label className="block text-ink-muted mb-1">Collection</label>
                  <select
                    value={selectedCollection}
                    onChange={(e) => setSelectedCollection(e.target.value)}
                    className="field-input py-1.5"
                  >
                    <option value="all">All ({totalIndexedDocs})</option>
                    {collections.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name} ({c.document_count})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-ink-secondary">Top-K passages</span>
                <select
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="tabular bg-surface border border-subtle rounded-lg px-2 py-1 text-ink"
                >
                  {[3, 5, 6, 8, 10].map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-subtle text-ink-secondary">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableRerank}
                    onChange={(e) => setEnableRerank(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Cross-encoder rerank</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableMultiQuery}
                    onChange={(e) => setEnableMultiQuery(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Multi-query</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableCompression}
                    onChange={(e) => setEnableCompression(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Context compression</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableMcpTools}
                    onChange={(e) => setEnableMcpTools(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>MCP tools</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer col-span-2">
                  <input
                    type="checkbox"
                    checked={strictAbstention}
                    onChange={(e) => setStrictAbstention(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Strict abstention when evidence is missing</span>
                </label>
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuery();
            }}
            className="rounded-2xl border border-subtle bg-panel/95 backdrop-blur-md px-3 py-2 flex items-end gap-2 shadow-xl focus-within:border-strong transition-colors"
          >
            <button
              type="button"
              onClick={() => quickFileRef.current?.click()}
              disabled={quickIngesting || isStreaming}
              title="Upload PDF, DOCX, Markdown, TXT, or CSV"
              className="p-2 rounded-xl text-ink-secondary hover:text-ink hover:bg-hover transition-colors shrink-0"
            >
              <IconCorpus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(!settingsOpen)}
              title="Retrieval & MCP options"
              className={`p-2 rounded-xl transition-colors shrink-0 ${
                settingsOpen ? "bg-accent-tint text-accent" : "text-ink-secondary hover:text-ink hover:bg-hover"
              }`}
            >
              <IconMCP className="w-4 h-4" />
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submitQuery();
                }
              }}
              placeholder={quickIngesting ? "Indexing document..." : "Ask Askit anything from your documents..."}
              className="flex-1 bg-transparent text-sm text-ink placeholder-ink-muted outline-none py-2 resize-none max-h-36"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="p-2 rounded-xl bg-surface border border-strong text-status-err hover:bg-hover shrink-0"
                aria-label="Stop"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="6" width="12" height="12" rx="2" />
                </svg>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="p-2 rounded-xl bg-[#fafafa] text-[#09090b] hover:bg-[#e4e4e7] disabled:opacity-30 disabled:cursor-not-allowed transition-all shrink-0"
                aria-label="Send query"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5m0 0l-6 6m6-6l6 6" />
                </svg>
              </button>
            )}
          </form>
        </div>
      </div>

      {/* On-Demand Slide-Over Evidence & Trace Drawer */}
      {drawerOpen && inspectedMessage?.meta && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 w-full max-w-md bg-panel border-l border-subtle h-full flex flex-col shadow-2xl enter-rise">
            <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDrawerTab("citations")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    drawerTab === "citations" ? "bg-surface text-ink border border-strong" : "text-ink-secondary"
                  }`}
                >
                  Sources ({inspectedMessage.meta.citations.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab("trace")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    drawerTab === "trace" ? "bg-surface text-ink border border-strong" : "text-ink-secondary"
                  }`}
                >
                  Execution trace
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-hover"
                aria-label="Close drawer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {drawerTab === "citations" ? (
                inspectedMessage.meta.citations.map((cit) => (
                  <div
                    key={cit.chunk_id}
                    className={`p-3.5 rounded-xl border space-y-2 ${
                      highlightedCitationId === cit.citation_id
                        ? "border-[var(--accent-border)] bg-surface"
                        : "border-subtle bg-canvas"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="tabular font-semibold text-accent">
                            [{cit.citation_id}, p.{cit.page_number}]
                          </span>
                          <span className="font-medium text-ink truncate">{cit.document_name}</span>
                        </div>
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          {cit.collection} · {cit.section_title}
                        </div>
                      </div>
                      <span className="tabular text-[11px] text-status-ok shrink-0">
                        {cit.rerank_score.toFixed(3)}
                      </span>
                    </div>
                    <p className="text-ink-secondary leading-relaxed whitespace-pre-wrap">{cit.excerpt}</p>
                    <div className="pt-1.5 border-t border-subtle flex justify-between tabular text-[10px] text-ink-muted">
                      <span>Dense {cit.dense_score.toFixed(3)}</span>
                      <span>BM25 {cit.bm25_score.toFixed(2)}</span>
                      <span>RRF {cit.rrf_score.toFixed(4)}</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="space-y-4">
                  {inspectedMessage.meta.rewritten_query && (
                    <div className="p-3.5 rounded-xl border border-subtle bg-canvas space-y-1.5">
                      <div className="text-ink-muted font-medium">Resolved query</div>
                      <div className="text-ink">{inspectedMessage.meta.rewritten_query}</div>
                    </div>
                  )}

                  {inspectedMessage.meta.timings && (
                    <div className="p-3.5 rounded-xl border border-subtle bg-canvas space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-ink-muted font-medium">Latency breakdown</span>
                        <span className="tabular font-semibold text-ink">
                          {inspectedMessage.meta.timings.total_ms.toFixed(1)} ms
                        </span>
                      </div>
                      {(
                        [
                          { label: "Query rewrite", ms: inspectedMessage.meta.timings.query_rewrite_ms },
                          { label: "Embedding", ms: inspectedMessage.meta.timings.embedding_ms },
                          { label: "Hybrid retrieval", ms: inspectedMessage.meta.timings.retrieval_ms },
                          { label: "Reranking", ms: inspectedMessage.meta.timings.reranking_ms },
                          { label: "Compression", ms: inspectedMessage.meta.timings.compression_ms },
                          { label: "MCP tools", ms: inspectedMessage.meta.timings.mcp_ms },
                          { label: "LLM synthesis", ms: inspectedMessage.meta.timings.llm_ms },
                        ] as const
                      ).map((row) => (
                        <div key={row.label} className="flex items-center justify-between text-[11px]">
                          <span className="text-ink-secondary">{row.label}</span>
                          <span className="tabular text-ink">{row.ms.toFixed(1)} ms</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
