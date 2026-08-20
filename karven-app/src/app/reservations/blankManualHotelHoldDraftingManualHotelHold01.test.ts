/**
 * MANUAL-HOTEL-HOLD-01 — a Manual hotel stay with a blank name is still a hotel stay.
 *
 * THE REGRESSION (found overnight, confirmed here). Converting a quotation that contains a
 * Manual / off-catalogue stay whose hotel name had not been typed yet created NO hotel hold row
 * for that stay, and said nothing about it. `createDefaultHolds` filtered on `st.hotelName`
 * truthiness, so `{ hotelId: "__manual__", hotelName: "", nights: 3 }` — a real slot, with real
 * nights, priced into the quote — fell out of the list. The screen then hid `Draft from booking`
 * for the same reason, because DFB-DIRECT-02 had (correctly, at the time) restated that filter as
 * the gate. Every other surface already rendered the stay: `Hotel` on the cost line, `Hotel` on
 * the voucher and the guide sheet, `Hotel TBD` in the readview. Only operations lost it, and lost
 * it silently — and a hold is precisely the row somebody has to go and confirm.
 *
 * THE CURE. One predicate, `isDraftableStay`, imported by BOTH the seeder and the screen's gate:
 * a stay is draftable when it IS a stay (an object declaring a hotel field), not when it names
 * one. The hold table's own authored fallback — `HOLD_NO_NAME_PLACEHOLDER` = "Hotel", applied by
 * `parseHotelName` — supplies the label, so the row reads the same word the documents already
 * print and nothing else about the row had to change.
 *
 * WHAT THIS FILE PROVES, and how. The pure rules are EXECUTED. The two server actions cannot be
 * imported under the node test environment ("use server" + `@/…` paths), so the claims about
 * them are comment-stripped source pins, each anchored on a line that would have to be deleted
 * for the claim to become false.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDraftableStay, bookingNamesHotel, canOfferDraftFromBooking, holdsEmptyStateText } from "../../lib/reservation/holdsDraftOffer";
import { parseHotelName, HOLD_NO_NAME_PLACEHOLDER, HOLD_DEFAULT_STATUS } from "../../lib/reservation/holdGuards";
import { seedStayDates } from "../../lib/reservation/holdSeedStay";
import { stayHotelLabel } from "../../lib/quote/hotelOptions";
import { hotelCostDescription } from "../../lib/reservation/draftCostRows";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string): string => readFileSync(join(SRC, ...p.split("/")), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about shipped code must never be satisfied by prose about it, and
 *  every source this file reads carries long comments on exactly this subject. */
