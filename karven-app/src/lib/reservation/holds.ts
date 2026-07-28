// Per-hotel hold rules — PURE, no DB. Tested in holds.test.ts.
// The option-release deadline is DERIVED = the earliest release_date among BINDING holds.
// S3e-2: a hold BINDS when its 0078 status is 'held', or (legacy rows / legacy callers with no
// status) when the old boolean confirmed = true. 'released' and 'cancelled' holds NEVER bind —
// giving rooms back must not keep driving a deadline. Requested (waiting) holds are not binding
// yet, so they do not drive the deadline either.
// Room counts feed the group-threshold (~10 rooms) warning and are NET of released rooms.

export interface Hold {
  confirmed: boolean;
  release_date: string | null;
  rooms: number;
  /** 0078 lifecycle. Optional: legacy rows and legacy callers may not carry it. */
  status?: string | null;
  /** 0078 partial release. Optional; absent → 0. */
  rooms_released?: number | null;
}

/** Does this hold still BIND the option-release deadline? */
export function holdBinds(h: Hold): boolean {
  const s = h.status ?? null;
  if (s === "released" || s === "cancelled") return false;
  if (s === "held") return true;
  return h.confirmed === true;
}

/** Is the hold still live (not given back / not cancelled)? Binding ⊂ active. */
export function holdIsActive(h: Hold): boolean {
  const s = h.status ?? null;
  return s !== "released" && s !== "cancelled";
}

/** Rooms this line still holds — released rooms no longer count. */
export function heldRooms(h: Hold): number {
  const rooms = Number(h.rooms) || 0;
  const released = Number(h.rooms_released) || 0;
  return Math.max(0, rooms - released);
}

/** Earliest release_date among BINDING holds (ISO dates sort chronologically), or null. */
export function deriveOptionRelease(holds: Hold[]): string | null {
  const dates = holds
    .filter((h) => holdBinds(h) && h.release_date)
    .map((h) => h.release_date as string)
    .sort();
  return dates[0] ?? null;
}

export interface HoldsSummary {
  derivedRelease: string | null;
  confirmedRooms: number;    // rooms on BINDING holds, net of released rooms
  totalRooms: number;        // rooms on ACTIVE holds, net of released rooms
  releasedRooms: number;     // rooms given back across all holds
  isGroup: boolean;          // confirmed rooms reach the group threshold
  belowThreshold: boolean;   // some rooms held but confirmed rooms are below the threshold
}

/** Roll up holds for the reservation card: derived deadline + group-threshold flags. */
export function holdsSummary(holds: Hold[], groupThreshold = 10): HoldsSummary {
  const confirmedRooms = holds.filter(holdBinds).reduce((s, h) => s + heldRooms(h), 0);
  const totalRooms = holds.filter(holdIsActive).reduce((s, h) => s + heldRooms(h), 0);
  const releasedRooms = holds.reduce((s, h) => s + (Number(h.rooms_released) || 0), 0);
  return {
    derivedRelease: deriveOptionRelease(holds),
    confirmedRooms,
    totalRooms,
    releasedRooms,
    isGroup: confirmedRooms >= groupThreshold,
    belowThreshold: totalRooms > 0 && confirmedRooms < groupThreshold,
  };
}
