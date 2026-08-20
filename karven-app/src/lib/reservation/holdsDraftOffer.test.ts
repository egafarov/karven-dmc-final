// DFB-DIRECT-02 — the two decisions behind `Draft from booking`, executed for real.
//
// The module is pure and import-free, so nothing here is a model of anything: these are the
// functions the screen calls. The screen-side wiring is pinned in
// app/reservations/draftFromBookingDirectHideDfbDirect02.test.ts.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  bookingNamesHotel,
  canOfferDraftFromBooking,
  holdsEmptyStateText,
  HOLDS_EMPTY,
  HOLDS_EMPTY_READ_ONLY,
  HOLDS_EMPTY_DRAFT_OR_ADD,
  HOLDS_EMPTY_ADD_ONLY,
} from "./holdsDraftOffer";

/** The direct-reservation snapshot, exactly as directActions.ts freezes it. */
const DIRECT_SNAPSHOT = { direct: true, saleCurrency: "USD", fx: { USD: 1 }, startDate: "2026-09-10" };
/** A quote-based snapshot, reduced to the key the seeder reads. */
const quoteSnapshot = (...names: (string | null | undefined)[]) => ({
  stays: names.map((hotelName) => ({ hotelName, nights: 2 })),
  checkIns: names.map(() => "2026-09-10"),
});

describe("bookingNamesHotel — the seeder's own question", () => {
  it("a direct reservation's frozen snapshot names no hotel, and never will", () => {
    expect(bookingNamesHotel(DIRECT_SNAPSHOT)).toBe(false);
  });

  it("a quote-based snapshot with a named hotel does", () => {
    expect(bookingNamesHotel(quoteSnapshot("Hilton Baku"))).toBe(true);
    expect(bookingNamesHotel(quoteSnapshot("Hilton Baku", "Sheki Palace"))).toBe(true);
  });

  it("ONE named stay among unnamed ones is enough — that is what the seeder would write", () => {
    expect(bookingNamesHotel(quoteSnapshot(null, "", "Sheki Palace"))).toBe(true);
  });

  // HISTORICAL GUARD, RESTATED — MANUAL-HOTEL-HOLD-01 deliberately changes the old assumption.
  // DFB-DIRECT-02 asserted here that a booking whose stays name NO hotel answers false, and it
  // was right about the question being asked at the time ("does the snapshot NAME a hotel?").
  // The overnight regression showed that question was the wrong one: a Manual stay with a blank
  // name is still a hotel slot with nights, priced into the quote and printed as `Hotel` on the
  // cost lines, the voucher and the guide sheet. Skipping its hold row is a silent data loss on
  // the one surface where the placeholder has a job. The claim below is therefore INVERTED on
  // purpose, and the case DFB-DIRECT-02 actually protected — a booking with no stays at all —
  // is kept and strengthened in the two assertions that follow it.
  it("a stay with no name is still a STAY, so the button is offered (MANUAL-HOTEL-HOLD-01)", () => {
    expect(bookingNamesHotel(quoteSnapshot(null, undefined, ""))).toBe(true);
    expect(bookingNamesHotel(quoteSnapshot(""))).toBe(true);
  });

  it("…but a booking with NO stays still answers false — DFB-DIRECT-02 is untouched", () => {
    expect(bookingNamesHotel(quoteSnapshot())).toBe(false);
    expect(bookingNamesHotel({ stays: [] })).toBe(false);
    expect(bookingNamesHotel(DIRECT_SNAPSHOT)).toBe(false);
  });

  it("…and a stay object that declares no hotel field at all is not a hotel stay", () => {
    expect(bookingNamesHotel({ stays: [{ nights: 2 }] })).toBe(false);
    expect(bookingNamesHotel({ stays: [{}, { board: "BB" }] })).toBe(false);
  });

  it("a whitespace-only name counts, because the seeder keeps it", () => {
    // Deliberate, and the one place trimming would be wrong: the seeder writes a row for it.
    // MANUAL-HOTEL-HOLD-01 note: this used to be the ONLY blank-ish name that survived. Now
    // every stay survives, so this case is no longer special — it is kept because it was the
    // original evidence that the gate must not be stricter than the seeder.
    expect(bookingNamesHotel(quoteSnapshot("   "))).toBe(true);
  });

  it("nothing that is not an object with an array of stays can answer true", () => {
    for (const junk of [null, undefined, 0, "", "stays", [], [{ hotelName: "X" }], { stays: null },
      { stays: "Hilton" }, { stays: {} }, { direct: true }, {}]) {
      expect(`${JSON.stringify(junk) ?? String(junk)}: ${bookingNamesHotel(junk)}`)
        .toBe(`${JSON.stringify(junk) ?? String(junk)}: false`);
    }
  });

  it("a stay that is not an object cannot smuggle a name in", () => {
    expect(bookingNamesHotel({ stays: ["Hilton Baku", 7, null] })).toBe(false);
  });

  it("it reads ONLY stays — notes, cost lines, held rooms and suppliers are not hotels", () => {
    // The slice boundary, executed. Inferring a hotel from any of these is a separate product
    // question; if someone answers it later, this test is where they must come and say so.
    expect(bookingNamesHotel({
      ...DIRECT_SNAPSHOT,
      notes: [{ body: "Booked at Hilton Baku" }],
      costs: [{ category: "hotel", description: "Hilton Baku 2 nights" }],
      heldRoomsSummary: "10 rooms at Hilton Baku",
      supplierAssignments: [{ category: "hotel", targetName: "Hilton Baku" }],
      serviceLines: [{ kind: "hotel", name: "Hilton Baku" }],
    })).toBe(false);
  });
});

