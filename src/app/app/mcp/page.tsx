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

type ExternalConnection = {
  id: string;
  name: string;
  url: string;
  status: string;
  last_error?: string | null;
  enabled: boolean;
  tools: ToolSchema[];
};

type CatalogData = {
  external_connections: ExternalConnection[];
};

export default function MCPPage() {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);

  const [connName, setConnName] = useState("");
  const [connUrl, setConnUrl] = useState("");
  const [connToken, setConnToken] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);

  // Slide-over tool runner for connected external MCP tools
  const [activeTool, setActiveTool] = useState<{ connId: string; connName: string; tool: ToolSchema } | null>(null);
  const [argsJson, setArgsJson] = useState("{}");
  const [output, setOutput] = useState("");
  const [running, setRunning] = useState(false);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/mcp/catalog");
      if (res.ok) setCatalog(await res.json());
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  function openRunner(connId: string, serverName: string, tool: ToolSchema) {
    const sample: Record<string, unknown> = {};
    Object.entries(tool.inputSchema?.properties || {}).forEach(([k, spec]) => {
      if (spec.default !== undefined) sample[k] = spec.default;
      else if (spec.type === "integer" || spec.type === "number") sample[k] = 5;
      else if (spec.type === "boolean") sample[k] = true;
      else sample[k] = k === "query" ? "summary" : "";
    });
    setArgsJson(JSON.stringify(sample, null, 2));
    setOutput("");
    setActiveTool({ connId, connName: serverName, tool });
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
      setNotice(
        data.status === "connected"
          ? `Connected ${data.name} (${data.tools?.length ?? 0} tools)`
          : `${data.name} added (${data.last_error || "unreachable"})`
      );
      await loadCatalog();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setConnecting(false);
    }
  }

  async function handleRefresh(id: string) {
    setRefreshingId(id);
    try {
      await fetch(`/api/engine/mcp/connections/${id}/refresh`, { method: "POST" });
      await loadCatalog();
    } finally {
      setRefreshingId(null);
    }
  }

  async function handleToggleEnabled(conn: ExternalConnection) {
    await fetch(`/api/engine/mcp/connections/${conn.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !conn.enabled }),
    });
    await loadCatalog();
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

  const externals = catalog?.external_connections ?? [];

  return (
    <div className="max-w-[1100px] mx-auto px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[24px] font-medium tracking-[-0.02em] text-ink">
            Connections
          </h1>
          <span className="tabular text-[15px] text-ink-muted">
            {externals.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(stdioConfig);
              setCopiedConfig(true);
              setTimeout(() => setCopiedConfig(false), 1800);
            }}
            className="btn-secondary"
          >
            {copiedConfig ? "Copied config" : "Copy desktop config"}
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

      {/* Connect External MCP Server Form */}
      {showAddForm && (
        <form onSubmit={handleAddServer} className="surface-card p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end enter-rise">
          <div className="sm:col-span-3">
            <label className="block text-[12px] text-ink-muted mb-1.5">Name</label>
            <input
              type="text"
              value={connName}
              onChange={(e) => setConnName(e.target.value)}
              placeholder="GitHub / Notion / Custom"
              className="field-input"
              required
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[12px] text-ink-muted mb-1.5">MCP Server URL</label>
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
          <div className="sm:col-span-2">
            <button type="submit" disabled={connecting} className="btn-primary w-full">
              {connecting ? "Connecting..." : "Add"}
            </button>
          </div>
        </form>
      )}

      {/* Main Content: Connected External MCP Servers */}
      {loading ? (
        <div className="surface-card p-6 space-y-3">
          <div className="h-12 bg-raised rounded-[8px] animate-pulse" />
          <div className="h-12 bg-raised rounded-[8px] animate-pulse" />
        </div>
      ) : externals.length === 0 ? (
        <section className="surface-card p-10 text-center space-y-3">
          <h2 className="text-[16px] font-medium text-ink">No MCP servers connected</h2>
          <p className="text-[13.5px] text-ink-secondary max-w-md mx-auto">
            Connect any external Streamable HTTP MCP server so Askit can discover and run its tools directly inside your threads.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="btn-primary"
            >
              Connect your first server
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-4">
          {externals.map((conn) => (
            <section key={conn.id} className="surface-card overflow-hidden">
              <div className="px-5 py-4 border-b border-subtle flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-[15px] font-medium text-ink truncate">{conn.name}</h2>
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-secondary">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          conn.status === "connected" ? "bg-status-ok" : "bg-status-err"
                        }`}
                      />
                      {conn.status}
                    </span>
                  </div>
                  <div className="tabular text-[12px] text-ink-muted truncate">{conn.url}</div>
                  {conn.last_error && (
                    <div className="text-[12px] text-status-err pt-0.5">{conn.last_error}</div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleEnabled(conn)}
                    className="btn-secondary h-8 px-3 text-[12px]"
                  >
                    {conn.enabled ? "Enabled" : "Paused"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRefresh(conn.id)}
                    disabled={refreshingId === conn.id}
                    className="btn-secondary h-8 px-3 text-[12px]"
                  >
                    {refreshingId === conn.id ? "Checking..." : "Refresh"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/engine/mcp/connections/${conn.id}`, { method: "DELETE" });
                      await loadCatalog();
                    }}
                    className="h-8 px-3 rounded-[9px] text-[12px] text-ink-muted hover:text-status-err hover:bg-raised transition-colors"
                  >
                    Disconnect
                  </button>
                </div>
              </div>

              {(conn.tools?.length ?? 0) === 0 ? (
                <div className="px-5 py-4 text-[13px] text-ink-muted">
                  No tools exposed by this server yet.
                </div>
              ) : (
                <div className="divide-y divide-subtle">
                  {conn.tools.map((t) => (
                    <div
                      key={t.name}
                      className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-raised/35 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="tabular text-[13px] font-medium text-ink">{t.name}</div>
                        {t.description && (
                          <p className="text-[12.5px] text-ink-secondary truncate mt-0.5">
                            {t.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openRunner(conn.id, conn.name, t)}
                        className="btn-secondary h-8 px-3 text-[12px] shrink-0"
                      >
                        Run
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Quiet Footer Card: Outgoing Askit MCP Endpoint */}
      <section className="surface-card px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-[13.5px] font-medium text-ink">Use Askit as an MCP server</div>
          <p className="text-[12.5px] text-ink-secondary">
            Point Claude, Cursor, or another MCP client to this endpoint to search your shared files.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <code className="h-8 px-3 rounded-[8px] bg-sidebar border border-subtle inline-flex items-center tabular text-[12px] text-ink">
            /api/mcp
          </code>
          <button
            type="button"
            onClick={() => {
              const full = typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "/api/mcp";
              void navigator.clipboard.writeText(full);
              setCopiedEndpoint(true);
              setTimeout(() => setCopiedEndpoint(false), 1800);
            }}
            className="btn-secondary h-8 px-3 text-[12px]"
          >
            {copiedEndpoint ? "Copied" : "Copy URL"}
          </button>
        </div>
      </section>

      {/* Slide-Over Tool Runner */}
      {activeTool && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/50" onClick={() => setActiveTool(null)} />
          <aside className="relative z-10 w-full max-w-md bg-sidebar border-l border-subtle h-full flex flex-col shadow-2xl enter-rise">
            <div className="h-14 px-5 border-b border-subtle flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="tabular text-[13px] font-medium text-ink truncate">{activeTool.tool.name}</div>
                <div className="text-[11.5px] text-ink-muted truncate">{activeTool.connName}</div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTool(null)}
                className="h-7 px-2.5 rounded-md text-[12px] text-ink-muted hover:text-ink hover:bg-card"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {activeTool.tool.description && (
                <p className="text-[13px] text-ink-secondary">{activeTool.tool.description}</p>
              )}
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
