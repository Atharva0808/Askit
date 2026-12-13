"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MarkdownRenderer } from "./markdown-renderer";
import { AskitMark, IconCorpus, IconShield } from "./brand";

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

const STARTER_QUERIES = [
  "Summarize the core technical claims across my indexed documents with page citations.",
  "Compare key architectural or quantitative figures across collections and flag any gaps.",
  "Extract structured specifications and cite exact page numbers for every figure.",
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

  // Corpus collections & retrieval configuration
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [selectedCollection, setSelectedCollection] = useState("all");
  const [retrievalMode, setRetrievalMode] = useState<"hybrid" | "dense" | "bm25">("hybrid");
  const [topK, setTopK] = useState(6);
  const [enableMultiQuery, setEnableMultiQuery] = useState(true);
  const [enableRerank, setEnableRerank] = useState(true);
  const [enableCompression, setEnableCompression] = useState(true);
  const [enableMcpTools, setEnableMcpTools] = useState(true);
  const [strictAbstention, setStrictAbstention] = useState(true);

  // Right-hand Evidence & Trace Inspector state
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<"citations" | "trace">("citations");
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [highlightedCitationId, setHighlightedCitationId] = useState<number | null>(null);
  const [quickIngesting, setQuickIngesting] = useState(false);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const quickFileRef = useRef<HTMLInputElement>(null);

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

  const resetThread = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setMessages([]);
    setInput("");
    setErrorMsg(null);
    setChatId(null);
    chatIdRef.current = null;
    setSelectedMessageId(null);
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
          : `Indexed "${file.name}" (v${data.version} · ${data.chunk_count} chunks). Ready for grounded queries.`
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
    setInput("");

    // Create thread in Supabase if available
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
        throw new Error(errData.detail || errData.error || `Engine error (${res.status})`);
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
            /* ignore partial line */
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
  const totalIndexedChunks = collections.reduce((acc, c) => acc + c.chunk_count, 0);

  const inspectedMessage =
    messages.find((m) => m.id === selectedMessageId && m.role === "assistant") ??
    [...messages].reverse().find((m) => m.role === "assistant");

  return (
    <div className="h-full flex overflow-hidden bg-canvas">
      {/* Main Query & Cited Conversation Pane */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Retrieval Parameter Strip */}
        <div className="shrink-0 px-4 sm:px-6 py-2.5 border-b border-subtle bg-panel flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-ink-secondary">
              <span>Collection:</span>
              <select
                value={selectedCollection}
                onChange={(e) => setSelectedCollection(e.target.value)}
                className="bg-surface border border-subtle rounded px-2 py-1 text-xs text-ink focus:border-accent outline-none"
              >
                <option value="all">All collections ({totalIndexedDocs} docs)</option>
                {collections
                  .filter((c) => c.document_count > 0 || c.name === "default")
                  .map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({c.document_count} docs · {c.chunk_count} chunks)
                    </option>
                  ))}
              </select>
            </label>

            <div className="inline-flex rounded border border-subtle bg-surface p-0.5" role="group" aria-label="Retrieval mode">
              {(
                [
                  { id: "hybrid", label: "Hybrid RRF" },
                  { id: "dense", label: "Dense vector" },
                  { id: "bm25", label: "BM25 keyword" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRetrievalMode(m.id)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    retrievalMode === m.id ? "bg-canvas text-ink border border-strong" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <label className="hidden xl:inline-flex items-center gap-1.5 text-ink-secondary">
              <span>Top-K:</span>
              <select
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="tabular bg-surface border border-subtle rounded px-2 py-1 text-xs text-ink outline-none"
              >
                {[3, 5, 6, 8, 10].map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { label: "Multi-query", active: enableMultiQuery, toggle: () => setEnableMultiQuery(!enableMultiQuery) },
                { label: "Rerank", active: enableRerank, toggle: () => setEnableRerank(!enableRerank) },
                { label: "Compress", active: enableCompression, toggle: () => setEnableCompression(!enableCompression) },
                { label: "MCP", active: enableMcpTools, toggle: () => setEnableMcpTools(!enableMcpTools) },
                { label: "Strict abstain", active: strictAbstention, toggle: () => setStrictAbstention(!strictAbstention) },
              ] as const
            ).map((pill) => (
              <button
                key={pill.label}
                type="button"
                onClick={pill.toggle}
                className={`hidden md:inline-flex px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
                  pill.active
                    ? "border-[var(--accent-border)] bg-accent-tint text-accent"
                    : "border-subtle bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                {pill.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setInspectorOpen(!inspectorOpen)}
              className={`px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                inspectorOpen
                  ? "border-strong bg-surface text-ink"
                  : "border-subtle bg-canvas text-ink-secondary hover:text-ink"
              }`}
            >
              {inspectorOpen ? "Hide inspector" : "Evidence & trace"}
            </button>
          </div>
        </div>

        {/* Conversation Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {loadingThread ? (
              <div className="space-y-4 py-8">
                <div className="h-4 w-48 bg-surface rounded animate-pulse" />
                <div className="h-24 w-full bg-panel border border-subtle rounded animate-pulse" />
              </div>
            ) : messages.length === 0 ? (
              <div className="py-8 sm:py-12 space-y-8">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 text-xs text-ink-secondary">
                    <AskitMark className="w-5 h-5" />
                    <span className="tabular">
                      {totalIndexedDocs} indexed documents · {totalIndexedChunks} searchable chunks
                    </span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
                    Query your corpus with verifiable page citations.
                  </h2>
                  <p className="text-sm text-ink-secondary max-w-xl leading-relaxed">
                    Every answer retrieves dense pgvector and stemmed Okapi BM25 candidates, reranks spans with Cross-Encoder scoring, sandboxes excerpts against prompt injection, and abstains when evidence is absent.
                  </p>
                </div>

                {totalIndexedDocs === 0 && (
                  <div className="p-4 rounded-lg border border-strong bg-panel flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-ink">Your corpus is currently empty</p>
                      <p className="text-xs text-ink-secondary">
                        Upload a PDF, DOCX, Markdown, TXT, or CSV file here or configure advanced chunking in Corpus &amp; ingestion.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => quickFileRef.current?.click()}
                        disabled={quickIngesting}
                        className="btn-primary text-xs py-2"
                      >
                        {quickIngesting ? "Indexing..." : "Upload document"}
                      </button>
                      <Link href="/app/documents" className="btn-secondary text-xs py-2">
                        Open studio
                      </Link>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-ink-muted">Grounded research prompts</p>
                  <div className="divide-y divide-subtle rounded-lg border border-subtle bg-panel overflow-hidden">
                    {STARTER_QUERIES.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => submitQuery(prompt)}
                        className="w-full text-left px-4 py-3 text-xs sm:text-sm text-ink-secondary hover:text-ink hover:bg-hover transition-colors flex items-center justify-between gap-4"
                      >
                        <span>{prompt}</span>
                        <span className="text-ink-muted shrink-0">Run</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                if (msg.role === "user") {
                  return (
                    <div key={msg.id} className="flex justify-end enter-rise">
                      <div className="max-w-xl rounded-lg border border-strong bg-surface px-4 py-2.5 text-sm text-ink">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const meta = msg.meta;
                const citations = meta?.citations ?? [];
                const isSelected = inspectedMessage?.id === msg.id;

                return (
                  <article
                    key={msg.id}
                    onClick={() => setSelectedMessageId(msg.id)}
                    className={`rounded-lg border p-4 sm:p-5 space-y-4 transition-colors enter-rise ${
                      isSelected ? "border-strong bg-panel" : "border-subtle bg-panel/70 hover:border-strong"
                    }`}
                  >
                    {/* Grounding & Trace Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-subtle text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">Askit synthesis</span>
                        {meta?.abstained ? (
                          <span className="px-2 py-0.5 rounded bg-[var(--status-warn-tint)] text-status-warn border border-[var(--status-warn)] text-[11px]">
                            Abstained · Insufficient evidence
                          </span>
                        ) : citations.length > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-[var(--status-ok-tint)] text-status-ok text-[11px]">
                            Grounded · {citations.length} verified {citations.length === 1 ? "source" : "sources"}
                          </span>
                        ) : null}
                        {meta?.cache_hit && (
                          <span className="tabular px-2 py-0.5 rounded bg-surface border border-subtle text-ink-muted text-[11px]">
                            Cache hit
                          </span>
                        )}
                        {meta?.security_flags && meta.security_flags.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--status-err-tint)] text-status-err text-[11px]">
                            <IconShield className="w-3 h-3" />
                            Security guard active
                          </span>
                        )}
                      </div>

                      {meta?.timings && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMessageId(msg.id);
                            setInspectorTab("trace");
                            setInspectorOpen(true);
                          }}
                          className="tabular text-[11px] text-ink-muted hover:text-accent transition-colors"
                        >
                          {meta.timings.total_ms.toFixed(0)} ms · {meta.token_usage?.total_tokens ?? 0} tok
                        </button>
                      )}
                    </div>

                    {/* Answer Body */}
                    {msg.content ? (
                      <MarkdownRenderer content={msg.content} />
                    ) : (
                      <div className="space-y-2 py-1">
                        <div className="text-xs text-ink-muted">
                          Retrieving hybrid spans, Cross-Encoder reranking, and synthesizing cited answer...
                        </div>
                        <div className="h-3 w-3/4 bg-surface rounded animate-pulse" />
                        <div className="h-3 w-1/2 bg-surface rounded animate-pulse" />
                      </div>
                    )}

                    {/* Clickable Page-Level Citation Chips */}
                    {citations.length > 0 && (
                      <div className="pt-2 border-t border-subtle flex flex-wrap items-center gap-1.5">
                        {citations.map((cit) => (
                          <button
                            key={cit.chunk_id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMessageId(msg.id);
                              setHighlightedCitationId(cit.citation_id);
                              setInspectorTab("citations");
                              setInspectorOpen(true);
                            }}
                            className={`tabular inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] transition-colors ${
                              isSelected && highlightedCitationId === cit.citation_id
                                ? "border-accent bg-accent-tint text-accent"
                                : "border-subtle bg-surface text-ink-secondary hover:text-ink hover:border-strong"
                            }`}
                          >
                            <span className="font-semibold text-accent">[{cit.citation_id}]</span>
                            <span className="truncate max-w-[150px] font-sans">{cit.document_name}</span>
                            <span className="text-ink-muted">p.{cit.page_number}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })
            )}

            {quickNotice && (
              <div className="p-3 rounded border border-[var(--status-ok)] bg-[var(--status-ok-tint)] text-status-ok text-xs flex items-center justify-between">
                <span>{quickNotice}</span>
                <button type="button" onClick={() => setQuickNotice(null)} className="underline ml-3">
                  Dismiss
                </button>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded border border-[var(--status-err)] bg-[var(--status-err-tint)] text-status-err text-xs flex items-center justify-between"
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

        {/* Composer */}
        <div className="shrink-0 border-t border-subtle bg-panel p-3 sm:p-4">
          <input
            ref={quickFileRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,.markdown,.csv"
            onChange={handleQuickUpload}
            className="hidden"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuery();
            }}
            className="max-w-3xl mx-auto flex items-end gap-2"
          >
            <button
              type="button"
              onClick={() => quickFileRef.current?.click()}
              disabled={quickIngesting || isStreaming}
              title="Ingest PDF, DOCX, TXT, Markdown, or CSV into active collection"
              className="btn-secondary px-3 py-2.5 shrink-0"
            >
              <IconCorpus className="w-4 h-4" />
              <span className="hidden sm:inline text-xs">{quickIngesting ? "Indexing..." : "Add doc"}</span>
            </button>

            <div className="flex-1">
              <label htmlFor="corpus-query-input" className="sr-only">
                Ask a question grounded in your indexed documents
              </label>
              <textarea
                id="corpus-query-input"
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void submitQuery();
                  }
                }}
                placeholder="Ask a question grounded in your indexed documents or MCP tools..."
                className="field-input py-2.5 resize-none min-h-[42px] max-h-36"
              />
            </div>

            {isStreaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="btn-secondary px-4 py-2.5 text-status-err border-[var(--status-err)] shrink-0"
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="btn-primary px-4 py-2.5 shrink-0"
              >
                Query
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Right-Hand Evidence & Execution Waterfall Inspector */}
      {inspectorOpen && (
        <aside className="hidden lg:flex w-[360px] shrink-0 border-l border-subtle bg-panel flex-col h-full">
          <div className="px-4 py-2.5 border-b border-subtle flex items-center justify-between bg-surface">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setInspectorTab("citations")}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  inspectorTab === "citations"
                    ? "bg-canvas text-ink border border-strong"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                Sources ({inspectedMessage?.meta?.citations.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("trace")}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  inspectorTab === "trace"
                    ? "bg-canvas text-ink border border-strong"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                Execution trace
              </button>
            </div>
            {inspectedMessage?.meta?.trace_id && (
              <span className="tabular text-[11px] text-ink-muted">
                #{inspectedMessage.meta.trace_id.slice(0, 8)}
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
            {!inspectedMessage?.meta ? (
              <div className="py-10 text-ink-muted space-y-2">
                <p className="text-ink-secondary font-medium">No query trace selected</p>
                <p className="leading-relaxed">
                  Run a corpus query to inspect retrieved parent/child spans, page numbers, Dense vs. BM25 vs. Cross-Encoder scores, and per-stage millisecond latency spans.
                </p>
              </div>
            ) : inspectorTab === "citations" ? (
              inspectedMessage.meta.citations.length === 0 ? (
                <p className="text-ink-muted py-6">
                  Zero chunks passed the retrieval filter for this turn.
                </p>
              ) : (
                inspectedMessage.meta.citations.map((cit) => {
                  const active = highlightedCitationId === cit.citation_id;
                  return (
                    <div
                      key={cit.chunk_id}
                      className={`p-3 rounded border space-y-2 transition-colors ${
                        active ? "border-accent bg-surface" : "border-subtle bg-canvas"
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
                          <div className="text-[11px] text-ink-muted truncate mt-0.5">
                            {cit.collection} · {cit.section_title}
                          </div>
                        </div>
                        <span className="tabular text-[11px] px-1.5 py-0.5 rounded bg-surface border border-subtle text-status-ok shrink-0">
                          {cit.rerank_score.toFixed(3)}
                        </span>
                      </div>

                      <p className="text-ink-secondary leading-relaxed whitespace-pre-wrap break-words">
                        {cit.excerpt}
                      </p>

                      <div className="pt-1.5 border-t border-subtle flex items-center justify-between tabular text-[10px] text-ink-muted">
                        <span>Dense: {cit.dense_score.toFixed(3)}</span>
                        <span>BM25: {cit.bm25_score.toFixed(2)}</span>
                        <span>RRF: {cit.rrf_score.toFixed(4)}</span>
                      </div>
                    </div>
                  );
                })
              )
            ) : (
              <div className="space-y-4">
                {inspectedMessage.meta.rewritten_query && (
                  <div className="p-3 rounded border border-subtle bg-canvas space-y-1.5">
                    <div className="text-ink-muted font-medium">Rewritten standalone query</div>
                    <div className="text-ink">{inspectedMessage.meta.rewritten_query}</div>
                    {inspectedMessage.meta.expanded_queries &&
                      inspectedMessage.meta.expanded_queries.length > 1 && (
                        <div className="pt-1.5 border-t border-subtle space-y-1">
                          <div className="text-ink-muted">Multi-query expansions</div>
                          {inspectedMessage.meta.expanded_queries.slice(1).map((eq, idx) => (
                            <div key={idx} className="text-ink-secondary">
                              {idx + 1}. {eq}
                            </div>
                          ))}
                        </div>
                      )}
                  </div>
                )}

                {inspectedMessage.meta.timings && (
                  <div className="p-3 rounded border border-subtle bg-canvas space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-ink-muted font-medium">Pipeline waterfall</span>
                      <span className="tabular text-ink font-semibold">
                        {inspectedMessage.meta.timings.total_ms.toFixed(1)} ms
                      </span>
                    </div>
                    {(
                      [
                        { label: "Query rewrite", ms: inspectedMessage.meta.timings.query_rewrite_ms },
                        { label: "Query embedding", ms: inspectedMessage.meta.timings.embedding_ms },
                        { label: "Hybrid retrieval", ms: inspectedMessage.meta.timings.retrieval_ms },
                        { label: "Cross-Encoder rerank", ms: inspectedMessage.meta.timings.reranking_ms },
                        { label: "Context compression", ms: inspectedMessage.meta.timings.compression_ms },
                        { label: "MCP tool execution", ms: inspectedMessage.meta.timings.mcp_ms },
                        { label: "LLM synthesis", ms: inspectedMessage.meta.timings.llm_ms },
                      ] as const
                    ).map((row) => {
                      const total = Math.max(1, inspectedMessage.meta?.timings?.total_ms ?? 1);
                      const pct = Math.min(100, Math.max(2, (row.ms / total) * 100));
                      return (
                        <div key={row.label} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-ink-secondary">{row.label}</span>
                            <span className="tabular text-ink">{row.ms.toFixed(1)} ms</span>
                          </div>
                          <div className="h-1.5 w-full rounded bg-surface overflow-hidden">
                            <div
                              className="h-full bg-accent rounded"
                              style={{ width: `${row.ms > 0 ? pct : 0}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {inspectedMessage.meta.token_usage && (
                  <div className="p-3 rounded border border-subtle bg-canvas flex items-center justify-between tabular">
                    <span className="font-sans text-ink-muted">Tokens</span>
                    <span className="text-ink-secondary">
                      {inspectedMessage.meta.token_usage.prompt_tokens ?? 0} in /{" "}
                      {inspectedMessage.meta.token_usage.completion_tokens ?? 0} out
                    </span>
                  </div>
                )}

                {inspectedMessage.meta.mcp_calls && inspectedMessage.meta.mcp_calls.length > 0 && (
                  <div className="p-3 rounded border border-subtle bg-canvas space-y-2">
                    <div className="text-ink-muted font-medium">MCP tool executions</div>
                    {inspectedMessage.meta.mcp_calls.map((mc, i) => (
                      <div key={i} className="p-2 rounded bg-surface border border-subtle space-y-1">
                        <div className="tabular font-medium text-accent">{mc.tool}</div>
                        <pre className="tabular text-[11px] text-ink-secondary overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(mc.output, null, 2)}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
