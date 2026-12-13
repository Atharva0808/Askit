"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useRouter, useSearchParams } from "next/navigation";
import { AskitMark } from "@/components/brand";

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirect = searchParams.get("redirect") ?? "/app";
  const supabase = createClient();

  async function signInWithEmail(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (err) {
      setError(err.message);
      return;
    }
    router.push(redirect);
    router.refresh();
  }

  async function signInWithGoogle() {
    setError(null);
    setLoading(true);
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirect)}`,
      },
    });
    setLoading(false);
    if (err) setError(err.message);
  }

  return (
    <div className="min-h-screen bg-canvas text-ink grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Context Pane */}
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-10 bg-panel border-r border-subtle">
        <Link href="/" className="inline-flex items-center gap-2.5 text-ink font-semibold tracking-tight">
          <AskitMark className="w-6 h-6" />
          <span>Askit</span>
        </Link>

        <div className="space-y-4 max-w-sm">
          <h2 className="text-2xl font-semibold tracking-tight text-ink leading-snug">
            Tenant-isolated RAG &amp; MCP engineering studio.
          </h2>
          <p className="text-sm text-ink-secondary leading-relaxed">
            Inspect document chunks, configure hybrid pgvector and BM25 retrieval, expose corpus primitives over MCP, and benchmark faithfulness.
          </p>
        </div>

        <div className="tabular text-xs text-ink-muted">
          Row-level tenant isolation · Cited synthesis
        </div>
      </div>

      {/* Right Sign-in Form */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-6">
          <Link href="/" className="lg:hidden inline-flex items-center gap-2 text-ink font-semibold mb-2">
            <AskitMark className="w-5 h-5" />
            <span>Askit</span>
          </Link>

          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Sign in</h1>
            <p className="text-sm text-ink-secondary mt-1">
              Access your private document collections and MCP endpoints.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded border border-[var(--status-err)] bg-[var(--status-err-tint)] text-status-err text-xs"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={loading}
            className="btn-secondary w-full py-2.5"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="currentColor"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="currentColor"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="currentColor"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-subtle" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-canvas px-3 text-ink-muted">or sign in with email</span>
            </div>
          </div>

          <form onSubmit={signInWithEmail} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-ink-secondary mb-1.5">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-input py-2.5"
                placeholder="you@domain.com"
                required
              />
            </div>
            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-ink-secondary mb-1.5">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field-input py-2.5"
                placeholder="Enter your password"
                required
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p className="text-center text-xs text-ink-secondary">
            Need a workspace?{" "}
            <Link href="/signup" className="text-accent hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas flex items-center justify-center text-sm text-ink-muted">Loading...</div>}>
      <LoginForm />
    </Suspense>
  );
}
