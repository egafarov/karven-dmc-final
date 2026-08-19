// DR-1 ADDENDUM — the three MINORs the Revisor found on PR #120.
//
//   1. /holds gained a "Stay" column and its empty row still said colSpan={9} against TEN headers,
//      so the "nothing is held" message stopped one column short of the table's right edge.
//   2. compareHoldsByStay ended in an id tiebreak. Seeded holds have NO stay dates and ONE shared
//      suggested release date, so all three real keys tie and a random gen_random_uuid() decided
//      the order — on the very screen DR-1 built to show the route in travel order.
//   3. The new check-in / check-out inputs made holdGuards' authored refusal
//      "Check-out cannot be earlier than check-in." reachable from the screen, with nothing in the
//      browser discouraging the inversion first.
//
// The colSpan proof deliberately COUNTS instead of pinning a number: a literal expectation records
// a drift after it has happened, it does not prevent the next one. Each table is parsed, its <th>
// are counted, and the empty row's span must equal that count — so adding a column and forgetting
// the empty row fails here, whatever the numbers happen to be.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compareHoldsByStay, sortHoldsByStay } from "../../lib/reservation/holdStay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");
const U = () => code(UI());
const BOARD_UI = () => code(RAW("app/holds/HoldsBoardClient.tsx"));
const DETAIL_PAGE = () => code(RAW("app/reservations/[id]/page.tsx"));
const STAY = () => RAW("lib/reservation/holdStay.ts");
const HOLD = () => code(RAW("app/reservations/holdActions.ts"));

/** Parse the ONE table that owns `emptyStateMarker`: walk back from the marker to its `<thead>`,
 *  forward to the `</tbody>` that closes the same table. Returns the header count and every
 *  colSpan found in that table's body — nothing else on the page is touched. */
function tableOwning(src: string, emptyStateMarker: string) {
  const m = src.indexOf(emptyStateMarker);
  const headStart = src.lastIndexOf("<thead", m);
  const headEnd = src.indexOf("</thead>", headStart);
  const bodyEnd = src.indexOf("</tbody>", m);
  return {
    found: m > -1 && headStart > -1 && headEnd > -1 && bodyEnd > m,
    headers: (src.slice(headStart, headEnd).match(/<th[\s>]/g) ?? []).length,
    spans: [...src.slice(headEnd, bodyEnd).matchAll(/colSpan=\{(\d+)\}/g)].map((x) => Number(x[1])),
  };
}

/* ─────────── MINOR 1 — the empty row spans the whole table, and is counted, not eyeballed ─────────── */

describe("ADDENDUM 1 — an empty holds table cannot under-span its own headers", () => {
  it("EXECUTED: /holds — the empty row spans exactly as many columns as there are headers", () => {
    const t = tableOwning(BOARD_UI(), "No live hold lines anywhere you can see");
    expect(t.found, "the board's empty state was not located — this guard would be vacuous").toBe(true);
    expect(t.headers, "a one-column table would make the comparison meaningless").toBeGreaterThan(1);
    expect(t.spans, "exactly one empty row, spanning every header").toEqual([t.headers]);
    // Pinned as well as counted: a column SILENTLY REMOVED would still satisfy the comparison
    // above. Update this number deliberately, in the same commit that changes the columns.
    expect(t.headers, "Code, Partner/group, Reservation, Hotel, Stay, Room type, Rooms, Release date, Hold, Office").toBe(10);
  });

  it("EXECUTED: the reservation detail table obeys the same rule", () => {
    // DFB-DIRECT-02 — the marker moved, the rule did not. The empty row's words used to be typed
    // into this JSX; they are now built by the shared `holdsEmptyStateText`, so the row is located
    // by the call that renders it. Anything unique to that row would do; what must not happen is
    // the guard quietly failing to FIND the row, which is why `found` is asserted first.
    const t = tableOwning(U(), "holdsEmptyStateText({ holdsReadOnly, mayAddHold, canDraftFromBooking })");
    expect(t.found, "the detail table's empty state was not located").toBe(true);
    expect(t.headers).toBeGreaterThan(1);
    expect(t.spans).toEqual([t.headers]);
    expect(t.headers, "Hotel, Stay, Rooms, Room type, Release date, Confirmed, Status, Actions").toBe(8);
  });

  it("EXECUTED: the parser really is sensitive to the defect it is meant to catch", () => {
    // Non-vacuity, proved rather than asserted: feed the guard the shape the bug had — one header
    // more than the empty row spans — and it must come out unequal.
    const broken = '<thead><tr><th>a</th><th>b</th><th>c</th></tr></thead><tbody>'
      + '<tr><td colSpan={2}>MARK nothing here</td></tr></tbody>';
    const t = tableOwning(broken, "MARK nothing here");
    expect(t.found).toBe(true);
    expect(t.headers).toBe(3);
    expect(t.spans).toEqual([2]);
    expect(t.spans).not.toEqual([t.headers]);
  });

  it("the stale header-count comment was corrected with the table", () => {
    // DR-1 raised the detail table from seven headers to eight and left the comment saying SEVEN,
    // which is how the next reader is taught the wrong number.
    expect(UI()).toContain("colSpan follows the EIGHT headers above");
    expect(UI(), "the old count must not survive next to the new table").not.toContain("colSpan follows the SEVEN headers");
    expect(RAW("app/holds/HoldsBoardClient.tsx")).toContain("colSpan follows the TEN headers above");
  });
});

