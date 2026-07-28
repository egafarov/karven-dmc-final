// Rooming vs held rooms — ADVISORY reconciliation. PURE: no DB, no React, no side effects.
// Tested in roomingReconciliation.test.ts; screen usage pinned in s3e5StructuralGuard.test.ts.
//
// The question a coordinator answers by hand today: "the rooming list needs N rooms of each
// type — does every hotel on this tour still HOLD that many?" This module answers it per
// hotel × room type, in the words they would put in an email to the hotel.
//
// ADVISORY ONLY, by owner rule: it blocks no document, no invoice, no status change, and it
// NEVER releases, requests or edits a hold — a person reads the line and acts. A missing
// rooming list is NOT an error (names usually arrive close to the tour); it is said plainly
// and calmly.
//
// Hotels are compared SEPARATELY on purpose: a 10-room group touring Baku → Tbilisi needs
// 10 rooms in EACH hotel, so summing holds across hotels would double-count capacity and
// hide a shortage. The rooming need (from the named list) is therefore the SAME for every
// hotel; only the held side varies.
//
// Room types are matched by NAME only — no equivalence rules are invented here. The traveler
// picker spells types sgl/dbl/twin/trpl/exb; holds spell them sngl/dbl/twn/trpl/dbl_exb.
// The dictionary below renames the SAME concept across the two spellings ("exb" is this
// app's spelling of a double-with-extra-bed room) and nothing more. In particular TRPL and
// DBL+EXB are NEVER treated as interchangeable — an owner-confirmed distinction (a triple
// has three real beds; a double-plus-extra-bed does not). Anything the dictionary does not
// know is reported as "cannot compare", never guessed.

import { holdBinds, holdIsActive, heldRooms, type Hold } from "./holds";
import { HOLD_ROOM_TYPE_LABELS } from "./holdDisplay";
import { roomingList, type Traveler } from "./rooming";
import { HOLD_ROOM_TYPES, type HoldRoomType } from "./holdGuards";

/** Hold-side room type for COMPARISON. Blank/absent means the 0078 default ("other" — a
 *  deliberate value), but an unrecognised legacy string is NOT folded anywhere: it returns
 *  null and the row is reported as "cannot compare", mirroring the traveler side. The picker
 *  resolver (holdRoomTypeValue) deliberately folds junk to keep a <select> valid — that is
 *  the wrong instinct here, where a guess becomes a false "extra"/"shortage" sentence. */
const holdTypeForCompare = (x: unknown): HoldRoomType | null => {
  const s = String(x ?? "").trim().toLowerCase();
  if (s === "") return "other";
  return (HOLD_ROOM_TYPES as readonly string[]).includes(s) ? (s as HoldRoomType) : null;
};

/** Traveler-picker room-type spelling → hold room-type spelling. NAME mapping only. */
export const TRAVELER_TO_HOLD_TYPE: Readonly<Record<string, HoldRoomType>> = Object.freeze({
  sgl: "sngl", dbl: "dbl", twin: "twn", trpl: "trpl", exb: "dbl_exb",
});

/** A hold row as this module needs it — the shared Hold shape plus its hotel + room type. */
export interface ReconHold extends Hold {
  hotel_name?: string | null;
  room_type?: string | null;
}

export type ReconLineStatus = "enough" | "shortage" | "extra";

export interface ReconLine {
  hotel: string;
  roomType: HoldRoomType;
  label: string;           // SNG / DBL / TWN / DBL+EXB / TRPL / Other
  need: number;            // named rooms of this type (same for every hotel)
  held: number;            // binding holds of this hotel & type, net of released rooms
  requested: number;       // active-but-waiting rooms — informational, never counted as held
  status: ReconLineStatus;
  text: string;            // the sentence an operator would send to the hotel
}

