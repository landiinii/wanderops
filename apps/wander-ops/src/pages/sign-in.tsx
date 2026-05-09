import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { ChevronRight, Loader2 } from "lucide-react";
import wordmark from "@assets/transparent_wordmark.png";
import { useAuth } from "@/contexts/useAuth";

export default function SignIn() {
  const { signInWithPassword, authStatus } = useAuth();
  const [, navigate] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (authStatus === "signed_in") navigate("/dashboard", { replace: true });
  }, [authStatus, navigate]);

  if (authStatus === "hydrating") {
    return (
      <div className="min-h-[100dvh] bg-background flex items-center justify-center text-primary">
        <Loader2 className="w-6 h-6 animate-spin" aria-label="Signing in…" />
      </div>
    );
  }

  if (authStatus === "signed_in") return null;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const { error } = await signInWithPassword(email.trim(), password);
    setSubmitting(false);
    if (error) {
      setError(error);
      return;
    }
    // The session-effect above will navigate once Supabase populates the
    // session in AuthContext.
  }

  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex flex-col font-sans">
      <header className="border-b border-border">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/landing">
            <img src={wordmark} alt="WanderOps" className="h-8 w-auto cursor-pointer" />
          </Link>
          <Link href="/sign-up" className="text-sm text-muted-foreground hover:text-foreground">
            Need an account? <span className="text-primary">Sign up</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <h1 className="font-serif font-semibold text-3xl text-foreground mb-2">Sign in</h1>
          <p className="text-sm text-muted-foreground mb-8">
            Welcome back. Enter your credentials to continue.
          </p>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="w-full px-3 py-2.5 bg-card border border-border rounded-md text-sm text-foreground focus:outline-none focus:border-primary/50"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="w-full px-3 py-2.5 bg-card border border-border rounded-md text-sm text-foreground focus:outline-none focus:border-primary/50"
              />
            </div>

            {error && (
              <div className="text-sm text-red-400 bg-red-500/5 border border-red-500/20 rounded-md p-3">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-primary text-primary-foreground px-5 py-3 rounded-full text-sm font-semibold hover:opacity-90 transition-opacity flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ boxShadow: "var(--shadow-glow-primary-sm)" }}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Signing in…
                </>
              ) : (
                <>
                  Sign in <ChevronRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
