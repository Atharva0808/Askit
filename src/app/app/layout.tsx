import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { AppHeader } from "@/components/app-header";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hasSupabase = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  let user: any = {
    id: "local-workspace",
    email: "local@askit.dev",
    user_metadata: { full_name: "Local Engineer" },
  };
  let chats: Array<{ id: string; title: string; updated_at: string }> = [];

  if (hasSupabase) {
    const supabase = await createClient();
    const [userRes, chatsRes] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from("chats")
        .select("id, title, updated_at")
        .order("updated_at", { ascending: false })
        .limit(30),
    ]);
    if (!userRes.data.user) {
      redirect("/");
    }
    user = userRes.data.user;
    chats = chatsRes.data ?? [];
  }

  return (
    <div className="h-[100dvh] w-full bg-canvas text-ink flex overflow-hidden" suppressHydrationWarning>
      <AppSidebar user={user} chats={chats} />
      <div className="flex-1 flex flex-col min-w-0 h-[100dvh]">
        <AppHeader user={user} />
        <main className="relative flex-1 overflow-y-auto overflow-x-clip min-h-0">{children}</main>
      </div>
    </div>
  );
}
