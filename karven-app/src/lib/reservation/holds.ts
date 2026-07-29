// Per-hotel hold rules — PURE, no DB. Tested in holds.test.ts.
// The option-release deadline is DERIVED = the earliest release_date among BINDING holds.
// S3e-2: a hold BINDS when its 0078 status is 'held', or (legacy rows / legacy callers with no
// status) when the old boolean confirmed = true. 'released' and 'cancelled' holds NEVER bind —
// giving rooms back must not keep driving a deadline. Requested (waiting) holds are not binding
// yet, so they do not drive the deadline either.
// Room counts feed the group-threshold (~10 rooms) warning and are NET of released rooms — and,
// since HOLD-SEED-0-ROOMS[A], they also decide whether a binding hold names a deadline at all: a
// hold standing on ZERO rooms occupies nothing at the hotel, so there is no space to give back and
// no release date worth honouring. See holdNamesDeadline() for why that test is deliberately NOT
// folded into holdBinds().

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

/** Does this hold still occupy real hotel space — and therefore name a release deadline?
 *
 *  HOLD-SEED-0-ROOMS[A]. A hold can BIND (its lifecycle says 'held', or legacy confirmed = true)
 *  while holding nothing at all, in two ways an operator actually produces:
 *    • a SEED row created at 0 rooms and then confirmed — a line that looks like a hold in the
 *      table and reserves nothing;
 *    • a 20-room allotment released room-by-room through `rooms_released` until heldRooms() reads
 *      0, while the status still says 'held' because nobody flipped it to 'released'.
 *  Either way the hotel is holding no space, so there is nothing to release and nothing to be late
 *  for — yet the row still named the reservation's option-release deadline, and still ran a
 *  countdown, for rooms that were never taken or had already gone back.
 *
 *  WHAT THIS DOES AND DOES NOT DO — stated precisely, because the honest version is narrower than
 *  it first sounds. It stops such a hold NAMING a deadline (deriveOptionRelease) and running a
 *  clock (holdDisplay.holdDeadlineStatus, and through it the holds board). It does NOT clear a
 *  deadline already stored on the reservation: recomputeOptionRelease returns early on a null
 *  derivation precisely so a manually entered date is never destroyed (owner rule, S3e-2). A
 *  reservation left standing on such a date therefore keeps its stored countdown and now also
 *  reports holdAlerts' `unbacked` issue — "there is a deadline here that no held room backs" —
 *  which is the true statement, and a more useful one than the silent wrong date it replaces.
 *
 *  DELIBERATELY SEPARATE FROM holdBinds(), NOT FOLDED INTO IT. holdBinds() answers one narrow
 *  question — what does the LIFECYCLE say — and two authorization guards depend on exactly that
 *  reading while passing a placeholder room count:
 *    • holdGuards.unholdAction() calls holdBinds({ …, rooms: 0 }) hard-coded, because it judges a
 *      status transition, not an allotment;
 *    • holdActions' room-cut check calls it to ask whether cutting rooms is a release in disguise.
 *  A room test inside holdBinds() would make unholdAction() see every row as non-binding and
 *  silently disarm it — a Regular could then take a 20-room confirmed allotment out of 'held' as an
 *  ordinary edit. The deadline question is asked here instead, where only the deadline listens. */
export function holdNamesDeadline(h: Hold): boolean {
  return holdBinds(h) && heldRooms(h) > 0;
}

/** Earliest release_date among holds that still OCCUPY rooms (ISO dates sort chronologically), or
 *  null. Binding alone is not enough — a hold standing on zero rooms names no deadline. */
export function deriveOptionRelease(holds: Hold[]): string | null {
  const dates = holds
    .filter((h) => holdNamesDeadline(h) && h.release_date)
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
