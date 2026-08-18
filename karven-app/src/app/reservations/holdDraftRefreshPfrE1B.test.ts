/**
 * PFR-E1-B — `Drafted N hold line(s)…` and `No holds yet.` must never be on screen together.
 *
 * WHAT THIS SLICE IS, STATED HONESTLY. It is not a refresh fix, because there was no missing
 * refresh to fix: `draftHolds` runs through `wrap`, whose `finally` calls `router.refresh()` inside
 * a transition on every path; the table is a pure function of `props.holds`; the route is
 * `force-dynamic`; `createDefaultHolds` calls `revalidatePath` twice. The discriminator run showed
 * a traveler add updating the same page live, so it is not a page-wide outage either. The runtime
 * cause could not be settled from source, and guessing one would have been worse than saying so.
 * What IS fixed with certainty is the false statement: the empty state no longer asserts emptiness
 * over a draft it has been told succeeded, and the draft button no longer offers a second press
 * that would answer "the booking does not name a hotel yet" about a booking that just named two.
 *
 * Source-pin style: this screen is a "use client" component the node-env vitest setup cannot
 * import. Behavioural claims are EXECUTED against a model of the empty-state cell, and the two pins
 * in §1 bind that model to the real JSX so it cannot drift into paraphrase.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { draftedNotYetVisible, holdsDraftPendingText } from "../../lib/reservation/holdsDraftPending";
import { draftHoldsSeededText, DRAFT_HOLDS_NO_HOTEL } from "../../lib/reservation/draftHoldsResult";
// DFB-DIRECT-02 — the empty-state sentence and the button's gate are now one pure decision each,
// so this file executes the real ones instead of restating them.
import { canOfferDraftFromBooking, holdsEmptyStateText } from "../../lib/reservation/holdsDraftOffer";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, ...p.split("/")), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")
    && !l.trim().startsWith("/*") && !l.trim().startsWith("{/*")).join("\n");
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");

/** The empty-state cell, modelled. `null` means the row is not rendered at all.
 *
 *  DFB-DIRECT-02 — the plain branch is no longer TRANSCRIBED here. It calls the real
 *  `holdsEmptyStateText`, the same function the screen calls, so this model can no longer
 *  paraphrase a sentence the screen has stopped saying. `namesHotel` defaults to true because
 *  that is the case every test written before DFB-DIRECT-02 was describing: a quote-based
 *  booking whose snapshot names hotels. The direct/no-stays case belongs to that slice and is
 *  exercised in draftFromBookingDirectHideDfbDirect02.test.ts. */
