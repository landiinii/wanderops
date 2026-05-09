import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useCreateTrip, useListTrips, type Trip } from "@workspace/api-client-react";
import { Plane, Search, Plus, Users, MapPin, Loader2, Database } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/useAuth";

const statusStyles: Record<string, string> = {
  active: "text-primary border-primary/25 bg-primary/10",
  upcoming: "text-accent-purple border-accent-purple/25 bg-accent-purple/10",
  completed: "text-accent-blue border-accent-blue/25 bg-accent-blue/10",
  archived: "text-muted-foreground border-border bg-muted/10",
};

export default function Trips() {
  const [filter, setFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const { data: trips, isLoading } = useListTrips();
  const createTrip = useCreateTrip();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { role } = useAuth();
  const canCreateTrips = role === "Admin" || role === "Advisor";

  const tripList = normalizeTrips(trips);

  const filteredTrips = tripList.filter((t) => {
    if (filter !== "all" && t.status !== filter) return false;
    if (search && !t.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const handleCreateTrip = () => {
    const today = new Date().toISOString().slice(0, 10);
    createTrip.mutate(
      {
        data: {
          name: "New trip",
          startDate: today,
          endDate: today,
          status: "upcoming",
        },
      },
      {
        onSuccess: (trip) => {
          setLocation(`/trips/${trip.id}`);
        },
        onError: () => {
          toast({
            title: "Could not create trip",
            description: "Please try again.",
            variant: "destructive",
          });
        },
      },
    );
  };

  return (
    <div className="p-6 max-w-7xl mx-auto flex flex-col gap-6 h-full">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-5 shrink-0">
        <div>
          <h1 className="font-serif font-semibold text-3xl text-foreground flex items-center gap-3">
            <Database className="w-6 h-6 text-primary" />
            Trips
          </h1>
          <p className="text-muted-foreground text-sm mt-1 font-sans font-light">All active and historical trips</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
            <input
              type="text"
              placeholder="Search trips..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-input border border-border text-sm pl-9 pr-3 py-2 rounded-md focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none transition-all placeholder:text-muted-foreground/50 font-sans"
            />
          </div>

          {canCreateTrips && (
            <button
              onClick={handleCreateTrip}
              disabled={createTrip.isPending}
              className="bg-primary text-primary-foreground hover:opacity-90 px-4 py-2 rounded-full text-sm font-semibold flex items-center gap-2 transition-opacity font-sans disabled:opacity-60"
              style={{ boxShadow: "var(--shadow-glow-primary-sm)" }}
            >
              {createTrip.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              New Trip
            </button>
          )}
        </div>
      </header>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2 shrink-0">
        {["all", "active", "upcoming", "completed", "archived"].map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-1.5 text-xs font-sans font-medium capitalize rounded-full border transition-colors ${
              filter === f
                ? "bg-primary/10 text-primary border-primary/30"
                : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/50"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto border border-border bg-card rounded-md">
        {isLoading ? (
          <div className="p-8 flex items-center justify-center h-full">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : filteredTrips.length === 0 ? (
          <div className="p-8 flex items-center justify-center h-full text-muted-foreground font-sans text-sm">
            No trips found
          </div>
        ) : (
          <div className="w-full">
            <div className="grid grid-cols-[auto_1fr_auto_auto_auto] gap-4 px-5 py-3 border-b border-border bg-muted/20 text-xs font-mono text-muted-foreground/60 uppercase tracking-widest">
              <div className="w-24">Status</div>
              <div>Name</div>
              <div className="w-32 text-center">Dates</div>
              <div className="w-20 text-center">Pax</div>
              <div className="w-20 text-center">Items</div>
            </div>
            <div className="divide-y divide-border">
              {filteredTrips.map((trip) => (
                <Link
                  key={trip.id}
                  href={`/trips/${trip.id}`}
                  className="grid grid-cols-[auto_1fr_auto_auto_auto] gap-4 px-5 py-4 items-center hover:bg-muted/20 transition-colors group cursor-pointer"
                >
                  <div className="w-24">
                    <span className={`text-[10px] px-2 py-0.5 rounded font-mono uppercase tracking-wide border ${
                      statusStyles[trip.status] ?? statusStyles.archived
                    }`}>
                      {trip.status}
                    </span>
                  </div>
                  <div className="font-sans font-medium text-foreground group-hover:text-primary transition-colors flex items-center gap-2">
                    <Plane className="w-4 h-4 text-muted-foreground/50 group-hover:text-primary transition-colors shrink-0" />
                    {trip.name}
                  </div>
                  <div className="w-32 text-center text-xs font-mono text-muted-foreground/60">
                    {new Date(trip.startDate).toLocaleDateString(undefined, { month: 'short', day: '2-digit' })} – {new Date(trip.endDate).toLocaleDateString(undefined, { month: 'short', day: '2-digit' })}
                  </div>
                  <div className="w-20 flex items-center justify-center gap-1 text-xs font-mono text-muted-foreground/60">
                    <Users className="w-3 h-3" />{trip.participantCount}
                  </div>
                  <div className="w-20 flex items-center justify-center gap-1 text-xs font-mono text-muted-foreground/60">
                    <MapPin className="w-3 h-3" />{trip.itemCount}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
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
