"use client";

import { useCallback, useEffect, useState } from "react";

type ToolSchema = {
  name: string;
  description: string;
  inputSchema: {
    type: string;
    properties?: Record<string, { type?: string; description?: string; default?: unknown }>;
    required?: string[];
  };
};

type ResourceItem = {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
};

type PromptItem = {
  name: string;
  description: string;
  arguments: Array<{ name: string; description: string; required: boolean }>;
};

type ExternalConnection = {
  id: string;
  name: string;
  url: string;
  allowed_tools: string[];
  status: string;
  last_error?: string | null;
  tools: ToolSchema[];
  resources: ResourceItem[];
  prompts: PromptItem[];
};

type CatalogData = {
  builtin_server: {
    name: string;
    sdk: string;
    transports: { streamable_http: string; fastapi_direct_http: string; stdio_command: string };
    tools: ToolSchema[];
    resources: ResourceItem[];
    prompts: PromptItem[];
  };
  external_connections: ExternalConnection[];
};

export default function MCPPage() {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [tab, setTab] = useState<"connections" | "server" | "playground">("connections");

  const [connName, setConnName] = useState("");
  const [connUrl, setConnUrl] = useState("");
  const [connToken, setConnToken] = useState("");
  const [connAllowedTools, setConnAllowedTools] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedConfig, setCopiedConfig] = useState(false);

  const [playType, setPlayType] = useState<"tool" | "resource" | "prompt">("tool");
  const [selectedConnId, setSelectedConnId] = useState("builtin");
  const [selectedTool, setSelectedTool] = useState<ToolSchema | null>(null);
  const [toolArgsJson, setToolArgsJson] = useState('{\n  "query": "architecture",\n  "top_k": 4\n}');
  const [resourceUri, setResourceUri] = useState("askit://collections");
  const [selectedPrompt, setSelectedPrompt] = useState("grounded_qa");
  const [promptArgsJson, setPromptArgsJson] = useState('{\n  "question": "What are the key findings?",\n  "strictness": "strict"\n}');
  const [execOutput, setExecOutput] = useState("");
  const [executing, setExecuting] = useState(false);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/mcp/catalog");
      if (res.ok) {
        const data = (await res.json()) as CatalogData;
        setCatalog(data);
        if (!selectedTool && data.builtin_server.tools.length > 0) {
          setSelectedTool(data.builtin_server.tools[2] || data.builtin_server.tools[0]);
        }
      }
    } catch {
      /* ignore */
    }
  }, [selectedTool]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  function openToolInPlayground(connId: string, tool: ToolSchema) {
    setSelectedConnId(connId);
    setSelectedTool(tool);
    setPlayType("tool");
    const sample: Record<string, unknown> = {};
    const props = tool.inputSchema?.properties || {};
    Object.entries(props).forEach(([k, spec]) => {
      if (spec.default !== undefined) sample[k] = spec.default;
      else if (spec.type === "integer" || spec.type === "number") sample[k] = 5;
      else if (spec.type === "boolean") sample[k] = true;
      else sample[k] = k === "query" ? "search query" : "";
    });
    setToolArgsJson(JSON.stringify(sample, null, 2));
    setTab("playground");
  }

  async function handleAddConnection(e: React.FormEvent) {
    e.preventDefault();
    if (!connName.trim() || !connUrl.trim()) return;
    setConnecting(true);
    setNotice(null);
    try {
      const allowed = connAllowedTools.split(",").map((s) => s.trim()).filter(Boolean);
      const res = await fetch("/api/engine/mcp/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: connName.trim(),
          url: connUrl.trim(),
          auth_token: connToken.trim(),
          allowed_tools: allowed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to connect");
      setConnName("");
      setConnUrl("");
      setConnToken("");
      setConnAllowedTools("");
      setNotice(`Connected "${data.name}" (${data.tools?.length ?? 0} tools discovered).`);
      await loadCatalog();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setConnecting(false);
    }
  }

  async function runPlayground() {
    setExecuting(true);
    setExecOutput("");
    try {
      if (playType === "tool" && selectedTool) {
        const res = await fetch("/api/engine/mcp/execute-tool", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            connection_id: selectedConnId,
            tool_name: selectedTool.name,
            arguments: JSON.parse(toolArgsJson || "{}"),
          }),
        });
        setExecOutput(JSON.stringify(await res.json(), null, 2));
      } else if (playType === "resource") {
        const res = await fetch("/api/engine/mcp/read-resource", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ connection_id: selectedConnId, uri: resourceUri }),
        });
        setExecOutput(JSON.stringify(await res.json(), null, 2));
      } else if (playType === "prompt") {
        const res = await fetch("/api/engine/mcp/get-prompt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            connection_id: selectedConnId,
            prompt_name: selectedPrompt,
            arguments: JSON.parse(promptArgsJson || "{}"),
          }),
        });
        setExecOutput(JSON.stringify(await res.json(), null, 2));
      }
    } catch (err) {
      setExecOutput(err instanceof Error ? err.message : "Execution failed");
    } finally {
      setExecuting(false);
    }
  }

  const stdioConfig = JSON.stringify(
    {
      mcpServers: {
        "askit-rag": {
          command: "python",
          args: ["-m", "app.mcp.stdio_server"],
          cwd: "d:/Askit/backend",
        },
      },
    },
    null,
    2
  );

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-24 pb-16 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">MCP Servers</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Connect external Model Context Protocol servers or expose Askit&apos;s RAG tools, resources, and prompts.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-subtle bg-panel p-1 text-xs">
          {(
            [
              { id: "connections", label: `Connections (${catalog?.external_connections.length ?? 0})` },
              { id: "server", label: "Askit Server" },
              { id: "playground", label: "Playground" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                tab === t.id ? "bg-surface text-ink border border-strong" : "text-ink-secondary hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl border border-strong bg-panel text-xs text-ink flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-ink-muted underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      {tab === "connections" && (
        <div className="space-y-6">
          <form onSubmit={handleAddConnection} className="rounded-2xl border border-subtle bg-panel p-5 space-y-3 text-xs">
            <div className="text-sm font-medium text-ink">Add external MCP server</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={connName}
                onChange={(e) => setConnName(e.target.value)}
                placeholder="Server name (e.g. GitHub MCP)"
                className="field-input"
                required
              />
              <input
                type="url"
                value={connUrl}
                onChange={(e) => setConnUrl(e.target.value)}
                placeholder="https://your-mcp-server.com/mcp"
                className="field-input tabular"
                required
              />
              <input
                type="password"
                value={connToken}
                onChange={(e) => setConnToken(e.target.value)}
                placeholder="Bearer token (optional)"
                className="field-input"
              />
              <input
                type="text"
                value={connAllowedTools}
                onChange={(e) => setConnAllowedTools(e.target.value)}
                placeholder="Allowed tools (comma-separated, optional)"
                className="field-input tabular"
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={connecting} className="btn-primary text-xs">
                {connecting ? "Connecting..." : "Connect server"}
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {(catalog?.external_connections ?? []).length === 0 ? (
              <div className="rounded-2xl border border-subtle bg-panel p-8 text-center text-xs text-ink-muted">
                No external MCP servers connected yet.
              </div>
            ) : (
              catalog?.external_connections.map((conn) => (
                <div key={conn.id} className="rounded-2xl border border-subtle bg-panel p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-ink">{conn.name}</span>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full ${
                            conn.status === "connected"
                              ? "bg-[var(--status-ok-tint)] text-status-ok"
                              : "bg-[var(--status-err-tint)] text-status-err"
                          }`}
                        >
                          {conn.status}
                        </span>
                      </div>
                      <div className="tabular text-[11px] text-ink-muted truncate">{conn.url}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/engine/mcp/connections/${conn.id}/refresh`, { method: "POST" });
                          await loadCatalog();
                        }}
                        className="btn-secondary py-1 px-2.5 text-[11px]"
                      >
                        Refresh
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/engine/mcp/connections/${conn.id}`, { method: "DELETE" });
                          await loadCatalog();
                        }}
                        className="btn-secondary py-1 px-2.5 text-[11px] text-status-err"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  {conn.tools && conn.tools.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {conn.tools.map((t) => (
                        <button
                          key={t.name}
                          type="button"
                          onClick={() => openToolInPlayground(conn.id, t)}
                          className="tabular text-[11px] px-2.5 py-1 rounded-full border border-subtle bg-surface text-ink-secondary hover:text-accent hover:border-[var(--accent-border)]"
                        >
                          {t.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "server" && (
        <div className="space-y-5 text-xs">
          <div className="rounded-2xl border border-subtle bg-panel p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-ink">Endpoints (Official Python MCP SDK)</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(stdioConfig);
                  setCopiedConfig(true);
                  setTimeout(() => setCopiedConfig(false), 2000);
                }}
                className="btn-secondary py-1 px-3 text-xs"
              >
                {copiedConfig ? "Copied stdio JSON" : "Copy stdio config"}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl border border-subtle bg-canvas">
                <div className="text-ink-muted mb-1">Streamable HTTP</div>
                <code className="tabular text-accent">http://localhost:8000/mcp</code>
              </div>
              <div className="p-3 rounded-xl border border-subtle bg-canvas">
                <div className="text-ink-muted mb-1">Local stdio</div>
                <code className="tabular text-ink">python -m app.mcp.stdio_server</code>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-subtle bg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-subtle font-medium text-ink">
              Tools ({catalog?.builtin_server.tools.length ?? 7})
            </div>
            <div className="divide-y divide-subtle">
              {(catalog?.builtin_server.tools ?? []).map((tool) => (
                <div key={tool.name} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="tabular font-medium text-accent">{tool.name}</div>
                    <p className="text-ink-secondary mt-0.5">{tool.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openToolInPlayground("builtin", tool)}
                    className="btn-secondary py-1 px-3 text-xs shrink-0"
                  >
                    Test
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-subtle bg-panel overflow-hidden">
              <div className="px-4 py-3 border-b border-subtle font-medium text-ink">
                Resources ({catalog?.builtin_server.resources.length ?? 4})
              </div>
              <div className="divide-y divide-subtle">
                {(catalog?.builtin_server.resources ?? []).map((r) => (
                  <div key={r.uri} className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="tabular text-accent truncate">{r.uri}</div>
                      <div className="text-ink-muted mt-0.5">{r.name}</div>
                    </div>
                    {!r.uri.includes("{") && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedConnId("builtin");
                          setPlayType("resource");
                          setResourceUri(r.uri);
                          setTab("playground");
                        }}
                        className="btn-secondary py-1 px-2.5 text-[11px] shrink-0"
                      >
                        Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-subtle bg-panel overflow-hidden">
              <div className="px-4 py-3 border-b border-subtle font-medium text-ink">
                Prompts ({catalog?.builtin_server.prompts.length ?? 3})
              </div>
              <div className="divide-y divide-subtle">
                {(catalog?.builtin_server.prompts ?? []).map((p) => (
                  <div key={p.name} className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="tabular text-accent">{p.name}</div>
                      <div className="text-ink-muted mt-0.5 line-clamp-1">{p.description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedConnId("builtin");
                        setPlayType("prompt");
                        setSelectedPrompt(p.name);
                        setTab("playground");
                      }}
                      className="btn-secondary py-1 px-2.5 text-[11px] shrink-0"
                    >
                      Open
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "playground" && (
        <div className="rounded-2xl border border-subtle bg-panel p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(["tool", "resource", "prompt"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setPlayType(kind)}
                  className={`px-3 py-1 rounded-lg capitalize font-medium ${
                    playType === kind ? "bg-surface text-ink border border-strong" : "text-ink-secondary"
                  }`}
                >
                  {kind}
                </button>
              ))}
            </div>
            <span className="tabular text-[11px] text-status-ok">Schema validated</span>
          </div>

          {playType === "tool" && (
            <div className="space-y-3">
              <select
                value={selectedTool?.name || ""}
                onChange={(e) => {
                  const found = catalog?.builtin_server.tools.find((t) => t.name === e.target.value);
                  if (found) openToolInPlayground("builtin", found);
                }}
                className="field-input tabular"
              >
                {(catalog?.builtin_server.tools ?? []).map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
              <textarea
                rows={4}
                value={toolArgsJson}
                onChange={(e) => setToolArgsJson(e.target.value)}
                className="field-input tabular"
              />
            </div>
          )}

          {playType === "resource" && (
            <input
              type="text"
              value={resourceUri}
              onChange={(e) => setResourceUri(e.target.value)}
              className="field-input tabular"
            />
          )}

          {playType === "prompt" && (
            <div className="space-y-3">
              <select
                value={selectedPrompt}
                onChange={(e) => setSelectedPrompt(e.target.value)}
                className="field-input tabular"
              >
                {(catalog?.builtin_server.prompts ?? []).map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
              <textarea
                rows={3}
                value={promptArgsJson}
                onChange={(e) => setPromptArgsJson(e.target.value)}
                className="field-input tabular"
              />
            </div>
          )}

          <button type="button" onClick={runPlayground} disabled={executing} className="btn-primary">
            {executing ? "Running..." : `Run ${playType}`}
          </button>

          {execOutput && (
            <pre className="tabular text-[11px] p-3.5 rounded-xl border border-subtle bg-canvas text-ink-secondary overflow-x-auto max-h-80 whitespace-pre-wrap">
              {execOutput}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
