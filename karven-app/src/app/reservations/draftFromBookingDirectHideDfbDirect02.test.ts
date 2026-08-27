// DFB-DIRECT-02 — `Draft from booking` is no longer offered on a booking that names no hotel.
//
// THE DEFECT, MEASURED. `createDefaultHolds` seeds one hold per hotel named in the frozen
// snapshot. A direct reservation's snapshot is `{ direct, saleCurrency, fx, startDate }` — no
// `stays` key at creation, and it never grows one — so the seeder could only ever answer
// "Nothing to draft — the booking does not name a hotel yet". On production that was 24 direct
// reservations out of 24, 22 of them showing the button. The empty holds row invited the same
// dead press a second time: "No holds yet. Draft from the booking or add one below."
//
// Nothing was ever written wrongly, and the seeder is untouched here. What changed is that the
// screen stops offering an action the system already knows cannot do anything, and stops
// explaining it with the word "yet" — which promises that waiting will help. On a direct booking
// it never will; the only route is the Add form, which is already on the screen.
//
// WHERE THE PROOF LIVES. The two decisions are pure and are EXECUTED in
// lib/reservation/holdsDraftOffer.test.ts — sixteen gate states and eight sentence states, not a
// transcription. This file pins the ends only source can answer: the server computes the flag,
// the client threads it into the shared decision, and the button and the row both read that one
// decision. Deliberately NOT whole-JSX-line pins: the conjuncts moved off the line precisely so
// they could be tested instead of read.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  bookingNamesHotel, canOfferDraftFromBooking, holdsEmptyStateText,
} from "../../lib/reservation/holdsDraftOffer";

const read = (...p: string[]) =>
  readFileSync(join(process.cwd(), "src", ...p), "utf8").replace(/\r\n/g, "\n");
const JSX_COMMENT = new RegExp("\\{\\s*/\\*[\\s\\S]*?\\*/\\s*\\}", "g");
const BLOCK_COMMENT = new RegExp("/\\*[\\s\\S]*?\\*/", "g");
const LINE_COMMENT = new RegExp("(^|[^:])//[^\\n]*", "gm");
const code = (...p: string[]) =>
  read(...p).replace(JSX_COMMENT, " ").replace(BLOCK_COMMENT, " ").replace(LINE_COMMENT, "$1");

