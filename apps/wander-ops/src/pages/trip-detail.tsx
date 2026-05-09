import { useParams, Link } from "wouter";
import {
  useGetTrip,
  useListItineraryEvents,
  useCreateItineraryEvent,
  useUpdateItineraryEvent,
  useDeleteItineraryEvent,
  useListTripAssets,
  useCreateTripAsset,
  useUpdateTripAsset,
  useDeleteTripAsset,
  useListOpportunities,
  useCreateOpportunity,
  useUpdateOpportunity,
  useDeleteOpportunity,
  useListTripNotes,
  useCreateTripNote,
  useUpdateTripNote,
  useDeleteTripNote,
  useListTravelGroups,
  useCreateTravelGroup,
  useDeleteTravelGroup,
  useInviteParticipant,
  useRemoveParticipant,
  useUpdateTrip,
  getListItineraryEventsQueryKey,
  getListTripAssetsQueryKey,
  getListOpportunitiesQueryKey,
  getListTripNotesQueryKey,
  getListTravelGroupsQueryKey,
  getGetTripQueryKey,
  getListTripsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useViewMode } from "@/contexts/ViewModeContext";
import { ChatPanel } from "@/components/ChatPanel";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as DatePickerCalendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useState, useEffect } from "react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import {
  ChevronLeft,
  Plus,
  Trash2,
  Edit2,
  Loader2,
  Plane,
  Bed,
  Car,
  Star,
  Clock,
  MapPin,
  Users,
  FolderOpen,
  Link2,
  ArrowRight,
  Shield,
  Calendar,
  UserPlus,
  X,
  Sparkles,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  BookMarked,
  StickyNote,
  CheckSquare,
  Square,
  FileUp,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

