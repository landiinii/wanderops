import { User, Shield, LogOut } from "lucide-react";
import { useAuth } from "@/contexts/useAuth";

export default function Profile() {
  const { user, signOut } = useAuth();

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-8">
      <header className="border-b border-border pb-6">
        <h1 className="font-serif font-light text-3xl text-foreground flex items-center gap-3">
          <User className="w-7 h-7 text-primary" />
          Profile
        </h1>
        <p className="text-muted-foreground font-sans text-sm mt-1.5">
          Identity & access management
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1 space-y-6">
          <div className="border border-border bg-card p-5 rounded-md">
            <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground mb-4 flex items-center gap-2">
              <Shield className="w-3.5 h-3.5" />
              Access Level
            </h2>

            <div className="space-y-3">
              <div className="p-3 bg-background/60 border border-border rounded-md font-sans text-sm flex flex-col gap-1">
                <span className="text-muted-foreground text-xs font-mono uppercase tracking-widest">Email</span>
                <span className="text-foreground break-all">{user?.email ?? "—"}</span>
              </div>

              <div className="p-3 bg-background/60 border border-border rounded-md font-sans text-sm flex flex-col gap-1">
                <span className="text-muted-foreground text-xs font-mono uppercase tracking-widest">Role</span>
                <span className="text-primary font-medium">{user?.role ?? "—"}</span>
              </div>
            </div>

            <button
              onClick={() => signOut()}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 border border-border text-foreground px-4 py-2.5 rounded-md text-sm hover:border-primary/40 hover:text-primary transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="border border-border bg-card rounded-md p-6 space-y-3 text-sm font-sans">
            <p className="text-muted-foreground">
              Roles are managed by an administrator through Supabase{" "}
              <code className="text-foreground font-mono text-xs">app_metadata.role</code>. If you
              need elevated access (Admin or Advisor), ask an admin to update your account in the
              Supabase dashboard — your role will sync on your next sign-in.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
