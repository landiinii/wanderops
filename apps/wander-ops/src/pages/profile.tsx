import { useEffect, useState } from "react";
import { User, Shield, LogOut, NotebookPen } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetMeQueryKey,
  useGetMe,
  useUpdateMe,
} from "@workspace/api-client-react";
import { useAuth } from "@/contexts/useAuth";
import { useToast } from "@/hooks/use-toast";

const PLAYBOOK_MAX = 32000;

export default function Profile() {
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: me, isLoading: meLoading } = useGetMe();
  const updateMe = useUpdateMe({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
        toast({ title: "Advisor playbook saved" });
      },
      onError: () => {
        toast({
          title: "Could not save",
          description: "Try again in a moment.",
          variant: "destructive",
        });
      },
    },
  });

  const canEditPlaybook = user?.role === "Advisor" || user?.role === "Admin";
  const [playbookDraft, setPlaybookDraft] = useState("");

  useEffect(() => {
    if (!me) return;
    setPlaybookDraft(me.advisorContext ?? "");
  }, [me]);

  const playbookDirty = me != null && playbookDraft !== (me.advisorContext ?? "");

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
                <span className="text-muted-foreground text-xs font-mono uppercase tracking-widest">
                  Email
                </span>
                <span className="text-foreground break-all">{user?.email ?? "—"}</span>
              </div>

              <div className="p-3 bg-background/60 border border-border rounded-md font-sans text-sm flex flex-col gap-1">
                <span className="text-muted-foreground text-xs font-mono uppercase tracking-widest">
                  Role
                </span>
                <span className="text-primary font-medium">{user?.role ?? "—"}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => signOut()}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 border border-border text-foreground px-4 py-2.5 rounded-md text-sm hover:border-primary/40 hover:text-primary transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {canEditPlaybook && (
            <div className="border border-border bg-card rounded-md p-6 space-y-4">
              <div className="flex items-start gap-3">
                <NotebookPen className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-serif text-lg text-foreground">Advisor playbook</h2>
                  <p className="text-muted-foreground font-sans text-sm mt-1">
                    Notes that apply across your trips: restaurant shortlists by area, airline and hotel
                    contacts, ground rules, and anything else you want planning and guest concierge to
                    treat as your default context. It is combined with each trip&apos;s live data —
                    not a replacement for itinerary details.
                  </p>
                </div>
              </div>

              <textarea
                className="w-full min-h-[220px] rounded-md border border-border bg-background px-3 py-2 text-sm font-sans text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                placeholder="e.g. Preferred contacts at CX, sushi picks in Ginza, always book aisle seats for Ms. Chen…"
                maxLength={PLAYBOOK_MAX}
                disabled={meLoading || updateMe.isPending}
                value={playbookDraft}
                onChange={(e) => setPlaybookDraft(e.target.value.slice(0, PLAYBOOK_MAX))}
              />
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-muted-foreground">
                <span>
                  {playbookDraft.length} / {PLAYBOOK_MAX}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      !playbookDirty || meLoading || updateMe.isPending || playbookDraft.length > PLAYBOOK_MAX
                    }
                    className="inline-flex items-center justify-center rounded-md border border-primary bg-primary px-4 py-2 text-sm font-sans text-primary-foreground disabled:opacity-40 disabled:pointer-events-none hover:opacity-90"
                    onClick={() =>
                      updateMe.mutate({
                        data: {
                          advisorContext: playbookDraft.trim() === "" ? null : playbookDraft.trim(),
                        },
                      })
                    }
                  >
                    {updateMe.isPending ? "Saving…" : "Save playbook"}
                  </button>
                </div>
              </div>
            </div>
          )}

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
