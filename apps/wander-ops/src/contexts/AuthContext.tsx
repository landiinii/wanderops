import { createContext, useEffect, useMemo, useRef, useState } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { setAuthTokenGetter } from "@workspace/api-client-react";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";

export type AppRole = "Admin" | "Advisor" | "Participant";

/** Supabase tells us explicitly that we aren't still guessing from `session === null`. */
export type AuthHydrationStatus = "hydrating" | "signed_out" | "signed_in";

export interface AppUser {
  id: number;
  supabaseUserId: string | null;
  email: string;
  role: AppRole;
}

export interface AuthContextValue {
  /** Hydration has finished (`signed_out` or `signed_in`); never regress to `hydrating`. */
  authStatus: AuthHydrationStatus;
  /** Shorthand for routes and guards. */
  isHydrating: boolean;
  /**
   * @deprecated Use `isHydrating` or `authStatus === "hydrating"`.
   */
  isInitializing: boolean;
  /** Non-null when `authStatus === "signed_in"`. Prefer `authStatus === "signed_in"` for branching. */
  session: Session | null;
  /** Loaded from `/api/users/me`; null before first successful profile fetch or signed out. */
  user: AppUser | null;
  role: AppRole | null;
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signUpWithPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

setAuthTokenGetter(async () => {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
});

async function fetchAppUser(): Promise<AppUser | null> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return null;

  const res = await fetch("/api/users/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const body = await res.json();
  return {
    id: body.id,
    supabaseUserId: body.supabaseUserId ?? null,
    email: body.email,
    role: body.role as AppRole,
  };
}

async function refreshProfile(opts: {
  cancelled: boolean;
  setUser: React.Dispatch<React.SetStateAction<AppUser | null>>;
}) {
  try {
    const me = await fetchAppUser();
    if (!opts.cancelled) opts.setUser(me);
  } catch (err) {
    console.warn("[auth] profile fetch failed:", err);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthHydrationStatus>("hydrating");
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);

  /** First Supabase-backed resolution (listener or follow-up `getSession`) claims hydration synchronously. */
  const hydrateClaimedRef = useRef(false);
  const lastUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const clearSessionState = () => {
      lastUserIdRef.current = null;
      setAuthStatus("signed_out");
      setSession(null);
      setUser(null);
      queryClient.clear();
    };

    const finalizeFirstHydration = (newSession: Session | null) => {
      if (cancelled) return;

      if (newSession?.user?.id) {
        lastUserIdRef.current = newSession.user.id;
        setAuthStatus("signed_in");
        setSession(newSession);
        void refreshProfile({ cancelled, setUser });
      } else {
        clearSessionState();
      }
    };

    const applyPostHydrationChange = async (event: AuthChangeEvent, newSession: Session | null) => {
      if (cancelled) return;

      if (!newSession) {
        clearSessionState();
        return;
      }

      const uid = newSession.user.id;
      const uidChanged = uid !== lastUserIdRef.current;

      setAuthStatus("signed_in");
      setSession(newSession);

      const shouldReloadProfile =
        uidChanged ||
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED";

      if (uidChanged) {
        lastUserIdRef.current = uid;
        queryClient.clear();
      }

      if (shouldReloadProfile) await refreshProfile({ cancelled, setUser });
    };

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      const sess = newSession ?? null;

      if (!hydrateClaimedRef.current) {
        hydrateClaimedRef.current = true;
        finalizeFirstHydration(sess);
        return;
      }

      await applyPostHydrationChange(event, sess);
    });

    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (!hydrateClaimedRef.current) {
        hydrateClaimedRef.current = true;
        finalizeFirstHydration(data.session ?? null);
      }
    });

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      void supabase.auth.getSession().catch((err) => {
        console.warn("[auth] visibility refresh failed:", err);
      });
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onVisibility);

    return () => {
      cancelled = true;
      hydrateClaimedRef.current = false;
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onVisibility);
    };
  }, []);

  const isHydrating = authStatus === "hydrating";

  const value = useMemo<AuthContextValue>(
    () => ({
      authStatus,
      isHydrating,
      isInitializing: isHydrating,
      session,
      user,
      role: user?.role ?? null,
      signInWithPassword: async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return { error: error?.message ?? null };
      },
      signUpWithPassword: async (email, password) => {
        const { error } = await supabase.auth.signUp({ email, password });
        return { error: error?.message ?? null };
      },
      signOut: async () => {
        await supabase.auth.signOut();
      },
    }),
    [authStatus, isHydrating, session, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