type AnyNote = {
  id: number;
  tripId: number;
  locationId?: number | null;
  groupId?: number | null;
  title?: string | null;
  content: string;
  isTask: boolean;
  dueAt?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

type AnyEvent = {
  id: number;
  tripId: number;
  locationId?: number | null;
  title: string;
  startTime: string;
  endTime?: string | null;
  eventType: string;
  isBackup: boolean;
  details: Record<string, unknown>;
  location?: { id: number; name: string; address?: string | null; googleMapsUrl?: string | null } | null;
  resources?: Array<{ id: number; eventId: number; label: string; url: string }>;
  createdAt: string;
};

type AnyAsset = {
  id: number;
  tripId: number;
  locationId?: number | null;
  category: string;
  title: string;
  details: Record<string, unknown>;
  location?: { id: number; name: string; address?: string | null; googleMapsUrl?: string | null } | null;
  createdAt: string;
};

type AnyOpportunity = {
  id: number;
  tripId: number;
  locationId?: number | null;
  title: string;
  details: Record<string, unknown>;
  location?: { id: number; name: string; address?: string | null; googleMapsUrl?: string | null } | null;
  createdAt: string;
};

// ─── Constants ─────────────────────────────────────────────────────────────────

const TRANSPORT_EVENT_TYPES = new Set(["flight", "transfer", "transportation_to_from"]);

const BLOCK_CONFIG = {
  lodging: {
    icon: Bed,
    label: "Lodging",
    color: "text-amber-400",
    bg: "bg-amber-500/10",
    border: "border-amber-500/20",
    accent: "border-l-amber-400/60",
  },
  transportation_to_from: {
    icon: Plane,
    label: "Transportation · To & From",
    color: "text-sky-400",
    bg: "bg-sky-500/10",
    border: "border-sky-500/20",
    accent: "border-l-sky-400/60",
  },
  transportation_local: {
    icon: Car,
    label: "Transportation · Local",
    color: "text-teal-400",
    bg: "bg-teal-500/10",
    border: "border-teal-500/20",
    accent: "border-l-teal-400/60",
  },
  bookings: {
    icon: BookMarked,
    label: "Bookings",
    color: "text-violet-400",
    bg: "bg-violet-500/10",
    border: "border-violet-500/20",
    accent: "border-l-violet-400/60",
  },
  opportunities: {
    icon: Sparkles,
    label: "Opportunities",
    color: "text-[#9e88c8]",
    bg: "bg-[#9e88c8]/10",
    border: "border-[#9e88c8]/20",
    accent: "border-l-[#9e88c8]/60",
  },
  schedule: {
    icon: CalendarDays,
    label: "Schedule",
    color: "text-[#56a1af]",
    bg: "bg-[#56a1af]/10",
    border: "border-[#56a1af]/20",
    accent: "border-l-[#56a1af]/60",
  },
  trip_notes: {
    icon: StickyNote,
    label: "Trip Notes",
    color: "text-[#f9c88c]",
    bg: "bg-[#f9c88c]/10",
    border: "border-[#f9c88c]/20",
    accent: "border-l-[#f9c88c]/60",
  },
};

// ─── Shared helpers ────────────────────────────────────────────────────────────

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function fmtDateFull(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function splitDateTimeInput(value: string | null | undefined): {
  datePart: string;
  timePart: string;
} {
  if (!value) return { datePart: "", timePart: "" };
  const [datePart = "", timePart = ""] = value.split("T");
  return { datePart, timePart: timePart.slice(0, 5) };
}

function composeDateTimeInput(datePart: string, timePart: string): string {
  if (!datePart) return "";
  return `${datePart}T${timePart || "00:00"}`;
}

function splitTime24(timePart: string): { hour12: string; minute: string; period: "AM" | "PM" } {
  const [rawHour = "0", rawMinute = "00"] = timePart.split(":");
  const hour24 = Number(rawHour);
  const minute = rawMinute.padStart(2, "0");
  const period: "AM" | "PM" = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { hour12: String(hour12), minute, period };
}

function toTime24(hour12: string, minute: string, period: "AM" | "PM"): string {
  const parsedHour = Number(hour12);
  const normalizedHour = Number.isNaN(parsedHour) ? 12 : Math.min(Math.max(parsedHour, 1), 12);
  const hour24 = period === "PM" ? (normalizedHour % 12) + 12 : normalizedHour % 12;
  return `${String(hour24).padStart(2, "0")}:${minute.padStart(2, "0")}`;
}

function DateTimeInlineField({
  value,
  onChange,
  placeholder,
}: {
  value: string | null | undefined;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  const { datePart, timePart } = splitDateTimeInput(value);
  const selectedDate = datePart ? new Date(`${datePart}T00:00:00`) : undefined;
  const { hour12, minute, period } = splitTime24(timePart || "00:00");
  const displayTime = `${hour12}:${minute} ${period}`;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_9rem] gap-2 min-w-0">
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={cn(
              "w-full justify-start text-left font-normal bg-input border-border hover:bg-input/90 min-w-0",
              !value && "text-muted-foreground",
            )}
          >
            <Calendar className="mr-2 h-4 w-4 shrink-0" />
            <span className="truncate">
              {datePart
                ? format(new Date(`${datePart}T00:00:00`), "PPP")
                : placeholder}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[22rem] p-3" align="start">
          <DatePickerCalendar
            className="w-full [--cell-size:2.6rem]"
            classNames={{
              weekdays: "flex gap-1.5",
              week: "mt-1.5 flex w-full gap-1.5",
              weekday: "text-muted-foreground flex-1 rounded-md text-sm font-medium",
            }}
            mode="single"
            selected={selectedDate}
            onSelect={(date) => {
              onChange(
                composeDateTimeInput(
                  date ? format(date, "yyyy-MM-dd") : "",
                  timePart,
                ),
              );
            }}
            initialFocus
          />
        </PopoverContent>
      </Popover>

      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start text-left font-normal bg-input border-border hover:bg-input/90"
          >
            <Clock className="mr-2 h-4 w-4 shrink-0" />
            <span className="font-mono">{displayTime}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[18rem] p-3" align="start">
          <div className="grid grid-cols-3 gap-2">
            <Select
              value={hour12}
              onValueChange={(nextHour) =>
                onChange(composeDateTimeInput(datePart, toTime24(nextHour, minute, period)))
              }
            >
              <SelectTrigger className="bg-input border-border">
                <SelectValue placeholder="Hour" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                  <SelectItem key={h} value={String(h)}>
                    {h}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={minute}
              onValueChange={(nextMinute) =>
                onChange(composeDateTimeInput(datePart, toTime24(hour12, nextMinute, period)))
              }
            >
              <SelectTrigger className="bg-input border-border">
                <SelectValue placeholder="Min" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                {Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0")).map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={period}
              onValueChange={(nextPeriod) =>
                onChange(
                  composeDateTimeInput(
                    datePart,
                    toTime24(hour12, minute, nextPeriod as "AM" | "PM"),
                  ),
                )
              }
            >
              <SelectTrigger className="bg-input border-border">
                <SelectValue placeholder="AM/PM" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                <SelectItem value="AM">AM</SelectItem>
                <SelectItem value="PM">PM</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Date-only picker using the same Popover + Calendar pattern as `DateTimeInlineField`. */
function TripDateOnlyField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  const selectedDate = value ? new Date(`${value}T00:00:00`) : undefined;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn(
            "w-full justify-start text-left font-normal bg-input border-border hover:bg-input/90 min-w-0 h-9 text-sm",
            !value && "text-muted-foreground",
          )}
        >
          <Calendar className="mr-2 h-4 w-4 shrink-0" />
          <span className="truncate font-sans">
            {value ? format(new Date(`${value}T00:00:00`), "PPP") : placeholder}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[22rem] p-3 bg-card border-border" align="start">
        <DatePickerCalendar
          className="w-full [--cell-size:2.6rem]"
          classNames={{
            weekdays: "flex gap-1.5",
            week: "mt-1.5 flex w-full gap-1.5",
            weekday: "text-muted-foreground flex-1 rounded-md text-sm font-medium",
          }}
          mode="single"
          selected={selectedDate}
          onSelect={(date) => {
            onChange(date ? format(date, "yyyy-MM-dd") : "");
          }}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}

// ─── Section Block wrapper ─────────────────────────────────────────────────────

function InfoBlock({
  configKey,
  count,
  children,
  onAdd,
  isAdvisor,
  defaultOpen = true,
}: {
  configKey: keyof typeof BLOCK_CONFIG;
  count: number;
  children: React.ReactNode;
  onAdd?: () => void;
  isAdvisor: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const cfg = BLOCK_CONFIG[configKey];
  const Icon = cfg.icon;

  return (
    <div className="border border-border rounded-md overflow-hidden bg-card">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-muted/20 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className={`p-1.5 rounded-md border ${cfg.border} ${cfg.bg} ${cfg.color}`}>
            <Icon className="w-3.5 h-3.5" />
          </div>
          <span className="font-sans font-medium text-sm text-foreground">{cfg.label}</span>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono border ${cfg.border} ${cfg.bg} ${cfg.color}`}>
            {count}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isAdvisor && onAdd && (
            <button
              onClick={(e) => { e.stopPropagation(); onAdd(); }}
              className={`flex items-center gap-1 text-[10px] font-sans px-2.5 py-1 rounded-full border transition-colors ${cfg.border} ${cfg.bg} ${cfg.color} hover:opacity-80`}
            >
              <Plus className="w-3 h-3" />
              Add
            </button>
          )}
          {open ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground/50" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/50" />}
        </div>
      </button>
      {open && (
        <div className="border-t border-border">
          {children}
        </div>
      )}
    </div>
  );
}

// ─── Asset Card ────────────────────────────────────────────────────────────────

function AssetCard({
  asset,
  isAdvisor,
  onEdit,
  onDelete,
}: {
  asset: AnyAsset;
  isAdvisor: boolean;
  onEdit: (a: AnyAsset) => void;
  onDelete: (id: number) => void;
}) {
  const cfg = BLOCK_CONFIG[asset.category as "lodging" | "transportation_local"] ?? BLOCK_CONFIG.lodging;

  return (
    <div className={`group flex items-start justify-between gap-3 p-4 border-l-2 ${cfg.accent} hover:bg-muted/10 transition-colors`}>
      <div className="min-w-0 flex-1 space-y-1.5">
        <h3 className="font-sans font-medium text-sm text-foreground">{asset.title}</h3>
        {asset.location && (
          <div className="flex items-center gap-1 text-xs text-muted-foreground font-sans">
            <MapPin className="w-3 h-3 shrink-0" />
            {asset.location.googleMapsUrl ? (
              <a href={asset.location.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors truncate">
                {asset.location.name}
              </a>
            ) : (
              <span className="truncate">{asset.location.name}</span>
            )}
          </div>
        )}
        <AssetDetailsDisplay asset={asset} />
      </div>
      {isAdvisor && (
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button onClick={() => onEdit(asset)} className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-md transition-colors">
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => onDelete(asset.id)} className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function AssetDetailsDisplay({ asset }: { asset: AnyAsset }) {
  const { details, category } = asset;
  if (category === "lodging") {
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
        {!!details.confirmation && (
          <span className="text-[10px] font-mono text-muted-foreground/70">
            <span className="text-muted-foreground/40 uppercase tracking-widest mr-1">Ref</span>
            {String(details.confirmation)}
          </span>
        )}
        {!!details.wifi_password && (
          <span className="text-[10px] font-mono text-muted-foreground/70">
            <span className="text-muted-foreground/40 uppercase tracking-widest mr-1">WiFi</span>
            {String(details.wifi_password)}
          </span>
        )}
        {!!details.check_out_rules && (
          <span className="text-[10px] font-sans text-muted-foreground/70">
            <span className="text-muted-foreground/40 uppercase tracking-widest font-mono mr-1">Checkout</span>
            {String(details.check_out_rules)}
          </span>
        )}
      </div>
    );
  }
  if (category === "transportation_local") {
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
        {!!details.vehicle_type && (
          <span className="text-[10px] font-sans text-muted-foreground/70">
            <span className="text-muted-foreground/40 uppercase tracking-widest font-mono mr-1">Vehicle</span>
            {String(details.vehicle_type)}
          </span>
        )}
        {!!details.driver_contact && (
          <span className="text-[10px] font-mono text-muted-foreground/70">
            <span className="text-muted-foreground/40 uppercase tracking-widest mr-1">Driver</span>
            {String(details.driver_contact)}
          </span>
        )}
        {!!details.pickup_notes && (
          <span className="text-[10px] font-sans text-muted-foreground/70">
            <span className="text-muted-foreground/40 uppercase tracking-widest font-mono mr-1">Pickup</span>
            {String(details.pickup_notes)}
          </span>
        )}
      </div>
    );
  }
  return null;
}

// ─── Event Card (reused for both transport + bookings) ─────────────────────────

function EventCard({
  event,
  isAdvisor,
  onEdit,
  onDelete,
}: {
  event: AnyEvent;
  isAdvisor: boolean;
  onEdit: (e: AnyEvent) => void;
  onDelete: (id: number) => void;
}) {
  const isTransport = TRANSPORT_EVENT_TYPES.has(event.eventType.toLowerCase());
  const cfg = isTransport ? BLOCK_CONFIG.transportation_to_from : BLOCK_CONFIG.bookings;

  return (
    <div className={`group flex items-start justify-between gap-3 p-4 border-l-2 ${cfg.accent} hover:bg-muted/10 transition-colors ${event.isBackup ? "opacity-60" : ""}`}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground/60">
            {fmtDateTime(event.startTime)}
          </span>
          {event.endTime && (
            <>
              <ArrowRight className="w-2.5 h-2.5 text-muted-foreground/40" />
              <span className="text-[9px] font-mono text-muted-foreground/60">
                {new Date(event.endTime).toLocaleString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false })}
              </span>
            </>
          )}
          {event.isBackup && (
            <span className="text-[9px] px-1.5 py-0.5 bg-muted/50 border border-border text-muted-foreground font-mono rounded uppercase tracking-widest">backup</span>
          )}
        </div>
        <h3 className="font-sans font-medium text-sm text-foreground">{event.title}</h3>
        {event.location && (
          <div className="flex items-center gap-1 text-xs text-muted-foreground font-sans">
            <MapPin className="w-3 h-3 shrink-0" />
            {event.location.googleMapsUrl ? (
              <a href={event.location.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors truncate">
                {event.location.name}
              </a>
            ) : (
              <span className="truncate">{event.location.name}</span>
            )}
          </div>
        )}
        <EventDetailsInline event={event} />
        {event.resources && event.resources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {event.resources.map((r) => (
              <a key={r.id} href={r.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-sans text-primary/80 hover:text-primary bg-primary/5 border border-primary/15 px-2 py-0.5 rounded-full transition-colors">
                <Link2 className="w-2.5 h-2.5" />
                {r.label}
              </a>
            ))}
          </div>
        )}
      </div>
      {isAdvisor && (
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button onClick={() => onEdit(event)} className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-md transition-colors">
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => onDelete(event.id)} className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function EventDetailsInline({ event }: { event: AnyEvent }) {
  const { details, eventType } = event;
  const type = eventType.toLowerCase();
  if (type === "flight" && (details.flight_number || details.confirmation)) {
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-0.5">
        {!!details.flight_number && <span className="text-[10px] font-mono text-muted-foreground/70"><span className="text-muted-foreground/40 uppercase tracking-widest mr-1">Flight</span>{String(details.flight_number)}</span>}
        {!!details.confirmation && <span className="text-[10px] font-mono text-muted-foreground/70"><span className="text-muted-foreground/40 uppercase tracking-widest mr-1">Ref</span>{String(details.confirmation)}</span>}
        {!!details.gate && <span className="text-[10px] font-mono text-muted-foreground/70"><span className="text-muted-foreground/40 uppercase tracking-widest mr-1">Gate</span>{String(details.gate)}</span>}
      </div>
    );
  }
  if (type === "hike" && details.difficulty) {
    const dc: Record<string, string> = { easy: "text-emerald-400", moderate: "text-amber-400", hard: "text-orange-400", expert: "text-red-400" };
    return <span className={`text-[10px] font-mono capitalize ${dc[String(details.difficulty)] ?? "text-muted-foreground"}`}>{String(details.difficulty)}</span>;
  }
  return null;
}

// ─── Opportunity Card ──────────────────────────────────────────────────────────

function OpportunityCard({
  opp,
  isAdvisor,
  onEdit,
  onDelete,
}: {
  opp: AnyOpportunity;
  isAdvisor: boolean;
  onEdit: (o: AnyOpportunity) => void;
  onDelete: (id: number) => void;
}) {
  const cfg = BLOCK_CONFIG.opportunities;
  return (
    <div className={`group flex items-start justify-between gap-3 p-4 border-l-2 ${cfg.accent} hover:bg-muted/10 transition-colors`}>
      <div className="min-w-0 flex-1 space-y-1.5">
        <h3 className="font-sans font-medium text-sm text-foreground">{opp.title}</h3>
        {opp.location && (
          <div className="flex items-center gap-1 text-xs text-muted-foreground font-sans">
            <MapPin className="w-3 h-3 shrink-0" />
            {opp.location.googleMapsUrl ? (
              <a href={opp.location.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors truncate">{opp.location.name}</a>
            ) : (
              <span className="truncate">{opp.location.name}</span>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-0.5">
          {!!opp.details.description && (
            <p className="text-xs text-muted-foreground font-sans leading-relaxed w-full">{String(opp.details.description)}</p>
          )}
          {!!opp.details.estimated_cost && (
            <span className="text-[10px] font-mono text-muted-foreground/70"><span className="text-muted-foreground/40 uppercase tracking-widest mr-1">Est.</span>{String(opp.details.estimated_cost)}</span>
          )}
          {!!opp.details.booking_url && (
            <a href={String(opp.details.booking_url)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-sans text-primary/80 hover:text-primary transition-colors">
              <Link2 className="w-2.5 h-2.5" />
              Book
            </a>
          )}
        </div>
      </div>
      {isAdvisor && (
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button onClick={() => onEdit(opp)} className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-md transition-colors">
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => onDelete(opp.id)} className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Note Card ─────────────────────────────────────────────────────────────────

function NoteCard({ note, isAdvisor, onEdit, onDelete }: {
  note: AnyNote;
  isAdvisor: boolean;
  onEdit: (n: AnyNote) => void;
  onDelete: (id: number) => void;
}) {
  const cfg = BLOCK_CONFIG.trip_notes;
  const TaskIcon = note.isTask ? CheckSquare : Square;
  return (
    <div className={`group flex items-start justify-between gap-3 p-4 border-l-2 ${cfg.accent} hover:bg-muted/10 transition-colors`}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start gap-2">
          {note.isTask && (
            <TaskIcon className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${cfg.color}`} />
          )}
          <div className="min-w-0 flex-1">
            {note.title && (
              <h3 className="font-sans font-medium text-sm text-foreground leading-snug">{note.title}</h3>
            )}
            <p className="text-xs text-muted-foreground font-sans leading-relaxed whitespace-pre-wrap mt-0.5">{note.content}</p>
          </div>
        </div>
        {note.dueAt && (
          <p className="text-[10px] font-mono text-muted-foreground/60 flex items-center gap-1 ml-5">
            <Clock className="w-2.5 h-2.5" />
            Due {new Date(note.dueAt).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
          </p>
        )}
      </div>
      {isAdvisor && (
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button onClick={() => onEdit(note)} className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-md transition-colors">
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => onDelete(note.id)} className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Empty state ───────────────────────────────────────────────────────────────

function BlockEmpty({ label, onAdd, isAdvisor }: { label: string; onAdd?: () => void; isAdvisor: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 gap-2 text-center px-4">
      <p className="text-muted-foreground font-sans text-sm">
        {isAdvisor ? `No ${label.toLowerCase()} recorded yet.` : `No ${label.toLowerCase()} information available.`}
      </p>
      {isAdvisor && onAdd && (
        <button
          onClick={onAdd}
          className="text-xs text-primary/70 hover:text-primary font-sans transition-colors flex items-center gap-1"
        >
          <Plus className="w-3 h-3" />
          Add first entry
        </button>
      )}
    </div>
  );
}

// ─── Asset Form Modal ──────────────────────────────────────────────────────────

const assetFormSchema = z.object({
  category: z.enum(["lodging", "transportation_local"]),
  title: z.string().min(1, "Title is required"),
  locationName: z.string().optional(),
  locationAddress: z.string().optional(),
  locationGoogleMapsUrl: z.string().optional(),
  confirmation: z.string().optional(),
  wifiPassword: z.string().optional(),
  checkOutRules: z.string().optional(),
  vehicleType: z.string().optional(),
  pickupNotes: z.string().optional(),
  driverContact: z.string().optional(),
});
type AssetFormValues = z.infer<typeof assetFormSchema>;

function AssetFormModal({
  open,
  onClose,
  editingAsset,
  defaultCategory,
  tripId,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  editingAsset: AnyAsset | null;
  defaultCategory: "lodging" | "transportation_local";
  tripId: number;
  onSuccess: () => void;
}) {
  const createAsset = useCreateTripAsset();
  const updateAsset = useUpdateTripAsset();
  const { toast } = useToast();

  const form = useForm<AssetFormValues>({
    resolver: zodResolver(assetFormSchema),
    defaultValues: {
      category: defaultCategory,
      title: "",
      locationName: "",
      locationAddress: "",
      locationGoogleMapsUrl: "",
    },
  });

  const watchedCategory = form.watch("category");
  const isPending = createAsset.isPending || updateAsset.isPending;

  // Populate form when editing
  useState(() => {
    if (open) {
      if (!editingAsset) {
        form.reset({ category: defaultCategory, title: "", locationName: "", locationAddress: "", locationGoogleMapsUrl: "" });
      } else {
        const d = editingAsset.details;
        form.reset({
          category: editingAsset.category as "lodging" | "transportation_local",
          title: editingAsset.title,
          locationName: editingAsset.location?.name || "",
          locationAddress: (editingAsset.location as any)?.address || "",
          locationGoogleMapsUrl: editingAsset.location?.googleMapsUrl || "",
          confirmation: (d.confirmation as string) || "",
          wifiPassword: (d.wifi_password as string) || "",
          checkOutRules: (d.check_out_rules as string) || "",
          vehicleType: (d.vehicle_type as string) || "",
          pickupNotes: (d.pickup_notes as string) || "",
          driverContact: (d.driver_contact as string) || "",
        });
      }
    }
  });

  function buildDetails(v: AssetFormValues): Record<string, unknown> {
    if (v.category === "lodging") {
      return {
        ...(v.confirmation ? { confirmation: v.confirmation } : {}),
        ...(v.wifiPassword ? { wifi_password: v.wifiPassword } : {}),
        ...(v.checkOutRules ? { check_out_rules: v.checkOutRules } : {}),
      };
    }
    return {
      ...(v.vehicleType ? { vehicle_type: v.vehicleType } : {}),
      ...(v.pickupNotes ? { pickup_notes: v.pickupNotes } : {}),
      ...(v.driverContact ? { driver_contact: v.driverContact } : {}),
    };
  }

  const onSubmit = (values: AssetFormValues) => {
    const payload = {
      category: values.category,
      title: values.title,
      details: buildDetails(values),
      locationName: values.locationName || undefined,
      locationAddress: values.locationAddress || undefined,
      locationGoogleMapsUrl: values.locationGoogleMapsUrl || undefined,
    };

    if (editingAsset) {
      updateAsset.mutate(
        { tripId, assetId: editingAsset.id, data: payload },
        { onSuccess: () => { onSuccess(); onClose(); toast({ title: "Asset updated" }); } },
      );
    } else {
      createAsset.mutate(
        { tripId, data: payload },
        { onSuccess: () => { onSuccess(); onClose(); toast({ title: "Asset added" }); } },
      );
    }
  };

  const categoryLabel = watchedCategory === "lodging" ? "Lodging" : "Local Transport";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="bg-card border-border shadow-2xl max-w-lg max-h-[90vh] overflow-auto">
        <DialogHeader>
          <DialogTitle className="font-serif font-light text-xl text-foreground">
            {editingAsset ? `Edit ${categoryLabel}` : `New ${categoryLabel}`}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <FormField control={form.control} name="title" render={({ field }) => (
                <FormItem className="col-span-2">
                  <FormLabel className="text-xs text-muted-foreground">Name</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder={watchedCategory === "lodging" ? "e.g. Hôtel du Palais" : "e.g. Private Car — Day 1"} className="bg-input border-border font-sans text-sm" />
                  </FormControl>
                  <FormMessage className="text-destructive text-xs" />
                </FormItem>
              )} />
            </div>

            <div className="space-y-3 pt-1 border-t border-border/50">
              <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/60">Location</p>
              <FormField control={form.control} name="locationName" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs text-muted-foreground">Place Name</FormLabel>
                  <FormControl><Input {...field} placeholder="Optional" className="bg-input border-border font-sans" /></FormControl>
                </FormItem>
              )} />
              <div className="grid grid-cols-2 gap-3">
                <FormField control={form.control} name="locationAddress" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Address</FormLabel>
                    <FormControl><Input {...field} placeholder="Optional" className="bg-input border-border font-sans text-sm" /></FormControl>
                  </FormItem>
                )} />
                <FormField control={form.control} name="locationGoogleMapsUrl" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Maps URL</FormLabel>
                    <FormControl><Input {...field} placeholder="https://maps.google.com/..." className="bg-input border-border font-sans text-sm" /></FormControl>
                  </FormItem>
                )} />
              </div>
            </div>

            {watchedCategory === "lodging" && (
              <div className="space-y-3 pt-1 border-t border-border/50">
                <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/60">Lodging Details</p>
                <FormField control={form.control} name="confirmation" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Reservation Confirmation</FormLabel>
                    <FormControl><Input {...field} placeholder="CONF-XXXX" className="bg-input border-border font-mono text-sm" /></FormControl>
                  </FormItem>
                )} />
                <div className="grid grid-cols-2 gap-3">
                  <FormField control={form.control} name="wifiPassword" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs text-muted-foreground">WiFi Password</FormLabel>
                      <FormControl><Input {...field} placeholder="Optional" className="bg-input border-border font-sans text-sm" /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="checkOutRules" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs text-muted-foreground">Check-out Notes</FormLabel>
                      <FormControl><Input {...field} placeholder="e.g. 11:00 AM" className="bg-input border-border font-sans text-sm" /></FormControl>
                    </FormItem>
                  )} />
                </div>
              </div>
            )}

            {watchedCategory === "transportation_local" && (
              <div className="space-y-3 pt-1 border-t border-border/50">
                <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/60">Transport Details</p>
                <FormField control={form.control} name="vehicleType" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Vehicle Type</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g. Mercedes S-Class, Tuk-tuk" className="bg-input border-border font-sans text-sm" /></FormControl>
                  </FormItem>
                )} />
                <div className="grid grid-cols-2 gap-3">
                  <FormField control={form.control} name="driverContact" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs text-muted-foreground">Driver Contact</FormLabel>
                      <FormControl><Input {...field} placeholder="+1 555 0000" className="bg-input border-border font-mono text-sm" /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="pickupNotes" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs text-muted-foreground">Pickup Notes</FormLabel>
                      <FormControl><Input {...field} placeholder="e.g. Hotel lobby, 08:00" className="bg-input border-border font-sans text-sm" /></FormControl>
                    </FormItem>
                  )} />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="w-full bg-primary text-primary-foreground hover:opacity-90 py-2.5 rounded-full font-sans font-medium text-sm disabled:opacity-50 flex items-center justify-center gap-2 transition-opacity mt-2"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingAsset ? "Save Changes" : `Add ${categoryLabel}`}
            </button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Opportunity Form Modal ────────────────────────────────────────────────────

const oppFormSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  estimatedCost: z.string().optional(),
  bookingUrl: z.string().optional(),
  notes: z.string().optional(),
  locationName: z.string().optional(),
  locationGoogleMapsUrl: z.string().optional(),
});
type OppFormValues = z.infer<typeof oppFormSchema>;

function OpportunityFormModal({
  open,
  onClose,
  editingOpp,
  tripId,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  editingOpp: AnyOpportunity | null;
  tripId: number;
  onSuccess: () => void;
}) {
  const createOpp = useCreateOpportunity();
  const updateOpp = useUpdateOpportunity();
  const { toast } = useToast();

  const form = useForm<OppFormValues>({
    resolver: zodResolver(oppFormSchema),
    defaultValues: { title: "" },
  });

  const isPending = createOpp.isPending || updateOpp.isPending;

  useState(() => {
    if (open) {
      if (!editingOpp) {
        form.reset({ title: "" });
      } else {
        const d = editingOpp.details;
        form.reset({
          title: editingOpp.title,
          description: (d.description as string) || "",
          estimatedCost: (d.estimated_cost as string) || "",
          bookingUrl: (d.booking_url as string) || "",
          notes: (d.notes as string) || "",
          locationName: editingOpp.location?.name || "",
          locationGoogleMapsUrl: editingOpp.location?.googleMapsUrl || "",
        });
      }
    }
  });

  const onSubmit = (values: OppFormValues) => {
    const payload = {
      title: values.title,
      details: {
        ...(values.description ? { description: values.description } : {}),
        ...(values.estimatedCost ? { estimated_cost: values.estimatedCost } : {}),
        ...(values.bookingUrl ? { booking_url: values.bookingUrl } : {}),
        ...(values.notes ? { notes: values.notes } : {}),
      },
      locationName: values.locationName || undefined,
      locationGoogleMapsUrl: values.locationGoogleMapsUrl || undefined,
    };

    if (editingOpp) {
      updateOpp.mutate(
        { tripId, oppId: editingOpp.id, data: payload },
        { onSuccess: () => { onSuccess(); onClose(); toast({ title: "Opportunity updated" }); } },
      );
    } else {
      createOpp.mutate(
        { tripId, data: payload },
        { onSuccess: () => { onSuccess(); onClose(); toast({ title: "Opportunity added" }); } },
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="bg-card border-border shadow-2xl max-w-lg max-h-[90vh] overflow-auto">
        <DialogHeader>
          <DialogTitle className="font-serif font-light text-xl text-foreground">
            {editingOpp ? "Edit Opportunity" : "New Opportunity"}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs text-muted-foreground">Title</FormLabel>
                <FormControl><Input {...field} placeholder="e.g. Sunset dinner at Le Jules Verne" className="bg-input border-border font-sans" /></FormControl>
                <FormMessage className="text-destructive text-xs" />
              </FormItem>
            )} />
            <FormField control={form.control} name="description" render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs text-muted-foreground">Description</FormLabel>
                <FormControl><Input {...field} placeholder="Brief description or rationale" className="bg-input border-border font-sans text-sm" /></FormControl>
              </FormItem>
            )} />
            <div className="grid grid-cols-2 gap-3">
              <FormField control={form.control} name="estimatedCost" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs text-muted-foreground">Estimated Cost</FormLabel>
                  <FormControl><Input {...field} placeholder="€120 / person" className="bg-input border-border font-mono text-sm" /></FormControl>
                </FormItem>
              )} />
              <FormField control={form.control} name="bookingUrl" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs text-muted-foreground">Booking URL</FormLabel>
                  <FormControl><Input {...field} placeholder="https://..." className="bg-input border-border font-sans text-sm" /></FormControl>
                </FormItem>
              )} />
            </div>
            <div className="space-y-3 pt-1 border-t border-border/50">
              <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/60">Location (optional)</p>
              <div className="grid grid-cols-2 gap-3">
                <FormField control={form.control} name="locationName" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Place Name</FormLabel>
                    <FormControl><Input {...field} placeholder="Optional" className="bg-input border-border font-sans text-sm" /></FormControl>
                  </FormItem>
                )} />
                <FormField control={form.control} name="locationGoogleMapsUrl" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Maps URL</FormLabel>
                    <FormControl><Input {...field} placeholder="https://maps.google.com/..." className="bg-input border-border font-sans text-sm" /></FormControl>
                  </FormItem>
                )} />
              </div>
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="w-full bg-primary text-primary-foreground hover:opacity-90 py-2.5 rounded-full font-sans font-medium text-sm disabled:opacity-50 flex items-center justify-center gap-2 transition-opacity mt-2"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingOpp ? "Update Opportunity" : "Add Opportunity"}
            </button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Event Form Modal (for transport + bookings events) ────────────────────────

