"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SelectMenu } from "@/components/select-menu";

type DocumentRecord = {
  id: string;
  name: string;
  collection: string;
  file_type: string;
  version: number;
  access_level: string;
  status: string;
  page_count: number;
  chunk_strategy: string;
  chunk_count: number;
  ocr_applied: boolean;
};

type ChunkRecord = {
  id: string;
  chunk_index: number;
  page_number: number;
  section_title: string;
  content: string;
};

const CHUNK_STRATEGIES = [
  { id: "structure_aware", label: "Structure-aware", desc: "Preserves headings, tables and page breaks" },
  { id: "parent_child", label: "Parent-child", desc: "Matches precise lines, retrieves full sections" },
  { id: "semantic", label: "Semantic", desc: "Splits on natural topic shifts" },
  { id: "metadata_aware", label: "Contextual metadata", desc: "Embeds document title and section path" },
  { id: "recursive", label: "Standard", desc: "Balanced character-window passages" },
];

const ACCESS_OPTIONS = [
  {
    value: "mcp_exposed",
    label: "Shared with MCP",
    description: "Readable in Askit and connected MCP clients",
    dotColor: "ok" as const,
  },
  {
    value: "workspace",
    label: "App only",
    description: "Searchable in threads, hidden from external MCP",
    dotColor: "accent" as const,
  },
  {
    value: "private",
    label: "Private",
    description: "Restricted to direct owner queries",
    dotColor: "muted" as const,
  },
];

