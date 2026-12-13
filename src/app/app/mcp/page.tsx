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
  transport: string;
  allowed_tools: string[];
  enabled: boolean;
  status: string;
  last_error?: string | null;
  tools: ToolSchema[];
  resources: ResourceItem[];
  prompts: PromptItem[];
  last_checked_at?: string | null;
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

export default function MCPHubPage() {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [mode, setMode] = useState<"server" | "client">("server");
  const [primitiveTab, setPrimitiveTab] = useState<"tools" | "resources" | "prompts">("tools");

  // Interactive Execution Sandbox
  const [selectedConnId, setSelectedConnId] = useState("builtin");
  const [selectedTool, setSelectedTool] = useState<ToolSchema | null>(null);
  const [toolArgsJson, setToolArgsJson] = useState('{\n  "query": "architecture",\n  "top_k": 4\n}');
  const [resourceUri, setResourceUri] = useState("askit://collections");
  const [selectedPrompt, setSelectedPrompt] = useState("grounded_qa");
  const [promptArgsJson, setPromptArgsJson] = useState('{\n  "question": "What are the main findings?",\n  "strictness": "strict"\n}');
  const [execOutput, setExecOutput] = useState<string>("");
  const [executing, setExecuting] = useState(false);

  // Add external MCP server form
  const [connName, setConnName] = useState("");
  const [connUrl, setConnUrl] = useState("");
  const [connToken, setConnToken] = useState("");
  const [connAllowedTools, setConnAllowedTools] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedConfig, setCopiedConfig] = useState(false);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/mcp/catalog");
      if (res.ok) {
        const data = (await res.json()) as CatalogData;
        setCatalog(data);
        if (!selectedTool && data.builtin_server.tools.length > 0) {
          const first = data.builtin_server.tools[2] || data.builtin_server.tools[0];
          setSelectedTool(first);
        }
      }
    } catch {
      /* ignore */
    }
  }, [selectedTool]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  function selectToolForSandbox(connId: string, tool: ToolSchema) {
    setSelectedConnId(connId);
    setSelectedTool(tool);
    const sample: Record<string, unknown> = {};
    const props = tool.inputSchema?.properties || {};
    Object.entries(props).forEach(([k, spec]) => {
      if (spec.default !== undefined) sample[k] = spec.default;
      else if (spec.type === "integer" || spec.type === "number") sample[k] = 5;
      else if (spec.type === "boolean") sample[k] = true;
      else sample[k] = k === "query" ? "hybrid retrieval architecture" : "";
    });
    setToolArgsJson(JSON.stringify(sample, null, 2));
  }

  async function runToolCall() {
    if (!selectedTool) return;
    setExecuting(true);
    setExecOutput("");
    try {
      const parsedArgs = JSON.parse(toolArgsJson || "{}");
      const res = await fetch("/api/engine/mcp/execute-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connection_id: selectedConnId,
          tool_name: selectedTool.name,
          arguments: parsedArgs,
        }),
      });
      const data = await res.json();
      setExecOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setExecOutput(err instanceof Error ? `Error: ${err.message}` : "Execution failed");
    } finally {
      setExecuting(false);
    }
  }

  async function runResourceRead(uri: string, connId = "builtin") {
    setExecuting(true);
    setResourceUri(uri);
    try {
      const res = await fetch("/api/engine/mcp/read-resource", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connection_id: connId, uri }),
      });
      const data = await res.json();
      setExecOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setExecOutput(err instanceof Error ? err.message : "Failed to read resource");
    } finally {
      setExecuting(false);
    }
  }

  async function runPromptGet(promptName: string, connId = "builtin") {
    setExecuting(true);
    setSelectedPrompt(promptName);
    try {
      const parsedArgs = JSON.parse(promptArgsJson || "{}");
      const res = await fetch("/api/engine/mcp/get-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connection_id: connId,
          prompt_name: promptName,
          arguments: parsedArgs,
        }),
      });
      const data = await res.json();
      setExecOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setExecOutput(err instanceof Error ? err.message : "Failed to render prompt");
    } finally {
      setExecuting(false);
    }
  }

  async function handleAddConnection(e: React.FormEvent) {
    e.preventDefault();
    if (!connName.trim() || !connUrl.trim()) return;
    setConnecting(true);
    setNotice(null);
    try {
      const allowed = connAllowedTools
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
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
      if (!res.ok) throw new Error(data.detail || "Failed to register MCP connection");
      setConnName("");
      setConnUrl("");
      setConnToken("");
      setConnAllowedTools("");
      setNotice(`Registered "${data.name}" (status: ${data.status}, ${data.tools?.length ?? 0} tools discovered).`);
      await loadCatalog();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setConnecting(false);
    }
  }

  async function handleRefreshConnection(id: string) {
    await fetch(`/api/engine/mcp/connections/${id}/refresh`, { method: "POST" });
    await loadCatalog();
  }

  async function handleRemoveConnection(id: string) {
    await fetch(`/api/engine/mcp/connections/${id}`, { method: "DELETE" });
    await loadCatalog();
  }

  const stdioSnippet = JSON.stringify(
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
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-subtle pb-4">
        <div className="inline-flex rounded border border-subtle bg-panel p-1">
          <button
            type="button"
            onClick={() => {
              setMode("server");
              setSelectedConnId("builtin");
            }}
            className={`px-3.5 py-1.5 rounded text-xs font-medium transition-colors ${
              mode === "server" ? "bg-surface text-ink border border-strong" : "text-ink-secondary hover:text-ink"
            }`}
          >
            Askit custom RAG MCP server
          </button>
          <button
            type="button"
            onClick={() => setMode("client")}
            className={`px-3.5 py-1.5 rounded text-xs font-medium transition-colors ${
              mode === "client" ? "bg-surface text-ink border border-strong" : "text-ink-secondary hover:text-ink"
            }`}
          >
            External MCP client ({catalog?.external_connections.length ?? 0})
          </button>
        </div>

        <div className="tabular text-xs text-ink-muted">
          Official Python MCP SDK · Streamable HTTP &amp; stdio
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded border border-strong bg-panel text-xs text-ink flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-ink-muted underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      {mode === "server" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Transport Endpoints + All 3 MCP Primitives */}
          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-lg border border-subtle bg-panel p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Server transports &amp; client config</h2>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(stdioSnippet);
                    setCopiedConfig(true);
                    setTimeout(() => setCopiedConfig(false), 2000);
                  }}
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  {copiedConfig ? "Copied stdio JSON" : "Copy stdio config"}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-2.5 rounded border border-subtle bg-canvas">
                  <div className="text-ink-muted mb-1">Streamable HTTP endpoint</div>
                  <code className="tabular text-accent">http://localhost:8000/mcp</code>
                </div>
                <div className="p-2.5 rounded border border-subtle bg-canvas">
                  <div className="text-ink-muted mb-1">Local stdio command</div>
                  <code className="tabular text-ink">python -m app.mcp.stdio_server</code>
                </div>
              </div>
            </section>

            {/* Primitive Selector: Tools | Resources | Prompts */}
            <section className="rounded-lg border border-subtle bg-panel overflow-hidden">
              <div className="px-4 py-2.5 border-b border-subtle bg-surface flex items-center gap-1.5">
                {(
                  [
                    { id: "tools", label: `Tools (${catalog?.builtin_server.tools.length ?? 7})` },
                    { id: "resources", label: `Resources (${catalog?.builtin_server.resources.length ?? 4})` },
                    { id: "prompts", label: `Prompts (${catalog?.builtin_server.prompts.length ?? 3})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPrimitiveTab(t.id)}
                    className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                      primitiveTab === t.id
                        ? "bg-canvas text-ink border border-strong"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {primitiveTab === "tools" && (
                <div className="divide-y divide-subtle">
                  {(catalog?.builtin_server.tools ?? []).map((tool) => {
                    const active = selectedConnId === "builtin" && selectedTool?.name === tool.name;
                    return (
                      <div
                        key={tool.name}
                        className={`p-4 flex items-start justify-between gap-4 transition-colors ${
                          active ? "bg-surface" : "hover:bg-hover"
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="tabular text-xs font-semibold text-accent">{tool.name}</div>
                          <p className="text-xs text-ink-secondary">{tool.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectToolForSandbox("builtin", tool)}
                          className="btn-secondary py-1 px-2.5 text-xs shrink-0"
                        >
                          Inspect &amp; run
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {primitiveTab === "resources" && (
                <div className="divide-y divide-subtle">
                  {(catalog?.builtin_server.resources ?? []).map((res) => (
                    <div key={res.uri} className="p-4 flex items-start justify-between gap-4 hover:bg-hover">
                      <div className="space-y-1">
                        <div className="tabular text-xs font-semibold text-accent">{res.uri}</div>
                        <div className="text-xs font-medium text-ink">{res.name}</div>
                        <p className="text-xs text-ink-secondary">{res.description}</p>
                      </div>
                      {!res.uri.includes("{") && (
                        <button
                          type="button"
                          onClick={() => runResourceRead(res.uri, "builtin")}
                          className="btn-secondary py-1 px-2.5 text-xs shrink-0"
                        >
                          Read resource
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {primitiveTab === "prompts" && (
                <div className="divide-y divide-subtle">
                  {(catalog?.builtin_server.prompts ?? []).map((pr) => (
                    <div key={pr.name} className="p-4 flex items-start justify-between gap-4 hover:bg-hover">
                      <div className="space-y-1">
                        <div className="tabular text-xs font-semibold text-accent">{pr.name}</div>
                        <p className="text-xs text-ink-secondary">{pr.description}</p>
                        <div className="tabular text-[11px] text-ink-muted">
                          Args: {pr.arguments.map((a) => `${a.name}${a.required ? "*" : ""}`).join(", ")}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => runPromptGet(pr.name, "builtin")}
                        className="btn-secondary py-1 px-2.5 text-xs shrink-0"
                      >
                        Render prompt
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right: Live JSON-Schema Validated Execution Console */}
          <section className="lg:col-span-5 rounded-lg border border-subtle bg-panel p-4 sm:p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Protocol execution console</h2>
              <span className="tabular text-[11px] text-status-ok">JSON-Schema enforced</span>
            </div>

            {primitiveTab === "tools" && selectedTool && (
              <div className="space-y-3 text-xs">
                <div className="p-2.5 rounded border border-subtle bg-canvas">
                  <div className="tabular font-semibold text-accent">{selectedTool.name}</div>
                  <div className="text-ink-muted mt-0.5">{selectedTool.description}</div>
                </div>
                <div>
                  <label htmlFor="mcp-tool-args" className="block text-ink-secondary mb-1">
                    Arguments payload (JSON)
                  </label>
                  <textarea
                    id="mcp-tool-args"
                    rows={5}
                    value={toolArgsJson}
                    onChange={(e) => setToolArgsJson(e.target.value)}
                    className="field-input tabular text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={runToolCall}
                  disabled={executing}
                  className="btn-primary w-full"
                >
                  {executing ? "Executing MCP tool..." : `Execute ${selectedTool.name}`}
                </button>
              </div>
            )}

            {primitiveTab === "resources" && (
              <div className="space-y-3 text-xs">
                <label htmlFor="mcp-res-uri" className="block text-ink-secondary">
                  Resource URI
                </label>
                <div className="flex gap-2">
                  <input
                    id="mcp-res-uri"
                    type="text"
                    value={resourceUri}
                    onChange={(e) => setResourceUri(e.target.value)}
                    className="field-input tabular"
                  />
                  <button
                    type="button"
                    onClick={() => runResourceRead(resourceUri, "builtin")}
                    disabled={executing}
                    className="btn-primary shrink-0"
                  >
                    Read
                  </button>
                </div>
              </div>
            )}

            {primitiveTab === "prompts" && (
              <div className="space-y-3 text-xs">
                <div className="tabular text-accent font-semibold">Template: {selectedPrompt}</div>
                <textarea
                  rows={4}
                  value={promptArgsJson}
                  onChange={(e) => setPromptArgsJson(e.target.value)}
                  className="field-input tabular text-xs"
                />
                <button
                  type="button"
                  onClick={() => runPromptGet(selectedPrompt, "builtin")}
                  disabled={executing}
                  className="btn-primary w-full"
                >
                  Render prompt messages
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs text-ink-muted">Response payload</div>
              <pre className="tabular text-[11px] p-3 rounded border border-subtle bg-canvas text-ink-secondary overflow-x-auto max-h-80 whitespace-pre-wrap">
                {execOutput || "// Execute a tool, read a resource, or render a prompt to inspect output."}
              </pre>
            </div>
          </section>
        </div>
      ) : (
        /* External MCP Client Connection Lifecycle & Discovery */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleAddConnection} className="lg:col-span-5 rounded-lg border border-subtle bg-panel p-4 sm:p-5 space-y-4 h-fit">
            <div>
              <h2 className="text-sm font-semibold text-ink">Connect external MCP server</h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Connects via Streamable HTTP, discovers Tools, Resources, and Prompts, and enforces least-privilege tool allowlists.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="conn-name" className="block text-ink-secondary mb-1">
                  Connection name
                </label>
                <input
                  id="conn-name"
                  type="text"
                  value={connName}
                  onChange={(e) => setConnName(e.target.value)}
                  placeholder="e.g. Internal Analytics MCP"
                  className="field-input"
                  required
                />
              </div>
              <div>
                <label htmlFor="conn-url" className="block text-ink-secondary mb-1">
                  Streamable HTTP endpoint URL
                </label>
                <input
                  id="conn-url"
                  type="url"
                  value={connUrl}
                  onChange={(e) => setConnUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8000/mcp"
                  className="field-input tabular"
                  required
                />
              </div>
              <div>
                <label htmlFor="conn-token" className="block text-ink-secondary mb-1">
                  Bearer token / API key (optional)
                </label>
                <input
                  id="conn-token"
                  type="password"
                  value={connToken}
                  onChange={(e) => setConnToken(e.target.value)}
                  placeholder="Optional authentication secret"
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="conn-allow" className="block text-ink-secondary mb-1">
                  Allowed tools allowlist (comma-separated, blank = all)
                </label>
                <input
                  id="conn-allow"
                  type="text"
                  value={connAllowedTools}
                  onChange={(e) => setConnAllowedTools(e.target.value)}
                  placeholder="hybrid_search, list_collections"
                  className="field-input tabular"
                />
              </div>
            </div>

            <button type="submit" disabled={connecting} className="btn-primary w-full">
              {connecting ? "Probing MCP server..." : "Connect & discover primitives"}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {(catalog?.external_connections ?? []).length === 0 ? (
              <div className="rounded-lg border border-subtle bg-panel p-8 text-center space-y-2 text-xs">
                <p className="text-sm font-medium text-ink">No external MCP connections registered</p>
                <p className="text-ink-secondary max-w-md mx-auto">
                  Add any Streamable HTTP MCP server URL (or test loopback <code className="tabular text-accent">http://127.0.0.1:8000/mcp</code>) to inspect its live tools, resources, and prompts.
                </p>
              </div>
            ) : (
              catalog?.external_connections.map((conn) => (
                <div key={conn.id} className="rounded-lg border border-subtle bg-panel p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-ink">{conn.name}</span>
                        <span
                          className={`tabular text-[11px] px-2 py-0.5 rounded ${
                            conn.status === "connected"
                              ? "bg-[var(--status-ok-tint)] text-status-ok"
                              : "bg-[var(--status-err-tint)] text-status-err"
                          }`}
                        >
                          {conn.status}
                        </span>
                      </div>
                      <div className="tabular text-[11px] text-ink-muted mt-0.5">{conn.url}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRefreshConnection(conn.id)}
                        className="btn-secondary py-1 px-2.5 text-xs"
                      >
                        Re-probe
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveConnection(conn.id)}
                        className="btn-secondary py-1 px-2.5 text-xs text-status-err"
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>

                  {conn.last_error && (
                    <div className="p-2 rounded bg-[var(--status-err-tint)] text-status-err text-[11px]">
                      {conn.last_error}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-subtle tabular text-[11px] text-ink-secondary">
                    <div>Tools: {conn.tools?.length ?? 0}</div>
                    <div>Resources: {conn.resources?.length ?? 0}</div>
                    <div>Prompts: {conn.prompts?.length ?? 0}</div>
                  </div>

                  {conn.tools && conn.tools.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {conn.tools.map((t) => (
                        <button
                          key={t.name}
                          type="button"
                          onClick={() => {
                            selectToolForSandbox(conn.id, t);
                            setPrimitiveTab("tools");
                            setMode("server");
                          }}
                          className="tabular text-[11px] px-2 py-1 rounded border border-subtle bg-canvas text-ink-secondary hover:text-accent hover:border-accent"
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
    </div>
  );
}
