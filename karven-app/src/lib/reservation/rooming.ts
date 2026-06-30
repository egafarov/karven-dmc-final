// Rooming helpers — PURE, no DB. Group travelers into rooms + totals. Tested.

export interface Traveler {
  full_name?: string | null;
  kind?: string | null;        // 'adult' | 'child'
  room_no?: string | null;
  room_type?: string | null;   // 'sgl' | 'dbl' | 'twin' | 'trpl' | 'exb'
  nationality?: string | null;
  passport?: string | null;
}
export interface Room { roomNo: string; type: string; occupants: Traveler[] }
export interface RoomingTotals { pax: number; adults: number; children: number; rooms: number; byType: Record<string, number> }
export interface RoomingResult { rooms: Room[]; unassigned: Traveler[]; totals: RoomingTotals }

const UNASSIGNED = "Unassigned";

/** Group travelers by room number; compute headcount + room-type counts. */
export function roomingList(travelers: Traveler[]): RoomingResult {
  const map = new Map<string, Traveler[]>();
  for (const t of travelers ?? []) {
    const key = t.room_no?.trim() || UNASSIGNED;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(t);
  }

  const rooms: Room[] = [];
  const unassigned: Traveler[] = map.get(UNASSIGNED) ?? [];
  const byType: Record<string, number> = {};

  for (const [roomNo, occ] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))) {
    if (roomNo === UNASSIGNED) continue;
    const type = (occ.find((o) => o.room_type?.trim())?.room_type || "—").toLowerCase();
    rooms.push({ roomNo, type, occupants: occ });
    byType[type] = (byType[type] ?? 0) + 1;
  }

  const all = travelers ?? [];
  const totals: RoomingTotals = {
    pax: all.length,
    adults: all.filter((t) => (t.kind ?? "adult") !== "child").length,
    children: all.filter((t) => t.kind === "child").length,
    rooms: rooms.length,
    byType,
  };
  return { rooms, unassigned, totals };
}