export interface RoomingReconciliation {
  overall: "compared" | "no_rooming" | "untyped" | "no_holds" | "nothing";
  hotels: { hotel: string; lines: ReconLine[]; requestedNote: string | null }[];
  /** Named rooms whose traveler-side type the dictionary does not know — cannot compare. */
  unrecognised: { type: string; rooms: number }[];
  /** Hold rows whose room type is an unrecognised legacy string — cannot compare. */
  unrecognisedHeld: { type: string; rooms: number }[];
  /** Named rooms with no type at all — cannot compare. */
  untypedRooms: number;
  /** Named rooms whose occupants carry DIFFERENT types (typed by the first occupant on the
   *  document) — flagged because DBL vs DBL+EXB is exactly where that tie-break can mislead. */
  mixedTypeRooms: number;
  /** Travelers not assigned to any room — not counted anywhere. */
  unassignedTravelers: number;
  /** Binding/waiting hold rows with NO hotel name — they share one bucket and may mix hotels. */
  unnamedHoldRows: number;
  totalNamedRooms: number;
}

export const NO_ROOMING_TEXT = "No rooming yet — nothing to compare. Names usually arrive later; this is not an error.";
export const NO_HOLDS_TEXT = "No held rooms to compare against.";
export const HOTEL_UNNAMED = "Hotel not named";

const lineText = (l: { need: number; held: number; label: string; status: ReconLineStatus }): string =>
  l.status === "shortage" ? `Need ${l.need} ${l.label}, held ${l.held} — shortage ${l.need - l.held}`
    : l.status === "extra" ? `Held ${l.held} ${l.label}, rooming needs ${l.need} — extra ${l.held - l.need}`
      : `Need ${l.need} ${l.label}, held ${l.held} — enough`;

