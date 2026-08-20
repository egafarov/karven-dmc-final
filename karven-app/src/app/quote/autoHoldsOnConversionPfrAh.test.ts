/**
 * PFR-AH — converting a quotation PREPARES the hotel hold rows, instead of asking the operator to
 * press a button whose only job is to copy hotels the system already knows.
 *
 * OWNER DECISION, 2026-08-10, under the operator-ergonomics principle. It reverses the PFR-E1-B
 * scope fence ("Do NOT implement automatic hold seeding during quote conversion in this PR"), which
 * was a boundary for that slice and never a permanent rule. The guard that held the fence lives in
 * draftHoldsDiscriminationPfrE1C.test.ts and has been RESTATED there, not deleted.
 *
 * WHAT IS PROVEN WHERE. `convertToReservation` is "use server" and `createDefaultHolds` is too, so
 * neither can be imported under the node test environment. This file therefore does three things:
 *   1. pins the conversion call site — that it reuses the one seeder, fail-safe, after the commit;
 *   2. EXECUTES the row builder against the REAL pure date module (`seedStayDates`), through a
 *      model whose every field literal is pinned to the shipped source, so "3 stays → 3 draft rows
 *      with the quoted hotel names and the quoted dates" is a run assertion and not a string match;
 *   3. pins that the manual button and the cost-line drafter were not disturbed.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { seedStayDates } from "../../lib/reservation/holdSeedStay";
import { HOLD_DEFAULT_STATUS, HOLD_NO_NAME_PLACEHOLDER } from "../../lib/reservation/holdGuards";
import { isDraftableStay } from "../../lib/reservation/holdsDraftOffer";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, ...p.split("/")), "utf8");
/** Comment-stripped: a claim about shipped code must never be satisfied by prose in a comment.
 *  This file's own subject matter appears in several long comments in the sources it reads. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")
    && !l.trim().startsWith("/*") && !l.trim().startsWith("{/*")).join("\n");
const Q = () => code(RAW("app/quote/actions.ts"));
const A = () => code(RAW("app/reservations/holdActions.ts"));
const UI = () => code(RAW("app/quotations/QuotationsClient.tsx"));

/** The seeder's body, bounded exactly as its own guards bound it. */
const seeder = () => {
  const a = A();
  const at = a.indexOf("export async function createDefaultHolds");
  const end = a.indexOf("export interface HoldInput");
  expect(at, "the seeder is still exported under this name").toBeGreaterThan(-1);
  expect(end, "…and is still followed by HoldInput").toBeGreaterThan(at);
  return a.slice(at, end);
};

/* ─────────────────────────────────────────────────────────────────────────────
   1 · CONVERSION SEEDS, BY REUSING THE ONE SEEDER
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH §1 — conversion prepares the holds itself", () => {
  it("calls the shared seeder with the reservation it just created", () => {
    expect(Q()).toContain("await createDefaultHolds(res.id as string)");
  });

  it("imports it rather than re-implementing any part of it", () => {
    const q = Q();
    expect(q).toContain('import { createDefaultHolds } from "../reservations/holdActions";');
    expect(q, "no second copy of the stay-date derivation").not.toContain("seedStayDates");
    expect(q, "no second copy of the release-date anchor").not.toContain("resolveCreateReleaseDate");
    expect(q, "conversion never writes a hold row itself").not.toContain('from("reservation_hold")');
  });

  it("seeds AFTER the reservation and the WON update are committed", () => {
    const q = Q();
    const insert = q.indexOf('from("reservation").insert');
    const won = q.indexOf('.update({ status: "won"');
    const seed = q.indexOf("await createDefaultHolds(res.id as string)");
    expect(insert).toBeGreaterThan(-1);
    expect(won).toBeGreaterThan(insert);
    expect(seed, "the convenience runs last, on data already safely written").toBeGreaterThan(won);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · A FAILED SEED CAN NEVER FAIL THE CONVERSION
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH §2 — fail-safe, because the reservation is already committed", () => {
  it("the seed call is wrapped so nothing it throws escapes", () => {
    expect(Q()).toContain("try { await createDefaultHolds(res.id as string); } catch {");
  });

  it("conversion still returns the reservation after the seed attempt", () => {
    // PFR-AH2 changed the RETURN SHAPE (bare id → discriminated answer) so an expected refusal is
    // no longer thrown into Next's production error page. The ordering this test owns is unchanged:
    // the seed attempt happens first and the conversion still reports success after it.
    // REVISOR MINOR-2 RESTATED — the success answer gained `costLinesDrafted`, so that the screen
    // can stop promising cost lines a fail-safe step may not have written. The ordering this test
    // owns is untouched: the hold seed attempt still happens before the conversion reports success.
    const q = Q();
    expect(q.indexOf("await createDefaultHolds(res.id as string)"))
      .toBeLessThan(q.indexOf('return { kind: "converted", reservationId: res.id as string, costLinesDrafted };'));
  });

  it("the seeder keeps its OWN role gate — conversion escalates no privilege", () => {
    expect(seeder()).toContain('assertHoldAction(role, "create");');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · WHAT THE OPERATOR GETS — EXECUTED, not string-matched
   ────────────────────────────────────────────────────────────────────────── */

