"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useSearchParams } from "next/navigation";
import { AskitMark } from "@/components/brand";

function SignupForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const redirect = searchParams.get("redirect") ?? "/app";
  const supabase = createClient();

  async function signUpWithEmail(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    const { error: err } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirect)}`,
      },
    });
    setLoading(false);
    if (err) {
      setError(err.message);
      return;
    }
    setMessage("Check your inbox for the confirmation link");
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
      {/* Left Scene Pane */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden bg-sidebar border-r border-subtle p-10 flex-col justify-between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/hero-scene.jpg"
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-right opacity-85"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, #0f0f10 0%, rgba(15,15,16,0.25) 22%, rgba(15,15,16,0.08) 76%, #0f0f10 100%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(15,15,16,0.82) 0%, rgba(15,15,16,0.12) 45%, rgba(15,15,16,0.92) 100%)",
          }}
        />

        <Link href="/" className="relative z-10 inline-flex items-center gap-2.5 text-ink">
          <AskitMark className="w-5 h-5" />
          <span className="text-[17px] font-medium tracking-tight">Askit</span>
        </Link>

        <div className="relative z-10 max-w-md space-y-2">
          <p className="text-[22px] font-normal tracking-[-0.02em] text-ink leading-snug">
            Upload your files, connect your tools and verify every claim by page
          </p>
        </div>
      </div>

      {/* Right Form Pane */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-[360px] space-y-6">
          <Link href="/" className="lg:hidden inline-flex items-center gap-2.5 text-ink mb-2">
            <AskitMark className="w-5 h-5" />
            <span className="text-[16px] font-medium">Askit</span>
          </Link>

          <div className="space-y-1.5">
            <h1 className="text-[26px] font-normal tracking-[-0.02em] text-ink">Create your account</h1>
            <p className="text-[14px] text-ink-secondary">
              Start indexing documents and connecting MCP tools
            </p>
          </div>

          {error && (
            <div role="alert" className="px-3.5 py-2.5 rounded-[9px] border border-subtle bg-card text-[13px] text-status-err">
              {error}
            </div>
          )}
          {message && (
            <div role="status" className="px-3.5 py-2.5 rounded-[9px] border border-subtle bg-card text-[13px] text-status-ok">
              {message}
            </div>
          )}

          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={loading}
            className="btn-secondary w-full h-10"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google
          </button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-subtle" />
            </div>
            <div className="relative flex justify-center text-[12px]">
              <span className="bg-canvas px-3 text-ink-muted">or email</span>
            </div>
          </div>

          <form onSubmit={signUpWithEmail} className="space-y-4">
            <div>
              <label htmlFor="signup-email" className="block text-[13px] text-ink-secondary mb-1.5">
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-input h-10"
                placeholder="name@company.com"
                required
              />
            </div>
            <div>
              <label htmlFor="signup-password" className="block text-[13px] text-ink-secondary mb-1.5">
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field-input h-10"
                placeholder="Minimum 6 characters"
                required
                minLength={6}
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full h-10">
              {loading ? "Creating account..." : "Create account"}
            </button>
          </form>

          <p className="text-center text-[13px] text-ink-secondary">
            Already have an account?{" "}
            <Link href="/login" className="text-ink hover:underline underline-offset-4">
              Log in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <SignupForm />
    </Suspense>
  );
}