/** Compare the named rooming list against the hotel holds, per hotel × room type. */
export function reconcileRoomingVsHolds(holds: ReconHold[], travelers: Traveler[]): RoomingReconciliation {
  const rooming = roomingList(travelers ?? []);

  // Named side: rooms per HOLD-spelled type; unknown spellings go to "cannot compare".
  const need = new Map<HoldRoomType, number>();
  const unrecognisedBy = new Map<string, number>();
  let untypedRooms = 0;
  for (const [t, n] of Object.entries(rooming.totals.byType)) {
    if (t === "—") { untypedRooms += n; continue; }
    const mapped = TRAVELER_TO_HOLD_TYPE[t];
    if (mapped) need.set(mapped, (need.get(mapped) ?? 0) + n);
    else unrecognisedBy.set(t, (unrecognisedBy.get(t) ?? 0) + n);
  }

  // Mixed-occupant rooms: the document types a room by its FIRST typed occupant, and where
  // occupants disagree (dbl, dbl, exb) that tie-break can hide a DBL+EXB behind a DBL. The
  // advisory does not re-type the room — the document's rule stands — it says so instead.
  let mixedTypeRooms = 0;
  for (const room of rooming.rooms) {
    const kinds = [...new Set(room.occupants.map((o) => o.room_type?.trim().toLowerCase()).filter(Boolean))];
    if (kinds.length > 1) mixedTypeRooms += 1;
  }

  // Held side: binding holds net of released rooms, grouped hotel → type. Requested rows
  // (asked, not yet confirmed) are carried separately and NEVER counted as held. A hold row
  // whose room type is an unrecognised legacy string is reported, not guessed at.
  const heldBy = new Map<string, Map<HoldRoomType, number>>();
  const requestedBy = new Map<string, Map<HoldRoomType, number>>();
  const unrecognisedHeldBy = new Map<string, number>();
  let unnamedHoldRows = 0;
  for (const h of holds ?? []) {
    const hotel = (h.hotel_name ?? "").trim() || HOTEL_UNNAMED;
    const type = holdTypeForCompare(h.room_type);
    if (!holdBinds(h) && !holdIsActive(h)) continue;
    if (hotel === HOTEL_UNNAMED) unnamedHoldRows += 1;
    if (type === null) {
      const raw = String(h.room_type ?? "").trim();
      unrecognisedHeldBy.set(raw, (unrecognisedHeldBy.get(raw) ?? 0) + (holdBinds(h) ? heldRooms(h) : Number(h.rooms) || 0));
      continue;
    }
    if (holdBinds(h)) {
      const m = heldBy.get(hotel) ?? new Map<HoldRoomType, number>();
      m.set(type, (m.get(type) ?? 0) + heldRooms(h));
      heldBy.set(hotel, m);
    } else {
      const m = requestedBy.get(hotel) ?? new Map<HoldRoomType, number>();
      m.set(type, (m.get(type) ?? 0) + (Number(h.rooms) || 0));
      requestedBy.set(hotel, m);
    }
  }

  const namedRooms = rooming.totals.rooms;
  const anyHeld = [...heldBy.values()].some((m) => [...m.values()].some((n) => n > 0));
  const comparableNeed = need.size > 0;

  // "untyped" is the honest name for a rooming list that EXISTS but cannot be compared yet —
  // calling that "no rooming" would tell the operator to chase a list they already have.
  const overall: RoomingReconciliation["overall"] =
    comparableNeed && anyHeld ? "compared"
      : comparableNeed ? "no_holds"
        : namedRooms > 0 ? "untyped"
          : rooming.totals.pax > 0 ? "no_rooming"
            : anyHeld || [...requestedBy.keys()].length > 0 ? "no_rooming"
              : "nothing";

  // One block per hotel that holds (or awaits) anything; each block answers the FULL need.
  const hotelNames = [...new Set([...heldBy.keys(), ...requestedBy.keys()])].sort((a, b) => a.localeCompare(b));
  const hotels = hotelNames.map((hotel) => {
    const held = heldBy.get(hotel) ?? new Map<HoldRoomType, number>();
    const req = requestedBy.get(hotel) ?? new Map<HoldRoomType, number>();
    const types = [...new Set<HoldRoomType>([...need.keys(), ...held.keys()])];
    const lines: ReconLine[] = types.map((t) => {
      const n = need.get(t) ?? 0;
      const h = held.get(t) ?? 0;
      const rq = req.get(t) ?? 0;
      const status: ReconLineStatus = h < n ? "shortage" : h > n ? "extra" : "enough";
      const label = HOLD_ROOM_TYPE_LABELS[t];
      // The waiting ask rides ON the line it belongs to, so a coordinator does not request
      // the same rooms twice; it still never counts as held.
      const text = lineText({ need: n, held: h, label, status }) + (rq > 0 ? ` (+${rq} requested)` : "");
      return { hotel, roomType: t, label, need: n, held: h, requested: rq, status, text };
    }).filter((l) => l.need > 0 || l.held > 0 || l.requested > 0)
      .sort((a, b) => (a.status === "shortage" ? 0 : 1) - (b.status === "shortage" ? 0 : 1) || a.label.localeCompare(b.label));
    const reqTotal = [...req.values()].reduce((s, n) => s + n, 0);
    const requestedNote = reqTotal > 0 ? `+${reqTotal} room(s) requested, waiting for the hotel — not counted as held.` : null;
    return { hotel, lines, requestedNote };
  }).filter((h) => h.lines.length > 0 || h.requestedNote);

  return {
    overall,
    hotels,
    unrecognised: [...unrecognisedBy.entries()].map(([type, rooms]) => ({ type, rooms })).sort((a, b) => a.type.localeCompare(b.type)),
    unrecognisedHeld: [...unrecognisedHeldBy.entries()].map(([type, rooms]) => ({ type, rooms })).sort((a, b) => a.type.localeCompare(b.type)),
    untypedRooms,
    mixedTypeRooms,
    unassignedTravelers: rooming.unassigned.length,
    unnamedHoldRows,
    totalNamedRooms: namedRooms,
  };
}