describe("canOfferDraftFromBooking — every conjunct is a restriction", () => {
  const ALLOWED = { bookingNamesHotel: true, mayAddHold: true, visibleHolds: 0, draftPending: false };

  it("offered when the booking names a hotel, the role may add, the table is empty and nothing is in flight", () => {
    expect(canOfferDraftFromBooking(ALLOWED)).toBe(true);
  });

  it("NOT offered on a direct / no-stays booking — the slice", () => {
    expect(canOfferDraftFromBooking({ ...ALLOWED, bookingNamesHotel: false })).toBe(false);
  });

  it("NOT offered without the right to add", () => {
    expect(canOfferDraftFromBooking({ ...ALLOWED, mayAddHold: false })).toBe(false);
  });

  it("NOT offered once the table has holds", () => {
    for (const visibleHolds of [1, 2, 9]) {
      expect(`${visibleHolds}: ${canOfferDraftFromBooking({ ...ALLOWED, visibleHolds })}`)
        .toBe(`${visibleHolds}: false`);
    }
  });

  it("NOT offered while a confirmed draft is still on its way (PFR-E1-B, unchanged)", () => {
    expect(canOfferDraftFromBooking({ ...ALLOWED, draftPending: true })).toBe(false);
  });

  it("EXHAUSTIVE: true in exactly one of the sixteen states, and it is the allowed one", () => {
    const yes: string[] = [];
    for (const bookingNamesHotel of [false, true]) {
      for (const mayAddHold of [false, true]) {
        for (const visibleHolds of [0, 1]) {
          for (const draftPending of [false, true]) {
            if (canOfferDraftFromBooking({ bookingNamesHotel, mayAddHold, visibleHolds, draftPending })) {
              yes.push(`names=${bookingNamesHotel} add=${mayAddHold} holds=${visibleHolds} pending=${draftPending}`);
            }
          }
        }
      }
    }
    expect(yes).toEqual(["names=true add=true holds=0 pending=false"]);
  });
});

