// Per-hotel hold rules — PURE, no DB. Tested in holds.test.ts.
// The option-release deadline is DERIVED = the earliest release_date among CONFIRMED holds.
// Waiting (unconfirmed) holds are not binding yet, so they do not drive the deadline.
// Room counts feed the group-threshold (~10 rooms) warning.

export interface Hold {
  confirmed: boolean;
  release_date: string | null;
  rooms: number;
}

/** Earliest release_date among confirmed holds (ISO dates sort chronologically), or null. */
export function deriveOptionRelease(holds: Hold[]): string | null {
  const dates = holds
    .filter((h) => h.confirmed && h.release_date)
    .map((h) => h.release_date as string)
    .sort();
  return dates[0] ?? null;
}

export interface HoldsSummary {
  derivedRelease: string | null;
  confirmedRooms: number;
  totalRooms: number;
  isGroup: boolean;          // confirmed rooms reach the group threshold
  belowThreshold: boolean;   // some rooms held but confirmed rooms are below the threshold
}

/** Roll up holds for the reservation card: derived deadline + group-threshold flags. */
export function holdsSummary(holds: Hold[], groupThreshold = 10): HoldsSummary {
  const confirmedRooms = holds.filter((h) => h.confirmed).reduce((s, h) => s + (Number(h.rooms) || 0), 0);
  const totalRooms = holds.reduce((s, h) => s + (Number(h.rooms) || 0), 0);
  return {
    derivedRelease: deriveOptionRelease(holds),
    confirmedRooms,
    totalRooms,
    isGroup: confirmedRooms >= groupThreshold,
    belowThreshold: totalRooms > 0 && confirmedRooms < groupThreshold,
  };
}
