import { User, Shield } from "lucide-react";

export default function Profile() {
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
                <span className="text-foreground">dev@wanderops.local</span>
              </div>

              <div className="p-3 bg-background/60 border border-border rounded-md font-sans text-sm flex flex-col gap-1">
                <span className="text-muted-foreground text-xs font-mono uppercase tracking-widest">Role</span>
                <span className="text-primary font-medium">Admin</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="border border-border bg-card rounded-md p-6">
            <p className="text-muted-foreground font-sans text-sm">
              Authentication is not yet configured. This page will be updated when Supabase auth is integrated.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
