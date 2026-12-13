"use client";

import { useCallback, useEffect, useState } from "react";

type ToolSchema = {
  name: string;
  description: string;
  inputSchema: {
    type: string;
    properties?: Record<string, { type?: string; description?: string; default?: unknown }>;
  };
};

type ResourceItem = { uri: string; name: string; description: string };
type PromptItem = { name: string; description: string };

type ExternalConnection = {
  id: string;
  name: string;
  url: string;
  status: string;
  tools: ToolSchema[];
  resources: ResourceItem[];
  prompts: PromptItem[];
};

type CatalogData = {
  builtin_server: {
    tools: ToolSchema[];
    resources: ResourceItem[];
    prompts: PromptItem[];
  };
  external_connections: ExternalConnection[];
};

export default function MCPPage() {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const [connName, setConnName] = useState("");
  const [connUrl, setConnUrl] = useState("");
  const [connToken, setConnToken] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Slide-over tool runner
  const [activeTool, setActiveTool] = useState<{ connId: string; tool: ToolSchema } | null>(null);
  const [argsJson, setArgsJson] = useState("{}");
  const [output, setOutput] = useState("");
  const [running, setRunning] = useState(false);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/mcp/catalog");
      if (res.ok) setCatalog(await res.json());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  function openRunner(connId: string, tool: ToolSchema) {
    const sample: Record<string, unknown> = {};
    Object.entries(tool.inputSchema?.properties || {}).forEach(([k, spec]) => {
      if (spec.default !== undefined) sample[k] = spec.default;
      else if (spec.type === "integer" || spec.type === "number") sample[k] = 5;
      else if (spec.type === "boolean") sample[k] = true;
      else sample[k] = k === "query" ? "key findings" : "";
    });
    setArgsJson(JSON.stringify(sample, null, 2));
    setOutput("");
    setActiveTool({ connId, tool });
  }

  async function executeTool() {
    if (!activeTool) return;
    setRunning(true);
    setOutput("");
    try {
      const res = await fetch("/api/engine/mcp/execute-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connection_id: activeTool.connId,
          tool_name: activeTool.tool.name,
          arguments: JSON.parse(argsJson || "{}"),
        }),
      });
      setOutput(JSON.stringify(await res.json(), null, 2));
    } catch (err) {
      setOutput(err instanceof Error ? err.message : "Execution failed");
    } finally {
      setRunning(false);
    }
  }

  async function handleAddServer(e: React.FormEvent) {
    e.preventDefault();
    if (!connName.trim() || !connUrl.trim()) return;
    setConnecting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/engine/mcp/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: connName.trim(),
          url: connUrl.trim(),
          auth_token: connToken.trim(),
          allowed_tools: [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not connect");
      setConnName("");
      setConnUrl("");
      setConnToken("");
      setShowAddForm(false);
      setNotice(`Connected ${data.name}`);
      await loadCatalog();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setConnecting(false);
    }
  }

  const stdioConfig = JSON.stringify(
    {
      mcpServers: {
        askit: {
          command: "python",
          args: ["-m", "app.mcp.stdio_server"],
          cwd: "d:/Askit/backend",
        },
      },
    },
    null,
    2
  );

  const tools = catalog?.builtin_server.tools ?? [];
  const resources = catalog?.builtin_server.resources ?? [];
  const prompts = catalog?.builtin_server.prompts ?? [];
  const externals = catalog?.external_connections ?? [];

  return (
    <div className="max-w-[1200px] mx-auto px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[30px] font-normal tracking-[-0.02em] text-ink leading-none">
            Connections
          </h1>
          <span className="tabular text-[24px] font-normal text-ink-muted leading-none">
            {String(externals.length + 1).padStart(2, "0")}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(stdioConfig);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="btn-secondary"
          >
            {copied ? "Copied config" : "Copy desktop config"}
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm(!showAddForm)}
            className="btn-primary"
          >
            Connect server
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-[10px] border border-subtle bg-card text-[13px] text-ink flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-ink-muted hover:text-ink">
            Close
          </button>
        </div>
      )}

      {showAddForm && (
        <form onSubmit={handleAddServer} className="surface-card p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end enter-rise">
          <div className="sm:col-span-3">
            <label className="block text-[12px] text-ink-muted mb-1.5">Name</label>
            <input
              type="text"
              value={connName}
              onChange={(e) => setConnName(e.target.value)}
              placeholder="Workspace tools"
              className="field-input"
              required
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[12px] text-ink-muted mb-1.5">Server URL</label>
            <input
              type="url"
              value={connUrl}
              onChange={(e) => setConnUrl(e.target.value)}
              placeholder="https://server.example.com/mcp"
              className="field-input tabular"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[12px] text-ink-muted mb-1.5">Token (optional)</label>
            <input
              type="password"
              value={connToken}
              onChange={(e) => setConnToken(e.target.value)}
              placeholder="Bearer"
              className="field-input"
            />
          </div>
          <div className="sm:col-span-2 flex gap-2">
            <button type="submit" disabled={connecting} className="btn-primary w-full">
              {connecting ? "Adding..." : "Add"}
            </button>
          </div>
        </form>
      )}

      {/* Asymmetric Split: 8-col Built-in Server Capabilities + 4-col Endpoint Card & External Servers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 8 Columns: Built-in RAG Tools Table */}
        <section className="lg:col-span-8 surface-card overflow-hidden">
          <div className="px-5 py-4 border-b border-subtle flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-medium text-ink">Knowledge tools exposed by Askit</h2>
              <p className="text-[13px] text-ink-secondary mt-0.5">
                Any connected AI client can search your documents and verify citations through these tools
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 tabular text-[12px] text-status-ok shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-status-ok" />
              Active
            </span>
          </div>

          <div className="divide-y divide-subtle">
            {tools.map((t) => (
              <div key={t.name} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-raised/40 transition-colors">
                <div className="min-w-0">
                  <div className="tabular text-[13px] font-medium text-ink">{t.name}</div>
                  <p className="text-[13px] text-ink-secondary truncate mt-0.5">{t.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => openRunner("builtin", t)}
                  className="btn-secondary h-8 px-3 text-[12px] shrink-0"
                >
                  Run
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Right 4 Columns: Tactile Endpoint Card + Resources/Prompts + Connected External Servers */}
        <div className="lg:col-span-4 space-y-6">
          {/* Tactile Rendered Endpoint Card */}
          <section className="surface-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[13px] text-ink-secondary">Local endpoint</span>
              <span className="tabular text-[12px] text-ink-muted">HTTP &amp; stdio</span>
            </div>

            {/* Physical Dark Adapter Card */}
            <div className="rounded-[12px] p-4 bg-gradient-to-b from-[#26262a] to-[#1a1a1d] border border-white/[0.12] shadow-[0_12px_24px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.1)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="w-2.5 h-2.5 rounded-full bg-accent" />
                <span className="tabular text-[11px] text-ink-muted">MCP v2</span>
              </div>
              <div className="tabular text-[13px] text-ink truncate">/api/mcp</div>
              <div className="flex items-center justify-between tabular text-[11px] text-ink-secondary pt-1 border-t border-white/[0.07]">
                <span>{tools.length} tools</span>
                <span>{resources.length} resources</span>
                <span>{prompts.length} prompts</span>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="text-[12px] text-ink-muted">Resources &amp; templates</div>
              {resources.slice(0, 3).map((r) => (
                <div key={r.uri} className="flex items-center justify-between py-1 text-[12.5px]">
                  <span className="tabular text-ink-secondary truncate">{r.uri}</span>
                </div>
              ))}
              {prompts.map((p) => (
                <div key={p.name} className="flex items-center justify-between py-1 text-[12.5px]">
                  <span className="tabular text-ink-muted truncate">prompt/{p.name}</span>
                </div>
              ))}
            </div>
          </section>

          {/* External Connected Servers */}
          <section className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-medium text-ink">External servers</span>
              <span className="tabular text-[12px] text-ink-muted">{externals.length}</span>
            </div>

            {externals.length === 0 ? (
              <p className="text-[13px] text-ink-muted py-2">
                No external servers added yet
              </p>
            ) : (
              <div className="space-y-2.5">
                {externals.map((conn) => (
                  <div key={conn.id} className="p-3 rounded-[10px] bg-canvas border border-subtle space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-ink truncate">{conn.name}</span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            conn.status === "connected" ? "bg-status-ok" : "bg-status-err"
                          }`}
                        />
                        {conn.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[12px] text-ink-muted">
                      <span className="tabular">{conn.tools?.length ?? 0} tools</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/engine/mcp/connections/${conn.id}`, { method: "DELETE" });
                          await loadCatalog();
                        }}
                        className="hover:text-status-err transition-colors"
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Slide-Over Tool Test Sheet */}
      {activeTool && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={() => setActiveTool(null)} />
          <aside className="relative z-10 w-full max-w-md bg-sidebar border-l border-subtle h-full flex flex-col shadow-2xl enter-rise">
            <div className="h-14 px-5 border-b border-subtle flex items-center justify-between">
              <span className="tabular text-[13px] font-medium text-ink">{activeTool.tool.name}</span>
              <button
                type="button"
                onClick={() => setActiveTool(null)}
                className="h-7 px-2.5 rounded-md text-[12px] text-ink-muted hover:text-ink hover:bg-card"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <p className="text-[13px] text-ink-secondary">{activeTool.tool.description}</p>
              <div>
                <label className="block text-[12px] text-ink-muted mb-1.5">Input JSON</label>
                <textarea
                  rows={5}
                  value={argsJson}
                  onChange={(e) => setArgsJson(e.target.value)}
                  className="field-input tabular text-[12.5px]"
                />
              </div>
              <button type="button" onClick={executeTool} disabled={running} className="btn-primary w-full">
                {running ? "Running..." : "Run tool"}
              </button>
              {output && (
                <pre className="tabular text-[12px] p-3.5 rounded-[10px] border border-subtle bg-card text-ink-secondary overflow-x-auto whitespace-pre-wrap">
                  {output}
                </pre>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
