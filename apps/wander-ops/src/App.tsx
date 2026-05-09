import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";

import Landing from "@/pages/landing";
import Dashboard from "@/pages/dashboard";
import Trips from "@/pages/trips";
import TripDetail from "@/pages/trip-detail";
import Staging from "@/pages/staging";
import Field from "@/pages/field";
import Profile from "@/pages/profile";
import NotFound from "@/pages/not-found";
import { AuthLayout } from "@/components/layout/AuthLayout";

function AppRoutes() {
  return (
    <QueryClientProvider client={queryClient}>
      <Switch>
        <Route path="/">
          <Redirect to="/dashboard" />
        </Route>
        <Route path="/dashboard">
          <AuthLayout><Dashboard /></AuthLayout>
        </Route>
        <Route path="/trips">
          <AuthLayout><Trips /></AuthLayout>
        </Route>
        <Route path="/trips/:tripId">
          <AuthLayout><TripDetail /></AuthLayout>
        </Route>
        <Route path="/trips/:tripId/staging">
          <AuthLayout><Staging /></AuthLayout>
        </Route>
        <Route path="/field">
          <AuthLayout><Field /></AuthLayout>
        </Route>
        <Route path="/profile">
          <AuthLayout><Profile /></AuthLayout>
        </Route>
        <Route component={NotFound} />
      </Switch>
    </QueryClientProvider>
  );
}

export default function App() {
  return (
    <WouterRouter>
      <AppRoutes />
    </WouterRouter>
  );
}