// Each literal below is pinned to the shipped seeder in §3a, so the model cannot drift away from
// the source it claims to represent. The DATES are not modelled at all — the real pure module runs.
type Stay = { hotelId?: string; hotelName?: string; nights?: unknown };
const buildRows = (stays: Stay[], checkIns: unknown, release: string | null) =>
  stays
    .map((st, index) => ({ st, index }))
    // MANUAL-HOTEL-HOLD-01 — the model follows the seeder: it keeps every STAY, not every named
    // one, and it writes the hold table's own fallback for a blank name exactly as parseHotelName
    // does. Both lines are pinned against the shipped source in §3a below.
    .filter(({ st }) => isDraftableStay(st))
    .map(({ st, index }) => ({
      hotel_name: String(st.hotelName ?? "").trim() || HOLD_NO_NAME_PLACEHOLDER,
      rooms: 0, rooms_released: 0, release_date: release,
      ...seedStayDates(checkIns, index, st.nights),
      status: HOLD_DEFAULT_STATUS, confirmed: false,
    }));

const THREE: Stay[] = [
  { hotelName: "Wyndham Baku 4*", nights: 2 },
  { hotelName: "Macara Sheki 4*", nights: 1 },
  { hotelName: "Episode Tbilisi 4*", nights: 3 },
];
const CHECK_INS = ["2026-09-01", "2026-09-03", "2026-09-04"];

describe("PFR-AH §3 — three quoted stays become three draft hold rows", () => {
  const rows = buildRows(THREE, CHECK_INS, "2026-08-20");

  it("exactly one row per quoted hotel stay", () => {
    expect(rows).toHaveLength(3);
  });

  it("each row carries the QUOTED hotel name — the first hotel to try to confirm", () => {
    expect(rows.map((h) => h.hotel_name))
      .toEqual(["Wyndham Baku 4*", "Macara Sheki 4*", "Episode Tbilisi 4*"]);
  });

  it("each row carries the quoted check-in and check-out, nights apart", () => {
    expect(rows.map((h) => [h.check_in, h.check_out])).toEqual([
      ["2026-09-01", "2026-09-03"],   // 2 nights
      ["2026-09-03", "2026-09-04"],   // 1 night
      ["2026-09-04", "2026-09-07"],   // 3 nights
    ]);
  });

  it("every row is a DRAFT: no rooms, not confirmed, waiting on the hotel", () => {
    for (const h of rows) {
      expect(h.rooms, "rooms must start at 0 — nothing is held yet").toBe(0);
      expect(h.rooms_released).toBe(0);
      expect(h.confirmed, "auto-created rows must never claim confirmation").toBe(false);
      expect(h.status).toBe("requested");
      expect(h.status).not.toBe("held");
    }
  });

  it("the release deadline is the reservation's, and is NOT a stay date", () => {
    for (const h of rows) {
      expect(h.release_date).toBe("2026-08-20");
      expect(h.release_date).not.toBe(h.check_in);
    }
  });
});