/* ─────────── MINOR 2 — insertion order, not a random UUID ─────────── */

describe("ADDENDUM 2 — seeded holds tie-break on created_at, not on a random id", () => {
  // The seeded shape, exactly as createDefaultHolds writes it: no stay dates, one shared suggested
  // release date. Everything above created_at ties, so this is the key that decides the order.
  const seeded = (id: string, created_at: string) =>
    ({ id, check_in: null, check_out: null, release_date: "2026-08-20", created_at });

  it("EXECUTED: written first reads first, even when its id sorts last", () => {
    // "z" was written FIRST, "a" second. Under the old rule the id decided and "a" led — the route
    // read backwards. The ids are chosen so the two rules disagree; that is what makes this a test.
    const first = seeded("zzzz", "2026-07-01T10:00:00+00:00");
    const second = seeded("aaaa", "2026-07-01T10:00:05+00:00");
    expect(sortHoldsByStay([second, first]).map((h) => h.id)).toEqual(["zzzz", "aaaa"]);
    expect(sortHoldsByStay([first, second]).map((h) => h.id)).toEqual(["zzzz", "aaaa"]);
    // …and the rule this replaced really would have got it wrong, so the test is not vacuous.
    const byIdOnly = [first, second].sort((a, b) => a.id.localeCompare(b.id));
    expect(byIdOnly.map((h) => h.id)).toEqual(["aaaa", "zzzz"]);
  });

  it("EXECUTED: created_at only speaks after the three real keys, never over them", () => {
    // A later-written hold with an EARLIER check-in still leads. Travel order outranks paperwork order.
    const early = { id: "1", check_in: "2026-09-10", check_out: "2026-09-11", release_date: null, created_at: "2026-07-09T00:00:00+00:00" };
    const late = { id: "2", check_in: "2026-09-12", check_out: "2026-09-13", release_date: null, created_at: "2026-07-01T00:00:00+00:00" };
    expect(sortHoldsByStay([late, early]).map((h) => h.id)).toEqual(["1", "2"]);
    // Same for check_out and release_date: each is consulted before created_at.
    const a = { id: "a", check_in: "2026-09-10", check_out: "2026-09-11", release_date: "2026-08-02", created_at: "2026-07-01T00:00:00+00:00" };
    const b = { id: "b", check_in: "2026-09-10", check_out: "2026-09-11", release_date: "2026-08-01", created_at: "2026-07-09T00:00:00+00:00" };
    expect(sortHoldsByStay([a, b]).map((h) => h.id)).toEqual(["b", "a"]);
  });

  it("EXECUTED: a missing created_at sorts last, like every other missing date here", () => {
    const dated = seeded("d", "2026-07-01T00:00:00+00:00");
    const blank = { id: "b", check_in: null, check_out: null, release_date: "2026-08-20" };
    expect(sortHoldsByStay([blank, dated]).map((h) => h.id), "a row with no timestamp must not head the list").toEqual(["d", "b"]);
  });

  it("EXECUTED: the comparator is still a TOTAL order — the id remains the last resort", () => {
    // THE HONEST LIMIT, pinned so nobody over-trusts created_at: createDefaultHolds inserts its
    // rows in ONE multi-row insert, and PostgreSQL's now() is the TRANSACTION timestamp, so that
    // batch shares an identical created_at and still falls through to the id. This addendum fixes
    // holds added one at a time; recovering order inside one batch needs an ordinal written by the
    // seeder, which is hold WRITE logic and deliberately out of scope.
    const p = seeded("p", "2026-07-01T10:00:00+00:00");
    const q = seeded("q", "2026-07-01T10:00:00+00:00");
    expect(compareHoldsByStay(p, q)).toBeLessThan(0);
    expect(compareHoldsByStay(q, p)).toBeGreaterThan(0);
    expect(compareHoldsByStay(p, p)).toBe(0);
    // Deterministic across input orders, which is the whole point of a total order.
    expect(sortHoldsByStay([q, p]).map((h) => h.id)).toEqual(["p", "q"]);
    expect(sortHoldsByStay([p, q]).map((h) => h.id)).toEqual(["p", "q"]);
  });

  it("the key sits in the right PLACE in the comparator, not merely somewhere in it", () => {
    const s = code(STAY());
    const body = s.slice(s.indexOf("export function compareHoldsByStay("), s.indexOf("export function sortHoldsByStay"));
    // DR-2 / NIT-1 — the comparison moved from localeCompare to ordinary < / >, because these keys
    // are machine strings and created_at's fractional seconds are variable-width. The KEY and its
    // POSITION are what this test is about, and both are unchanged; only the comparison changed,
    // and holdSeedStayDr2.test.ts proves it reorders nothing.
    expect(body).toContain("|| cmpKey(key(a.created_at), key(b.created_at))");
    expect(body.indexOf("a.created_at"), "after release_date").toBeGreaterThan(body.indexOf("a.release_date"));
    expect(body.indexOf("a.created_at"), "and before the id").toBeLessThan(body.indexOf("String(a.id"));
    expect(body, "the id must stay as the final resort, or the order stops being total").toContain('cmpKey(String(a.id ?? ""), String(b.id ?? ""))');
    expect(s, "the field has to be declared, or every hold reads as undefined").toContain("readonly created_at?: string | null;");
  });

  it("the data actually reaches the comparator — type and server order both carry it", () => {
    expect(U(), "the client Hold type must admit the column").toContain("check_out?: string | null; created_at?: string | null }");
    // Scoped to the HOLDS query. Several other reads on this page already order by created_at
    // (optional_tour, guide_cash), so a whole-file indexOf would have compared this rule against
    // an unrelated query and passed or failed for the wrong reason.
    const p = DETAIL_PAGE();
    const q = p.slice(p.indexOf('supabase.from("reservation_hold")'), p.indexOf('supabase.from("optional_tour")'));
    expect(q, "the holds query was not located").toContain('.eq("reservation_id", id)');
    expect(q).toContain('.order("created_at", { ascending: true })');
    expect(q.indexOf('.order("created_at"'), "created_at is the LAST server key")
      .toBeGreaterThan(q.indexOf('.order("release_date", { ascending: true, nullsFirst: false })'));
    expect(q.indexOf('.order("check_in"'), "and the three DR-1 keys still come first")
      .toBeLessThan(q.indexOf('.order("release_date"'));
  });

  it("no hold WRITE logic was touched to achieve this", () => {
    const h = HOLD();
    // The seeder still writes exactly what it wrote: no stay dates, one shared suggested release
    // date, no ordinal column, no created_at of its own.
    expect(h).toContain("rooms: 0, rooms_released: 0, release_date: suggested,");
    expect(h, "the seeder must not start stamping its own timestamps").not.toMatch(/created_at:/);
    expect(h, "and no ordinal/sequence column was invented").not.toMatch(/\b(seq|ordinal|sort_order|position)\b\s*:/);
    expect((h.match(/export async function /g) ?? []).length, "still the same six actions").toBe(6);
  });
});

