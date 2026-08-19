/**
 * PFR-E1-C — `createDefaultHolds` says WHICH decision it reached, and the screen believes it.
 *
 * The count was 0 for two different answers — "this reservation already has holds" and "the booking
 * names no hotel" — and the client could only test truthiness, so both printed the no-hotel
 * sentence. On a retry after a reload an operator was told their booking has no hotels while the
 * hotels sat in the table in front of them. Nothing was ever written wrongly: the ambiguity is in
 * the report, and only the server can resolve it, because only the server knows which branch ran.
 *
 * The decision and the copy are EXECUTED in lib/reservation/draftHoldsResult.test.ts. This file
 * pins the two ends the tests cannot import: the server's three return sites, and the client's
 * branch on `kind`.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DRAFT_HOLDS_KINDS, draftHoldsMessage, draftHoldsSeededCount } from "../../lib/reservation/draftHoldsResult";
// DFB-DIRECT-02 — the two screen decisions this file's §4 pins now live in a pure module, so the
// restated pins call them instead of reading their old inline spellings.
import { canOfferDraftFromBooking, holdsEmptyStateText } from "../../lib/reservation/holdsDraftOffer";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, ...p.split("/")), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")
    && !l.trim().startsWith("/*") && !l.trim().startsWith("{/*")).join("\n");
const A = () => code(RAW("app/reservations/holdActions.ts"));
const UI = () => code(RAW("app/reservations/[id]/ReservationDetailClient.tsx"));
/** The seeder's body, bounded exactly as every other hold guard bounds it. */
const seeder = () => {
  const a = A();
  const at = a.indexOf("export async function createDefaultHolds");
  const end = a.indexOf("export interface HoldInput");
  expect(at, "the seeder is still exported under this name").toBeGreaterThan(-1);
  expect(end, "…and is still followed by HoldInput").toBeGreaterThan(at);
  return a.slice(at, end);
};

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE SERVER RETURNS THREE DISTINGUISHABLE ANSWERS
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-C §1 — three return sites, one per decision", () => {
  it("the signature carries the discriminated result, not a bare count", () => {
    expect(A()).toContain("export async function createDefaultHolds(reservationId: string): Promise<DraftHoldsResult> {");
    expect(A(), "and the type comes from the shared module")
      .toContain('import { type DraftHoldsResult } from "@/lib/reservation/draftHoldsResult";');
  });

  it("already-has-holds is its own answer, returned by the idempotency guard", () => {
    expect(seeder()).toContain('if ((count ?? 0) > 0) return { kind: "already_has_holds" };');
  });

  it("no-hotel is its own answer, returned only when the snapshot built no rows", () => {
    expect(seeder()).toContain('if (rows.length === 0) return { kind: "no_hotel" };');
  });

  it("seeded carries the real count, and is the only answer reached after the insert", () => {
    const s = seeder();
    expect(s).toContain('return { kind: "seeded", count: rows.length };');
    expect(s.indexOf('.from("reservation_hold").insert(rows)'), "the insert comes first")
      .toBeLessThan(s.indexOf('return { kind: "seeded"'));
  });

  it("the three answers are exactly the three kinds, and no fourth crept in", () => {
    const kinds = [...seeder().matchAll(/kind:\s*"([a-z_]+)"/g)].map((m) => m[1]);
    expect(kinds.sort()).toEqual([...DRAFT_HOLDS_KINDS].sort());
    expect(seeder(), "no bare count survives as a return").not.toMatch(/return\s+rows\.length\s*;/);
    expect(seeder(), "…and neither does a bare zero").not.toMatch(/return\s+0\s*;/);
  });

  it("a seeded answer can never carry zero — the empty case left before the insert", () => {
    const s = seeder();
    expect(s.indexOf('if (rows.length === 0) return { kind: "no_hotel" };'), "the zero exit is first")
      .toBeLessThan(s.indexOf('return { kind: "seeded"'));
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · IDEMPOTENCY AND EVERY THROW ARE EXACTLY WHAT THEY WERE
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-C §2 — nothing about what is WRITTEN changed", () => {
  it("the count query still fails CLOSED, before the idempotency decision", () => {
    const s = seeder();
    expect(s).toContain("if (ec) throw new Error(HOLD_READ_FAILED);");
    expect(s.indexOf("if (ec) throw new Error(HOLD_READ_FAILED);"),
      "a lost count must never be read as 'no holds yet' and seed a second set")
      .toBeLessThan(s.indexOf("if ((count ?? 0) > 0) return"));
  });

  it("the guard still short-circuits BEFORE anything is built or inserted", () => {
    const s = seeder();
    const guard = s.indexOf("if ((count ?? 0) > 0) return");
    expect(guard).toBeGreaterThan(-1);
    expect(guard, "before the rows are built").toBeLessThan(s.indexOf("const rows = stays"));
    expect(guard, "before the insert").toBeLessThan(s.indexOf('.from("reservation_hold").insert(rows)'));
    expect((s.match(/\.insert\(/g) ?? []).length, "still exactly one write").toBe(1);
  });

  it("the seeded row shape, the stay dates and the deadline anchor are untouched", () => {
    const s = seeder();
    expect(s).toContain("rooms: 0, rooms_released: 0, release_date: suggested,");
    expect(s).toContain("...seedStayDates(snap.checkIns, index, st.nights),");
    expect(s).toContain("status: HOLD_DEFAULT_STATUS, confirmed: false, created_by: userId,");
    expect(s).toContain("const suggested = resolveCreateReleaseDate(null, null, r.start_date as string | null, todayIso());");
    expect(s, "the index is still captured before the hotel-name filter")
      .toContain(".map((st, index) => ({ st, index }))");
  });

  it("every refusal and the lost answer still THROW, with the same constants", () => {
    const s = seeder();
    expect(s).toContain("if (error) throw new Error(isMissingRow(error) ? NOT_FOUND : HOLD_READ_FAILED);");
    expect(s).toContain("if (isClosedReservation(r.status)) throw new Error(RESERVATION_CLOSED);");
    expect(s).toContain("isMissingReservationForHold(ei) ? NOT_FOUND");
    expect(s).toContain("wasRefusedByDatabase(ei) ? HOLD_WRITE_FAILED");
    expect(s, "the lost answer is still red here — the seeder is idempotent, so a retry is safe")
      .toContain("HOLD_ADD_UNCONFIRMED");
    // FOUR, not three — I wrote "three" from memory and the suite caught it. Named so the number
    // is checkable rather than remembered: the reservation read, the closed-reservation gate, the
    // idempotency count read, and the insert.
    expect((s.match(/throw new Error\(/g) ?? []).length, "four throws, as before").toBe(4);
  });

  it("no raw driver text is echoed from the seeder", () => {
    expect(seeder(), "no .message echo").not.toMatch(/\.message/);
    expect(seeder()).not.toContain("new Error(error.message)");
    expect(seeder()).not.toContain("new Error(ei.message)");
  });

  it("the two revalidatePath calls are still there, still after the insert", () => {
    const s = seeder();
    expect(s).toContain("revalidatePath(`/reservations/${reservationId}`);");
    expect(s).toContain('revalidatePath("/reservations");');
    expect(s.indexOf('.from("reservation_hold").insert(rows)')).toBeLessThan(s.indexOf("revalidatePath("));
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE SCREEN BRANCHES ON `kind`, NEVER ON A COUNT
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-C §3 — the client reads the answer it was given", () => {
  const draftBody = () => {
    const u = UI();
    const at = u.indexOf("const draftHolds = () => wrap(async () => {");
    const end = u.indexOf("const holdsDraftPending =", at);
    expect(at, "the draft handler is still here").toBeGreaterThan(-1);
    expect(end, "…and still precedes the pending flag").toBeGreaterThan(at);
    return u.slice(at, end);
  };

  it("it takes the whole result and renders the shared sentence", () => {
    const b = draftBody();
    expect(b).toContain("const res = await createDefaultHolds(r.id);");
    expect(b).toContain("const said = draftHoldsMessage(res);");
    expect(b).toContain("setMsg(said.text);");
    expect(UI()).toContain('import { draftHoldsMessage, draftHoldsSeededCount } from "@/lib/reservation/draftHoldsResult";');
  });

  it("the old truthiness branch is GONE — that was the whole defect", () => {
    const b = draftBody();
    expect(b, "no count decides the wording any more").not.toMatch(/setMsg\(\s*n\s*\r?\n?\s*\?/);
    expect(b, "and the two sentences are not re-typed here").not.toContain("does not name a hotel yet");
    expect(b).not.toContain("Drafted ${n} hold line(s)");
  });

  it("a notice is painted amber, in the shape the day plan already uses", () => {
    expect(draftBody()).toContain('if (said.tone === "notice") { setMsgErr(false); setMsgWarn(true); }');
    // Non-vacuity: prove the box really keys amber off msgWarn.
    expect(UI()).toContain('msgErr ? "border-red-300 bg-red-50 font-semibold text-red-800" : msgWarn ? "border-amber-300 bg-amber-50');
  });

  it("only a seeded answer can light PR #133's pending state", () => {
    const b = draftBody();
    expect(b).toContain("const n = draftHoldsSeededCount(res);");
    expect(b).toContain("if (n > 0) setDraftedHolds(n);");
    expect(b, "the count is never read off the raw result").not.toContain("res.count");
  });

  it("EXECUTED: the client's own mapping, per kind", () => {
    // The three assertions the screen's branch reduces to, run against the real functions.
    const seen = [
      { r: { kind: "seeded", count: 2 } as const, tone: "success", pending: 2 },
      { r: { kind: "already_has_holds" } as const, tone: "notice", pending: 0 },
      { r: { kind: "no_hotel" } as const, tone: "success", pending: 0 },
    ];
    for (const s of seen) {
      const said = draftHoldsMessage(s.r);
      expect(`${s.r.kind}: tone=${said.tone} pending=${draftHoldsSeededCount(s.r)}`)
        .toBe(`${s.r.kind}: tone=${s.tone} pending=${s.pending}`);
    }
  });

  it("EXECUTED: already_has_holds never produces the no-hotel sentence", () => {
    expect(draftHoldsMessage({ kind: "already_has_holds" }).text)
      .not.toBe(draftHoldsMessage({ kind: "no_hotel" }).text);
    expect(draftHoldsMessage({ kind: "already_has_holds" }).text)
      .not.toContain("does not name a hotel");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · PR #133 SURVIVES INTACT
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-C §4 — the pending/amber slice is not disturbed", () => {
  it("the pending flag is still derived from the shared predicate", () => {
    expect(UI()).toContain("const holdsDraftPending = draftedNotYetVisible(draftedHolds, holds.length);");
    expect((UI().match(/const holdsDraftPending = /g) ?? []).length).toBe(1);
  });

  it("the empty row still cannot say 'No holds yet.' over a confirmed draft", () => {
    const u = UI();
    expect(u).toContain("{holds.length === 0 && <tr><td colSpan={8} className=\"py-2 text-center text-slate-500\">{holdsDraftPending");
    expect(u).toContain("? <span role=\"status\" className=\"font-semibold text-amber-800\">{holdsDraftPendingText(draftedHolds ?? 0)}</span>");
    // DFB-DIRECT-02 — RESTATED. The plain branch is now the shared sentence rather than an
    // inline ternary; what this test protects is unchanged, that the pending branch and the
    // plain branch are the two arms of one conditional and cannot both render.
    expect(u).toContain(": holdsEmptyStateText({ holdsReadOnly, mayAddHold, canDraftFromBooking })}");
    expect(holdsEmptyStateText({ holdsReadOnly: false, mayAddHold: true, canDraftFromBooking: true }))
      .toBe("No holds yet. Draft from the booking or add one below.");
  });

  it("EXECUTED: an already_has_holds answer cannot produce the impossible state either", () => {
    // It writes nothing, so it must not set draftedHolds, so the empty row keeps its plain wording.
    const pending = draftHoldsSeededCount({ kind: "already_has_holds" });
    expect(pending).toBe(0);
    expect(`pending lit: ${pending > 0}`).toBe("pending lit: false");
  });

  it("wrap still clears the memory and still refreshes unconditionally", () => {
    const u = UI();
    expect(u).toContain("setSaving(true); setMsg(null); setMsgErr(false); setMsgWarn(false); setDraftedHolds(null);");
    expect(u).toContain("finally { startRefresh(() => { router.refresh(); }); setSaving(false); }");
  });

  it("the Draft button still steps aside while a confirmed draft is on its way", () => {
    // DFB-DIRECT-02 — RESTATED. `!holdsDraftPending` moved into canOfferDraftFromBooking, so the
    // claim is proved by calling it and the pin keeps the part only source can show: the button
    // is rendered from that one decision.
    expect(UI()).toContain("{canDraftFromBooking && <button onClick={draftHolds}");
    expect(canOfferDraftFromBooking({ bookingNamesHotel: true, mayAddHold: true, visibleHolds: 0, draftPending: true }))
      .toBe(false);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · SCOPE
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-C §5 — scope", () => {
  it("the result module is pure and fabricates no row", () => {
    const raw = RAW("lib/reservation/draftHoldsResult.ts");
    expect(raw, "no imports").not.toMatch(/^\s*import /m);
    // CODE, not raw. The module's header says "No React, no imports, no I/O" — prose describing
    // the very purity being checked, which a raw scan reads as a violation. Fourth time this trap
    // has been hit in this repository; the stripper is not optional.
    const m = code(raw);
    for (const banned of ["use server", "use client", "supabase", "react", "revalidatePath", "fetch("]) {
      expect(`${banned}: ${m.toLowerCase().includes(banned.toLowerCase())}`).toBe(`${banned}: false`);
    }
    // Non-vacuity: the stripper must not have eaten the live code along with the prose.
    expect(m).toContain("export function draftHoldsMessage(");
  });

  it("quote conversion NOW auto-seeds holds — superseded by owner decision (PFR-AH)", () => {
    // SUPERSEDED, NOT DELETED. This assertion used to read "quote conversion still does not
    // auto-seed holds", and it was correct for PFR-E1-B/C: that prompt drew an explicit scope fence
    // ("Do NOT implement automatic hold seeding during quote conversion in this PR") and the pin
    // held the fence in place. The owner reversed the decision on 2026-08-10 under the operator-
    // ergonomics principle — the quotation already names the hotels, so the system carries them
    // forward instead of asking the operator to press a button that only copies known data.
    //
    // What still needs guarding is the part that was never in question: conversion must reuse the
    // ONE seeder, not grow a second copy of the stay-date and release-date rules.
    const q = code(RAW("app/quote/actions.ts"));
    expect(`quote seeds holds: ${q.includes("createDefaultHolds")}`).toBe("quote seeds holds: true");
    expect(q, "…by calling the shared seeder, never by re-implementing it")
      .toContain('import { createDefaultHolds } from "../reservations/holdActions";');
    expect(q, "no second copy of the stay-date derivation").not.toContain("seedStayDates");
    expect(q, "no second copy of the release-date anchor").not.toContain("resolveCreateReleaseDate");
    expect(q, "and conversion never writes a hold row itself").not.toContain('from("reservation_hold")');
  });

  it("the cost-line drafter beside it got its OWN ticket, and it was honoured", () => {
    // SUPERSEDED BY PFR-E1-D. This assertion used to read "…is untouched — it keeps its plain
    // count", and it was right to: widening it inside E1-C would have been scope creep dressed up
    // as consistency, so E1-C registered it as its own ticket instead. That ticket is PFR-E1-D and
    // it has now shipped, so the pin is inverted rather than deleted — what still needs guarding is
    // that the sibling was fixed by the same pattern and did not drift into a private one.
    // PFR-AC2 RESTATED — the drafter gained a SCOPE parameter (conversion drafts hotel lines only)
    // and its idempotency guard became a category-aware TOP-UP so the manual button can still add
    // what conversion did not. The claim this pin exists for is untouched: the sibling was fixed by
    // the same discriminated-result pattern and has not drifted into a private one.
    const c = code(RAW("app/reservations/costActions.ts"));
    expect(c).toContain('export async function createDefaultCostLines(reservationId: string, scope: DraftCostScope = "all"): Promise<DraftCostLinesResult> {');
    expect(c, "no bare count survives the widening").not.toContain("if ((count ?? 0) > 0) return 0;");
    expect(c, "the answer is still the shared discriminated one").toContain('return { kind: "already_has_cost_lines" };');
  });

  it("no migration, and no other hold action changed its contract", () => {
    const a = A();
    for (const fn of ["addHold", "updateHold", "releaseHold", "cancelHold", "deleteHold"]) {
      expect(a, `${fn} still returns a hold outcome`)
        .toMatch(new RegExp(`export async function ${fn}\\([^)]*\\): Promise<HoldWriteOutcome>`));
    }
    expect(a, "the seeder is still the one that never recomputes")
      .not.toMatch(/return \{ kind: "seeded"[\s\S]{0,200}recomputeOptionRelease/);
  });

  it("nothing invisible was smuggled into the new module", () => {
    const offenders = [...RAW("lib/reservation/draftHoldsResult.ts")].filter((ch) =>
      /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
    expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(",")).toBe("");
  });
});
