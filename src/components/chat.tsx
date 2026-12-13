"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MarkdownRenderer } from "./markdown-renderer";

type Citation = {
  citation_id: number;
  chunk_id: string;
  document_id: string;
  document_name: string;
  collection: string;
  page_number: number;
  section_title: string;
  excerpt: string;
  rerank_score: number;
};

type PipelineTimings = {
  retrieval_ms: number;
  reranking_ms: number;
  llm_ms: number;
  total_ms: number;
};

type MessageMeta = {
  trace_id: string;
  abstained?: boolean;
  citations: Citation[];
  timings?: PipelineTimings;
};

type ThreadMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: MessageMeta;
};

type CollectionItem = { name: string; document_count: number; chunk_count: number };

const SUGGESTED_QUESTIONS = [
  "Summarize the main points across my uploaded documents",
  "Compare key numbers and highlight any differences between files",
  "Extract important requirements with their page numbers",
];

function TactileFolioObject() {
  return (
    <div className="relative w-20 h-20 shrink-0 select-none" aria-hidden="true">
      {/* Back frosted sheet */}
      <div
        className="absolute inset-2 rounded-[10px] border border-white/[0.1] bg-[#222226]"
        style={{ transform: "rotate(-8deg) translate(-4px, 2px)" }}
      />
      {/* Middle graphite sheet */}
      <div
        className="absolute inset-2 rounded-[10px] border border-white/[0.14] bg-[#2c2c31]"
        style={{ transform: "rotate(-2deg)" }}
      />
      {/* Front ivory archival folio card */}
      <div
        className="absolute inset-2 rounded-[10px] bg-[#ebe6dc] border border-white/40 shadow-[0_10px_24px_rgba(0,0,0,0.45)] p-2.5 flex flex-col justify-between"
        style={{ transform: "rotate(5deg) translate(3px, -1px)" }}
      >
        <div className="space-y-1.5">
          <div className="h-[2px] w-7 rounded-full bg-[#19191b]/30" />
          <div className="h-[2px] w-10 rounded-full bg-[#19191b]/20" />
          <div className="h-[2px] w-8 rounded-full bg-[#ec4899]/70" />
          <div className="h-[2px] w-9 rounded-full bg-[#19191b]/20" />
        </div>
        <div className="self-end px-1.5 py-0.5 rounded-[4px] bg-[#19191b] text-[#ededed] font-mono text-[9px] leading-none">
          p.14
        </div>
      </div>
    </div>
  );
}