describe("holdsEmptyStateText — the row never offers a route the button does not", () => {
  it("both routes open: draft or add, exactly as before this slice", () => {
    expect(holdsEmptyStateText({ holdsReadOnly: false, mayAddHold: true, canDraftFromBooking: true }))
      .toBe("No holds yet. Draft from the booking or add one below.");
  });

  it("direct / no-stays: it points at the ONE route that works and promises no drafting", () => {
    const s = holdsEmptyStateText({ holdsReadOnly: false, mayAddHold: true, canDraftFromBooking: false });
    expect(s).toBe("No holds yet. Add one below.");
    expect(s).not.toContain("Draft from the booking");
    expect(s.toLowerCase()).not.toContain("draft");
  });

  it("no right to add: no offer at all, either way", () => {
    for (const canDraftFromBooking of [false, true]) {
      expect(holdsEmptyStateText({ holdsReadOnly: false, mayAddHold: false, canDraftFromBooking }))
        .toBe("No holds yet.");
    }
  });

  it("cancelled or archived: the honest statement is about the record", () => {
    expect(holdsEmptyStateText({ holdsReadOnly: true, mayAddHold: false, canDraftFromBooking: false }))
      .toBe("No hotel holds were recorded.");
  });

  it("EXHAUSTIVE: it mentions drafting in exactly the states where the button exists", () => {
    for (const holdsReadOnly of [false, true]) {
      for (const mayAddHold of [false, true]) {
        for (const canDraftFromBooking of [false, true]) {
          const s = holdsEmptyStateText({ holdsReadOnly, mayAddHold, canDraftFromBooking });
          const offersDraft = s.includes("Draft from the booking");
          const buttonExists = mayAddHold && canDraftFromBooking;
          expect(`ro=${holdsReadOnly} add=${mayAddHold} draft=${canDraftFromBooking} offers=${offersDraft}`)
            .toBe(`ro=${holdsReadOnly} add=${mayAddHold} draft=${canDraftFromBooking} offers=${buttonExists}`);
        }
      }
    }
  });

  it("it is built from the exported constants, so the copy has ONE owner", () => {
    expect(holdsEmptyStateText({ holdsReadOnly: false, mayAddHold: true, canDraftFromBooking: true }))
      .toBe(HOLDS_EMPTY + HOLDS_EMPTY_DRAFT_OR_ADD);
    expect(holdsEmptyStateText({ holdsReadOnly: false, mayAddHold: true, canDraftFromBooking: false }))
      .toBe(HOLDS_EMPTY + HOLDS_EMPTY_ADD_ONLY);
    expect(holdsEmptyStateText({ holdsReadOnly: true, mayAddHold: false, canDraftFromBooking: false }))
      .toBe(HOLDS_EMPTY_READ_ONLY);
  });
});

describe("DFB-DIRECT-02 — the copy and the module stay clean", () => {
  const RAW = readFileSync(join(process.cwd(), "src", "lib", "reservation", "holdsDraftOffer.ts"), "utf8");

  it("no operator sentence carries technical text", () => {
    const copy = [HOLDS_EMPTY, HOLDS_EMPTY_READ_ONLY, HOLDS_EMPTY_DRAFT_OR_ADD, HOLDS_EMPTY_ADD_ONLY].join(" ");
    for (const leak of ["digest", "snapshot", "stays", "PostgREST", "RLS", "PGRST", "null",
      "undefined", "supabase", "createDefaultHolds", "Error", "500", "constraint", "policy"]) {
      expect(`${leak}: ${copy.toLowerCase().includes(leak.toLowerCase())}`).toBe(`${leak}: false`);
    }
  });

  it("the module is pure — no imports, no React, no I/O", () => {
    expect(RAW, "no imports").not.toMatch(/^\s*import /m);
    for (const banned of ["use client", "use server", "useState", "supabase", "fetch(", "process.env"]) {
      expect(`${banned}: ${RAW.includes(banned)}`).toBe(`${banned}: false`);
    }
  });

  it("it reads no clock and rolls no dice — the same inputs always give the same screen", () => {
    for (const banned of ["Math.random", "Date.now(", "new Date(", "operationalToday("]) {
      expect(`${banned}: ${RAW.includes(banned)}`).toBe(`${banned}: false`);
    }
  });

  it("nothing invisible was smuggled into the new module", () => {
    const offenders = [...RAW].filter((ch) =>
      /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
    expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(",")).toBe("");
  });
});