const EVENT_TYPES = [
  { value: "flight", label: "Flight" },
  { value: "transfer", label: "Transfer" },
  { value: "transportation_to_from", label: "Transport (To/From)" },
  { value: "activity", label: "Activity" },
  { value: "hike", label: "Hike" },
  { value: "experience", label: "Experience" },
  { value: "bookings", label: "Booking" },
];
const TRANSPORT_EVENT_TYPES_LIST = EVENT_TYPES.filter((t) =>
  TRANSPORT_EVENT_TYPES.has(t.value),
);
const BOOKING_EVENT_TYPES_LIST = EVENT_TYPES.filter(
  (t) => !TRANSPORT_EVENT_TYPES.has(t.value),
);

const eventFormSchema = z.object({
  title: z.string().min(1, "Title is required"),
  eventType: z.string().min(1, "Type is required"),
  startTime: z.string().min(1, "Start time is required"),
  endTime: z.string().nullable().optional(),
  isBackup: z.boolean().default(false),
  locationName: z.string().optional(),
  locationAddress: z.string().optional(),
  locationGoogleMapsUrl: z.string().optional(),
  flightNumber: z.string().optional(),
  confirmation: z.string().optional(),
  gate: z.string().optional(),
  difficulty: z.string().optional(),
  equipmentNeeded: z.string().optional(),
});
type EventFormValues = z.infer<typeof eventFormSchema>;

function buildEventDetails(values: EventFormValues): Record<string, unknown> {
  const type = values.eventType.toLowerCase();
  if (type === "flight") {
    return {
      ...(values.flightNumber ? { flight_number: values.flightNumber } : {}),
      ...(values.confirmation ? { confirmation: values.confirmation } : {}),
      ...(values.gate ? { gate: values.gate } : {}),
    };
  }
  if (type === "hike") {
    return {
      difficulty: values.difficulty || "moderate",
      equipment_needed: values.equipmentNeeded?.split(",").map((s) => s.trim()).filter(Boolean) ?? [],
    };
  }
  return {};
}

function expandEventDetails(details: Record<string, unknown>, eventType: string): Partial<EventFormValues> {
  const type = eventType.toLowerCase();
  if (type === "flight") {
    return {
      flightNumber: (details.flight_number as string) || "",
      confirmation: (details.confirmation as string) || "",
      gate: (details.gate as string) || "",
    };
  }
  if (type === "hike") {
    return {
      difficulty: (details.difficulty as string) || "moderate",
      equipmentNeeded: Array.isArray(details.equipment_needed) ? (details.equipment_needed as string[]).join(", ") : "",
    };
  }
  return {};
}

