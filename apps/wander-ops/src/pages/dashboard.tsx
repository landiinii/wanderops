import { useGetDashboardSummary, useListTrips, getListTripsQueryKey, type Trip } from "@workspace/api-client-react";
import { Users, CalendarDays, TrendingUp, Clock, ArrowRight, Plus, Inbox } from "lucide-react";
import { Link } from "wouter";

function StatCard({
  label,
  value,
  isLoading,
  color,
  icon: Icon,
}: {
  label: string;
  value?: number;
  isLoading: boolean;
  color: string;
  icon: React.ElementType;
}) {
  return (
    <div className="border border-border bg-card p-6 relative overflow-hidden group rounded-md hover:border-border/60 transition-colors">
      <div
        className="absolute top-0 right-0 w-28 h-28 -mr-14 -mt-14 rounded-full blur-3xl opacity-20 transition-all group-hover:opacity-35 duration-700"
        style={{ backgroundColor: color }}
      />
      <div className="relative z-10 flex items-start justify-between">
        <div>
          <div className="text-[10px] text-muted-foreground/60 mb-3 font-mono uppercase tracking-[0.18em]">
            {label}
          </div>
          <div className="font-serif font-semibold text-4xl text-foreground" style={{ letterSpacing: "-0.03em" }}>
            {isLoading ? <span className="opacity-20">—</span> : (value ?? 0)}
          </div>
        </div>
        <div
          className="p-2 rounded-md shrink-0"
          style={{ backgroundColor: `${color}18`, border: `1px solid ${color}30`, color }}
        >
          <Icon className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { data: summary, isLoading: isSummaryLoading } = useGetDashboardSummary();
  const { data: upcomingTrips, isLoading: isTripsLoading } = useListTrips(
    { status: "upcoming" },
    { query: { staleTime: 30_000, queryKey: getListTripsQueryKey({ status: "upcoming" }) } },
  );
  const { data: activeTrips } = useListTrips(
    { status: "active" },
    { query: { staleTime: 30_000, queryKey: getListTripsQueryKey({ status: "active" }) } },
  );

  const recentTrips = dedupeTripsById([
    ...normalizeTrips(activeTrips),
    ...normalizeTrips(upcomingTrips),
  ]).slice(0, 5);

  return (
    <div className="p-8 max-w-6xl mx-auto flex flex-col gap-10">
      {/* Page header */}
      <header className="flex items-end justify-between border-b border-border pb-6">
        <div>
          <p className="font-mono text-[10px] text-muted-foreground/50 uppercase tracking-[0.2em] mb-2">
            WanderOps · Mission Control
          </p>
          <h1 className="font-serif font-semibold text-4xl text-foreground leading-tight">
            Good morning.
          </h1>
          <p className="text-muted-foreground text-sm mt-2 font-sans font-light">
            Here is a summary of your expeditions.
          </p>
        </div>
        <Link
          href="/trips"
          className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 rounded-full text-sm font-sans font-semibold hover:opacity-90 transition-opacity"
          style={{ boxShadow: "var(--shadow-glow-primary-sm)" }}
        >
          <Plus className="w-4 h-4" />
          New Expedition
        </Link>
      </header>

      {/* KPI Grid */}
      <section>
        <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground/50 mb-4">
          At a Glance
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Active Journeys"
            value={summary?.activeTrips}
            isLoading={isSummaryLoading}
            icon={TrendingUp}
            color="#dca679"
          />
          <StatCard
            label="Upcoming"
            value={summary?.upcomingTrips}
            isLoading={isSummaryLoading}
            icon={Clock}
            color="#9e88c8"
          />
          <StatCard
            label="Guests Enrolled"
            value={summary?.totalParticipants}
            isLoading={isSummaryLoading}
            icon={Users}
            color="#56a1af"
          />
          <StatCard
            label="Pending Review"
            value={summary?.pendingStagingItems}
            isLoading={isSummaryLoading}
            icon={Inbox}
            color="#f9c88c"
          />
        </div>
      </section>

      {/* Current & Upcoming Expeditions */}
      <section>
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground/50">
            Your Expeditions
          </h2>
          <Link
            href="/trips"
            className="text-xs text-muted-foreground hover:text-foreground font-sans flex items-center gap-1.5 transition-colors"
          >
            View all
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        {isTripsLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 bg-card border border-border rounded-md animate-pulse" />
            ))}
          </div>
        ) : recentTrips.length === 0 ? (
          <div className="border border-dashed border-border rounded-md p-14 text-center">
            <div className="w-12 h-12 bg-muted/30 rounded-full flex items-center justify-center mx-auto mb-4">
              <CalendarDays className="w-5 h-5 text-muted-foreground/40" />
            </div>
            <p className="font-serif font-semibold text-lg text-foreground mb-2">
              No expeditions yet
            </p>
            <p className="text-muted-foreground text-sm font-sans mb-5">
              Your upcoming journeys will appear here.
            </p>
            <Link
              href="/trips"
              className="inline-flex items-center gap-2 border border-primary/30 text-primary bg-primary/8 hover:bg-primary/12 px-5 py-2 rounded-full text-sm font-sans transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Plan First Expedition
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {recentTrips.map((trip) => (
              <Link key={trip.id} href={`/trips/${trip.id}`} className="block group">
                <div className="border border-border bg-card hover:border-primary/20 transition-all rounded-md p-5 relative overflow-hidden">
                  <div className="absolute left-0 top-0 w-0.5 h-full bg-primary/0 group-hover:bg-primary/50 transition-all duration-300 rounded-l-md" />
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-3 mb-1.5">
                        <span
                          className={`text-[9px] px-2 py-0.5 rounded-full font-mono uppercase tracking-wider border ${
                            trip.status === "active"
                              ? "text-primary border-primary/25 bg-primary/10"
                              : "text-accent-purple border-accent-purple/25 bg-accent-purple/10"
                          }`}
                        >
                          {trip.status}
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground/50">
                          {trip.participantCount} guests · {trip.itemCount} segments
                        </span>
                      </div>
                      <h3 className="font-serif font-medium text-lg text-foreground group-hover:text-primary transition-colors truncate">
                        {trip.name}
                      </h3>
                      <p className="text-xs font-mono text-muted-foreground/60 mt-0.5">
                        {new Date(trip.startDate).toLocaleDateString("en-US", {
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                        })}{" "}
                        —{" "}
                        {new Date(trip.endDate).toLocaleDateString("en-US", {
                          month: "long",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                    <div className="w-8 h-8 flex items-center justify-center border border-border rounded-md group-hover:border-primary/30 group-hover:bg-primary/8 text-muted-foreground group-hover:text-primary transition-all shrink-0">
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Summary footer */}
      <section className="border border-border/60 bg-card/50 rounded-md p-6 grid grid-cols-2 gap-6">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-muted-foreground/50 mb-1.5">
            Total Expeditions
          </div>
          <div className="font-serif font-semibold text-2xl text-foreground">
            {isSummaryLoading ? "—" : summary?.totalTrips ?? 0}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-muted-foreground/50 mb-1.5">
            Departing This Month
          </div>
          <div className="font-serif font-semibold text-2xl text-foreground">
            {isSummaryLoading ? "—" : summary?.tripsThisMonth ?? 0}
          </div>
        </div>
      </section>
    </div>
  );
}

function normalizeTrips(value: unknown): Trip[] {
  if (Array.isArray(value)) {
    return value;
  }

  if (!value || typeof value !== "object") {
    return [];
  }

  const record = value as Record<string, unknown>;
  if (Array.isArray(record.trips)) {
    return record.trips as Trip[];
  }

  return [];
}

function dedupeTripsById(trips: Trip[]): Trip[] {
  const seen = new Set<number>();
  return trips.filter((trip) => {
    if (seen.has(trip.id)) {
      return false;
    }
    seen.add(trip.id);
    return true;
  });
}