const emptyCell = (o: { holds: number; drafted: number | null; readOnly?: boolean; mayAdd?: boolean; namesHotel?: boolean }) => {
  if (o.holds > 0) return null;
  if (draftedNotYetVisible(o.drafted, o.holds)) return holdsDraftPendingText(o.drafted ?? 0);
  return holdsEmptyStateText({
    holdsReadOnly: Boolean(o.readOnly),
    mayAddHold: Boolean(o.mayAdd),
    canDraftFromBooking: canOfferDraftFromBooking({
      bookingNamesHotel: o.namesHotel ?? true,
      mayAddHold: Boolean(o.mayAdd),
      visibleHolds: o.holds,
      draftPending: draftedNotYetVisible(o.drafted, o.holds),
    }),
  });
};

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE IMPOSSIBLE STATE IS IMPOSSIBLE
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-B §1 — success and 'No holds yet.' cannot coexist", () => {
  it("the empty row branches on the pending flag, and the model matches that JSX", () => {
    const u = code(UI());
    expect(u).toContain("{holds.length === 0 && <tr><td colSpan={8} className=\"py-2 text-center text-slate-500\">{holdsDraftPending");
    expect(u).toContain("? <span role=\"status\" className=\"font-semibold text-amber-800\">{holdsDraftPendingText(draftedHolds ?? 0)}</span>");
    // DFB-DIRECT-02 — RESTATED, not dropped. The plain branch used to be a literal ternary and is
    // now a call to the shared sentence, so the pin binds the model to the JSX the same way: the
    // screen must render the very function this file executes above, with all three of its inputs.
    expect(u).toContain(": holdsEmptyStateText({ holdsReadOnly, mayAddHold, canDraftFromBooking })}");
    expect(u, "the sentence is not re-typed beside the call")
      .not.toContain('{mayAddHold ? " Draft from the booking or add one below." : ""}');
  });

  it("the flag is derived from the shared predicate, never stored", () => {
    const u = code(UI());
    expect(u).toContain("const holdsDraftPending = draftedNotYetVisible(draftedHolds, holds.length);");
    // Declared exactly once, and never assigned. The first version of this guard was
    // /holdsDraftPending\s*=\s*[^d]/ — which matched its OWN correct declaration, because `\s*`
    // backtracks to zero width and `[^d]` then happily consumes the space after the `=`. The same
    // trap as the PCL-02 negative lookahead. Counted literals instead of a clever pattern.
    expect((u.match(/const holdsDraftPending = /g) ?? []).length, "one declaration").toBe(1);
    expect(u, "no setter — it is derived, not state").not.toContain("setHoldsDraftPending");
    expect(u, "and no second reading of the rule").not.toContain("draftedHolds !== null &&");
  });

  it("EXECUTED: after a successful draft the cell never says 'No holds yet.'", () => {
    for (const n of [1, 2, 7]) {
      const cell = emptyCell({ holds: 0, drafted: n, mayAdd: true });
      expect(`${n}: ${String(cell).includes("No holds yet.")}`).toBe(`${n}: false`);
      expect(cell).toBe(holdsDraftPendingText(n));
    }
  });

  it("EXECUTED: the exhaustive state table has no cell that both reports a draft and denies it", () => {
    // PFR-E1-C: the sentence now comes from the shared module, so the model reads it from there
    // instead of re-typing it. Same words; one owner.
    const banner = (n: number | null) => (n !== null && n > 0 ? draftHoldsSeededText(n) : null);
    for (const drafted of [null, 0, 1, 2] as const) {
      for (const holds of [0, 1, 2]) {
        for (const readOnly of [false, true]) {
          for (const mayAdd of [false, true]) {
            const cell = emptyCell({ holds, drafted, readOnly, mayAdd });
            const lies = banner(drafted) !== null && typeof cell === "string" && cell.includes("No holds yet.");
            expect(`d=${drafted} h=${holds} ro=${readOnly} add=${mayAdd} lies=${lies}`)
              .toBe(`d=${drafted} h=${holds} ro=${readOnly} add=${mayAdd} lies=false`);
          }
        }
      }
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE HONEST PENDING STATE
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-B §2 — what the operator sees instead", () => {
  it("the count is remembered only on a positive, confirmed draft", () => {
    const u = code(UI());
    expect(u).toContain("if (n > 0) setDraftedHolds(n);");
    const body = u.slice(u.indexOf("const draftHolds = () => wrap(async () => {"), u.indexOf("const holdsDraftPending ="));
    expect(body.indexOf("await createDefaultHolds(r.id)"), "after the write, never before")
      .toBeLessThan(body.indexOf("setDraftedHolds(n)"));
  });

  it("the sentence is announced and amber — landed-but-unshown, not a refusal", () => {
    const u = UI();
    const at = u.indexOf("{holdsDraftPendingText(draftedHolds ?? 0)}");
    expect(at).toBeGreaterThan(-1);
    const span = u.slice(u.lastIndexOf("<span", at), at);
    expect(span).toContain('role="status"');
    expect(span, "amber, never the red of a refusal").toContain("text-amber-800");
    expect(span).not.toMatch(/text-red-\d00/);
  });

  it("the draft button steps aside while the draft is on its way", () => {
    // DFB-DIRECT-02 — RESTATED. The three conjuncts moved off the JSX line and into
    // canOfferDraftFromBooking, which this file executes; the CLAIM is unchanged and is now
    // proved rather than read. The pin keeps the half only source can answer: the button is
    // rendered from that decision and from nothing else.
    expect(code(UI())).toContain("{canDraftFromBooking && <button onClick={draftHolds}");
    expect(canOfferDraftFromBooking({ bookingNamesHotel: true, mayAddHold: true, visibleHolds: 0, draftPending: true }))
      .toBe(false);
    expect(canOfferDraftFromBooking({ bookingNamesHotel: true, mayAddHold: true, visibleHolds: 0, draftPending: false }))
      .toBe(true);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · EVERY OTHER STATE IS EXACTLY WHAT IT WAS
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-B §3 — the empty state is not suppressed generally", () => {
  it("EXECUTED: before any draft, the plain empty state is unchanged", () => {
    expect(emptyCell({ holds: 0, drafted: null, mayAdd: true }))
      .toBe("No holds yet. Draft from the booking or add one below.");
    expect(emptyCell({ holds: 0, drafted: null, mayAdd: false })).toBe("No holds yet.");
    expect(emptyCell({ holds: 0, drafted: null, readOnly: true, mayAdd: false }))
      .toBe("No hotel holds were recorded.");
  });

  it("EXECUTED: a draft that wrote nothing leaves the empty state alone", () => {
    // n === 0 covers "the booking names no hotel" — the banner says so, and the table agrees.
    expect(emptyCell({ holds: 0, drafted: 0, mayAdd: true }))
      .toBe("No holds yet. Draft from the booking or add one below.");
  });

  it("EXECUTED: once props carry holds there is no empty row at all", () => {
    expect(emptyCell({ holds: 2, drafted: 2, mayAdd: true })).toBeNull();
    expect(emptyCell({ holds: 2, drafted: null, mayAdd: true })).toBeNull();
  });

  it("a refusal, an error or a lost answer never reaches the memory", () => {
    // setDraftedHolds sits INSIDE the wrapped callback, after the await: a throw skips it entirely.
    const u = code(UI());
    const cb = u.slice(u.indexOf("const draftHolds = () => wrap(async () => {"), u.indexOf("const holdsDraftPending ="));
    // PFR-E1-C: the awaited value is the discriminated result, and the count is derived from it.
    // The claim — the memory is written only AFTER the write, inside the callback — is unchanged.
    expect(cb).toContain("const res = await createDefaultHolds(r.id);");
    expect(cb).toContain("const n = draftHoldsSeededCount(res);");
    expect(cb, "no catch swallows the throw into a success").not.toContain("catch");
    // …and `wrap` clears the memory at the start of every action, so nothing survives into the next.
    expect(u).toContain("setSaving(true); setMsg(null); setMsgErr(false); setMsgWarn(false); setDraftedHolds(null);");
  });

  it("EXECUTED: a later delete-all shows 'No holds yet.' again, not a stale pending sentence", () => {
    // wrap() clears the count first, so the delete path re-enters the plain branch.
    const afterWrapCleared: number | null = null;
    expect(emptyCell({ holds: 0, drafted: afterWrapCleared, mayAdd: true }))
      .toBe("No holds yet. Draft from the booking or add one below.");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · NO FABRICATED ROWS, NO DUPLICATES
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-B §4 — the rows that appear are the real ones", () => {
  it("the screen builds no optimistic hold row anywhere", () => {
    const u = code(UI());
    // The pending state is a SENTENCE. If it ever became a fabricated row it would carry seeded
    // fields, and those are decided server-side — a client copy is a second implementation that
    // can disagree with the database about dates and defaults.
    const pending = u.slice(u.indexOf("{holds.length === 0 && <tr>"), u.indexOf("</tr>}", u.indexOf("{holds.length === 0 && <tr>")));
    for (const field of ["check_in", "check_out", "release_date", "rooms:", "hotel_name", "status:"]) {
      expect(`${field}: ${pending.includes(field)}`).toBe(`${field}: false`);
    }
    expect(u, "the table still maps the server's holds and nothing else").toContain("const holds = sortHoldsByStay(props.holds ?? []);");
    expect(u, "no local hold array shadows them").not.toMatch(/useState<[^>]*Hold\b/);
  });

  it("EXECUTED: when the refresh lands, the count is ignored — rows come from props", () => {
    // The pending flag cannot add to, or subtract from, what the server returned.
    for (const [holds, drafted] of [[2, 2], [2, 5], [3, 1]] as const) {
      expect(`h=${holds} d=${drafted}: ${emptyCell({ holds, drafted })}`).toBe(`h=${holds} d=${drafted}: null`);
      expect(draftedNotYetVisible(drafted, holds)).toBe(false);
    }
  });

  it("a second press cannot duplicate: the seeder is still idempotent and still fails closed", () => {
    const h = code(RAW("app/reservations/holdActions.ts"));
    const seed = h.slice(h.indexOf("export async function createDefaultHolds"), h.indexOf("export interface HoldInput"));
    // PFR-E1-C: the guard returns `{ kind: "already_has_holds" }`. Same guard, same short-circuit.
    expect(seed).toContain("if ((count ?? 0) > 0) return");
    expect(seed).toContain("if (ec) throw new Error(HOLD_READ_FAILED);");
    expect((seed.match(/\.insert\(/g) ?? []).length, "one write").toBe(1);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · NOTHING THAT WAS DELIBERATE WAS TOUCHED
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-B §5 — the pinned mechanisms are all still in place", () => {
  it("wrap still refreshes unconditionally, inside the transition", () => {
    expect(code(UI())).toContain("finally { startRefresh(() => { router.refresh(); }); setSaving(false); }");
    expect(code(UI())).toContain("const [refreshing, startRefresh] = useTransition();");
    expect(code(UI()), "PR #125 — busy is still both halves").toContain("const busy = saving || refreshing;");
  });

  it("createDefaultHolds keeps its two revalidatePath calls", () => {
    const h = code(RAW("app/reservations/holdActions.ts"));
    expect((h.match(/revalidatePath\(/g) ?? []).length, "two, both in the seeder").toBe(2);
    const seed = h.slice(h.indexOf("export async function createDefaultHolds"), h.indexOf("export interface HoldInput"));
    expect(seed).toContain("revalidatePath(`/reservations/${reservationId}`);");
    expect(seed).toContain('revalidatePath("/reservations");');
  });

  it("the seeded row shape — dates, defaults, deadline anchor — is byte-for-byte unchanged", () => {
    const h = code(RAW("app/reservations/holdActions.ts"));
    const seed = h.slice(h.indexOf("export async function createDefaultHolds"), h.indexOf("export interface HoldInput"));
    expect(seed).toContain("rooms: 0, rooms_released: 0, release_date: suggested,");
    expect(seed).toContain("...seedStayDates(snap.checkIns, index, st.nights),");
    expect(seed).toContain("status: HOLD_DEFAULT_STATUS, confirmed: false, created_by: userId,");
    expect(seed, "the deadline is still anchored on the reservation, never on a seeded check-in")
      .toContain("const suggested = resolveCreateReleaseDate(null, null, r.start_date as string | null, todayIso());");
    expect(seed, "the index is still captured before the hotel-name filter")
      .toContain(".map((st, index) => ({ st, index }))");
  });

  it("the success and the nothing-to-draft sentences are unchanged", () => {
    // PFR-E1-C moved both into lib/reservation/draftHoldsResult.ts and added a third for the
    // already-has-holds case. The WORDS are what this test protects, so it reads them from their
    // new owner and additionally pins that the screen renders rather than re-types them.
    expect(draftHoldsSeededText(2)).toBe(
      "Drafted 2 hold line(s) from the booking — each one still shows 0 rooms and is Waiting. "
      + "Enter the rooms, then confirm with the hotel.");
    expect(DRAFT_HOLDS_NO_HOTEL)
      .toBe("Nothing to draft — the booking does not name a hotel yet. Add a hold by hand below.");
    const u = code(UI());
    expect(u).toContain("const said = draftHoldsMessage(res);");
    expect(u).toContain("setMsg(said.text);");
  });

  it("quote conversion NOW auto-seeds holds — superseded by owner decision (PFR-AH)", () => {
    // SUPERSEDED, NOT DELETED — the second of the two copies of this fence (the other lives in
    // draftHoldsDiscriminationPfrE1C.test.ts). It read "still does NOT auto-seed holds — this slice
    // did not slip that in", and for PFR-E1-B that was exactly right: the prompt forbade seeding on
    // conversion, and this pin proved the slice had not quietly done it anyway. The owner reversed
    // that decision on 2026-08-10 under the operator-ergonomics principle.
    //
    // The half of this pin that still matters is UNCHANGED and is the reason it is restated rather
    // than removed: quote/actions.ts must reach holds only through the shared seeder. It must never
    // touch the reservation_hold TABLE itself, because a second writer is how the two paths would
    // start disagreeing about a hotel's dates.
    const q = code(RAW("app/quote/actions.ts"));
    expect(`quote actions seed holds: ${q.includes("createDefaultHolds")}`).toBe("quote actions seed holds: true");
    expect(`quote actions touch reservation_hold: ${q.includes('from("reservation_hold")')}`)
      .toBe("quote actions touch reservation_hold: false");
  });

  it("no server file learned about this client state, and no migration appeared", () => {
    for (const f of ["app/reservations/holdActions.ts", "lib/reservation/holds.ts", "lib/reservation/holdGuards.ts"]) {
      expect(`${f}: ${RAW(f).includes("draftedHolds") || RAW(f).includes("holdsDraftPending")}`)
        .toBe(`${f}: false`);
    }
    expect(RAW("lib/reservation/holdsDraftPending.ts"), "the decision module stays pure")
      .not.toMatch(/^\s*import /m);
  });

  it("PR #126 in-place row feedback and the stay-date guards are untouched", () => {
    const u = code(UI());
    expect(u, "DR-C cell marks").toContain("cellSettle(");
    expect(u, "PR #123 add-path refusal").toContain("if (stayDatesInverted(hd.checkIn, hd.checkOut)) return refuse(STAY_DATES_INVERTED);");
    expect(u, "PFR-F2 inline message").toContain("{STAY_DATES_INVERTED_HINT}");
  });

  it("nothing invisible was smuggled into the new module", () => {
    const offenders = [...RAW("lib/reservation/holdsDraftPending.ts")].filter((ch) =>
      /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
    expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(",")).toBe("");
  });
});