export function DocumentsClient() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [showOptions, setShowOptions] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);

  const [collection, setCollection] = useState("default");
  const [chunkStrategy, setChunkStrategy] = useState("structure_aware");
  const [chunkSize, setChunkSize] = useState(800);
  const [chunkOverlap, setChunkOverlap] = useState(120);
  const [accessLevel, setAccessLevel] = useState("mcp_exposed");
  const [enableOcr, setEnableOcr] = useState(true);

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
    fd.set("access_level", accessLevel);
    fd.set("enable_ocr", String(enableOcr));
    fd.set("background", "false");

    try {
      const res = await fetch("/api/engine/documents/ingest", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Upload failed");
      setNotice({
        kind: "ok",
        text: data.duplicate ? data.message : `Indexed ${file.name}`,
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
    fd.set("access_level", accessLevel);
    fd.set("background", "false");

    try {
      const res = await fetch("/api/engine/documents/ingest", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Failed to save note");
      setNoteTitle("");
      setNoteBody("");
      setShowNoteModal(false);
      setNotice({ kind: "ok", text: "Note indexed" });
      await fetchDocuments();
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : "Failed to save note" });
    } finally {
      setUploading(false);
    }
  }

  async function openChunks(doc: DocumentRecord) {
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
    try {
      await fetch(`/api/engine/documents/${doc.id}/reindex`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chunk_strategy: chunkStrategy,
          chunk_size: chunkSize,
          chunk_overlap: chunkOverlap,
          incremental: true,
          background: false,
        }),
      });
      await fetchDocuments();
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

  const totalPages = documents.reduce((acc, d) => acc + d.page_count, 0);
  const totalPassages = documents.reduce((acc, d) => acc + d.chunk_count, 0);

  return (
    <div className="max-w-[1200px] mx-auto px-6 lg:px-8 py-8 space-y-6">
      {/* Page Title Bar (Ember / Unslop hierarchy: Title + quiet count on left, actions on right) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[30px] font-normal tracking-[-0.02em] text-ink leading-none">
            Documents
          </h1>
          <span className="tabular text-[24px] font-normal text-ink-muted leading-none">
            {String(documents.length).padStart(2, "0")}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNoteModal(!showNoteModal)}
            className="btn-secondary"
          >
            Write note
          </button>
          <button
            type="button"
            onClick={() => setShowOptions(!showOptions)}
            className={`btn-secondary ${showOptions ? "border-strong text-ink" : ""}`}
          >
            Settings
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="btn-primary"
          >
            {uploading ? "Indexing..." : "Upload file"}
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-[10px] border border-subtle bg-card text-[13px] flex items-center justify-between ${
            notice.kind === "ok" ? "text-status-ok" : "text-status-err"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-ink-muted hover:text-ink">
            Close
          </button>
        </div>
      )}

      {/* Tactile Upload Banner with Rendered Folio Object Moment */}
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
        className={`surface-card p-6 flex items-center justify-between gap-6 cursor-pointer transition-colors relative overflow-hidden ${
          dragOver ? "border-strong bg-raised" : "hover:border-strong"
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

        <div className="space-y-1.5 max-w-lg">
          <div className="text-[15px] font-medium text-ink">
            {uploading ? "Reading and indexing pages..." : "Drop PDF, Word, Markdown, CSV or text files"}
          </div>
          <p className="text-[13px] text-ink-secondary">
            Scanned pages are transcribed with OCR, split by document structure, and deduplicated automatically
          </p>
          <div className="pt-2 flex items-center gap-4 tabular text-[12px] text-ink-muted">
            <span>{totalPages} pages indexed</span>
            <span>{totalPassages} searchable passages</span>
          </div>
        </div>

        {/* Studio-lit Physical Folio Stack Object */}
        <div className="hidden sm:block relative w-36 h-24 shrink-0 select-none" aria-hidden="true">
          <div
            className="absolute right-4 top-2 w-24 h-20 rounded-[10px] bg-[#252529] border border-white/[0.12] shadow-lg"
            style={{ transform: "rotate(-10deg)" }}
          />
          <div
            className="absolute right-2 top-1.5 w-24 h-20 rounded-[10px] bg-[#ebe6dc] border border-white/50 shadow-[0_14px_28px_rgba(0,0,0,0.5)] p-3 flex flex-col justify-between"
            style={{ transform: "rotate(6deg)" }}
          >
            <div className="space-y-1.5">
              <div className="h-[2px] w-10 rounded-full bg-[#19191b]/35" />
              <div className="h-[2px] w-14 rounded-full bg-[#19191b]/20" />
              <div className="h-[2px] w-12 rounded-full bg-[#ec4899]/80" />
            </div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9px] text-[#19191b]/60">PDF · OCR</span>
              <span className="w-2 h-2 rounded-full bg-[#ec4899]" />
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Settings Panel */}
      {showOptions && (
        <section className="surface-card p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 enter-rise">
          <div>
            <label className="block text-[12px] text-ink-muted mb-1.5">Splitting method</label>
            <SelectMenu
              value={chunkStrategy}
              onChange={setChunkStrategy}
              ariaLabel="Splitting method"
              variant="field"
              menuWidth={280}
              options={CHUNK_STRATEGIES.map((s) => ({
                value: s.id,
                label: s.label,
                description: s.desc,
              }))}
            />
          </div>
          <div>
            <label className="block text-[12px] text-ink-muted mb-1.5">Collection</label>
            <input
              type="text"
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
              className="field-input"
            />
          </div>
          <div>
            <label className="block text-[12px] text-ink-muted mb-1.5">Passage length</label>
            <input
              type="number"
              min={200}
              max={2400}
              step={100}
              value={chunkSize}
              onChange={(e) => {
                const val = Number(e.target.value);
                setChunkSize(val);
                setChunkOverlap(Math.round(val * 0.15));
              }}
              className="field-input tabular"
            />
          </div>
          <div>
            <label className="block text-[12px] text-ink-muted mb-1.5">Default access</label>
            <SelectMenu
              value={accessLevel}
              onChange={setAccessLevel}
              ariaLabel="Default access"
              variant="field"
              placement="bottom-end"
              menuWidth={260}
              options={ACCESS_OPTIONS}
            />
          </div>
          <label className="sm:col-span-4 inline-flex items-center gap-2 text-[13px] text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={enableOcr}
              onChange={(e) => setEnableOcr(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Run OCR automatically on scanned pages</span>
          </label>
        </section>
      )}

      {/* Collapsible Note Composer */}
      {showNoteModal && (
        <form onSubmit={ingestNote} className="surface-card p-5 space-y-3 enter-rise">
          <input
            type="text"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Note title"
            className="field-input"
          />
          <textarea
            rows={4}
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="Paste Markdown or plain text..."
            className="field-input resize-y"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNoteModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={uploading || !noteBody.trim()} className="btn-primary">
              Save note
            </button>
          </div>
        </form>
      )}

      {/* Clean Document Table */}
      <section className="surface-card overflow-visible">
        {loading ? (
          <div className="p-6 space-y-3">
            <div className="h-10 bg-raised rounded-[8px] animate-pulse" />
            <div className="h-10 bg-raised rounded-[8px] animate-pulse" />
          </div>
        ) : documents.length === 0 ? (
          <div className="py-14 px-6 text-center text-[13px] text-ink-muted">
            No files indexed yet
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-subtle text-[12px] text-ink-muted">
                  <th className="py-3 px-5 font-normal">Name</th>
                  <th className="py-3 px-4 font-normal">Collection</th>
                  <th className="py-3 px-4 font-normal text-right">Pages</th>
                  <th className="py-3 px-4 font-normal text-right">Passages</th>
                  <th className="py-3 px-4 font-normal">Access</th>
                  <th className="py-3 px-4 font-normal">Status</th>
                  <th className="py-3 px-5 font-normal text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-[13.5px]">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-raised/40 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-2.5">
                        <span className="font-medium text-ink">{doc.name}</span>
                        <span className="tabular text-[11px] text-ink-muted">v{doc.version}</span>
                        {doc.ocr_applied && (
                          <span className="tabular text-[11px] text-accent">OCR</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-ink-secondary">{doc.collection}</td>
                    <td className="py-3.5 px-4 text-right tabular text-ink-secondary">
                      {doc.page_count}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openChunks(doc)}
                        className="tabular text-ink hover:text-accent underline decoration-subtle underline-offset-4 transition-colors"
                      >
                        {doc.chunk_count}
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <SelectMenu
                        value={doc.access_level}
                        onChange={(next) => handleAccessChange(doc.id, next)}
                        ariaLabel={`Access for ${doc.name}`}
                        variant="pill"
                        menuWidth={248}
                        options={ACCESS_OPTIONS}
                      />
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-secondary">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            doc.status === "indexed"
                              ? "bg-status-ok"
                              : doc.status === "failed"
                                ? "bg-status-err"
                                : "bg-status-warn"
                          }`}
                        />
                        {doc.status === "indexed" ? "Ready" : doc.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right space-x-3 whitespace-nowrap text-[12.5px]">
                      <button
                        type="button"
                        onClick={() => handleReindex(doc)}
                        disabled={reindexingId === doc.id}
                        className="text-ink-secondary hover:text-ink transition-colors"
                      >
                        {reindexingId === doc.id ? "Updating..." : "Refresh"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(doc)}
                        className="text-ink-muted hover:text-status-err transition-colors"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Slide-Over Passages Preview */}
      {inspectedDoc && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={() => setInspectedDoc(null)} />
          <aside className="relative z-10 w-full max-w-lg bg-sidebar border-l border-subtle h-full flex flex-col shadow-2xl enter-rise">
            <div className="h-14 px-5 border-b border-subtle flex items-center justify-between">
              <span className="text-[14px] font-medium text-ink truncate">{inspectedDoc.name}</span>
              <button
                type="button"
                onClick={() => setInspectedDoc(null)}
                className="h-7 px-2.5 rounded-md text-[12px] text-ink-muted hover:text-ink hover:bg-card"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {loadingChunks ? (
                <div className="text-[13px] text-ink-muted">Loading passages...</div>
              ) : (
                chunks.map((c) => (
                  <div key={c.id} className="p-4 rounded-[12px] border border-subtle bg-card space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] text-ink-muted truncate">{c.section_title}</span>
                      <span className="folio-tag">
                        <span className="folio-tag-dot" />
                        p.{c.page_number}
                      </span>
                    </div>
                    <p className="text-[13px] text-ink-secondary leading-relaxed whitespace-pre-wrap">
                      {c.content}
                    </p>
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