describe("PFR-AH §3a — the model above is BOUND to the shipped seeder", () => {
  const s = () => seeder();
  // HISTORICAL GUARD, RESTATED — the needle changed, the CLAIM did not. MANUAL-HOTEL-HOLD-01
  // replaced the hotel-name filter with the shared `isDraftableStay`, so the ordering this test
  // protects is pinned against the new expression. The rule matters at least as much now: the
  // filter keeps MORE stays than before, and a check-in list mis-aligned by one is still the
  // worst thing that can happen to a seeded hold.
  it("index is captured BEFORE the draftable filter, so dates cannot shift a row", () => {
    const b = s();
    expect(b).toContain(".map((st, index) => ({ st, index }))");
    expect(b.indexOf(".map((st, index) => ({ st, index }))"))
      .toBeLessThan(b.indexOf(".filter(({ st }) => isDraftableStay(st))"));
  });
  it("the row literals are exactly the ones modelled", () => {
    const b = s();
    expect(b).toContain("rooms: 0, rooms_released: 0, release_date: suggested,");
    expect(b).toContain("...seedStayDates(snap.checkIns, index, st.nights),");
    expect(b).toContain("status: HOLD_DEFAULT_STATUS, confirmed: false, created_by: userId,");
    expect(b).toContain("hotel_name: parseHotelName(st.hotelName),");
  });
  it("the default status really is the waiting one", () => {
    expect(HOLD_DEFAULT_STATUS).toBe("requested");
  });
  it("the release date is anchored on the reservation, never on a stay", () => {
    expect(s()).toContain("resolveCreateReleaseDate(null, null, r.start_date as string | null, todayIso())");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · IDEMPOTENCY — A RETRY CANNOT DOUBLE THE ROWS
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH §4 — seeding twice writes once", () => {
  it("the idempotency guard still returns before the insert", () => {
    const b = seeder();
    expect(b).toContain('if ((count ?? 0) > 0) return { kind: "already_has_holds" };');
    expect(b.indexOf('return { kind: "already_has_holds" };'))
      .toBeLessThan(b.indexOf('from("reservation_hold").insert(rows)'));
  });
  it("the count probe still FAILS CLOSED — a lost read must not read as 'none yet'", () => {
    const b = seeder();
    expect(b).toContain("if (ec) throw new Error(HOLD_READ_FAILED);");
    expect(b.indexOf("if (ec) throw new Error(HOLD_READ_FAILED);"))
      .toBeLessThan(b.indexOf('if ((count ?? 0) > 0) return { kind: "already_has_holds" };'));
  });
  it("exactly one insert exists in the seeder", () => {
    expect([...seeder().matchAll(/\.insert\(/g)]).toHaveLength(1);
  });
  it("the conversion itself is still guarded by the one-reservation-per-quotation index", () => {
    // PFR-AH2 restated the TRANSPORT, not the guard. The 23505 branch still exists and the unique
    // index is still what makes a second insert impossible; what changed is that the branch now
    // RETURNS an authored answer instead of throwing a sentence Next replaces with a digest in a
    // production build. The half this test owns — that the race is still caught — is unchanged.
    expect(Q()).toContain('if (er.code === "23505") {');
    expect(Q(), "…and it is answered, not thrown").toContain('return { kind: "already_converted", code: (existing?.code as string | null) ?? null };');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE MANUAL BUTTON AND ITS THREE ANSWERS ARE UNTOUCHED
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH §5 — old reservations keep the manual path, unchanged", () => {
  it("the seeder still answers with the discriminated result, not a count", () => {
    expect(A()).toContain("export async function createDefaultHolds(reservationId: string): Promise<DraftHoldsResult> {");
  });
  it("all three answers still exist and still mean what they meant", () => {
    const b = seeder();
    expect(b).toContain('if ((count ?? 0) > 0) return { kind: "already_has_holds" };');
    expect(b).toContain('if (rows.length === 0) return { kind: "no_hotel" };');
    expect(b).toContain('return { kind: "seeded", count: rows.length };');
  });
  it("the screen still offers Draft from booking and still branches on kind", () => {
    const ui = code(RAW("app/reservations/[id]/ReservationDetailClient.tsx"));
    expect(ui).toContain("const res = await createDefaultHolds(r.id);");
    expect(ui).toContain("draftHoldsMessage(res)");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · SCOPE — COST LINES ARE A LATER SLICE
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH §6 — the cost drafter was a later slice, and that slice has now shipped", () => {
  it("conversion drafts HOTEL cost lines, through the shared drafter, never its own SQL", () => {
    // INVERTED BY PFR-AC2, on the owner's decision of 2026-08-11, and inverted rather than deleted
    // because the thing worth guarding never was "no cost lines" — it was "conversion must not grow
    // its own money logic". That still holds and is asserted harder here than before: the action
    // calls the SAME drafter the manual button calls, with an explicit hotel-only scope, and it
    // still never touches the reservation_cost table itself.
    const q = Q();
    expect(`quote seeds cost lines: ${q.includes("createDefaultCostLines")}`).toBe("quote seeds cost lines: true");
    expect(q, "hotel scope only — service lines stay with the manual button")
      .toContain('await createDefaultCostLines(res.id as string, "hotel")');
    expect(q, "conversion still writes no cost row itself").not.toContain('from("reservation_cost")');
    expect(q, "and it must never read the SALE side as cost").not.toContain("results[");
  });
  it("and no money behaviour rode along", () => {
    const q = Q();
    expect(q, "the reservation's dates are still copied, never re-derived")
      .toContain("start_date: q.start_date, end_date: q.end_date");
    expect(q).toContain("const truth = buildTruthOnConvert(q.snapshot, tierIndex ?? null);");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · WHAT THE OPERATOR IS TOLD
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH §7 — the list sentence stays true in every branch", () => {
  // REVISOR MINOR-2 RESTATED — there are TWO success sentences now, so this reads both instead of
  // one. What the section owns is unchanged and is now enforceable rather than aspirational: the
  // wording must stay true in every branch. It could not be, with one sentence, because money RLS
  // can refuse the cost lines on a booking whose holds were created perfectly well.
  const msgs = () => {
    const all = [...UI().matchAll(/"(Converted → reservation created \(Won\)\.[^"]*)"/g)].map((m) => m[1]);
    expect(all.length, "both convert success sentences must still be here").toBe(2);
    return all;
  };
  it("it still confirms the conversion itself", () => {
    for (const m of msgs()) expect(m).toContain("reservation created (Won)");
  });
  it("both sentences point at the reservation, where the rows actually are", () => {
    for (const m of msgs()) expect(m).toContain("open the reservation");
    for (const m of msgs()) expect(m, "the holds are named in both").toContain("hotel holds");
  });
  it("the HOLDS are never claimed — that seeder is still fail-safe and role-gated", () => {
    // Unchanged rule, narrowed target. PR #141 taught the screen whether the COST LINES landed; it
    // taught it nothing about the holds, so no sentence may claim those.
    for (const m of msgs()) {
      expect(m, "no count of holds").not.toMatch(/\d+\s*holds?|hold\(s\) from/i);
      expect(m.toLowerCase(), "and no claim that they were written")
        .not.toMatch(/holds (were|are) (drafted|created|prepared|seeded)/);
    }
  });
  it("only the sentence the server earned may claim the cost lines", () => {
    const [withCost, withoutCost] = msgs();
    expect(withCost, "printed only when the drafter answered seeded").toContain("cost lines were drafted");
    expect(withoutCost.toLowerCase(), "the other must never say they exist").not.toContain("were drafted from");
    expect(withoutCost).toContain("were not drafted");
  });
  it("no raw database or framework text reaches this screen", () => {
    for (const m of msgs()) expect(m).not.toMatch(/PGRST|postgres|supabase|undefined|null/i);
  });
});
