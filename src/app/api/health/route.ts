import { handleLocalEngineRequest } from "@/lib/local-rag-engine";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:8000";

export async function GET() {
  let backendHealth: Record<string, unknown> | null = null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 700);
  try {
    const res = await fetch(`${BACKEND_URL}/api/v1/health`, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (res.ok) {
      backendHealth = (await res.json()) as Record<string, unknown>;
    }
  } catch {
    backendHealth = null;
  } finally {
    clearTimeout(timer);
  }

  if (!backendHealth) {
    const localRes = await handleLocalEngineRequest(new Request("http://local/health"), ["health"], "local-workspace");
    backendHealth = (await localRes.json()) as Record<string, unknown>;
  }

  return NextResponse.json({
    ok: backendHealth?.status === "ok",
    frontend: "Next.js RAG & MCP App",
    backend: backendHealth,
  });
}
