import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { ChevronRight, Loader2 } from "lucide-react";
import wordmark from "@assets/transparent_wordmark.png";
import { useAuth } from "@/contexts/useAuth";

export default function SignUp() {
  const { signUpWithPassword, authStatus } = useAuth();
  const [, navigate] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  useEffect(() => {
    if (authStatus === "signed_in" && !needsConfirmation) navigate("/dashboard", { replace: true });
  }, [authStatus, needsConfirmation, navigate]);

  if (authStatus === "hydrating") {
    return (
      <div className="min-h-[100dvh] bg-background flex items-center justify-center text-primary">
        <Loader2 className="w-6 h-6 animate-spin" aria-label="Checking session…" />
      </div>
    );
  }

  if (authStatus === "signed_in" && !needsConfirmation) return null;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    setSubmitting(true);
    const { error } = await signUpWithPassword(email.trim(), password);
    setSubmitting(false);
    if (error) {
      setError(error);
      return;
    }
    // If the project requires email confirmation, signUp returns no session.
    // Show a confirmation note rather than redirecting into the app.
    setNeedsConfirmation(true);
  }

  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex flex-col font-sans">
      <header className="border-b border-border">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/landing">
            <img src={wordmark} alt="WanderOps" className="h-8 w-auto cursor-pointer" />
          </Link>
          <Link href="/sign-in" className="text-sm text-muted-foreground hover:text-foreground">
            Already have an account? <span className="text-primary">Sign in</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <h1 className="font-serif font-semibold text-3xl text-foreground mb-2">Create account</h1>
          <p className="text-sm text-muted-foreground mb-8">
            Sign up as an advisor to start building expeditions. Participants are added by their advisor.
          </p>

          {needsConfirmation ? (
            <div className="border border-primary/20 bg-primary/5 rounded-md p-5 text-sm text-foreground space-y-3">
              <p className="font-medium">Check your email</p>
              <p className="text-muted-foreground">
                We sent a confirmation link to <span className="text-foreground">{email}</span>. Click it
                to verify your address, then return here to sign in.
              </p>
              <Link
                href="/sign-in"
                className="inline-flex items-center gap-2 text-primary text-sm hover:underline"
              >
                Go to sign in <ChevronRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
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
                  autoComplete="new-password"
                  minLength={8}
                  className="w-full px-3 py-2.5 bg-card border border-border rounded-md text-sm text-foreground focus:outline-none focus:border-primary/50"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  Confirm password
                </label>
                <input
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  autoComplete="new-password"
                  minLength={8}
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
                    <Loader2 className="w-4 h-4 animate-spin" /> Creating account…
                  </>
                ) : (
                  <>
                    Create account <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