function EventFormModal({
  open,
  onClose,
  editingEvent,
  defaultEventType,
  mode,
  tripId,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  editingEvent: AnyEvent | null;
  defaultEventType?: string;
  mode?: "transportation" | "bookings" | "generic";
  tripId: number;
  onSuccess: () => void;
}) {
  const createEvent = useCreateItineraryEvent();
  const updateEvent = useUpdateItineraryEvent();
  const { toast } = useToast();

  const form = useForm<EventFormValues>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: {
      title: "",
      eventType: defaultEventType ?? "activity",
      startTime: "",
      endTime: "",
      isBackup: false,
      locationName: "",
      locationAddress: "",
      locationGoogleMapsUrl: "",
    },
  });

  const watchedType = form.watch("eventType");
  const isPending = createEvent.isPending || updateEvent.isPending;
  const isTransportationMode = mode === "transportation";
  const isBookingsMode = mode === "bookings";
  const canMarkBackup = !isTransportationMode && !isBookingsMode;
  const selectableEventTypes = isTransportationMode
    ? TRANSPORT_EVENT_TYPES_LIST
    : isBookingsMode
      ? BOOKING_EVENT_TYPES_LIST
      : EVENT_TYPES;

  useState(() => {
    if (open) {
      if (!editingEvent) {
        form.reset({ title: "", eventType: defaultEventType ?? "activity", startTime: "", endTime: "", isBackup: false, locationName: "", locationAddress: "", locationGoogleMapsUrl: "" });
      } else {
        const typeDetails = expandEventDetails(editingEvent.details, editingEvent.eventType);
        form.reset({
          title: editingEvent.title,
          eventType: editingEvent.eventType.toLowerCase(),
          startTime: new Date(editingEvent.startTime).toISOString().slice(0, 16),
          endTime: editingEvent.endTime ? new Date(editingEvent.endTime).toISOString().slice(0, 16) : "",
          isBackup: editingEvent.isBackup,
          locationName: editingEvent.location?.name || "",
          locationAddress: (editingEvent.location as any)?.address || "",
          locationGoogleMapsUrl: editingEvent.location?.googleMapsUrl || "",
          ...typeDetails,
        });
      }
    }
  });

  const onSubmit = (values: EventFormValues) => {
    const payload = {
      title: values.title,
      eventType: values.eventType,
      startTime: new Date(values.startTime).toISOString(),
      endTime: values.endTime ? new Date(values.endTime).toISOString() : null,
      isBackup: canMarkBackup ? values.isBackup : false,
      details: buildEventDetails(values),
      locationName: values.locationName || undefined,
      locationAddress: values.locationAddress || undefined,
      locationGoogleMapsUrl: values.locationGoogleMapsUrl || undefined,
    };

    if (editingEvent) {
      updateEvent.mutate(
        { tripId, eventId: editingEvent.id, data: payload },
        { onSuccess: () => { onSuccess(); onClose(); toast({ title: "Event updated" }); } },
      );
    } else {
      createEvent.mutate(
        { tripId, data: payload },
        { onSuccess: () => { onSuccess(); onClose(); toast({ title: "Event added" }); } },
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="bg-card border-border shadow-2xl max-w-lg max-h-[90vh] overflow-auto">
        <DialogHeader>
          <DialogTitle className="font-serif font-light text-xl text-foreground">
            {editingEvent
              ? isTransportationMode
                ? "Edit Transportation"
                : isBookingsMode
                  ? "Edit Booking"
                  : "Edit Schedule Item"
              : isTransportationMode
                ? "New Transportation Event"
                : isBookingsMode
                  ? "New Booking"
                  : "New Schedule Item"}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <FormField control={form.control} name="title" render={({ field }) => (
                <FormItem className="col-span-2">
                  <FormLabel className="text-xs text-muted-foreground">Title</FormLabel>
                  <FormControl><Input {...field} placeholder="e.g. British Airways LHR → CDG" className="bg-input border-border font-sans" /></FormControl>
                  <FormMessage className="text-destructive text-xs" />
                </FormItem>
              )} />
              <FormField control={form.control} name="eventType" render={({ field }) => (
                <FormItem className="col-span-2">
                  <FormLabel className="text-xs text-muted-foreground">Type</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger className="bg-input border-border">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent className="bg-card border-border">
                      {selectableEventTypes.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </FormItem>
              )} />
              {canMarkBackup && (
                <FormField control={form.control} name="isBackup" render={({ field }) => (
                  <FormItem className="flex items-end gap-2 pb-1">
                    <FormControl>
                      <input type="checkbox" checked={field.value} onChange={(e) => field.onChange(e.target.checked)} className="w-4 h-4 rounded accent-primary" />
                    </FormControl>
                    <FormLabel className="text-xs text-muted-foreground cursor-pointer">Mark as backup</FormLabel>
                  </FormItem>
                )} />
              )}
              <FormField control={form.control} name="startTime" render={({ field }) => (
                <FormItem className="col-span-2">
                  <FormLabel className="text-xs text-muted-foreground">Start Time</FormLabel>
                  <FormControl>
                    <DateTimeInlineField
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Select start date"
                    />
                  </FormControl>
                  <FormMessage className="text-destructive text-xs" />
                </FormItem>
              )} />
              <FormField control={form.control} name="endTime" render={({ field }) => (
                <FormItem className="col-span-2">
                  <FormLabel className="text-xs text-muted-foreground">End Time (opt.)</FormLabel>
                  <FormControl>
                    <DateTimeInlineField
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Select end date"
                    />
                  </FormControl>
                </FormItem>
              )} />
            </div>

            <div className="space-y-3 pt-1 border-t border-border/50">
              <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/60">Location</p>
              <FormField control={form.control} name="locationName" render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs text-muted-foreground">Place Name</FormLabel>
                  <FormControl><Input {...field} placeholder="e.g. Heathrow Terminal 5" className="bg-input border-border font-sans" /></FormControl>
                </FormItem>
              )} />
              <div className="grid grid-cols-2 gap-3">
                <FormField control={form.control} name="locationAddress" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Address</FormLabel>
                    <FormControl><Input {...field} placeholder="Optional" className="bg-input border-border font-sans text-sm" /></FormControl>
                  </FormItem>
                )} />
                <FormField control={form.control} name="locationGoogleMapsUrl" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Maps URL</FormLabel>
                    <FormControl><Input {...field} placeholder="https://maps.google.com/..." className="bg-input border-border font-sans text-sm" /></FormControl>
                  </FormItem>
                )} />
              </div>
            </div>

            {watchedType === "flight" && (
              <div className="space-y-3 pt-1 border-t border-border/50">
                <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/60">Flight Details</p>
                <div className="grid grid-cols-2 gap-3">
                  <FormField control={form.control} name="flightNumber" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs text-muted-foreground">Flight Number</FormLabel>
                      <FormControl><Input {...field} placeholder="BA 123" className="bg-input border-border font-mono text-sm" /></FormControl>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="gate" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs text-muted-foreground">Gate</FormLabel>
                      <FormControl><Input {...field} placeholder="A14" className="bg-input border-border font-mono text-sm" /></FormControl>
                    </FormItem>
                  )} />
                </div>
                <FormField control={form.control} name="confirmation" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Confirmation Code</FormLabel>
                    <FormControl><Input {...field} placeholder="ABC123" className="bg-input border-border font-mono text-sm" /></FormControl>
                  </FormItem>
                )} />
              </div>
            )}

            {watchedType === "hike" && (
              <div className="space-y-3 pt-1 border-t border-border/50">
                <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/60">Hike Details</p>
                <FormField control={form.control} name="difficulty" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Difficulty</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value || "moderate"}>
                      <FormControl>
                        <SelectTrigger className="bg-input border-border">
                          <SelectValue placeholder="Select difficulty" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="bg-card border-border">
                        {["easy", "moderate", "hard", "expert"].map((d) => (
                          <SelectItem key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )} />
                <FormField control={form.control} name="equipmentNeeded" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Equipment (comma-separated)</FormLabel>
                    <FormControl><Input {...field} placeholder="hiking boots, trekking poles, water (2L)" className="bg-input border-border font-sans text-sm" /></FormControl>
                  </FormItem>
                )} />
              </div>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="w-full bg-primary text-primary-foreground hover:opacity-90 py-2.5 rounded-full font-sans font-medium text-sm disabled:opacity-50 flex items-center justify-center gap-2 transition-opacity mt-2"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingEvent
                ? "Save Changes"
                : isTransportationMode
                  ? "Add Transportation"
                  : isBookingsMode
                    ? "Add Booking"
                    : "Add to Schedule"}
            </button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Groups Tab ────────────────────────────────────────────────────────────────

