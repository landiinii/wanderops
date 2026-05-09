import { Link, useLocation } from "wouter";
import { LayoutDashboard, Map, Compass, UserCircle, Eye, EyeOff, LogOut } from "lucide-react";
import { ViewModeProvider, useViewMode } from "@/contexts/ViewModeContext";
import { useAuth } from "@/contexts/useAuth";
import logomark from "@assets/transparent_logo.png";

function SidebarContent() {
  const [location] = useLocation();
  const { viewMode, setViewMode, canSwitchMode } = useViewMode();
  const { user, signOut } = useAuth();

  const links = [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/trips", label: "Expeditions", icon: Map },
    { href: "/field", label: "Guest View", icon: Compass },
    { href: "/profile", label: "Profile", icon: UserCircle },
  ];

  return (
    <div className="w-56 border-r border-border bg-sidebar flex flex-col h-screen sticky top-0 shrink-0">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-border">
        <div className="flex items-center gap-3">
          <img src={logomark} alt="WanderOps" className="h-8 w-auto" />
          <div>
            <div className="font-serif font-semibold text-sm text-foreground tracking-tight">
              WanderOps
            </div>
            <div className="font-mono text-[9px] text-muted-foreground tracking-[0.18em] uppercase -mt-0.5">
              Intelligent Travel
            </div>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 py-5 flex flex-col gap-0.5 px-3 overflow-y-auto">
        <div className="text-[9px] text-muted-foreground/50 mb-2 px-2 font-mono uppercase tracking-[0.2em]">
          Navigate
        </div>
        {links.map((link) => {
          const isActive = location === link.href || location.startsWith(link.href + "/");
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`flex items-center gap-3 px-3 py-2.5 text-sm rounded-md transition-all ${
                isActive
                  ? "bg-primary/12 text-primary border-l-2 border-primary pl-2.5"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50 border-l-2 border-transparent"
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="font-sans text-[13px] font-medium">{link.label}</span>
            </Link>
          );
        })}
      </div>

      {/* Role switcher (only for non-Participants) */}
      {canSwitchMode && (
        <div className="px-3 pb-2 pt-1 border-t border-border/50">
          <div className="text-[9px] text-muted-foreground/50 mb-2 px-2 font-mono uppercase tracking-[0.2em]">
            View As
          </div>
          <div className="flex gap-1.5 p-1 bg-muted/30 rounded-md border border-border">
            <button
              onClick={() => setViewMode("advisor")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded text-[11px] font-sans font-medium transition-all ${
                viewMode === "advisor"
                  ? "bg-card text-primary shadow-sm border border-primary/20"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <EyeOff className="w-3 h-3" />
              Planner
            </button>
            <button
              onClick={() => setViewMode("participant")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded text-[11px] font-sans font-medium transition-all ${
                viewMode === "participant"
                  ? "bg-card text-primary shadow-sm border border-primary/20"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Eye className="w-3 h-3" />
              Guest
            </button>
          </div>
          {viewMode === "participant" && (
            <p className="text-[9px] text-primary/60 font-mono text-center mt-1.5 px-1">
              Previewing guest experience
            </p>
          )}
        </div>
      )}

      {/* Account */}
      <div className="p-3 border-t border-border space-y-1">
        <div className="px-3 py-2 mb-1 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] text-muted-foreground font-sans truncate">
              {user?.email ?? "—"}
            </div>
            <div className="text-[9px] font-mono text-primary/70 uppercase tracking-widest mt-0.5">
              {user?.role ?? "loading"}
            </div>
          </div>
          <button
            onClick={() => signOut()}
            title="Sign out"
            className="text-muted-foreground hover:text-foreground transition-colors p-1 rounded hover:bg-muted/50 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuthLayout({ children }: { children: React.ReactNode }) {
  const { role } = useAuth();
  return (
    <ViewModeProvider userRole={role ?? undefined}>
      <div className="min-h-screen flex w-full bg-background text-foreground selection:bg-primary/20 selection:text-primary">
        <SidebarContent />
        <div className="flex-1 min-w-0 overflow-auto">
          {children}
        </div>
      </div>
    </ViewModeProvider>
  );
}
