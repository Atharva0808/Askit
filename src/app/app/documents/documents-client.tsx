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
  parent_id?: string | null;
  chunk_index: number;
  page_number: number;
  section_title: string;
  content: string;
  token_count: number;
  chunk_hash: string;
  embedding_model: string;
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

  // Ingestion Pipeline Configuration
  const [collection, setCollection] = useState("default");
  const [chunkStrategy, setChunkStrategy] = useState("structure_aware");
  const [chunkSize, setChunkSize] = useState(800);
  const [chunkOverlap, setChunkOverlap] = useState(120);
  const [embeddingProvider, setEmbeddingProvider] = useState("auto");
  const [embeddingVersion, setEmbeddingVersion] = useState("v1");
  const [accessLevel, setAccessLevel] = useState("mcp_exposed");
  const [enableOcr, setEnableOcr] = useState(true);
  const [backgroundJob, setBackgroundJob] = useState(false);

  // Raw Markdown/Text quick composer
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  // Chunk Inspector state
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

  // Poll if any document is currently queued/processing in background Celery worker
  useEffect(() => {
    const hasPending = documents.some((d) => d.status === "queued" || d.status === "processing");
    if (!hasPending) return;
    const timer = setInterval(() => {
      void fetchDocuments();
    }, 2000);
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
      if (!res.ok) throw new Error(data.detail || data.error || "Ingestion failed");
      setNotice({
        kind: "ok",
        text: data.duplicate
          ? data.message
          : `Ingested "${file.name}" (v${data.version}) into collection "${collection}".`,
      });
      await fetchDocuments();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : "Ingestion failed" });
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
    fd.set("name", noteTitle.trim() || `technical-note-${Date.now()}.md`);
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
      if (!res.ok) throw new Error(data.detail || data.error || "Failed to index text");
      setNoteTitle("");
      setNoteBody("");
      setNotice({ kind: "ok", text: data.message });
      await fetchDocuments();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : "Failed to index text" });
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
      setNotice({
        kind: "ok",
        text: `Incrementally re-indexed "${doc.name}" using ${chunkStrategy} (${chunkSize}/${chunkOverlap}).`,
      });
      await fetchDocuments();
      if (inspectedDoc?.id === doc.id) {
        await inspectDocumentChunks(doc);
      }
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
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {notice && (
        <div
          role="status"
          className={`p-3 rounded border text-xs flex items-center justify-between ${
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

      {/* Ingestion & Chunking Pipeline Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Pipeline Controls */}
        <section className="lg:col-span-5 rounded-lg border border-subtle bg-panel p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">Chunking &amp; embedding pipeline</h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Applied to new uploads and incremental re-indexing jobs.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <label htmlFor="ing-strategy" className="block text-ink-secondary mb-1">
                Chunking strategy
              </label>
              <select
                id="ing-strategy"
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
              <label htmlFor="ing-size" className="block text-ink-secondary mb-1">
                Chunk size (chars)
              </label>
              <input
                id="ing-size"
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
              <label htmlFor="ing-overlap" className="block text-ink-secondary mb-1">
                Overlap (chars)
              </label>
              <input
                id="ing-overlap"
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
              <label htmlFor="ing-collection" className="block text-ink-secondary mb-1">
                Collection namespace
              </label>
              <input
                id="ing-collection"
                type="text"
                value={collection}
                onChange={(e) => setCollection(e.target.value)}
                placeholder="default"
                className="field-input"
              />
            </div>

            <div>
              <label htmlFor="ing-access" className="block text-ink-secondary mb-1">
                Document permission
              </label>
              <select
                id="ing-access"
                value={accessLevel}
                onChange={(e) => setAccessLevel(e.target.value)}
                className="field-input"
              >
                <option value="mcp_exposed">MCP + workspace</option>
                <option value="workspace">Workspace RAG only</option>
                <option value="private">Private (restricted)</option>
              </select>
            </div>

            <div>
              <label htmlFor="ing-emb" className="block text-ink-secondary mb-1">
                Embedding provider
              </label>
              <select
                id="ing-emb"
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
              <label htmlFor="ing-ver" className="block text-ink-secondary mb-1">
                Embedding version tag
              </label>
              <input
                id="ing-ver"
                type="text"
                value={embeddingVersion}
                onChange={(e) => setEmbeddingVersion(e.target.value)}
                className="field-input tabular"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-subtle flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={enableOcr}
                onChange={(e) => setEnableOcr(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>OCR scanned PDF pages</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={backgroundJob}
                onChange={(e) => setBackgroundJob(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>Queue via Celery background job</span>
            </label>
          </div>
        </section>

        {/* File Dropzone + Direct Markdown Ingestion */}
        <section className="lg:col-span-7 space-y-4">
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
            className={`rounded-lg border border-dashed p-6 text-center cursor-pointer transition-colors ${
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
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-ink">
                {uploading ? "Parsing, chunking, and embedding..." : "Drop PDF, DOCX, Markdown, TXT, or CSV file"}
              </p>
              <p className="text-xs text-ink-secondary">
                Magic-byte verified · SHA-256 duplicate detection · Automatic v1/v2 document versioning
              </p>
            </div>
          </div>

          <form onSubmit={ingestNote} className="rounded-lg border border-subtle bg-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">Index direct Markdown / technical specification</span>
              <span className="tabular text-[11px] text-ink-muted">UTF-8 validated</span>
            </div>
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Document filename (e.g. retrieval-architecture.md)"
              className="field-input"
            />
            <textarea
              rows={3}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Paste Markdown, structured notes, or CSV rows to chunk and index..."
              className="field-input resize-y"
            />
            <div className="flex justify-end">
              <button type="submit" disabled={uploading || !noteBody.trim()} className="btn-primary text-xs">
                {uploading ? "Indexing..." : "Index specification"}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Dense Tabular Corpus Ledger */}
      <section className="rounded-lg border border-subtle bg-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink">Indexed corpus ledger</h2>
            <p className="text-xs text-ink-muted">
              Click any document&apos;s chunk count to inspect parent/child chunks, or re-index incrementally with updated settings above.
            </p>
          </div>
          <span className="tabular text-xs text-ink-secondary">{documents.length} documents</span>
        </div>

        {loading ? (
          <div className="p-6 space-y-2">
            <div className="h-8 bg-surface rounded animate-pulse" />
            <div className="h-8 bg-surface rounded animate-pulse" />
          </div>
        ) : documents.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            No documents indexed yet. Upload a file or paste a Markdown specification above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-subtle bg-surface text-ink-secondary">
                  <th className="py-2.5 px-3 font-medium">Document</th>
                  <th className="py-2.5 px-3 font-medium">Collection</th>
                  <th className="py-2.5 px-3 font-medium">Strategy</th>
                  <th className="py-2.5 px-3 font-medium">Chunks</th>
                  <th className="py-2.5 px-3 font-medium">Embedding</th>
                  <th className="py-2.5 px-3 font-medium">Permission</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-hover transition-colors">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-ink">{doc.name}</span>
                        <span className="tabular text-[11px] px-1.5 py-0.5 rounded bg-surface border border-subtle text-ink-secondary">
                          v{doc.version}
                        </span>
                        {doc.ocr_applied && (
                          <span className="tabular text-[10px] px-1.5 py-0.5 rounded bg-accent-tint text-accent">
                            OCR
                          </span>
                        )}
                      </div>
                      <div className="tabular text-[10px] text-ink-muted mt-0.5">
                        {doc.file_type.toUpperCase()} · {doc.page_count}p · sha256:{doc.content_hash.slice(0, 10)} ·{" "}
                        {doc.ingestion_ms.toFixed(0)}ms
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-ink-secondary">{doc.collection}</td>
                    <td className="py-2.5 px-3 tabular text-[11px] text-ink-secondary">
                      {doc.chunk_strategy} ({doc.chunk_size}/{doc.chunk_overlap})
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => inspectDocumentChunks(doc)}
                        className="tabular text-accent hover:underline font-medium"
                      >
                        {doc.chunk_count} chunks
                      </button>
                    </td>
                    <td className="py-2.5 px-3 tabular text-[11px] text-ink-secondary">
                      {doc.embedding_model} ({doc.embedding_version})
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={doc.access_level}
                        onChange={(e) => handleAccessChange(doc.id, e.target.value)}
                        aria-label={`Permission for ${doc.name}`}
                        className="bg-surface border border-subtle rounded px-1.5 py-1 text-[11px] text-ink-secondary"
                      >
                        <option value="mcp_exposed">MCP + workspace</option>
                        <option value="workspace">Workspace only</option>
                        <option value="private">Private</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`tabular text-[11px] px-2 py-0.5 rounded ${
                          doc.status === "indexed"
                            ? "bg-[var(--status-ok-tint)] text-status-ok"
                            : doc.status === "failed"
                              ? "bg-[var(--status-err-tint)] text-status-err"
                              : "bg-[var(--status-warn-tint)] text-status-warn"
                        }`}
                      >
                        {doc.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleReindex(doc)}
                        disabled={reindexingId === doc.id}
                        className="btn-secondary py-1 px-2 text-[11px]"
                      >
                        {reindexingId === doc.id ? "Re-indexing..." : "Re-index"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc)}
                        className="btn-secondary py-1 px-2 text-[11px] text-status-err"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Inline Chunk Inspector */}
      {inspectedDoc && (
        <section className="rounded-lg border border-strong bg-panel overflow-hidden enter-rise">
          <div className="px-4 py-3 border-b border-subtle bg-surface flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Chunk inspector — {inspectedDoc.name} (v{inspectedDoc.version})
              </h3>
              <p className="tabular text-[11px] text-ink-muted">
                Strategy: {inspectedDoc.chunk_strategy} · Embedding: {inspectedDoc.embedding_model}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInspectedDoc(null)}
              className="btn-secondary py-1 px-2.5 text-xs"
            >
              Close
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-subtle">
            {loadingChunks ? (
              <div className="p-4 text-xs text-ink-muted">Loading indexed chunks...</div>
            ) : chunks.length === 0 ? (
              <div className="p-4 text-xs text-ink-muted">No chunks stored.</div>
            ) : (
              chunks.map((c) => (
                <div key={c.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 tabular text-[11px] text-ink-muted">
                    <div className="flex items-center gap-2">
                      <span className="text-accent font-semibold">#{c.chunk_index}</span>
                      <span>Page {c.page_number}</span>
                      <span>{c.section_title}</span>
                      {c.is_parent && (
                        <span className="px-1.5 py-0.5 rounded bg-accent-tint text-accent">Parent window</span>
                      )}
                    </div>
                    <span>
                      {c.token_count} tok · hash:{c.chunk_hash}
                    </span>
                  </div>
                  <p className="text-ink-secondary leading-relaxed whitespace-pre-wrap">{c.content}</p>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
