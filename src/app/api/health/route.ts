import { NextResponse } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:8000";

export async function GET() {
  let backendHealth: Record<string, unknown> = { status: "unreachable" };
  try {
    const res = await fetch(`${BACKEND_URL}/api/v1/health`, { cache: "no-store" });
    if (res.ok) {
      backendHealth = await res.json();
    }
  } catch {
    backendHealth = { status: "offline" };
  }

  return NextResponse.json({
    ok: backendHealth.status === "ok",
    frontend: "Next.js TypeScript Workbench",
    backend: backendHealth,
  });
}
