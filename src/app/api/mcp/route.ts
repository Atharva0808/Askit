import { NextRequest, NextResponse } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:8000";

async function proxyMCPStreamableHTTP(req: NextRequest) {
  const search = req.nextUrl.search || "";
  const upstreamUrl = `${BACKEND_URL}/mcp/${search}`;

  const headers = new Headers();
  req.headers.forEach((value, key) => {
    if (!["host", "connection", "content-length"].includes(key.toLowerCase())) {
      headers.set(key, value);
    }
  });

  const init: RequestInit = {
    method: req.method,
    headers,
    cache: "no-store",
  };

  if (req.method !== "GET" && req.method !== "HEAD") {
    init.body = await req.arrayBuffer();
  }

  try {
    const upstream = await fetch(upstreamUrl, init);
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
  } catch (err) {
    return NextResponse.json(
      { error: "MCP Streamable HTTP backend unreachable", detail: String(err) },
      { status: 503 }
    );
  }
}

export async function GET(req: NextRequest) {
  return proxyMCPStreamableHTTP(req);
}

export async function POST(req: NextRequest) {
  return proxyMCPStreamableHTTP(req);
}

export async function DELETE(req: NextRequest) {
  return proxyMCPStreamableHTTP(req);
}
