import { and, eq, inArray } from "drizzle-orm";
import { db, participantsTable, tripsTable, usersTable } from "@workspace/db";
import type { MastraMemoryOptions } from "./mastraAgentCall";

export type TripRosterEntry = {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
};

function toYmd(d: Date | string): string {
  if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  if (typeof d === "string") {
    const m = d.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1]!;
    const parsed = new Date(d);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return String(d).slice(0, 10);
}

export function sortTripRosterEntries(entries: TripRosterEntry[]): TripRosterEntry[] {
  const today = new Date().toISOString().slice(0, 10);
  const inProg = entries.filter((e) => e.startDate <= today && e.endDate >= today);
  const upcoming = entries.filter((e) => e.startDate > today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = entries.filter((e) => e.endDate < today).sort((a, b) => b.endDate.localeCompare(a.endDate));
  inProg.sort((a, b) => a.startDate.localeCompare(b.startDate));
  return [...inProg, ...upcoming, ...past];
}

export async function fetchParticipantTripIds(userId: number): Promise<number[]> {
  const rows = await db
    .select({ tripId: participantsTable.tripId })
    .from(participantsTable)
    .where(eq(participantsTable.userId, userId));
  return rows.map((r) => r.tripId);
}

export async function fetchTripsRoster(tripIds: number[]): Promise<TripRosterEntry[]> {
  if (tripIds.length === 0) return [];
  const trips = await db.select().from(tripsTable).where(inArray(tripsTable.id, tripIds));
  const entries: TripRosterEntry[] = trips.map((t) => ({
    id: t.id,
    name: t.name,
    startDate: toYmd(t.startDate),
    endDate: toYmd(t.endDate),
    status: t.status,
  }));
  return sortTripRosterEntries(entries);
}

const MAX_ADVISOR_PLAYBOOK_PROMPT_CHARS = 12_000;

export async function getAdvisorPlaybookForTrip(tripId: number): Promise<string | null> {
  const [row] = await db
    .select({ advisorContext: usersTable.advisorContext })
    .from(tripsTable)
    .innerJoin(usersTable, eq(tripsTable.advisorId, usersTable.id))
    .where(eq(tripsTable.id, tripId));

  const raw = row?.advisorContext?.trim();
  if (!raw) return null;
  return raw.length > MAX_ADVISOR_PLAYBOOK_PROMPT_CHARS
    ? raw.slice(0, MAX_ADVISOR_PLAYBOOK_PROMPT_CHARS)
    : raw;
}

export function advisorPlaybookPromptBlock(playbook: string | null, tripLabel?: string): string {
  if (!playbook) return "";
  const label = tripLabel ? ` (trip: ${tripLabel})` : "";
  return `ADVISOR_PLAYBOOK${label} (authoritative notes from the trip's advisor — prefer over generic knowledge when applicable):
${playbook}

`;
}

export async function advisorPlaybooksForTripIds(tripIds: number[], roster: TripRosterEntry[]): Promise<string> {
  const nameById = new Map(roster.map((r) => [r.id, r.name] as const));
  const parts: string[] = [];
  for (const id of tripIds) {
    const pb = await getAdvisorPlaybookForTrip(id);
    if (!pb) continue;
    const label = nameById.get(id) ?? String(id);
    parts.push(advisorPlaybookPromptBlock(pb, label).trimEnd());
  }
  return parts.length ? `${parts.join("\n\n")}\n\n` : "";
}

export async function userCanAccessTripForConciergeChat(
  tripId: number,
  userId: number,
  role: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  if (!trip) return { ok: false, error: "Trip not found" };
  if (role === "Admin") return { ok: true };
  if (role === "Advisor") {
    if (trip.advisorId !== userId) return { ok: false, error: "You do not have access to this trip" };
    return { ok: true };
  }
  if (role === "Participant") {
    const [row] = await db
      .select()
      .from(participantsTable)
      .where(and(eq(participantsTable.tripId, tripId), eq(participantsTable.userId, userId)));
    if (!row) return { ok: false, error: "You are not a guest on this trip" };
    return { ok: true };
  }
  return { ok: false, error: "Concierge chat is not available for this role" };
}

export type ConciergePromptParts = {
  conciergeContext: string;
  advisorPlaybooks: string;
  memory: MastraMemoryOptions;
};

export async function buildConciergePromptForAllowedTrips(
  dbUserId: number,
  role: string,
  tripIds: number[],
  memory: MastraMemoryOptions,
): Promise<ConciergePromptParts> {
  const roster = await fetchTripsRoster(tripIds);
  const allowedTripIds = roster.map((r) => r.id);
  const playbooks = await advisorPlaybooksForTripIds(allowedTripIds, roster);
  const conciergeContext = `CONCIERGE_TRIP_CONTEXT: ${JSON.stringify({
    actorUserId: dbUserId,
    actorRole: role,
    allowedTripIds,
    tripRoster: roster,
  })}\n\n`;
  return {
    conciergeContext,
    advisorPlaybooks: playbooks,
    memory,
  };
}

export type InAppConciergeResolve =
  | ConciergePromptParts
  | { mode: "no_trip_tools"; memory: MastraMemoryOptions };

/**
 * Builds concierge prompt + Mastra memory for in-app `/ai/chat` (after optional trip access checks).
 */
export async function resolveInAppConciergePrompt(opts: {
  dbUserId: number;
  role: string;
  tripId: number | undefined;
}): Promise<InAppConciergeResolve> {
  const { dbUserId, role, tripId } = opts;

  if (tripId !== undefined) {
    return buildConciergePromptForAllowedTrips(dbUserId, role, [tripId], {
      thread: `web:user:${dbUserId}:trip:${tripId}`,
      resource: `user:${dbUserId}`,
    });
  }

  if (role === "Participant") {
    const participantIds = await fetchParticipantTripIds(dbUserId);
    if (participantIds.length === 0) {
      return {
        mode: "no_trip_tools",
        memory: { thread: `web:user:${dbUserId}:general`, resource: `user:${dbUserId}` },
      };
    }
    return buildConciergePromptForAllowedTrips(dbUserId, role, participantIds, {
      thread: `web:user:${dbUserId}:general`,
      resource: `user:${dbUserId}`,
    });
  }

  return {
    mode: "no_trip_tools",
    memory: { thread: `web:user:${dbUserId}:general`, resource: `user:${dbUserId}` },
  };
}
