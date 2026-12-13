import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:8000";
const BACKEND_SECRET = process.env.BACKEND_INTERNAL_SECRET || "askit-local-bridge-secret";

async function resolveAuthenticatedTenant(): Promise<{ tenantId: string; unauthorized: boolean }> {
  const hasSupabase = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  if (!hasSupabase) {
    return { tenantId: "local-workspace", unauthorized: false };
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { tenantId: "", unauthorized: true };
    }
    return { tenantId: user.id, unauthorized: false };
  } catch {
    return { tenantId: "", unauthorized: true };
  }
}

async function proxyToBackend(req: NextRequest, pathSegments: string[]) {
  const targetPath = pathSegments.join("/");

  // Public read-only health probe allowed for status badges
  let tenantId = "local-workspace";
  if (targetPath !== "health") {
    const auth = await resolveAuthenticatedTenant();
    if (auth.unauthorized) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    tenantId = auth.tenantId;
  }

  const search = req.nextUrl.search || "";
  const upstreamUrl = `${BACKEND_URL}/api/v1/${targetPath}${search}`;

  const headers = new Headers();
  headers.set("X-Tenant-Id", tenantId);
  headers.set("X-Backend-Secret", BACKEND_SECRET);

  const contentType = req.headers.get("content-type");
  if (contentType) {
    headers.set("Content-Type", contentType);
  }

  const init: RequestInit & { duplex?: "half" } = {
    method: req.method,
    headers,
    cache: "no-store",
  };

  if (req.method !== "GET" && req.method !== "HEAD") {
    const bodyBuf = await req.arrayBuffer();
    init.body = bodyBuf;
  }

  try {
    const upstream = await fetch(upstreamUrl, init);
    const respContentType = upstream.headers.get("content-type") || "application/json";

    if (respContentType.includes("text/event-stream") && upstream.body) {
      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { "Content-Type": respContentType },
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to connect to FastAPI RAG & MCP engine";
    return NextResponse.json(
      {
        error: "FastAPI RAG & MCP backend is unreachable.",
        detail,
        hint: "Start the Python backend on port 8000: backend\\.venv\\Scripts\\uvicorn app.main:app --port 8000",
      },
      { status: 503 }
    );
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return proxyToBackend(req, path);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return proxyToBackend(req, path);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return proxyToBackend(req, path);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return proxyToBackend(req, path);
}
