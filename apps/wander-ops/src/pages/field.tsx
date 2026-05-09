import { useGetMe, useListTrips, type Trip } from "@workspace/api-client-react";
import { Link } from "wouter";
import { Plane, Calendar, Users, ChevronRight, Loader2, Palmtree } from "lucide-react";

export default function Field() {
  const { data: user, isLoading: isUserLoading } = useGetMe();
  const { data: activeTrips, isLoading: isActiveLoading } = useListTrips({ status: "active" });
  const { data: upcomingTrips, isLoading: isUpcomingLoading } = useListTrips({ status: "upcoming" });

  const isLoading = isUserLoading || isActiveLoading || isUpcomingLoading;
  const normalizedActiveTrips = normalizeTrips(activeTrips);
  const normalizedUpcomingTrips = normalizeTrips(upcomingTrips);
  const allTrips = [...normalizedActiveTrips, ...normalizedUpcomingTrips];

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center text-primary">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="max-w-4xl mx-auto space-y-10">
        {/* Header */}
        <header className="border-b border-border pb-8">
          <p className="font-mono text-[10px] text-muted-foreground/50 uppercase tracking-[0.2em] mb-3">
            Guest Portal
          </p>
          <h1 className="font-serif font-semibold text-4xl text-foreground mb-2">
            Your Journeys
          </h1>
          {user && (
            <p className="text-muted-foreground font-sans text-sm font-light">
              Welcome back,{" "}
              <span className="text-foreground font-medium">{user.email}</span>
            </p>
          )}
        </header>

        {/* Trips */}
        <main>
          {allTrips.length === 0 ? (
            <div className="border border-dashed border-border rounded-md p-16 text-center">
              <div className="w-14 h-14 bg-muted/30 rounded-full flex items-center justify-center mx-auto mb-5">
                <Palmtree className="w-6 h-6 text-muted-foreground/30" />
              </div>
              <p className="font-serif font-semibold text-xl text-foreground mb-2">
                No journeys scheduled
              </p>
              <p className="text-muted-foreground text-sm font-sans font-light">
                Your upcoming expeditions will appear here once your concierge has prepared them.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {normalizedActiveTrips.length > 0 && (
                <div>
                  <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground/50 mb-3">
                    Currently Active
                  </h2>
                  <div className="space-y-3">
                    {normalizedActiveTrips.map((trip) => (
                      <TripCard key={trip.id} trip={trip} isActive />
                    ))}
                  </div>
                </div>
              )}
              {normalizedUpcomingTrips.length > 0 && (
                <div className={normalizedActiveTrips.length > 0 ? "mt-8" : ""}>
                  <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground/50 mb-3">
                    Coming Up
                  </h2>
                  <div className="space-y-3">
                    {normalizedUpcomingTrips.map((trip) => (
                      <TripCard key={trip.id} trip={trip} isActive={false} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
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

function TripCard({ trip, isActive }: { trip: any; isActive: boolean }) {
  return (
    <Link href={`/trips/${trip.id}`} className="block group">
      <div className="border border-border bg-card p-6 hover:border-primary/25 transition-all rounded-md relative overflow-hidden">
        <div
          className="absolute top-0 right-0 w-48 h-48 -mr-24 -mt-24 rounded-full blur-3xl opacity-10 group-hover:opacity-20 transition-opacity duration-700"
          style={{ backgroundColor: isActive ? "#dca679" : "#9e88c8" }}
        />
        <div className="relative z-10 flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3 mb-3">
              <div
                className={`flex items-center gap-1.5 text-[10px] px-2.5 py-1 rounded-full font-mono uppercase tracking-wider border ${
                  isActive
                    ? "text-primary border-primary/25 bg-primary/10"
                    : "text-accent-purple border-accent-purple/25 bg-accent-purple/10"
                }`}
              >
                <div
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: isActive ? "#dca679" : "#9e88c8",
                    animation: isActive ? "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite" : "none",
                  }}
                />
                {isActive ? "Live" : "Upcoming"}
              </div>
            </div>
            <h3 className="font-serif font-medium text-xl text-foreground group-hover:text-primary transition-colors mb-3 truncate">
              {trip.name}
            </h3>
            {trip.hypeDescription && (
              <p className="text-muted-foreground text-sm font-sans font-light mb-3 line-clamp-2 leading-relaxed">
                {trip.hypeDescription}
              </p>
            )}
            <div className="flex items-center gap-5 text-xs font-mono text-muted-foreground/60">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                {new Date(trip.startDate).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                })}{" "}
                —{" "}
                {new Date(trip.endDate).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                {trip.participantCount} guests
              </span>
              <span className="flex items-center gap-1.5">
                <Plane className="w-3.5 h-3.5" />
                {trip.itemCount} segments
              </span>
            </div>
          </div>
          <div className="w-9 h-9 flex items-center justify-center border border-border rounded-md group-hover:border-primary/30 group-hover:bg-primary/8 text-muted-foreground group-hover:text-primary transition-all shrink-0">
            <ChevronRight className="w-4 h-4" />
          </div>
        </div>
      </div>
    </Link>
  );
}