const UI = code("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const PAGE = code("app", "reservations", "[id]", "page.tsx");
const SEEDER = code("app", "reservations", "holdActions.ts");
const count = (hay: string, needle: string) => hay.split(needle).length - 1;

/** The direct-reservation snapshot, read from the shape directActions.ts actually freezes. */
const DIRECT_SNAPSHOT = { direct: true, saleCurrency: "USD", fx: { USD: 1 }, startDate: "2026-09-10" };
const QUOTE_SNAPSHOT = { stays: [{ hotelName: "Hilton Baku", nights: 2 }], checkIns: ["2026-09-10"] };

describe("DFB-DIRECT-02 §1 — what an operator now sees", () => {
  const screen = (o: { snapshot: unknown; mayAddHold?: boolean; holds?: number; draftPending?: boolean; readOnly?: boolean }) => {
    const mayAddHold = o.mayAddHold ?? true;
    const canDraftFromBooking = canOfferDraftFromBooking({
      bookingNamesHotel: bookingNamesHotel(o.snapshot),
      mayAddHold,
      visibleHolds: o.holds ?? 0,
      draftPending: o.draftPending ?? false,
    });
    return {
      draftButton: canDraftFromBooking,
      addForm: mayAddHold,
      emptyRow: (o.holds ?? 0) === 0
        ? holdsEmptyStateText({ holdsReadOnly: Boolean(o.readOnly), mayAddHold, canDraftFromBooking })
        : null,
    };
  };

  it("direct reservation, no holds: no draft button, and the row does not offer drafting", () => {
    const s = screen({ snapshot: DIRECT_SNAPSHOT });
    expect(s.draftButton).toBe(false);
    expect(s.emptyRow).toBe("No holds yet. Add one below.");
    expect(String(s.emptyRow)).not.toContain("Draft from the booking");
  });

  it("direct reservation: manual Add hold is still there — the one route that works", () => {
    expect(screen({ snapshot: DIRECT_SNAPSHOT }).addForm).toBe(true);
    expect(screen({ snapshot: DIRECT_SNAPSHOT, mayAddHold: false }).addForm).toBe(false);
  });

  it("quote-based reservation with stays, no holds: the button is exactly where it was", () => {
    const s = screen({ snapshot: QUOTE_SNAPSHOT });
    expect(s.draftButton).toBe(true);
    expect(s.emptyRow).toBe("No holds yet. Draft from the booking or add one below.");
  });

  // HISTORICAL GUARD, RESTATED — MANUAL-HOTEL-HOLD-01 deliberately changes the old assumption.
  // This case used to assert that a stay with a blank name hid the button, because the seeder
  // would have answered `no_hotel`. Both halves changed together: the seeder now writes a row
  // for that stay (fallback name `Hotel`, the same word the cost line and the voucher already
  // print), so the button must be offered. The claim the guard actually exists to make — the
  // gate asks the SEEDER's question and never "is this reservation direct?" — is unchanged, and
  // is now literally true: both run the same imported `isDraftableStay`.
  it("a quote-based booking whose stay has a blank name IS draftable (MANUAL-HOTEL-HOLD-01)", () => {
    const s = screen({ snapshot: { stays: [{ hotelId: "__manual__", hotelName: "", nights: 2 }] } });
    expect(s.draftButton).toBe(true);
    expect(s.emptyRow).toBe("No holds yet. Draft from the booking or add one below.");
  });

  it("…and a quote-based booking with no stays at all is still treated as what it is", () => {
    const s = screen({ snapshot: { stays: [] } });
    expect(s.draftButton).toBe(false);
    expect(s.emptyRow).toBe("No holds yet. Add one below.");
  });

  it("a reservation that already has holds is untouched — no button, no empty row", () => {
    for (const snapshot of [DIRECT_SNAPSHOT, QUOTE_SNAPSHOT]) {
      const s = screen({ snapshot, holds: 2 });
      expect(s.draftButton).toBe(false);
      expect(s.emptyRow).toBeNull();
    }
  });

  it("a cancelled/archived direct reservation still says the honest thing about the record", () => {
    expect(screen({ snapshot: DIRECT_SNAPSHOT, mayAddHold: false, readOnly: true }).emptyRow)
      .toBe("No hotel holds were recorded.");
  });

  it("the pending state is unchanged for a quote-based booking (PFR-E1-B)", () => {
    expect(screen({ snapshot: QUOTE_SNAPSHOT, draftPending: true }).draftButton).toBe(false);
  });
});

describe("DFB-DIRECT-02 §2 — the screen is wired to that decision and nothing else", () => {
  it("non-vacuity: the sources were read and still hold their anchors", () => {
    expect(UI).toContain("export default function ReservationDetailClient(");
    expect(UI.length).toBeGreaterThan(20000);
    expect(PAGE).toContain("<ReservationDetailClient");
    expect(SEEDER).toContain("export async function createDefaultHolds(");
  });

  it("the server answers the question, because the snapshot never leaves it", () => {
    expect(PAGE).toContain('from "@/lib/reservation/holdsDraftOffer"');
    expect(PAGE).toContain("const snapshotNamesHotel = bookingNamesHotel(snap);");
    expect(PAGE).toContain("bookingNamesHotel={snapshotNamesHotel}");
    expect(count(PAGE, "bookingNamesHotel(snap)"), "asked once per request").toBe(1);
  });

  it("the flag is a REQUIRED prop — an optional one would default half the system wrong", () => {
    expect(UI).toContain("bookingNamesHotel: boolean;");
    expect(UI, "optional would silently pick an answer").not.toMatch(/bookingNamesHotel\?\s*:/);
  });

  it("the client folds it into ONE decision, with all four inputs", () => {
    expect(UI).toContain("const canDraftFromBooking = canOfferDraftFromBooking({");
    expect(UI).toContain("bookingNamesHotel: props.bookingNamesHotel,");
    expect(UI).toContain("visibleHolds: holds.length,");
    expect(UI).toContain("draftPending: holdsDraftPending,");
    expect(count(UI, "const canDraftFromBooking = "), "one declaration").toBe(1);
    expect(UI, "derived, never stored").not.toContain("setCanDraftFromBooking");
  });

  it("the button and the empty row read that SAME decision", () => {
    expect(UI).toContain("{canDraftFromBooking && <button onClick={draftHolds}");
    expect(UI).toContain("holdsEmptyStateText({ holdsReadOnly, mayAddHold, canDraftFromBooking })");
    expect(count(UI, "canDraftFromBooking"), "declared once, read by the button and by the row").toBe(3);
  });

  it("the old inline gate and the old inline sentence are both gone", () => {
    expect(UI).not.toContain("{holds.length === 0 && mayAddHold && !holdsDraftPending && <button");
    expect(UI).not.toContain('{mayAddHold ? " Draft from the booking or add one below." : ""}');
  });

  it("the copy is not re-typed in the screen — the module owns every word of it", () => {
    for (const words of ["No holds yet.", "No hotel holds were recorded.",
      "Draft from the booking or add one below.", "Add one below."]) {
      expect(`${words} in UI: ${UI.includes(words)}`).toBe(`${words} in UI: false`);
    }
  });
});

describe("DFB-DIRECT-02 §3 — seeding semantics are untouched", () => {
  const seeder = () => {
    const at = SEEDER.indexOf("export async function createDefaultHolds");
    const end = SEEDER.indexOf("export interface HoldInput");
    expect(at, "seeder found").toBeGreaterThan(-1);
    expect(end, "seeder bounded").toBeGreaterThan(at);
    return SEEDER.slice(at, end);
  };

  it("the gate asks EXACTLY the question the seeder asks", () => {
    // The alignment is the correctness of this slice. HISTORICAL GUARD, RESTATED: this used to
    // pin the literal `.filter(({ st }) => st.hotelName)` and rely on holdsDraftOffer restating
    // the same expression in its own words. MANUAL-HOTEL-HOLD-01 removed the restatement — both
    // sides now IMPORT one predicate — so the pin moved from "the two texts match" to "there is
    // only one text", which is the stronger claim and the one that cannot drift.
    expect(seeder()).toContain(".filter(({ st }) => isDraftableStay(st))");
    expect(SEEDER, "imported, not re-implemented")
      .toContain('import { isDraftableStay } from "@/lib/reservation/holdsDraftOffer";');
    expect(seeder(), "the seeder must not grow a second, private rule").not.toContain("=> st.hotelName)");
    expect(seeder(), "the name is still written through the hold table's own fallback")
      .toContain("hotel_name: parseHotelName(st.hotelName),");
    expect(seeder()).toContain('if (rows.length === 0) return { kind: "no_hotel" };');
  });

  it("the three answers still exist and still discriminate", () => {
    const s = seeder();
    expect(s).toContain('if ((count ?? 0) > 0) return { kind: "already_has_holds" };');
    expect(s).toContain('if (rows.length === 0) return { kind: "no_hotel" };');
    expect(s, "one write, still idempotent, still fails closed").toContain("if (ec) throw new Error(HOLD_READ_FAILED);");
    expect(count(s, ".insert("), "one write — no duplicate path").toBe(1);
  });

  it("the seeded row shape and the deadline anchor are byte-for-byte what they were", () => {
    const s = seeder();
    expect(s).toContain("rooms: 0, rooms_released: 0, release_date: suggested,");
    expect(s).toContain("...seedStayDates(snap.checkIns, index, st.nights),");
    expect(s).toContain("status: HOLD_DEFAULT_STATUS, confirmed: false, created_by: userId,");
    expect(s).toContain("const suggested = resolveCreateReleaseDate(null, null, r.start_date as string | null, todayIso());");
    expect(s).toContain(".map((st, index) => ({ st, index }))");
  });

  it("no server file learned about this client decision", () => {
    for (const f of [["app", "reservations", "holdActions.ts"], ["lib", "reservation", "holds.ts"],
      ["lib", "reservation", "holdGuards.ts"], ["lib", "reservation", "draftHoldsResult.ts"]]) {
      const src = read(...f);
      expect(`${f.join("/")}: ${src.includes("canDraftFromBooking") || src.includes("canOfferDraftFromBooking")}`)
        .toBe(`${f.join("/")}: false`);
    }
  });

  it("the no-hotel sentence is unchanged — this slice narrows when it is REACHED, not what it says", () => {
    expect(read("lib", "reservation", "draftHoldsResult.ts"))
      .toContain("Nothing to draft — the booking does not name a hotel yet. Add a hold by hand below.");
  });
});

describe("DFB-DIRECT-02 §4 — scope", () => {
  it("no hotel is inferred from notes, cost lines, held rooms or supplier assignments", () => {
    // COMMENT-STRIPPED: the module's header names these sources in prose precisely to say it
    // does not read them, and prose must not be able to fail — or pass — a check about code.
    const OFFER = code("lib", "reservation", "holdsDraftOffer.ts");
    for (const source of ["note", "cost", "heldRooms", "held_rooms", "supplierAssignment",
      "serviceLine", "service_line", "block_log"]) {
      expect(`${source}: ${OFFER.includes(source)}`).toBe(`${source}: false`);
    }
    expect(bookingNamesHotel({ ...DIRECT_SNAPSHOT, notes: ["Hilton Baku"], costs: [{ description: "Hilton" }] }))
      .toBe(false);
  });

  it("no migration came with this slice", () => {
    const files = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    // HOTEL-RLS-01 took 0083, so the count becomes a REGISTER: every file above 0082 is named with
    // its owning slice, and one from DFB-DIRECT-02 would still be unnamed here and still fail.
    expect(files.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(files.filter((f) => Number(f.slice(0, 4)) > 82).sort(), "DFB-DIRECT-02 adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT DFB-DIRECT-02.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT DFB-DIRECT-02.
    ]);
  });

  it("quote conversion and the cost sheet were not touched by this slice", () => {
    for (const f of [["app", "quote", "actions.ts"], ["app", "reservations", "costActions.ts"]]) {
      const src = read(...f);
      expect(`${f.join("/")}: ${src.includes("holdsDraftOffer") || src.includes("bookingNamesHotel")}`)
        .toBe(`${f.join("/")}: false`);
    }
  });
});