/* ─────────── MINOR 3 — the browser discourages an inverted stay ─────────── */

/** The whole `<input …/>` tag that carries a given aria-label. Attribute ORDER is irrelevant to
 *  this, which is the point: a guard that pins one long literal string silently stops testing
 *  anything the moment an attribute is inserted into the middle of it. */
function inputTag(src: string, label: string): string {
  const i = src.indexOf(`aria-label="${label}"`);
  if (i < 0) return "";
  return src.slice(src.lastIndexOf("<input", i), src.indexOf("/>", i) + 2);
}

// REVERSED BY THE ALPHA FIX, and the reversal is the honest part of this file.
//
// This block used to REQUIRE the cross-field `max`/`min` on the four stay-date inputs, on the
// stated grounds that they were "hints, not a gate: a typed out-of-range value still reaches the
// action". That was true of the VALUE and false of the PICKER, and the picker is what an operator
// uses: a native date input GREYS OUT every day past the bound, so the click selects nothing, the
// field keeps its old value, blur fires with an UNCHANGED value and the equality check returns
// early. No request, no message, no change. The alpha script hit exactly that — an already-set
// stay date that looked edited and was gone after a reload, five times out of five.
//
// So the guards below now demand the opposite, and the behaviour that replaces the bounds — a
// visible refusal that names the order to use, with the field put back to what is stored — is
// proved in holdStayDateAlphaFix.test.ts.
describe("ADDENDUM 3 — check-in and check-out are validated OUT LOUD, not fenced silently", () => {
  it("no stay-date input bounds the picker by the other date", () => {
    const ci = inputTag(U(), "Hold check-in");
    const co = inputTag(U(), "Hold check-out");
    expect(ci, "the check-in tag was not found").not.toBe("");
    expect(co, "the check-out tag was not found").not.toBe("");
    for (const [tag, label] of [[ci, "check-in"], [co, "check-out"]] as const)
      expect(tag, `${label} must not grey out days it should refuse out loud`).not.toMatch(/\b(min|max)=/);
    // The four exact strings that caused the silent swallow.
    for (const gone of ["max={h.check_out ?? undefined}", "min={h.check_in ?? undefined}"])
      expect(U(), gone).not.toContain(gone);
  });

  it("the add form is not fenced either, and refuses before it calls the action", () => {
    const ci = inputTag(U(), "New hold check-in");
    const co = inputTag(U(), "New hold check-out");
    for (const tag of [ci, co]) expect(tag).not.toMatch(/\b(min|max)=/);
    for (const gone of ["max={hd.checkOut || undefined}", "min={hd.checkIn || undefined}"])
      expect(U(), gone).not.toContain(gone);
    expect(U(), "the screen says it in its own words, so Next cannot mask a throw")
      .toContain("if (stayDatesInverted(hd.checkIn, hd.checkOut)) return refuse(STAY_DATES_INVERTED);");
  });

  it("the blur-not-keystroke rule is still stated in a way an edit cannot silence", () => {
    // This replaced a guard that pinned one long literal beginning `aria-label="Hold check-in"
    // title="Check-in" defaultValue=…`. Inserting an attribute into that tag would have made the
    // old negative assertion unfalsifiable while still passing. Same rule, stated structurally —
    // which is why removing `max=` again did not silently break it.
    for (const label of ["Hold check-in", "Hold check-out"]) {
      const tag = inputTag(U(), label);
      expect(tag, `${label} must commit on blur`).toContain("onBlur=");
      expect(tag, `${label}: onChange would save on every keystroke of a typed year`).not.toContain("onChange=");
    }
  });

  it("the two dates are still never labelled as one, and the server keeps the last word", () => {
    // The server refusal must still exist: the screen refusing first is a convenience, not the
    // authority. The ALPHA FIX moved the sentence into a named constant so the browser can say the
    // identical words before submitting — the old pin was right about the old code, where the
    // literal was the only copy of it.
    expect(code(RAW("lib/reservation/holdGuards.ts"))).toContain("throw new Error(STAY_DATES_INVERTED);");
    expect(code(RAW("lib/reservation/holdGuards.ts")))
      .toContain('export const STAY_DATES_INVERTED = "Check-out cannot be earlier than check-in.";');
    expect(UI()).toContain('title="Check-in"');
    expect(UI()).toContain('title="Check-out"');
    // No transport work leaked in: the hold outcome shape is exactly what PR #117/#118/#119 left.
    const h = HOLD();
    expect((h.match(/return holdUnconfirmed\(/g) ?? []).length).toBe(3);
    expect((h.match(/return outcome;/g) ?? []).length).toBe(3);
    expect(U()).toContain('const SAVED_BUT = "The hold was saved, but";');
  });

  it("no hotel picker, no supplier record, no migration crept in with the addendum", () => {
    const u = U();
    expect(u, "the add-form hotel is still free text").not.toMatch(/<select[^>]*aria-label="New hold hotel"/);
    expect(u, "the row hotel is still free text").not.toMatch(/<select[^>]*aria-label="Hotel name"/);
    for (const f of ["app/reservations/holdActions.ts", "lib/reservation/holdStay.ts", "app/holds/HoldsBoardClient.tsx", "app/reservations/[id]/page.tsx"])
      expect(code(RAW(f)), `${f} must not carry DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
    expect(code(RAW("lib/reservation/holdsBoard.ts")), "the board keeps its urgency ordering").toContain("urgencyRank(a) - urgencyRank(b)");
    expect(code(RAW("lib/reservation/holdsBoard.ts")), "and must not adopt the travel-order rule").not.toContain("compareHoldsByStay");
  });
});
