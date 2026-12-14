import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { handleLocalEngineRequest } from "@/lib/local-rag-engine";
import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:8000";
const BACKEND_SECRET = process.env.BACKEND_INTERNAL_SECRET || "askit-local-bridge-secret";

const g = globalThis as unknown as {
  __askitBackendBooting?: Promise<boolean> | null;
  __askitBackendUnavailableUntil?: number;
  __askitUseNodeEngineSticky?: boolean;
};

async function isFastApiAlive(timeoutMs = 1500): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BACKEND_URL}/api/v1/health`, {
      signal: controller.signal,
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function ensurePythonBackendIfLocal(): Promise<boolean> {
  // On serverless platforms (e.g. Vercel) without an external BACKEND_URL, use the built-in Node engine immediately
  const isRemoteOverride = Boolean(
    process.env.BACKEND_URL &&
      !process.env.BACKEND_URL.includes("127.0.0.1") &&
      !process.env.BACKEND_URL.includes("localhost")
  );
  if ((process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) && !isRemoteOverride) {
    return false;
  }

  if (await isFastApiAlive(800)) return true;

  // Avoid split-brain or repeated slow spawn attempts if Node fallback already served this workspace session
  if (g.__askitUseNodeEngineSticky) {
    return false;
  }

  if (g.__askitBackendUnavailableUntil && Date.now() < g.__askitBackendUnavailableUntil) {
    return false;
  }

  if (g.__askitBackendBooting) {
    return g.__askitBackendBooting;
  }

  const backendDir = path.join(process.cwd(), "backend");
  const winUvicorn = path.join(backendDir, ".venv", "Scripts", "uvicorn.exe");
  const nixUvicorn = path.join(backendDir, ".venv", "bin", "uvicorn");
  const uvicornBin = fs.existsSync(winUvicorn)
    ? winUvicorn
    : fs.existsSync(nixUvicorn)
      ? nixUvicorn
      : null;

  if (!uvicornBin) {
    g.__askitUseNodeEngineSticky = true;
    return false;
  }

  g.__askitBackendBooting = (async () => {
    try {
      const child = spawn(
        uvicornBin,
        ["app.main:app", "--host", "127.0.0.1", "--port", "8000"],
        {
          cwd: backendDir,
          env: { ...process.env, PYTHONPATH: backendDir },
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        }
      );
      child.unref();

      // Allow up to ~16s for cold Python import on first local request so FastAPI handles everything consistently
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 400));
        if (await isFastApiAlive(800)) return true;
      }
      g.__askitUseNodeEngineSticky = true;
      g.__askitBackendUnavailableUntil = Date.now() + 60_000;
      return false;
    } catch {
      g.__askitUseNodeEngineSticky = true;
      return false;
    } finally {
      g.__askitBackendBooting = null;
    }
  })();

  return g.__askitBackendBooting;
}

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

async function handleEngineRoute(req: NextRequest, pathSegments: string[]) {
  const targetPath = pathSegments.join("/");

  let tenantId = "local-workspace";
  if (targetPath !== "health") {
    const auth = await resolveAuthenticatedTenant();
    if (auth.unauthorized) {
      return NextResponse.json({ error: "Unauthorized", detail: "Please sign in first." }, { status: 401 });
    }
    tenantId = auth.tenantId;
  }

  // Buffer request body once so we can safely replay into the built-in Node engine if FastAPI is unreachable
  const contentType = req.headers.get("content-type");
  const bodyBuf =
    req.method !== "GET" && req.method !== "HEAD" ? await req.arrayBuffer() : undefined;

  const fastApiReady = await ensurePythonBackendIfLocal();

  if (fastApiReady) {
    const search = req.nextUrl.search || "";
    const upstreamUrl = `${BACKEND_URL}/api/v1/${targetPath}${search}`;

    const headers = new Headers();
    headers.set("X-Tenant-Id", tenantId);
    headers.set("X-Backend-Secret", BACKEND_SECRET);
    if (contentType) headers.set("Content-Type", contentType);

    try {
      const upstream = await fetch(upstreamUrl, {
        method: req.method,
        headers,
        body: bodyBuf,
        cache: "no-store",
      });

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
    } catch {
      /* Seamlessly fall through to built-in Node RAG & MCP engine */
    }
  }

  // Built-in Node.js RAG & MCP Engine (works standalone on Vercel & local `npm run dev`)
  const replayHeaders = new Headers();
  if (contentType) replayHeaders.set("Content-Type", contentType);
  const replayReq = new Request(req.url, {
    method: req.method,
    headers: replayHeaders,
    body: bodyBuf ? bodyBuf.slice(0) : undefined,
  });

  return handleLocalEngineRequest(replayReq, pathSegments, tenantId);
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: segs } = await ctx.params;
  return handleEngineRoute(req, segs);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: segs } = await ctx.params;
  return handleEngineRoute(req, segs);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: segs } = await ctx.params;
  return handleEngineRoute(req, segs);
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: segs } = await ctx.params;
  return handleEngineRoute(req, segs);
}