function GroupsTab({ tripId, isAdvisor }: { tripId: number; isAdvisor: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: groups, isLoading } = useListTravelGroups(tripId, {
    query: { enabled: !!tripId, queryKey: getListTravelGroupsQueryKey(tripId) },
  });
  const createGroup = useCreateTravelGroup();
  const deleteGroup = useDeleteTravelGroup();
  const [newGroupName, setNewGroupName] = useState("");

  const handleCreate = () => {
    if (!newGroupName.trim()) return;
    createGroup.mutate(
      { tripId, data: { name: newGroupName.trim() } },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListTravelGroupsQueryKey(tripId) }); setNewGroupName(""); toast({ title: "Group created" }); } },
    );
  };

  const handleDelete = (groupId: number) => {
    deleteGroup.mutate(
      { tripId, groupId },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListTravelGroupsQueryKey(tripId) }); } },
    );
  };

  if (isLoading) return <div className="flex items-center justify-center py-12 text-primary"><Loader2 className="w-5 h-5 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      {isAdvisor && (
        <div className="flex gap-2">
          <input value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleCreate()} placeholder="New group name..." className="flex-1 bg-input border border-border rounded-md px-3 py-2 text-sm font-sans text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
          <button onClick={handleCreate} disabled={!newGroupName.trim() || createGroup.isPending} className="flex items-center gap-1.5 border border-primary/30 text-primary bg-primary/5 hover:bg-primary/10 px-4 py-2 rounded-full text-sm font-sans transition-colors disabled:opacity-50">
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
      )}
      {groups?.length === 0 ? (
        <div className="border border-dashed border-border rounded-md p-10 text-center">
          <FolderOpen className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground font-sans text-sm">{isAdvisor ? "No groups yet. Create one above." : "No travel groups for this expedition."}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {groups?.map((group) => (
            <div key={group.id} className="flex items-center justify-between px-4 py-3 border border-border bg-card rounded-md group">
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 bg-primary/10 border border-primary/20 rounded-md flex items-center justify-center">
                  <Users className="w-3.5 h-3.5 text-primary" />
                </div>
                <span className="font-sans text-sm text-foreground">{group.name}</span>
              </div>
              {isAdvisor && (
                <button onClick={() => handleDelete(group.id)} className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors opacity-0 group-hover:opacity-100">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Participants Tab ──────────────────────────────────────────────────────────

function ParticipantsTab({ trip, tripId, isAdvisor }: { trip: any; tripId: number; isAdvisor: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const inviteParticipant = useInviteParticipant();
  const removeParticipant = useRemoveParticipant();
  const [email, setEmail] = useState("");
  const participants: any[] = trip?.participants ?? [];

  const handleInvite = () => {
    if (!email.trim()) return;
    inviteParticipant.mutate(
      { tripId, data: { email: email.trim() } },
      {
        onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetTripQueryKey(tripId) }); setEmail(""); toast({ title: "Invitation sent" }); },
        onError: () => { toast({ title: "Error", description: "Could not invite participant.", variant: "destructive" }); },
      },
    );
  };

  const handleRemove = (participantId: number) => {
    removeParticipant.mutate(
      { tripId, participantId },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetTripQueryKey(tripId) }); } },
    );
  };

  return (
    <div className="space-y-4">
      {isAdvisor && (
        <div className="flex gap-2">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleInvite()} placeholder="guest@email.com" className="flex-1 bg-input border border-border rounded-md px-3 py-2 text-sm font-sans text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20" />
          <button onClick={handleInvite} disabled={!email.trim() || inviteParticipant.isPending} className="flex items-center gap-1.5 border border-primary/30 text-primary bg-primary/5 hover:bg-primary/10 px-4 py-2 rounded-full text-sm font-sans transition-colors disabled:opacity-50">
            <UserPlus className="w-3.5 h-3.5" /> Invite
          </button>
        </div>
      )}
      {participants.length === 0 ? (
        <div className="border border-dashed border-border rounded-md p-10 text-center">
          <Users className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground font-sans text-sm">No guests enrolled yet.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {participants.map((p: any) => (
            <div key={p.id} className="flex items-center justify-between px-4 py-3 border border-border bg-card rounded-md group">
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 bg-muted/50 rounded-full flex items-center justify-center text-[11px] font-serif font-light text-muted-foreground uppercase">{p.email?.[0]}</div>
                <div>
                  <div className="font-sans text-sm text-foreground">{p.email}</div>
                  <div className="text-[10px] font-mono text-muted-foreground/60 uppercase tracking-widest">{p.role}</div>
                </div>
              </div>
              {isAdvisor && (
                <button onClick={() => handleRemove(p.id)} className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors opacity-0 group-hover:opacity-100">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Schedule Tab ──────────────────────────────────────────────────────────────

function ScheduleTab({
  events,
  isAdvisor,
  onEdit,
  onDelete,
}: {
  events: AnyEvent[];
  isAdvisor: boolean;
  onEdit: (e: AnyEvent) => void;
  onDelete: (id: number) => void;
}) {
  const sorted = [...events].sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  if (sorted.length === 0) {
    return (
      <div className="border border-dashed border-border rounded-md p-14 text-center">
        <CalendarDays className="w-10 h-10 text-muted-foreground/25 mx-auto mb-4" />
        <p className="font-serif font-light text-lg text-foreground mb-1.5">No scheduled events</p>
        <p className="text-muted-foreground font-sans text-sm">Add transportation or booking events to build the schedule.</p>
      </div>
    );
  }

  // Group by date
  const byDate = new Map<string, AnyEvent[]>();
  for (const ev of sorted) {
    const date = new Date(ev.startTime).toDateString();
    const arr = byDate.get(date) ?? [];
    arr.push(ev);
    byDate.set(date, arr);
  }

  return (
    <div className="space-y-6">
      {Array.from(byDate.entries()).map(([dateKey, dayEvents]) => (
        <div key={dateKey}>
          <div className="flex items-center gap-3 mb-3">
            <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/60">
              {fmtDateFull(dayEvents[0].startTime)}
            </div>
            <div className="flex-1 border-t border-border/40" />
          </div>
          <div className="relative pl-5 border-l border-border space-y-3">
            {dayEvents.map((event) => (
              <div key={event.id} className="relative group">
                <div className="absolute -left-[21px] top-3 w-2.5 h-2.5 rounded-full bg-primary ring-4 ring-background border border-primary/50" />
                <EventCard event={event} isAdvisor={isAdvisor} onEdit={onEdit} onDelete={onDelete} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Note Form Modal ───────────────────────────────────────────────────────────

const noteFormSchema = z.object({
  title: z.string().optional(),
  content: z.string().min(1, "Content is required"),
  isTask: z.boolean().default(false),
  dueAt: z.string().nullable().optional(),
});
type NoteFormValues = z.infer<typeof noteFormSchema>;

function NoteFormModal({ open, onClose, editingNote, tripId, onSuccess }: {
  open: boolean;
  onClose: () => void;
  editingNote: AnyNote | null;
  tripId: number;
  onSuccess: () => void;
}) {
  const { toast } = useToast();
  const createNote = useCreateTripNote();
  const updateNote = useUpdateTripNote();
  const isPending = createNote.isPending || updateNote.isPending;

  const form = useForm<NoteFormValues>({
    resolver: zodResolver(noteFormSchema),
    defaultValues: { title: "", content: "", isTask: false, dueAt: null },
  });

  useState(() => {
    if (open) {
      if (editingNote) {
        form.reset({
          title: editingNote.title ?? "",
          content: editingNote.content,
          isTask: editingNote.isTask,
          dueAt: editingNote.dueAt ?? null,
        });
      } else {
        form.reset({ title: "", content: "", isTask: false, dueAt: null });
      }
    }
  });

  const onSubmit = (values: NoteFormValues) => {
    const payload = {
      title: values.title || undefined,
      content: values.content,
      isTask: values.isTask,
      dueAt: values.dueAt || null,
    };

    if (editingNote) {
      updateNote.mutate(
        { tripId, noteId: editingNote.id, data: payload },
        { onSuccess: () => { onSuccess(); onClose(); toast({ title: "Note updated" }); } },
      );
    } else {
      createNote.mutate(
        { tripId, data: { ...payload, content: values.content } },
        { onSuccess: () => { onSuccess(); onClose(); toast({ title: "Note added" }); } },
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="bg-card border-border shadow-2xl max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif font-light text-xl text-foreground">
            {editingNote ? "Edit Note" : "New Trip Note"}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs text-muted-foreground">Title (optional)</FormLabel>
                <FormControl><Input {...field} placeholder="e.g. Cell service warning, Gear checklist…" className="bg-input border-border font-sans" /></FormControl>
              </FormItem>
            )} />
            <FormField control={form.control} name="content" render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs text-muted-foreground">Content</FormLabel>
                <FormControl>
                  <textarea
                    {...field}
                    rows={5}
                    placeholder={"• Cell service is poor near the trailhead\n• Confirm dinner reservation at 7 PM\n• Bring bear canisters"}
                    className="w-full bg-input border border-border rounded-md px-3 py-2 text-sm font-sans text-foreground placeholder:text-muted-foreground/50 resize-none focus:outline-none focus:ring-1 focus:ring-primary/50"
                  />
                </FormControl>
                <FormMessage className="text-destructive text-xs" />
              </FormItem>
            )} />
            <div className="flex items-center gap-4">
              <FormField control={form.control} name="isTask" render={({ field }) => (
                <FormItem className="flex items-center gap-2 space-y-0">
                  <FormControl>
                    <input
                      type="checkbox"
                      checked={field.value}
                      onChange={field.onChange}
                      className="w-4 h-4 accent-primary cursor-pointer"
                    />
                  </FormControl>
                  <FormLabel className="text-xs text-muted-foreground cursor-pointer">Mark as task</FormLabel>
                </FormItem>
              )} />
              <FormField control={form.control} name="dueAt" render={({ field }) => (
                <FormItem className="flex-1">
                  <FormControl>
                    <DateTimeInlineField
                      value={field.value ?? ""}
                      onChange={(next) => field.onChange(next || null)}
                      placeholder="Select due date"
                    />
                  </FormControl>
                </FormItem>
              )} />
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="w-full bg-primary text-primary-foreground hover:opacity-90 py-2.5 rounded-full font-sans font-medium text-sm disabled:opacity-50 flex items-center justify-center gap-2 transition-opacity mt-2"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingNote ? "Update Note" : "Add Note"}
            </button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

type ModalState =
  | { kind: "none" }
  | { kind: "asset"; defaultCategory: "lodging" | "transportation_local"; editing: AnyAsset | null }
  | { kind: "event"; defaultEventType?: string; mode?: "transportation" | "bookings" | "generic"; editing: AnyEvent | null }
  | { kind: "opp"; editing: AnyOpportunity | null }
  | { kind: "note"; editing: AnyNote | null };

function tripDateToInputValue(v: string | Date): string {
  if (typeof v === "string") {
    const m = v.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    return "";
  }
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  return "";
}

const tripStatusValues = ["active", "upcoming", "completed", "archived"] as const;

const tripSettingsSchema = z
  .object({
    name: z.string().min(1, "Name is required"),
    startDate: z.string().min(1, "Start date required"),
    endDate: z.string().min(1, "End date required"),
    status: z.enum(tripStatusValues),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: "End date must be on or after start",
    path: ["endDate"],
  });

type TripSettingsValues = z.infer<typeof tripSettingsSchema>;

function TripSettingsDialog({
  open,
  onOpenChange,
  tripId,
  name,
  startDate,
  endDate,
  status,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: number;
  name: string;
  startDate: string | Date;
  endDate: string | Date;
  status: (typeof tripStatusValues)[number];
  onSuccess: () => void;
}) {
  const { toast } = useToast();
  const updateTrip = useUpdateTrip();
  const form = useForm<TripSettingsValues>({
    resolver: zodResolver(tripSettingsSchema),
    defaultValues: {
      name,
      startDate: tripDateToInputValue(startDate),
      endDate: tripDateToInputValue(endDate),
      status,
    },
  });

  useEffect(() => {
    if (!open) return;
    form.reset({
      name,
      startDate: tripDateToInputValue(startDate),
      endDate: tripDateToInputValue(endDate),
      status,
    });
  }, [open, name, startDate, endDate, status, form]);

  const onSubmit = (values: TripSettingsValues) => {
    updateTrip.mutate(
      {
        tripId,
        data: {
          name: values.name,
          startDate: new Date(`${values.startDate}T12:00:00.000Z`),
          endDate: new Date(`${values.endDate}T12:00:00.000Z`),
          status: values.status,
        },
      },
      {
        onSuccess: () => {
          toast({ title: "Expedition updated" });
          onSuccess();
          onOpenChange(false);
        },
        onError: (err: unknown) => {
          toast({
            title: "Could not update expedition",
            description: err instanceof Error ? err.message : "Try again.",
            variant: "destructive",
          });
        },
      },
    );
  };

  const pending = updateTrip.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-card border-border">
        <DialogHeader>
          <DialogTitle className="font-serif font-light text-xl">Edit expedition</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pt-1">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs text-muted-foreground">Name</FormLabel>
                  <FormControl>
                    <Input {...field} className="bg-input border-border font-sans" placeholder="Trip name" />
                  </FormControl>
                  <FormMessage className="text-destructive text-xs" />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs text-muted-foreground">Status</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger className="bg-input border-border font-sans h-9 text-sm">
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent className="bg-card border-border">
                      <SelectItem value="upcoming">Upcoming</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage className="text-destructive text-xs" />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="startDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">Start</FormLabel>
                    <FormControl>
                      <TripDateOnlyField
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Select start date"
                      />
                    </FormControl>
                    <FormMessage className="text-destructive text-xs" />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="endDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs text-muted-foreground">End</FormLabel>
                    <FormControl>
                      <TripDateOnlyField
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Select end date"
                      />
                    </FormControl>
                    <FormMessage className="text-destructive text-xs" />
                  </FormItem>
                )}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="font-sans text-xs"
                onClick={() => onOpenChange(false)}
                disabled={pending}
              >
                Cancel
              </Button>
              <Button type="submit" className="font-sans text-xs" disabled={pending}>
                {pending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Save"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

export default function TripDetail() {
  const { tripId } = useParams();
  const id = Number(tripId);
  const { viewMode } = useViewMode();
  const isAdvisor = viewMode === "advisor";

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: trip, isLoading: isTripLoading } = useGetTrip(id, {
    query: { enabled: !!id, queryKey: getGetTripQueryKey(id) },
  });
  const { data: events = [], isLoading: isEventsLoading } = useListItineraryEvents(
    id, {},
    { query: { enabled: !!id, queryKey: getListItineraryEventsQueryKey(id) } },
  );
  const { data: assets = [], isLoading: isAssetsLoading } = useListTripAssets(
    id, {},
    { query: { enabled: !!id, queryKey: getListTripAssetsQueryKey(id, {}) } },
  );
  const { data: opps = [], isLoading: isOppsLoading } = useListOpportunities(
    id,
    { query: { enabled: !!id, queryKey: getListOpportunitiesQueryKey(id) } },
  );
  const { data: notes = [], isLoading: isNotesLoading } = useListTripNotes(
    id,
    { query: { enabled: !!id, queryKey: getListTripNotesQueryKey(id) } },
  );

  const deleteEvent = useDeleteItineraryEvent();
  const deleteAsset = useDeleteTripAsset();
  const deleteOpp = useDeleteOpportunity();
  const deleteNote = useDeleteTripNote();

  const [activeTab, setActiveTab] = useState<"intel" | "schedule" | "groups" | "roster">("intel");
  const [modal, setModal] = useState<ModalState>({ kind: "none" });
  const [tripSettingsOpen, setTripSettingsOpen] = useState(false);

  // Derived slices
  const typedEvents = events as AnyEvent[];
  const typedAssets = assets as AnyAsset[];
  const typedOpps = opps as AnyOpportunity[];
  const typedNotes = notes as AnyNote[];

  const lodgingAssets = typedAssets.filter((a) => a.category === "lodging");
  const localAssets = typedAssets.filter((a) => a.category === "transportation_local");
  const transportEvents = typedEvents.filter((e) => TRANSPORT_EVENT_TYPES.has(e.eventType.toLowerCase()));
  const bookingEvents = typedEvents.filter((e) => !TRANSPORT_EVENT_TYPES.has(e.eventType.toLowerCase()));

  // Handlers
  const handleDeleteEvent = (eventId: number) => {
    if (!confirm("Remove this event?")) return;
    deleteEvent.mutate(
      { tripId: id, eventId },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListItineraryEventsQueryKey(id) }); toast({ title: "Event removed" }); } },
    );
  };

  const handleDeleteAsset = (assetId: number) => {
    if (!confirm("Remove this asset?")) return;
    deleteAsset.mutate(
      { tripId: id, assetId },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListTripAssetsQueryKey(id, {}) }); toast({ title: "Asset removed" }); } },
    );
  };

  const handleDeleteOpp = (oppId: number) => {
    if (!confirm("Remove this opportunity?")) return;
    deleteOpp.mutate(
      { tripId: id, oppId },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListOpportunitiesQueryKey(id) }); toast({ title: "Opportunity removed" }); } },
    );
  };

  const handleDeleteNote = (noteId: number) => {
    if (!confirm("Remove this note?")) return;
    deleteNote.mutate(
      { tripId: id, noteId },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListTripNotesQueryKey(id) }); toast({ title: "Note removed" }); } },
    );
  };

  const refreshAssets = () => queryClient.invalidateQueries({ queryKey: getListTripAssetsQueryKey(id, {}) });
  const refreshEvents = () => queryClient.invalidateQueries({ queryKey: getListItineraryEventsQueryKey(id) });
  const refreshOpps = () => queryClient.invalidateQueries({ queryKey: getListOpportunitiesQueryKey(id) });
  const refreshNotes = () => queryClient.invalidateQueries({ queryKey: getListTripNotesQueryKey(id) });

  const isLoading = isTripLoading;
  const isContentLoading = isEventsLoading || isAssetsLoading || isOppsLoading || isNotesLoading;

  if (isLoading) {
    return <div className="flex h-screen items-center justify-center text-primary"><Loader2 className="w-7 h-7 animate-spin" /></div>;
  }

  if (!trip) {
    return <div className="p-8 text-muted-foreground font-sans">Expedition not found.</div>;
  }

  const statusColors: Record<string, string> = {
    active: "text-primary border-primary/25 bg-primary/10",
    upcoming: "text-accent-purple border-accent-purple/25 bg-accent-purple/10",
    completed: "text-accent-blue border-accent-blue/25 bg-accent-blue/10",
    archived: "text-muted-foreground border-border bg-muted/10",
  };

  const tabs = [
    { id: "intel" as const, label: "Intelligence", icon: Star },
    { id: "schedule" as const, label: "Schedule", icon: CalendarDays },
    { id: "groups" as const, label: "Groups", icon: FolderOpen },
    { id: "roster" as const, label: "Roster", icon: Users },
  ];

  return (
    <div className="flex h-screen overflow-hidden">
      <div className="flex-1 min-w-0 overflow-auto">
        <div className="p-6 max-w-7xl mx-auto flex flex-col gap-6">

          {/* Header */}
          <header className="border-b border-border pb-6">
            <Link href="/trips" className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground text-xs font-sans mb-5 transition-colors">
              <ChevronLeft className="w-3.5 h-3.5" />
              All Expeditions
            </Link>
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <span className={`text-[9px] px-2.5 py-1 rounded-full font-mono uppercase tracking-wider border ${statusColors[trip.status] || statusColors.archived}`}>
                    {trip.status}
                  </span>
                  {!isAdvisor && (
                    <span className="text-[9px] px-2.5 py-1 rounded-full font-mono uppercase tracking-wider border border-primary/20 bg-primary/8 text-primary flex items-center gap-1">
                      <Shield className="w-2.5 h-2.5" /> Guest View
                    </span>
                  )}
                  <span className="text-[10px] font-mono text-muted-foreground/50">#{trip.id}</span>
                </div>
                <div className="flex items-start gap-2 mb-1.5">
                  <h1 className="font-serif font-semibold text-3xl text-foreground flex-1 min-w-0">
                    {trip.name}
                  </h1>
                  {isAdvisor && (
                    <button
                      type="button"
                      onClick={() => setTripSettingsOpen(true)}
                      className="shrink-0 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors mt-1"
                      aria-label="Edit expedition details"
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {trip.hypeDescription && (
                  <p className="text-muted-foreground font-sans text-sm font-light mb-3 leading-relaxed max-w-lg">{trip.hypeDescription}</p>
                )}
                <div className="flex items-center gap-4 text-xs font-mono text-muted-foreground flex-wrap">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {new Date(trip.startDate).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
                    {" — "}
                    {new Date(trip.endDate).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    {trip.participants?.length ?? 0} guests
                  </span>
                </div>
              </div>
              {isAdvisor && (
                <div className="flex gap-2 shrink-0 flex-wrap">
                  <Link
                    href={`/trips/${id}/staging`}
                    className="flex items-center gap-2 bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 hover:border-primary/45 px-5 py-3 rounded-full text-sm font-medium font-sans transition-colors"
                  >
                    <FileUp className="w-4 h-4 shrink-0" />
                    File Upload
                  </Link>
                </div>
              )}
            </div>
          </header>

          {/* Tabs */}
          <div className="flex gap-0 border border-border rounded-md overflow-hidden bg-muted/20 p-1 w-fit">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-4 py-2 text-xs font-sans rounded transition-all ${
                    activeTab === tab.id ? "bg-card text-foreground border border-border shadow-sm" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Intelligence Tab — 3×2 grid */}
          {activeTab === "intel" && (
            <section>
              {isContentLoading ? (
                <div className="flex items-center justify-center py-16 text-primary"><Loader2 className="w-6 h-6 animate-spin" /></div>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  {/* Row 1 */}

                  {/* Block 1 — Lodging */}
                  <InfoBlock configKey="lodging" count={lodgingAssets.length} isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "asset", defaultCategory: "lodging", editing: null })}>
                    {lodgingAssets.length === 0 ? (
                      <BlockEmpty label="Lodging" isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "asset", defaultCategory: "lodging", editing: null })} />
                    ) : (
                      <div className="divide-y divide-border/50">
                        {lodgingAssets.map((a) => (
                          <AssetCard key={a.id} asset={a} isAdvisor={isAdvisor}
                            onEdit={(a) => setModal({ kind: "asset", defaultCategory: "lodging", editing: a })}
                            onDelete={handleDeleteAsset}
                          />
                        ))}
                      </div>
                    )}
                  </InfoBlock>

                  {/* Block 2 — Transportation To/From */}
                  <InfoBlock configKey="transportation_to_from" count={transportEvents.length} isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "event", mode: "transportation", defaultEventType: "flight", editing: null })}>
                    {transportEvents.length === 0 ? (
                      <BlockEmpty label="Transportation" isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "event", mode: "transportation", defaultEventType: "flight", editing: null })} />
                    ) : (
                      <div className="divide-y divide-border/50">
                        {transportEvents.map((e) => (
                          <EventCard key={e.id} event={e} isAdvisor={isAdvisor}
                            onEdit={(e) => setModal({ kind: "event", mode: "transportation", editing: e })}
                            onDelete={handleDeleteEvent}
                          />
                        ))}
                      </div>
                    )}
                  </InfoBlock>

                  {/* Block 3 — Transportation Local */}
                  <InfoBlock configKey="transportation_local" count={localAssets.length} isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "asset", defaultCategory: "transportation_local", editing: null })}>
                    {localAssets.length === 0 ? (
                      <BlockEmpty label="Local Transport" isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "asset", defaultCategory: "transportation_local", editing: null })} />
                    ) : (
                      <div className="divide-y divide-border/50">
                        {localAssets.map((a) => (
                          <AssetCard key={a.id} asset={a} isAdvisor={isAdvisor}
                            onEdit={(a) => setModal({ kind: "asset", defaultCategory: "transportation_local", editing: a })}
                            onDelete={handleDeleteAsset}
                          />
                        ))}
                      </div>
                    )}
                  </InfoBlock>

                  {/* Row 2 */}

                  {/* Block 4 — Bookings */}
                  <InfoBlock configKey="bookings" count={bookingEvents.length} isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "event", mode: "bookings", defaultEventType: "activity", editing: null })}>
                    {bookingEvents.length === 0 ? (
                      <BlockEmpty label="Bookings" isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "event", mode: "bookings", defaultEventType: "activity", editing: null })} />
                    ) : (
                      <div className="divide-y divide-border/50">
                        {bookingEvents.map((e) => (
                          <EventCard key={e.id} event={e} isAdvisor={isAdvisor}
                            onEdit={(e) => setModal({ kind: "event", mode: "bookings", editing: e })}
                            onDelete={handleDeleteEvent}
                          />
                        ))}
                      </div>
                    )}
                  </InfoBlock>

                  {/* Block 5 — Opportunities */}
                  <InfoBlock configKey="opportunities" count={typedOpps.length} isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "opp", editing: null })}>
                    {typedOpps.length === 0 ? (
                      <BlockEmpty label="Opportunities" isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "opp", editing: null })} />
                    ) : (
                      <div className="divide-y divide-border/50">
                        {typedOpps.map((o) => (
                          <OpportunityCard key={o.id} opp={o} isAdvisor={isAdvisor}
                            onEdit={(o) => setModal({ kind: "opp", editing: o })}
                            onDelete={handleDeleteOpp}
                          />
                        ))}
                      </div>
                    )}
                  </InfoBlock>

                  {/* Block 6 — Trip Notes */}
                  <InfoBlock configKey="trip_notes" count={typedNotes.length} isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "note", editing: null })}>
                    {typedNotes.length === 0 ? (
                      <BlockEmpty label="Trip Notes" isAdvisor={isAdvisor} onAdd={() => setModal({ kind: "note", editing: null })} />
                    ) : (
                      <div className="divide-y divide-border/50">
                        {typedNotes.map((n) => (
                          <NoteCard key={n.id} note={n} isAdvisor={isAdvisor}
                            onEdit={(n) => setModal({ kind: "note", editing: n })}
                            onDelete={handleDeleteNote}
                          />
                        ))}
                      </div>
                    )}
                  </InfoBlock>
                </div>
              )}
            </section>
          )}

          {/* Schedule Tab */}
          {activeTab === "schedule" && (
            <section>
              {isEventsLoading ? (
                <div className="flex items-center justify-center py-16 text-primary"><Loader2 className="w-6 h-6 animate-spin" /></div>
              ) : (
                <ScheduleTab
                  events={typedEvents}
                  isAdvisor={isAdvisor}
                  onEdit={(e) => setModal({
                    kind: "event",
                    mode: TRANSPORT_EVENT_TYPES.has(e.eventType.toLowerCase()) ? "transportation" : "bookings",
                    editing: e,
                  })}
                  onDelete={handleDeleteEvent}
                />
              )}
            </section>
          )}

          {activeTab === "groups" && <GroupsTab tripId={id} isAdvisor={isAdvisor} />}
          {activeTab === "roster" && <ParticipantsTab trip={trip} tripId={id} isAdvisor={isAdvisor} />}

        </div>
      </div>

      {/* Chat Panel sidebar */}
      <div className="w-72 shrink-0 border-l border-border h-screen sticky top-0 p-3">
        <ChatPanel
          title={isAdvisor ? "Planning Assistant" : "Your Concierge"}
          subtitle={
            isAdvisor
              ? "Ask questions and update itinerary events"
              : `Trip concierge for ${trip.name}`
          }
          showFileUpload={isAdvisor}
          planningTripId={isAdvisor ? id : undefined}
          conciergeTripId={isAdvisor ? undefined : id}
          onPlanningReply={
            isAdvisor
              ? () => {
                  void queryClient.invalidateQueries({ queryKey: getListItineraryEventsQueryKey(id) });
                  void queryClient.invalidateQueries({ queryKey: getListTripAssetsQueryKey(id) });
                  void queryClient.invalidateQueries({ queryKey: getListOpportunitiesQueryKey(id) });
                  void queryClient.invalidateQueries({ queryKey: getListTripNotesQueryKey(id) });
                }
              : undefined
          }
          className="h-full"
          placeholder={
            isAdvisor
              ? "Ask about the schedule, or say what to change (times, titles, add/remove events). You can attach notes or PDFs for context."
              : "Ask your concierge about this journey."
          }
        />
      </div>

      {/* Modals */}
      {modal.kind === "asset" && (
        <AssetFormModal
          open
          onClose={() => setModal({ kind: "none" })}
          editingAsset={modal.editing}
          defaultCategory={modal.defaultCategory}
          tripId={id}
          onSuccess={refreshAssets}
        />
      )}
      {modal.kind === "event" && (
        <EventFormModal
          open
          onClose={() => setModal({ kind: "none" })}
          editingEvent={modal.editing}
          defaultEventType={modal.defaultEventType}
          mode={modal.mode}
          tripId={id}
          onSuccess={refreshEvents}
        />
      )}
      {modal.kind === "opp" && (
        <OpportunityFormModal
          open
          onClose={() => setModal({ kind: "none" })}
          editingOpp={modal.editing}
          tripId={id}
          onSuccess={refreshOpps}
        />
      )}
      {modal.kind === "note" && (
        <NoteFormModal
          open
          onClose={() => setModal({ kind: "none" })}
          editingNote={modal.editing}
          tripId={id}
          onSuccess={refreshNotes}
        />
      )}
      {isAdvisor && (
        <TripSettingsDialog
          open={tripSettingsOpen}
          onOpenChange={setTripSettingsOpen}
          tripId={id}
          name={trip.name}
          startDate={trip.startDate}
          endDate={trip.endDate}
          status={
            tripStatusValues.includes(trip.status as (typeof tripStatusValues)[number])
              ? (trip.status as (typeof tripStatusValues)[number])
              : "upcoming"
          }
          onSuccess={() => {
            void queryClient.invalidateQueries({ queryKey: getGetTripQueryKey(id) });
            void queryClient.invalidateQueries({ queryKey: getListTripsQueryKey() });
          }}
        />
      )}
    </div>
  );
}