export function Chat({ initialChatId }: { initialChatId: string | null }) {
  const router = useRouter();
  const [chatId, setChatId] = useState<string | null>(initialChatId);
  const chatIdRef = useRef<string | null>(initialChatId);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [loadingThread, setLoadingThread] = useState(Boolean(initialChatId));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [selectedCollection, setSelectedCollection] = useState("all");
  const [retrievalMode, setRetrievalMode] = useState<"hybrid" | "dense" | "bm25">("hybrid");

  const [activeSource, setActiveSource] = useState<{ citations: Citation[]; selectedId: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
    setActiveSource(null);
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

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setUploadNotice(null);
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
      if (!res.ok) throw new Error(data.detail || data.error || "Upload failed");
      setUploadNotice(data.duplicate ? data.message : `${file.name} is ready for questions`);
      loadCollections();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function submitQuery(overrideText?: string) {
    const q = (overrideText ?? input).trim();
    if (!q || isStreaming) return;

    setErrorMsg(null);
    setUploadNotice(null);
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

    const userMsg: ThreadMessage = { id: `u-${Date.now()}`, role: "user", content: q };
    const assistantId = `a-${Date.now()}`;
    const placeholder: ThreadMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      meta: { trace_id: "pending", citations: [] },
    };

    const historyPayload = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMsg, placeholder]);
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
          top_k: 6,
          enable_query_rewrite: true,
          enable_multi_query: true,
          enable_reranking: true,
          enable_compression: true,
          enable_mcp_tools: true,
          strict_abstention: true,
          filters: { collection: selectedCollection === "all" ? null : selectedCollection },
          stream: true,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || errData.error || `Request failed (${res.status})`);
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
                    ? { ...m, meta: { trace_id: payload.trace_id, citations: payload.citations || [] } }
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
                          citations: r.citations || [],
                          timings: r.timings,
                        },
                      }
                    : m
                )
              );
            }
          } catch {
            /* partial frame */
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
        setErrorMsg(err instanceof Error ? err.message : "Could not complete request");
        setMessages((prev) => prev.filter((m) => !(m.id === assistantId && !m.content)));
      }
    } finally {
      setIsStreaming(false);
    }
  }

  const totalDocs = collections.reduce((acc, c) => acc + c.document_count, 0);

  return (
    <div className="h-full flex flex-col bg-canvas relative">
      {/* Scrollable Thread */}
      <div className="flex-1 overflow-y-auto px-6 lg:px-8 py-8">
        <div className="max-w-2xl mx-auto w-full min-h-full flex flex-col">
          {loadingThread ? (
            <div className="space-y-4 py-10">
              <div className="h-4 w-40 bg-card rounded animate-pulse" />
              <div className="h-20 w-full bg-card rounded-[14px] animate-pulse" />
            </div>
          ) : messages.length === 0 ? (
            <div className="flex-1 flex flex-col justify-center py-8 space-y-8">
              <div className="flex items-center gap-5">
                <TactileFolioObject />
                <div className="space-y-1.5">
                  <h1 className="text-[28px] font-normal tracking-[-0.02em] text-ink leading-tight">
                    Ask your documents
                  </h1>
                  <p className="text-[14px] text-ink-secondary max-w-md">
                    Every answer cites the exact document and page it came from
                  </p>
                </div>
              </div>

              <div className="surface-card divide-y divide-subtle overflow-hidden">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submitQuery(q)}
                    className="w-full px-4 py-3.5 text-left text-[13.5px] text-ink-secondary hover:text-ink hover:bg-raised/60 transition-colors flex items-center justify-between gap-4"
                  >
                    <span>{q}</span>
                    <svg className="w-4 h-4 text-ink-muted shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-5-5l5 5-5 5" />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-8 pb-6">
              {messages.map((msg) => {
                if (msg.role === "user") {
                  return (
                    <div key={msg.id} className="flex justify-end enter-rise">
                      <div className="max-w-lg rounded-[12px] bg-raised border border-subtle px-4 py-2.5 text-[14px] text-ink">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const citations = msg.meta?.citations ?? [];
                return (
                  <article key={msg.id} className="space-y-3 enter-rise">
                    {msg.content ? (
                      <MarkdownRenderer content={msg.content} />
                    ) : (
                      <div className="text-[13px] text-ink-muted">Reading passages...</div>
                    )}

                    {citations.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {citations.map((cit) => (
                          <button
                            key={cit.chunk_id}
                            type="button"
                            onClick={() =>
                              setActiveSource({ citations, selectedId: cit.citation_id })
                            }
                            className="folio-tag"
                          >
                            <span className="folio-tag-dot" />
                            <span className="font-sans truncate max-w-[150px]">{cit.document_name}</span>
                            <span className="text-ink-muted">p.{cit.page_number}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {uploadNotice && (
            <div className="mt-4 px-3.5 py-2.5 rounded-[10px] border border-subtle bg-card text-[13px] text-status-ok flex items-center justify-between">
              <span>{uploadNotice}</span>
              <button type="button" onClick={() => setUploadNotice(null)} className="text-ink-muted hover:text-ink">
                Close
              </button>
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="mt-4 px-3.5 py-2.5 rounded-[10px] border border-subtle bg-card text-[13px] text-status-err flex items-center justify-between">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)} className="text-ink-muted hover:text-ink">
                Close
              </button>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Tactile Bottom Composer */}
      <div className="shrink-0 px-6 lg:px-8 pb-5 pt-2 bg-canvas">
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,.markdown,.csv"
          onChange={handleFileUpload}
          className="hidden"
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuery();
          }}
          className="max-w-2xl mx-auto rounded-[14px] bg-card border border-strong shadow-[0_8px_28px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.05)] overflow-hidden"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submitQuery();
              }
            }}
            placeholder={uploading ? "Indexing file..." : "Ask a question about your files..."}
            className="w-full bg-transparent px-4 pt-3.5 pb-2 text-[14px] text-ink placeholder-ink-muted outline-none resize-none"
          />

          <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading || isStreaming}
                className="h-7 px-2.5 rounded-[7px] bg-raised border border-subtle text-[12px] text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 transition-colors"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
                </svg>
                <span>{uploading ? "Uploading" : "Attach"}</span>
              </button>

              <select
                value={selectedCollection}
                onChange={(e) => setSelectedCollection(e.target.value)}
                aria-label="Collection scope"
                className="h-7 px-2 rounded-[7px] bg-transparent hover:bg-raised border border-transparent hover:border-subtle text-[12px] text-ink-muted hover:text-ink outline-none transition-colors"
              >
                <option value="all" className="bg-sidebar">
                  All files ({totalDocs})
                </option>
                {collections.map((c) => (
                  <option key={c.name} value={c.name} className="bg-sidebar">
                    {c.name} ({c.document_count})
                  </option>
                ))}
              </select>

              <select
                value={retrievalMode}
                onChange={(e) => setRetrievalMode(e.target.value as "hybrid" | "dense" | "bm25")}
                aria-label="Search mode"
                className="hidden sm:block h-7 px-2 rounded-[7px] bg-transparent hover:bg-raised border border-transparent hover:border-subtle text-[12px] text-ink-muted hover:text-ink outline-none transition-colors"
              >
                <option value="hybrid" className="bg-sidebar">Hybrid search</option>
                <option value="dense" className="bg-sidebar">Semantic</option>
                <option value="bm25" className="bg-sidebar">Keyword</option>
              </select>
            </div>

            {isStreaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="btn-secondary h-8 px-3 text-[12px] text-status-err"
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="btn-primary h-8 px-3.5 text-[12.5px]"
              >
                Ask
              </button>
            )}
          </div>
        </form>
      </div>

      {/* On-Demand Cited Passage Folio Drawer */}
      {activeSource && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={() => setActiveSource(null)} />
          <aside className="relative z-10 w-full max-w-md bg-sidebar border-l border-subtle h-full flex flex-col shadow-2xl enter-rise">
            <div className="h-14 px-5 border-b border-subtle flex items-center justify-between">
              <span className="text-[14px] font-medium text-ink">Cited passages</span>
              <button
                type="button"
                onClick={() => setActiveSource(null)}
                className="h-7 px-2.5 rounded-md text-[12px] text-ink-muted hover:text-ink hover:bg-card"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {activeSource.citations.map((cit) => {
                const selected = cit.citation_id === activeSource.selectedId;
                return (
                  <div
                    key={cit.chunk_id}
                    className={`p-4 rounded-[12px] border space-y-2 ${
                      selected ? "border-strong bg-card" : "border-subtle bg-canvas"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-ink truncate">
                        {cit.document_name}
                      </span>
                      <span className="folio-tag shrink-0">
                        <span className="folio-tag-dot" />
                        p.{cit.page_number}
                      </span>
                    </div>
                    {cit.section_title && (
                      <div className="text-[12px] text-ink-muted">{cit.section_title}</div>
                    )}
                    <p className="text-[13px] text-ink-secondary leading-relaxed whitespace-pre-wrap">
                      {cit.excerpt}
                    </p>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
