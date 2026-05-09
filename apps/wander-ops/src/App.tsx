import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { AuthProvider } from "@/contexts/AuthContext";
import { useAuth } from "@/contexts/useAuth";

import Landing from "@/pages/landing";
import SignIn from "@/pages/sign-in";
import SignUp from "@/pages/sign-up";
import Dashboard from "@/pages/dashboard";
import Trips from "@/pages/trips";
import TripDetail from "@/pages/trip-detail";
import Staging from "@/pages/staging";
import Field from "@/pages/field";
import Profile from "@/pages/profile";
import NotFound from "@/pages/not-found";
import { AuthLayout } from "@/components/layout/AuthLayout";

function FullScreenLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground font-mono text-xs uppercase tracking-widest">
      Loading…
    </div>
  );
}

function Protected({ children }: { children: React.ReactNode }) {
  const { authStatus } = useAuth();
  if (authStatus === "hydrating") return <FullScreenLoader />;
  if (authStatus === "signed_out") return <Redirect to="/sign-in" />;
  return <AuthLayout>{children}</AuthLayout>;
}

function AppRoutes() {
  return (
    <Switch>
      <Route path="/">
        <Redirect to="/dashboard" />
      </Route>
      <Route path="/landing" component={Landing} />
      <Route path="/sign-in" component={SignIn} />
      <Route path="/sign-up" component={SignUp} />
      <Route path="/dashboard">
        <Protected><Dashboard /></Protected>
      </Route>
      <Route path="/trips">
        <Protected><Trips /></Protected>
      </Route>
      <Route path="/trips/:tripId">
        <Protected><TripDetail /></Protected>
      </Route>
      <Route path="/trips/:tripId/staging">
        <Protected><Staging /></Protected>
      </Route>
      <Route path="/field">
        <Protected><Field /></Protected>
      </Route>
      <Route path="/profile">
        <Protected><Profile /></Protected>
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <WouterRouter>
          <AppRoutes />
        </WouterRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
