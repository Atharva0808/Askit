import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, context: Context) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const { data: chat } = await supabase
    .from("chats")
    .select("id")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();
  if (!chat) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const { data, error } = await supabase
    .from("messages")
    .select("id, role, content, created_at")
    .eq("chat_id", id)
    .order("created_at", { ascending: true });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request, context: Context) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const body = (await req.json()) as {
    role: "user" | "assistant";
    content: string;
    title?: string;
  };
  if (!body.content?.trim()) {
    return NextResponse.json({ error: "Empty message" }, { status: 400 });
  }

  const { data: chat } = await supabase
    .from("chats")
    .select("id, title")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();
  if (!chat) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await supabase.from("messages").insert({
    chat_id: id,
    role: body.role,
    content: body.content,
  });

  const updates: Record<string, string> = { updated_at: new Date().toISOString() };
  if (body.title && (!chat.title || chat.title === "New chat")) {
    updates.title = body.title.slice(0, 60);
  }
  await supabase.from("chats").update(updates).eq("id", id).eq("user_id", user.id);

  return NextResponse.json({ ok: true });
}
