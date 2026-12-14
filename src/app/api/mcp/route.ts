import {
  BUILTIN_MCP_PROMPTS,
  BUILTIN_MCP_RESOURCES,
  BUILTIN_MCP_TOOLS,
  executeBuiltinMcpToolLocal,
} from "@/lib/local-rag-engine";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:8000";

async function handleJsonRpcFallback(bodyText: string, tenantId: string): Promise<Response> {
  let rpc: {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  };
  try {
    rpc = JSON.parse(bodyText);
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400 }
    );
  }

  const id = rpc.id ?? null;
  const method = rpc.method || "";
  const params = rpc.params || {};

  try {
    if (method === "initialize") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {}, resources: {}, prompts: {} },
          serverInfo: { name: "Askit RAG MCP Server", version: "2.0.0" },
        },
      });
    }

    if (method === "notifications/initialized") {
      return new Response(null, { status: 202 });
    }

    if (method === "tools/list") {
      return NextResponse.json({ jsonrpc: "2.0", id, result: { tools: BUILTIN_MCP_TOOLS } });
    }

    if (method === "tools/call") {
      const toolName = String(params.name || "");
      const args = (params.arguments as Record<string, unknown>) || {};
      const out = executeBuiltinMcpToolLocal(tenantId, toolName, args);
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
        },
      });
    }

    if (method === "resources/list") {
      return NextResponse.json({ jsonrpc: "2.0", id, result: { resources: BUILTIN_MCP_RESOURCES } });
    }

    if (method === "prompts/list") {
      return NextResponse.json({ jsonrpc: "2.0", id, result: { prompts: BUILTIN_MCP_PROMPTS } });
    }

    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "MCP tool execution failed";
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: msg },
    });
  }
}

async function proxyOrFallbackMcp(req: NextRequest) {
  const search = req.nextUrl.search || "";
  const upstreamUrl = `${BACKEND_URL}/mcp/${search}`;
  const tenantId = req.headers.get("x-tenant-id") || "local-workspace";

  const headers = new Headers();
  req.headers.forEach((value, key) => {
    if (!["host", "connection", "content-length"].includes(key.toLowerCase())) {
      headers.set(key, value);
    }
  });

  const bodyBuf =
    req.method !== "GET" && req.method !== "HEAD" ? await req.arrayBuffer() : undefined;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const upstream = await fetch(upstreamUrl, {
      method: req.method,
      headers,
      body: bodyBuf,
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);
    const outHeaders = new Headers();
    upstream.headers.forEach((v, k) => {
      if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) {
        outHeaders.set(k, v);
      }
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch {
    clearTimeout(timer);
    if (req.method === "POST" && bodyBuf) {
      return handleJsonRpcFallback(Buffer.from(bodyBuf).toString("utf-8"), tenantId);
    }
    return NextResponse.json({
      name: "Askit RAG MCP Server",
      status: "ok",
      transport: "streamable-http",
      tools: BUILTIN_MCP_TOOLS.length,
    });
  }
}

export async function GET(req: NextRequest) {
  return proxyOrFallbackMcp(req);
}

export async function POST(req: NextRequest) {
  return proxyOrFallbackMcp(req);
}

export async function DELETE(req: NextRequest) {
  return proxyOrFallbackMcp(req);
}
