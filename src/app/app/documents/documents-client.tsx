"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type DocumentRecord = {
  id: string;
  name: string;
  collection: string;
  file_type: string;
  file_size: number;
  content_hash: string;
  version: number;
  access_level: string;
  status: string;
  error_message?: string | null;
  page_count: number;
  chunk_strategy: string;
  chunk_size: number;
  chunk_overlap: number;
  chunk_count: number;
  embedding_provider: string;
  embedding_model: string;
  embedding_version: string;
  ocr_applied: boolean;
  ingestion_ms: number;
  created_at: string;
};

type ChunkRecord = {
  id: string;
  is_parent: boolean;
  chunk_index: number;
  page_number: number;
  section_title: string;
  content: string;
  token_count: number;
  chunk_hash: string;
};

const CHUNK_STRATEGIES = [
  { id: "structure_aware", label: "Structure-aware (headings & tables)" },
  { id: "parent_child", label: "Parent-child hierarchical" },
  { id: "semantic", label: "Semantic cosine breakpoint" },
  { id: "metadata_aware", label: "Metadata-aware contextual" },
  { id: "recursive", label: "Recursive character" },
];

export function DocumentsClient() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [showOptions, setShowOptions] = useState(false);
  const [showPaste, setShowPaste] = useState(false);

  const [collection, setCollection] = useState("default");
  const [chunkStrategy, setChunkStrategy] = useState("structure_aware");
  const [chunkSize, setChunkSize] = useState(800);
  const [chunkOverlap, setChunkOverlap] = useState(120);
  const [embeddingProvider, setEmbeddingProvider] = useState("auto");
  const [embeddingVersion, setEmbeddingVersion] = useState("v1");
  const [accessLevel, setAccessLevel] = useState("mcp_exposed");
  const [enableOcr, setEnableOcr] = useState(true);
  const [backgroundJob, setBackgroundJob] = useState(false);

  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  const [inspectedDoc, setInspectedDoc] = useState<DocumentRecord | null>(null);
  const [chunks, setChunks] = useState<ChunkRecord[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [reindexingId, setReindexingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/documents");
      if (res.ok) {
        const data = await res.json();
        setDocuments(data.documents || []);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDocuments();
  }, [fetchDocuments]);

  useEffect(() => {
    const hasPending = documents.some((d) => d.status === "queued" || d.status === "processing");
    if (!hasPending) return;
    const timer = setInterval(() => void fetchDocuments(), 2000);
    return () => clearInterval(timer);
  }, [documents, fetchDocuments]);

  async function ingestFile(file: File) {
    setUploading(true);
    setNotice(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("name", file.name);
    fd.set("collection", collection.trim() || "default");
    fd.set("chunk_strategy", chunkStrategy);
    fd.set("chunk_size", String(chunkSize));
    fd.set("chunk_overlap", String(chunkOverlap));
    fd.set("embedding_provider", embeddingProvider);
    fd.set("embedding_version", embeddingVersion);
    fd.set("access_level", accessLevel);
    fd.set("enable_ocr", String(enableOcr));
    fd.set("background", String(backgroundJob));

    try {
      const res = await fetch("/api/engine/documents/ingest", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Upload failed");
      setNotice({
        kind: "ok",
        text: data.duplicate
          ? data.message
          : `Added "${file.name}" (v${data.version}) to "${collection}".`,
      });
      await fetchDocuments();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : "Upload failed" });
    } finally {
      setUploading(false);
    }
  }

  async function ingestNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteBody.trim()) return;
    setUploading(true);
    setNotice(null);
    const fd = new FormData();
    fd.set("text_content", noteBody);
    fd.set("name", noteTitle.trim() || `note-${Date.now()}.md`);
    fd.set("collection", collection.trim() || "default");
    fd.set("chunk_strategy", chunkStrategy);
    fd.set("chunk_size", String(chunkSize));
    fd.set("chunk_overlap", String(chunkOverlap));
    fd.set("embedding_provider", embeddingProvider);
    fd.set("embedding_version", embeddingVersion);
    fd.set("access_level", accessLevel);
    fd.set("background", String(backgroundJob));

    try {
      const res = await fetch("/api/engine/documents/ingest", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Failed to save note");
      setNoteTitle("");
      setNoteBody("");
      setShowPaste(false);
      setNotice({ kind: "ok", text: data.message });
      await fetchDocuments();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : "Failed to save note" });
    } finally {
      setUploading(false);
    }
  }

  async function inspectDocumentChunks(doc: DocumentRecord) {
    setInspectedDoc(doc);
    setLoadingChunks(true);
    try {
      const res = await fetch(`/api/engine/documents/${doc.id}/chunks`);
      const data = await res.json();
      setChunks(data.chunks || []);
    } catch {
      setChunks([]);
    } finally {
      setLoadingChunks(false);
    }
  }

  async function handleReindex(doc: DocumentRecord) {
    setReindexingId(doc.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/engine/documents/${doc.id}/reindex`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chunk_strategy: chunkStrategy,
          chunk_size: chunkSize,
          chunk_overlap: chunkOverlap,
          embedding_provider: embeddingProvider,
          embedding_version: embeddingVersion,
          incremental: true,
          background: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Re-index failed");
      setNotice({ kind: "ok", text: `Re-indexed "${doc.name}" (${chunkStrategy}).` });
      await fetchDocuments();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : "Re-index failed" });
    } finally {
      setReindexingId(null);
    }
  }

  async function handleAccessChange(docId: string, nextLevel: string) {
    await fetch(`/api/engine/documents/${docId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_level: nextLevel }),
    });
    await fetchDocuments();
  }

  async function handleDelete(doc: DocumentRecord) {
    const res = await fetch(`/api/engine/documents/${doc.id}`, { method: "DELETE" });
    if (res.ok) {
      if (inspectedDoc?.id === doc.id) setInspectedDoc(null);
      await fetchDocuments();
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-24 pb-16 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Documents</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Upload PDF, DOCX, Markdown, TXT, or CSV files for hybrid search and page-cited answers.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPaste(!showPaste)}
            className="btn-secondary text-xs py-1.5 px-3 rounded-xl"
          >
            {showPaste ? "Hide text input" : "Paste text"}
          </button>
          <button
            type="button"
            onClick={() => setShowOptions(!showOptions)}
            className={`btn-secondary text-xs py-1.5 px-3 rounded-xl ${
              showOptions ? "border-[var(--accent-border)] text-accent" : ""
            }`}
          >
            Indexing options
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
            notice.kind === "ok"
              ? "border-[var(--status-ok)] bg-[var(--status-ok-tint)] text-status-ok"
              : "border-[var(--status-err)] bg-[var(--status-err-tint)] text-status-err"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* Expandable Indexing Options */}
      {showOptions && (
        <section className="rounded-2xl border border-subtle bg-panel p-4 sm:p-5 space-y-4 text-xs enter-rise">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-ink-secondary mb-1">Chunking strategy</label>
              <select
                value={chunkStrategy}
                onChange={(e) => setChunkStrategy(e.target.value)}
                className="field-input"
              >
                {CHUNK_STRATEGIES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-ink-secondary mb-1">Collection</label>
              <input
                type="text"
                value={collection}
                onChange={(e) => setCollection(e.target.value)}
                placeholder="default"
                className="field-input"
              />
            </div>

            <div>
              <label className="block text-ink-secondary mb-1">Chunk size</label>
              <input
                type="number"
                min={128}
                max={3000}
                step={64}
                value={chunkSize}
                onChange={(e) => setChunkSize(Number(e.target.value))}
                className="field-input tabular"
              />
            </div>
            <div>
              <label className="block text-ink-secondary mb-1">Chunk overlap</label>
              <input
                type="number"
                min={0}
                max={800}
                step={20}
                value={chunkOverlap}
                onChange={(e) => setChunkOverlap(Number(e.target.value))}
                className="field-input tabular"
              />
            </div>
            <div>
              <label className="block text-ink-secondary mb-1">Visibility</label>
              <select
                value={accessLevel}
                onChange={(e) => setAccessLevel(e.target.value)}
                className="field-input"
              >
                <option value="mcp_exposed">App + MCP</option>
                <option value="workspace">App only</option>
                <option value="private">Private</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-ink-secondary mb-1">Embedding provider</label>
              <select
                value={embeddingProvider}
                onChange={(e) => setEmbeddingProvider(e.target.value)}
                className="field-input"
              >
                <option value="auto">Auto (OpenAI → Gemini → Local)</option>
                <option value="openai">OpenAI (text-embedding-3-small)</option>
                <option value="google">Google (gemini-embedding-001)</option>
                <option value="local">Local subword 1536d</option>
              </select>
            </div>
            <div>
              <label className="block text-ink-secondary mb-1">Model version</label>
              <input
                type="text"
                value={embeddingVersion}
                onChange={(e) => setEmbeddingVersion(e.target.value)}
                className="field-input tabular"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-2 border-t border-subtle text-ink-secondary">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={enableOcr}
                onChange={(e) => setEnableOcr(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>OCR scanned PDFs</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={backgroundJob}
                onChange={(e) => setBackgroundJob(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>Process in background worker</span>
            </label>
          </div>
        </section>
      )}

      {/* Calm Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void ingestFile(f);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`rounded-2xl border border-dashed p-8 text-center cursor-pointer transition-colors ${
          dragOver ? "border-accent bg-accent-tint" : "border-strong bg-panel hover:bg-surface"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,.markdown,.csv"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void ingestFile(f);
          }}
          className="hidden"
        />
        <p className="text-sm font-medium text-ink">
          {uploading ? "Processing document..." : "Drop a file here, or click to browse"}
        </p>
        <p className="text-xs text-ink-muted mt-1">
          Supports PDF (with OCR), DOCX, Markdown, TXT, and CSV · Automatic deduplication &amp; versioning
        </p>
      </div>

      {/* Optional Paste Text Form */}
      {showPaste && (
        <form onSubmit={ingestNote} className="rounded-2xl border border-subtle bg-panel p-4 space-y-3 enter-rise">
          <input
            type="text"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Title (e.g. architecture-notes.md)"
            className="field-input"
          />
          <textarea
            rows={4}
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="Paste notes, Markdown, or CSV content..."
            className="field-input resize-y"
          />
          <div className="flex justify-end">
            <button type="submit" disabled={uploading || !noteBody.trim()} className="btn-primary text-xs">
              {uploading ? "Indexing..." : "Save & index"}
            </button>
          </div>
        </form>
      )}

      {/* Clean Document List */}
      <section className="rounded-2xl border border-subtle bg-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-subtle flex items-center justify-between text-xs">
          <span className="font-medium text-ink">Your knowledge ({documents.length})</span>
          <span className="text-ink-muted">Click chunks to preview</span>
        </div>

        {loading ? (
          <div className="p-6 space-y-2.5">
            <div className="h-12 bg-surface rounded-xl animate-pulse" />
            <div className="h-12 bg-surface rounded-xl animate-pulse" />
          </div>
        ) : documents.length === 0 ? (
          <div className="p-10 text-center text-xs text-ink-muted">
            No documents uploaded yet.
          </div>
        ) : (
          <div className="divide-y divide-subtle">
            {documents.map((doc) => (
              <div key={doc.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-hover/50 transition-colors">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink truncate">{doc.name}</span>
                    <span className="tabular text-[11px] px-1.5 py-0.5 rounded-md bg-surface border border-subtle text-ink-secondary">
                      v{doc.version}
                    </span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full ${
                        doc.status === "indexed"
                          ? "bg-[var(--status-ok-tint)] text-status-ok"
                          : doc.status === "failed"
                            ? "bg-[var(--status-err-tint)] text-status-err"
                            : "bg-[var(--status-warn-tint)] text-status-warn"
                      }`}
                    >
                      {doc.status}
                    </span>
                    {doc.ocr_applied && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-accent-tint text-accent">
                        OCR
                      </span>
                    )}
                  </div>
                  <div className="tabular text-[11px] text-ink-muted flex flex-wrap items-center gap-2">
                    <span>{doc.collection}</span>
                    <span>·</span>
                    <span>{doc.file_type.toUpperCase()} ({doc.page_count}p)</span>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={() => inspectDocumentChunks(doc)}
                      className="text-accent hover:underline"
                    >
                      {doc.chunk_count} chunks ({doc.chunk_strategy})
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 text-xs">
                  <select
                    value={doc.access_level}
                    onChange={(e) => handleAccessChange(doc.id, e.target.value)}
                    aria-label={`Permission for ${doc.name}`}
                    className="bg-surface border border-subtle rounded-lg px-2 py-1 text-[11px] text-ink-secondary"
                  >
                    <option value="mcp_exposed">App + MCP</option>
                    <option value="workspace">App only</option>
                    <option value="private">Private</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleReindex(doc)}
                    disabled={reindexingId === doc.id}
                    className="btn-secondary py-1 px-2.5 text-[11px]"
                  >
                    {reindexingId === doc.id ? "..." : "Re-index"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(doc)}
                    className="btn-secondary py-1 px-2.5 text-[11px] text-status-err"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Slide-over Chunk Preview Drawer */}
      {inspectedDoc && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={() => setInspectedDoc(null)} />
          <aside className="relative z-10 w-full max-w-lg bg-panel border-l border-subtle h-full flex flex-col shadow-2xl enter-rise">
            <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink truncate">{inspectedDoc.name}</div>
                <div className="tabular text-[11px] text-ink-muted">
                  {inspectedDoc.chunk_strategy} · {inspectedDoc.embedding_model}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedDoc(null)}
                className="btn-secondary py-1 px-2.5 text-xs"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-subtle">
              {loadingChunks ? (
                <div className="p-6 text-xs text-ink-muted">Loading chunks...</div>
              ) : (
                chunks.map((c) => (
                  <div key={c.id} className="p-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between tabular text-[11px] text-ink-muted">
                      <span>
                        <strong className="text-accent">#{c.chunk_index}</strong> · Page {c.page_number} · {c.section_title}
                      </span>
                      <span>{c.token_count} tok</span>
                    </div>
                    <p className="text-ink-secondary leading-relaxed whitespace-pre-wrap">{c.content}</p>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