const code = (p: string): string =>
  RAW(p).split("\n").filter((l) => {
    const t = l.trim();
    return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*") && !t.startsWith("{/*");
  }).join("\n");
const count = (h: string, n: string): number => h.split(n).length - 1;

const HOLDS = () => code("app/reservations/holdActions.ts");
const CONVERT = () => code("app/quote/actions.ts");
const DETAIL = () => code("app/reservations/[id]/ReservationDetailClient.tsx");
const OFFER = () => code("lib/reservation/holdsDraftOffer.ts");

/** The seeder's body, bounded exactly as the other hold guards bound it. */
const seeder = (): string => {
  const h = HOLDS();
  const at = h.indexOf("export async function createDefaultHolds");
  const end = h.indexOf("export interface HoldInput");
  expect(at, "seeder found").toBeGreaterThan(-1);
  expect(end, "seeder bounded").toBeGreaterThan(at);
  return h.slice(at, end);
};

/** The blank Manual stay exactly as QuoteClient freezes it into the snapshot. */
const BLANK_MANUAL = { hotelId: "__manual__", hotelName: "", nights: 3, board: "BB" };
const NAMED_MANUAL = { hotelId: "__manual__", hotelName: "Villa Anig", nights: 2 };
const CATALOGUE = { hotelId: "3f8a1c2e-1111-4b6d-8a1e-0c2d4e6f8a90", hotelName: "Hilton Baku", nights: 1 };
/** A direct reservation's frozen snapshot, exactly as directActions.ts writes it. */
const DIRECT_SNAPSHOT = { direct: true, saleCurrency: "USD", fx: { USD: 1 }, startDate: "2026-09-10" };

/** The seeder's row builder, modelled field-for-field; every literal is pinned in §6 below. */
const buildRows = (stays: { hotelId?: string; hotelName?: string; nights?: unknown }[], checkIns: unknown, release: string | null) =>
  stays
    .map((st, index) => ({ st, index }))
    .filter(({ st }) => isDraftableStay(st))
    .map(({ st, index }) => ({
      hotel_name: parseHotelName(st.hotelName),
      rooms: 0, rooms_released: 0, release_date: release,
      ...seedStayDates(checkIns, index, st.nights),
      status: HOLD_DEFAULT_STATUS, confirmed: false,
    }));

describe("§1 — a blank Manual stay is draftable, and a non-stay still is not", () => {
  it("the regression case answers true", () => {
    expect(isDraftableStay(BLANK_MANUAL)).toBe(true);
    expect(bookingNamesHotel({ stays: [BLANK_MANUAL], checkIns: ["2026-09-10"] })).toBe(true);
  });

  it("so do the two shapes that always worked", () => {
    expect(isDraftableStay(NAMED_MANUAL)).toBe(true);
    expect(isDraftableStay(CATALOGUE)).toBe(true);
  });

  it("a stay carrying only a name, or only an id, is still a stay", () => {
    expect(isDraftableStay({ hotelName: "" })).toBe(true);
    expect(isDraftableStay({ hotelId: "__manual__" })).toBe(true);
  });

  it("an entry that declares no hotel field at all is NOT a stay", () => {
    for (const junk of [{}, { nights: 2 }, { board: "BB", orSimilar: true }]) {
      expect(`${JSON.stringify(junk)}: ${isDraftableStay(junk)}`).toBe(`${JSON.stringify(junk)}: false`);
    }
  });

  it("and neither is anything that is not an object", () => {
    for (const junk of [null, undefined, 0, "", "Hilton Baku", 7, [], [{ hotelName: "X" }], true]) {
      expect(`${JSON.stringify(junk) ?? String(junk)}: ${isDraftableStay(junk)}`)
        .toBe(`${JSON.stringify(junk) ?? String(junk)}: false`);
    }
  });
});

describe("§2 — the drafted row carries the authored fallback, and it is the shared one", () => {
  it("a blank name becomes `Hotel`, never blank and never the sentinel", () => {
    expect(HOLD_NO_NAME_PLACEHOLDER).toBe("Hotel");
    expect(parseHotelName(BLANK_MANUAL.hotelName)).toBe("Hotel");
    expect(parseHotelName(BLANK_MANUAL.hotelName)).not.toBe("");
    expect(parseHotelName(BLANK_MANUAL.hotelName)).not.toBe("__manual__");
    for (const blank of ["", "   ", null, undefined]) expect(parseHotelName(blank)).toBe("Hotel");
  });

  it("it is the SAME word the documents and the cost lines already print", () => {
    // The slice brief allowed a better shared fallback if one already existed. Three surfaces
    // had independently settled on the same one, so the hold row joins them rather than
    // inventing a fourth spelling of "we do not know the hotel yet".
    expect(stayHotelLabel("")).toBe("Hotel");              // voucher + guide sheet
    expect(hotelCostDescription("", 3)).toContain("Hotel"); // drafted cost line
    expect(parseHotelName("")).toBe("Hotel");               // the hold row, from here on
  });

  it("a typed manual name is kept exactly, and a catalogue name too", () => {
    expect(parseHotelName(NAMED_MANUAL.hotelName)).toBe("Villa Anig");
    expect(parseHotelName(CATALOGUE.hotelName)).toBe("Hilton Baku");
    expect(parseHotelName("  Sheki Palace  "), "trimmed, not replaced").toBe("Sheki Palace");
  });
});

describe("§3 — the rows a real snapshot produces, executed end to end", () => {
  const stays = [CATALOGUE, BLANK_MANUAL, NAMED_MANUAL];
  const checkIns = ["2026-09-10", "2026-09-11", "2026-09-14"];
  const rows = buildRows(stays, checkIns, "2026-08-20");

  it("three stays become three rows — the blank one is no longer missing", () => {
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.hotel_name)).toEqual(["Hilton Baku", "Hotel", "Villa Anig"]);
  });

  it("the placeholder row is non-committal, exactly like every other drafted row", () => {
    for (const r of rows) {
      expect(r.rooms).toBe(0);
      expect(r.rooms_released).toBe(0);
      expect(r.confirmed).toBe(false);
      expect(r.status).toBe(HOLD_DEFAULT_STATUS);
      expect(r.release_date, "the deadline is the reservation's, not a stay date").toBe("2026-08-20");
    }
    expect(HOLD_DEFAULT_STATUS, "waiting/requested, never held").toBe("requested");
  });

  it("its dates are its OWN, and it shifts nobody else's", () => {
    expect(rows[0]).toMatchObject({ check_in: "2026-09-10", check_out: "2026-09-11" });
    expect(rows[1]).toMatchObject({ check_in: "2026-09-11", check_out: "2026-09-14" });
    expect(rows[2]).toMatchObject({ check_in: "2026-09-14", check_out: "2026-09-16" });
  });

  it("the old behaviour really did lose it — the fix is not vacuous", () => {
    const oldRows = stays
      .map((st, index) => ({ st, index }))
      .filter(({ st }) => st.hotelName)                       // the shipped filter before this slice
      .map(({ st, index }) => ({ hotel_name: parseHotelName(st.hotelName), ...seedStayDates(checkIns, index, st.nights) }));
    expect(oldRows, "two rows for three stays").toHaveLength(2);
    expect(oldRows.map((r) => r.hotel_name)).toEqual(["Hilton Baku", "Villa Anig"]);
  });

  it("a stay that is not a hotel slot is still dropped, and still shifts nobody", () => {
    const mixed = [CATALOGUE, { nights: 1 }, NAMED_MANUAL];
    const out = buildRows(mixed, checkIns, null);
    expect(out.map((r) => r.hotel_name)).toEqual(["Hilton Baku", "Villa Anig"]);
    expect(out[1]).toMatchObject({ check_in: "2026-09-14" });
  });
});

describe("§4 — the screen offers exactly what the seeder can do", () => {
  const gate = (snapshot: unknown, o: { mayAddHold?: boolean; visibleHolds?: number; draftPending?: boolean } = {}) =>
    canOfferDraftFromBooking({
      bookingNamesHotel: bookingNamesHotel(snapshot),
      mayAddHold: o.mayAddHold ?? true,
      visibleHolds: o.visibleHolds ?? 0,
      draftPending: o.draftPending ?? false,
    });

  it("a reservation whose only stay is the blank manual one is offered the button", () => {
    expect(gate({ stays: [BLANK_MANUAL] })).toBe(true);
    expect(holdsEmptyStateText({ holdsReadOnly: false, mayAddHold: true, canDraftFromBooking: true }))
      .toBe("No holds yet. Draft from the booking or add one below.");
  });

  it("a direct reservation is still not — DFB-DIRECT-02 is preserved exactly", () => {
    expect(gate(DIRECT_SNAPSHOT)).toBe(false);
    expect(gate({ stays: [] })).toBe(false);
    expect(gate({ stays: [{ nights: 2 }] })).toBe(false);
    expect(holdsEmptyStateText({ holdsReadOnly: false, mayAddHold: true, canDraftFromBooking: false }))
      .toBe("No holds yet. Add one below.");
  });

  it("the other three restrictions are untouched", () => {
    expect(gate({ stays: [BLANK_MANUAL] }, { mayAddHold: false })).toBe(false);
    expect(gate({ stays: [BLANK_MANUAL] }, { visibleHolds: 1 })).toBe(false);
    expect(gate({ stays: [BLANK_MANUAL] }, { draftPending: true })).toBe(false);
  });

  it("the gate and the seeder agree on every stay shape, one by one", () => {
    for (const stay of [CATALOGUE, BLANK_MANUAL, NAMED_MANUAL, {}, { nights: 2 }, null, 7, "Hilton"]) {
      const offered = bookingNamesHotel({ stays: [stay] });
      const seeded = buildRows([stay as { hotelName?: string }], [], null).length > 0;
      expect(`${JSON.stringify(stay) ?? String(stay)} offered=${offered} seeded=${seeded}`)
        .toBe(`${JSON.stringify(stay) ?? String(stay)} offered=${seeded} seeded=${seeded}`);
    }
  });
});

describe("§5 — nothing outside `stays` can produce a hold", () => {
  it("notes, cost lines, held rooms, supplier assignments and service lines are not hotels", () => {
    expect(bookingNamesHotel({
      ...DIRECT_SNAPSHOT,
      notes: [{ body: "Booked at Hilton Baku" }],
      costs: [{ category: "hotel", description: "Hilton Baku 3 nights" }],
      heldRoomsSummary: "10 rooms at Hilton Baku",
      supplierAssignments: [{ category: "hotel", targetName: "Hilton Baku" }],
      serviceLines: [{ kind: "hotel", name: "Hilton Baku" }],
      program: [{ title: "Check in at the Hilton" }],
    })).toBe(false);
  });

  it("…and the predicate itself reads no other field of a stay", () => {
    expect(isDraftableStay({ note: "Hilton Baku", nights: 3, board: "BB", orSimilar: true })).toBe(false);
    expect(isDraftableStay({ supplierName: "Hilton Baku" })).toBe(false);
  });

  it("the rule's whole text mentions no other source", () => {
    const src = OFFER();
    const at = src.indexOf("export function isDraftableStay");
    const body = src.slice(at, src.indexOf("}", src.indexOf("return", at)) + 1);
    expect(body).toContain('"hotelName" in stay || "hotelId" in stay');
    for (const other of ["note", "cost", "supplier", "service", "program", "description"]) {
      expect(`${other}: ${body.toLowerCase().includes(other)}`).toBe(`${other}: false`);
    }
  });
});

describe("§6 — the shipped seeder is the one this file models, and it is otherwise untouched", () => {
  it("non-vacuity: the seeder was located and bounded", () => {
    expect(seeder().length).toBeGreaterThan(400);
    expect(seeder()).toContain("export async function createDefaultHolds(reservationId: string): Promise<DraftHoldsResult> {");
  });

  it("it runs the SHARED predicate, imported rather than restated", () => {
    expect(seeder()).toContain(".filter(({ st }) => isDraftableStay(st))");
    expect(HOLDS()).toContain('import { isDraftableStay } from "@/lib/reservation/holdsDraftOffer";');
    expect(seeder(), "no private second rule").not.toContain("=> st.hotelName)");
  });

  it("…and the screen's gate runs the very same one — there is only one definition", () => {
    expect(count(OFFER(), "export function isDraftableStay("), "one owner").toBe(1);
    expect(OFFER()).toContain("return (stays as unknown[]).some(isDraftableStay);");
  });

  it("every modelled row literal is the shipped one", () => {
    const b = seeder();
    expect(b).toContain("hotel_name: parseHotelName(st.hotelName),");
    expect(b).toContain("rooms: 0, rooms_released: 0, release_date: suggested,");
    expect(b).toContain("...seedStayDates(snap.checkIns, index, st.nights),");
    expect(b).toContain("status: HOLD_DEFAULT_STATUS, confirmed: false, created_by: userId,");
  });

  it("the idempotency guard, the fail-closed read and the single write are unchanged", () => {
    const b = seeder();
    expect(b).toContain("if (ec) throw new Error(HOLD_READ_FAILED);");
    expect(b).toContain('if ((count ?? 0) > 0) return { kind: "already_has_holds" };');
    expect(b.indexOf('return { kind: "already_has_holds" };'), "before anything is built")
      .toBeLessThan(b.indexOf("const rows = stays"));
    expect(count(b, ".insert("), "one write, no second path").toBe(1);
    expect(b).toContain('if (rows.length === 0) return { kind: "no_hotel" };');
  });

  it("the deadline anchor and the index/filter order are byte-for-byte what they were", () => {
    const b = seeder();
    expect(b).toContain("const suggested = resolveCreateReleaseDate(null, null, r.start_date as string | null, todayIso());");
    expect(b.indexOf(".map((st, index) => ({ st, index }))"))
      .toBeLessThan(b.indexOf(".filter(({ st }) => isDraftableStay(st))"));
  });
});

describe("§7 — both callers reach the fixed seeder, and only that seeder", () => {
  it("quote conversion seeds through it, once, and never blocks on it", () => {
    const q = CONVERT();
    expect(q).toContain('import { createDefaultHolds } from "../reservations/holdActions";');
    expect(count(q, "createDefaultHolds("), "exactly one seeding call").toBe(1);
    expect(q).toContain("try { await createDefaultHolds(res.id as string); } catch {");
  });

  it("the manual Draft-from-booking button seeds through the same one", () => {
    expect(DETAIL()).toContain("const res = await createDefaultHolds(r.id);");
    expect(count(DETAIL(), "createDefaultHolds("), "one call on the screen too").toBe(1);
  });

  it("neither caller carries a hotel rule of its own", () => {
    for (const [name, src] of [["conversion", CONVERT()], ["reservation screen", DETAIL()]] as const) {
      expect(`${name}: ${src.includes("isDraftableStay")}`).toBe(`${name}: false`);
      expect(`${name}: ${src.includes("parseHotelName")}`).toBe(`${name}: false`);
    }
  });

  it("a second press writes nothing — the duplicate answer is a distinct kind", () => {
    // The guard itself is pinned in §6; this pins that the SCREEN can tell the two apart, which
    // is what stops a retry, a double submit or a stale tab from reading as "no hotel".
    expect(DETAIL()).toContain("const res = await createDefaultHolds(r.id);");
    const kinds = code("lib/reservation/draftHoldsResult.ts");
    for (const kind of ["seeded", "already_has_holds", "no_hotel"]) {
      expect(`${kind}: ${kinds.includes(`"${kind}"`)}`).toBe(`${kind}: true`);
    }
  });
});

describe("§8 — the historical assumption this slice changed is recorded, not erased", () => {
  it("the module says which question it now answers, and which it used to", () => {
    const src = RAW("lib/reservation/holdsDraftOffer.ts");
    expect(src).toContain("MANUAL-HOTEL-HOLD-01");
    expect(src, "the old rule is named so the change is findable").toContain("hotelName");
    expect(src).toContain("HOLD_NO_NAME_PLACEHOLDER");
  });

  it("…and it says plainly that the exported name is now narrower than the answer", () => {
    // The gate is still called `bookingNamesHotel` because that identifier is also the screen's
    // prop, threaded through page.tsx, ReservationDetailClient and canOfferDraftFromBooking's
    // input key. Renaming is a six-file cosmetic change with no behavioural gain and was kept out
    // of a production-safety fix on purpose. This pin exists so the mismatch cannot go quiet.
    expect(RAW("lib/reservation/holdsDraftOffer.ts"))
      .toContain("The NAME of this function is now narrower than what it answers");
  });

  it("the seeder explains the change at the line that made it", () => {
    expect(RAW("app/reservations/holdActions.ts"))
      .toContain("MANUAL-HOTEL-HOLD-01 — the filter asks whether this IS a hotel stay");
  });
});
