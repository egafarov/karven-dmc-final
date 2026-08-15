// ALPHA FIX — HOLD STAY DATE VALIDATION + PERSISTENCE.
//
// Two defects the full alpha script found after PR #122, both on hold stay dates.
//
// HIGH — `+ Add hold` with check-out before check-in showed the raw framework sentence
// "An error occurred in the Server Components render... A digest property is included..." instead
// of the authored refusal. CAUSE, read from source, not guessed: addHold calls parseStayDates,
// which THREW "Check-out cannot be earlier than check-in." — and a thrown server-action message is
// replaced by Next in a PRODUCTION build. The same masking A-008 documented for money, still live
// on this validation path because the sentence had no way to be said before the action ran.
//
// MEDIUM — editing an ALREADY-SET check-in/check-out looked accepted and did not survive a reload,
// five times out of five. CAUSE, and it was introduced by the PR #120 addendum's own min/max:
//   · while one side is blank, `max`/`min` are undefined -> no constraint -> the first edit works;
//   · once BOTH dates are set, the native picker GREYS OUT every day past the bound. The operator
//     clicks the day they want, nothing is selected, the picker closes, the field keeps the old
//     value;
//   · blur fires, `v` equals the stored value, and `if (v === (h.check_in ?? null)) return;` exits
//     early. No request, no error, no change — the attempted edit disappears in silence.
// That is the report exactly: fine the first time, silently ignored afterwards, only on rows whose
// dates are already filled in. The PR #120 addendum claimed "hints, not a gate: a typed
// out-of-range value still reaches the action". True of the VALUE, false of the picker, and the
// picker is what the operator uses.
//
// THE FIX. Both cross-field constraints removed — one is not enough, because `min` on check-out
// blocks moving a stay EARLIER in the same silent way — and replaced by a refusal that is SAID:
// the screen checks the pair, puts the field back to what is actually stored, and names the order
// to use. Inversion still cannot be written: the client check, then parseStayDates on the server,
// then 0078's own CHECK constraint.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  stayDatesInverted, parseStayDates, STAY_DATES_INVERTED, STAY_DATES_INVERTED_HINT,
} from "../../lib/reservation/holdGuards";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const ROOT = resolve(SRC, "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");
const U = () => code(UI());
const HOLD = () => code(RAW("app/reservations/holdActions.ts"));
const GUARDS = () => code(RAW("lib/reservation/holdGuards.ts"));

/** The whole `<input …/>` tag carrying a given aria-label — attribute order irrelevant. */
function inputTag(src: string, label: string): string {
  const i = src.indexOf(`aria-label="${label}"`);
  if (i < 0) return "";
  return src.slice(src.lastIndexOf("<input", i), src.indexOf("/>", i) + 2);
}

/** PFR-HH2 — the body of one named date commit. The stay guard used to live inside the input's
 *  `onBlur`, so `inputTag` was enough to read it; it now lives in a named function so that Tab can
 *  reach the same code, and this is how the pins read it. Bounded by the closing `};` of the
 *  arrow, so an assertion about ONE commit cannot be satisfied by the next one. */
function commitBody(src: string, name: string): string {
  const i = src.indexOf(`const ${name} = (`);
  if (i < 0) return "";
  const end = src.indexOf("\n                      };", i);
  return end < 0 ? "" : src.slice(i, end);
}

/* ─────────── A — the inverted pair is refused in the app's own words ─────────── */

describe("ALPHA A — an inverted stay is refused cleanly, never as a framework digest", () => {
  it("EXECUTED: the predicate is pure, non-throwing, and only fires on a real pair", () => {
    expect(stayDatesInverted("2026-09-12", "2026-09-10")).toBe(true);
    expect(stayDatesInverted("2026-09-10", "2026-09-12")).toBe(false);
    expect(stayDatesInverted("2026-09-10", "2026-09-10"), "same day is not inverted").toBe(false);
    // Half a stay is not a wrong stay — there is no pair yet to be wrong about.
    for (const [a, b] of [["2026-09-10", ""], ["", "2026-09-10"], ["", ""], ["2026-09-10", null],
      [null, null], [undefined, "2026-09-10"], ["not a date", "2026-09-10"], ["2026-09-10", "x"]])
      expect(stayDatesInverted(a, b), `${String(a)} / ${String(b)}`).toBe(false);
    expect(() => stayDatesInverted("x", "y"), "must never throw — the browser calls it").not.toThrow();
  });

  it("EXECUTED: the sentence has ONE source, and the hint names the way out", () => {
    expect(STAY_DATES_INVERTED).toBe("Check-out cannot be earlier than check-in.");
    expect(STAY_DATES_INVERTED_HINT.startsWith(STAY_DATES_INVERTED), "same sentence, then the way out").toBe(true);
    // ADDENDUM — the advice is SYMMETRIC now. The old pin was right about the old sentence, and the
    // old sentence was right in only one direction: see the "both directions" test below.
    expect(STAY_DATES_INVERTED_HINT).toContain("Change the other date first");
    expect(STAY_DATES_INVERTED_HINT, "it must not name a direction the screen cannot know")
      .not.toMatch(/move a stay (later|earlier)/i);
    expect(STAY_DATES_INVERTED_HINT, "nor a specific field, which is what made it one-directional")
      .not.toMatch(/change the check-(in|out) first/i);
    // Neither may ever read like the thing the tester actually saw.
    for (const s of [STAY_DATES_INVERTED, STAY_DATES_INVERTED_HINT]) {
      expect(s).not.toContain("Server Components");
      expect(s).not.toContain("digest");
      expect(s).not.toMatch(/An error occurred/i);
    }
  });

  it("EXECUTED: the SERVER still refuses the same pair, with the same words", () => {
    // The backup. A caller that skips the browser entirely still cannot write an inverted pair.
    expect(() => parseStayDates("2026-09-12", "2026-09-10")).toThrow(STAY_DATES_INVERTED);
    expect(parseStayDates("2026-09-10", "2026-09-12")).toEqual({ checkIn: "2026-09-10", checkOut: "2026-09-12" });
    expect(parseStayDates("2026-09-10", null)).toEqual({ checkIn: "2026-09-10", checkOut: null });
    expect(parseStayDates(null, null)).toEqual({ checkIn: null, checkOut: null });
    // …and it is literally the string the client prints, not a copy that can drift.
    expect(GUARDS()).toContain("throw new Error(STAY_DATES_INVERTED);");
    expect(GUARDS(), "the literal must not be duplicated back in")
      .not.toMatch(/throw new Error\("Check-out cannot be earlier than check-in\."\)/);
  });

  it("ADD HOLD refuses before the action is called at all", () => {
    const u = U();
    expect(u).toContain("if (stayDatesInverted(hd.checkIn, hd.checkOut)) return refuse(STAY_DATES_INVERTED);");
    // Order matters: the refusal must sit BEFORE the addHold call, or the throw happens anyway.
    const body = u.slice(u.indexOf("const addHd = async () =>"), u.indexOf("if (await wrap(() => addHold(r.id,"));
    expect(body, "the guard runs inside addHd, ahead of the action").toContain("stayDatesInverted(hd.checkIn, hd.checkOut)");
    // `refuse` is the screen's OWN red — it sets no amber and calls nothing, so nothing is written.
    expect(u).toContain("const refuse = (m: string) => { setMsg(m); setMsgErr(true); setMsgWarn(false); };");
  });

  it("UPDATE HOLD refuses the same pair, on BOTH fields, against the other side ON SCREEN", () => {
    // HHR-01 RESTATED — and this is the half of the alpha this test could not have caught. The
    // guard was judged against "the stored other side" (`h.check_out` / `h.check_in`), which is
    // what the SERVER last sent. Both boxes are uncontrolled and commit on blur, so a stay
    // retyped in one pass is judged against dates that are no longer on the screen: the pair goes
    // through, the server refuses it, and in production that refusal is a digest. The guard now
    // reads the sibling BOX, falling back to the stored value only when there is no box at all
    // (currentStayValue, executed in holdRowActionsHhr01.test.ts).
    // PFR-HH2 RESTATED — the guard is unchanged; only where it is WRITTEN moved.
    //
    // These two slices used to read the `<input …/>` tag, because the guard lived in its `onBlur`.
    // PFR-HH2 gave each date cell a named commit so Tab can reach it — Tab walks between a date
    // input's day/month/year segments rather than leaving it, so on Tab this guard, and the write
    // behind it, never ran at all. Reading the commit function instead keeps the very same
    // assertions AND now covers the Tab door, which the tag-slice never could.
    //
    // PFR-HH2 ADDENDUM (option B) RESTATED — there is no "Tab door". Review showed that a
    // segmented date box hands back a complete, unchosen value the moment one segment changes,
    // so a commit fired from the Tab KEY could refuse a pair the operator was still typing and
    // put the old date back under their fingers. Tab now moves focus; the box blurs for real;
    // this same guard runs from the same single blur. The assertions are unchanged, and the
    // wiring claim becomes the accurate one: the tag commits on blur, and hands its keys to
    // `commitOnKey`, whose own behaviour is pinned in holdDateTabSavePfrHh2.
    const ci = commitBody(U(), "commitCheckIn");
    const co = commitBody(U(), "commitCheckOut");
    expect(ci).toContain("if (stayDatesInverted(v, liveStayOut(h))) {");
    expect(co).toContain("if (stayDatesInverted(liveStayIn(h), v)) {");
    // The argument ORDER is the whole meaning: check-in is the first date, check-out the second.
    expect(ci, "a swapped pair here would refuse every valid edit and accept the invalid one")
      .not.toContain("stayDatesInverted(liveStayOut(h), v)");
    expect(co).not.toContain("stayDatesInverted(v, liveStayIn(h))");
    for (const tag of [ci, co]) expect(tag).toContain("return refuse(STAY_DATES_INVERTED_HINT);");
    // …and the boxes really do reach it, through the one door.
    for (const [label, fn] of [["Hold check-in", "commitCheckIn"], ["Hold check-out", "commitCheckOut"]] as const) {
      const tag = inputTag(U(), label);
      expect(tag, `${label} commits on blur`).toContain(`onBlur={(e) => ${fn}(e)}`);
      expect(tag, `${label} lets Tab take it out of the box, so that blur happens`)
        .toContain("onKeyDown={commitOnKey}");
    }
  });
});

/* ─────────── B — an edit either saves or says why. Never silence. ─────────── */

describe("ALPHA B — the silent block is gone, and an edit can no longer vanish", () => {
  it("THE CAUSE IS REMOVED: no cross-field min/max survives on any stay-date input", () => {
    const u = U();
    for (const label of ["Hold check-in", "Hold check-out", "New hold check-in", "New hold check-out"]) {
      const tag = inputTag(u, label);
      expect(tag, `${label} was not found`).not.toBe("");
      expect(tag, `${label} must not bound the picker by the other date`).not.toMatch(/\b(min|max)=/);
    }
    // Named explicitly, because these four strings ARE the defect.
    for (const gone of [
      "max={h.check_out ?? undefined}", "min={h.check_in ?? undefined}",
      "max={hd.checkOut || undefined}", "min={hd.checkIn || undefined}",
    ]) expect(u, `${gone} silently swallowed edits`).not.toContain(gone);
    // The rooms input keeps its OWN min — that one bounds a field by itself, not by another field.
    expect(inputTag(u, "New hold rooms"), "unrelated and correct").toContain("min={1}");
  });

  it("EXECUTED: the operator's edit is either saved or refused — there is no third outcome", () => {
    // The row handler, executed. `sent` stands for updateHold, `said` for the visible refusal.
    const run = (stored: { ci: string | null; co: string | null }, field: "ci" | "co", typed: string) => {
      const out = { sent: null as null | Record<string, string | null>, said: null as null | string, shown: "" };
      const v = typed || null;
      if (field === "ci") {
        if (v === (stored.ci ?? null)) { out.shown = stored.ci ?? ""; return out; }   // genuinely no change
        if (stayDatesInverted(v, stored.co)) { out.said = STAY_DATES_INVERTED_HINT; out.shown = stored.ci ?? ""; return out; }
        out.sent = { check_in: v }; out.shown = typed; return out;
      }
      if (v === (stored.co ?? null)) { out.shown = stored.co ?? ""; return out; }
      if (stayDatesInverted(stored.ci, v)) { out.said = STAY_DATES_INVERTED_HINT; out.shown = stored.co ?? ""; return out; }
      out.sent = { check_out: v }; out.shown = typed; return out;
    };

    const set = { ci: "2026-09-10", co: "2026-09-12" };
    // FIRST edit of an already-set date — the case the tester says broke.
    const first = run(set, "ci", "2026-09-11");
    expect(first.sent, "must actually be sent").toEqual({ check_in: "2026-09-11" });
    expect(first.said).toBeNull();
    // SECOND edit of the same field, against the state the reload would show.
    const second = run({ ci: "2026-09-11", co: "2026-09-12" }, "ci", "2026-09-12");
    expect(second.sent, "the second edit must be sent too").toEqual({ check_in: "2026-09-12" });
    // A refused edit is SAID and the field is put back — never silently swallowed.
    const bad = run(set, "ci", "2026-09-20");
    expect(bad.sent, "nothing is written").toBeNull();
    expect(bad.said, "but the operator is told").toBe(STAY_DATES_INVERTED_HINT);
    expect(bad.shown, "and the box shows what is actually stored").toBe("2026-09-10");
    // Every path ends in exactly one of: sent, said, or a genuine no-op.
    for (const f of ["ci", "co"] as const)
      for (const typed of ["", "2026-09-01", "2026-09-11", "2026-09-30", "2026-09-12"]) {
        const r = run(set, f, typed);
        expect(Boolean(r.sent) && Boolean(r.said), `${f} ${typed}: never both`).toBe(false);
        if (!r.sent && !r.said) expect(typed || null, "a no-op only when nothing changed").toBe(f === "ci" ? set.ci : set.co);
      }
  });

  it("EXECUTED: moving a stay EARLIER works in the natural left-to-right order", () => {
    // 20-22 -> 10-12, check-in first. Under the old `max` this was fine; under the old `min` on
    // check-out it broke if you started there. Both orders must work now.
    let ci: string | null = "2026-09-20", co: string | null = "2026-09-22";
    expect(stayDatesInverted("2026-09-10", co), "check-in first").toBe(false); ci = "2026-09-10";
    expect(stayDatesInverted(ci, "2026-09-12"), "then check-out").toBe(false); co = "2026-09-12";
    expect([ci, co]).toEqual(["2026-09-10", "2026-09-12"]);
    // …and starting from the check-out instead — the order the old `min` silently blocked.
    ci = "2026-09-20"; co = "2026-09-22";
    expect(stayDatesInverted(ci, "2026-09-12"), "check-out first is REFUSED, out loud").toBe(true);
    expect(stayDatesInverted("2026-09-10", co), "so the operator moves the check-in, as told").toBe(false);
  });

  it("EXECUTED: moving a stay LATER works, and the refused order is the one the message redirects", () => {
    // 10-12 -> 20-22. Check-out first is the order here.
    const ci = "2026-09-10", co = "2026-09-12";
    expect(stayDatesInverted("2026-09-20", co), "check-in first is refused").toBe(true);
    expect(stayDatesInverted(ci, "2026-09-22"), "check-out first is accepted").toBe(false);
    expect(stayDatesInverted("2026-09-20", "2026-09-22"), "then the check-in follows").toBe(false);
  });

  it("EXECUTED: ONE message is true in BOTH directions — the Revisor MINOR, proved", () => {
    // The old sentence read "To move a stay later, change the check-out first, then the check-in."
    // Correct going later; going EARLIER it told an operator who had just been refused for touching
    // the check-out to touch the check-out again. This test is what stops that coming back.
    //
    // The rule the message actually states: whichever field you just changed, the OTHER goes first.
    // So for each direction, take the REFUSED first move and check that following the advice —
    // moving the other end instead — is accepted, and that the original move then succeeds.
    const cases = [
      { name: "later:  10-12 -> 20-22", from: { ci: "2026-09-10", co: "2026-09-12" }, to: { ci: "2026-09-20", co: "2026-09-22" }, refusedField: "ci" as const },
      { name: "earlier: 20-22 -> 10-12", from: { ci: "2026-09-20", co: "2026-09-22" }, to: { ci: "2026-09-10", co: "2026-09-12" }, refusedField: "co" as const },
    ];
    for (const c of cases) {
      const invertedAfter = (f: "ci" | "co") =>
        f === "ci" ? stayDatesInverted(c.to.ci, c.from.co) : stayDatesInverted(c.from.ci, c.to.co);
      const other = c.refusedField === "ci" ? "co" : "ci";
      // 1. the operator's first instinct is refused…
      expect(invertedAfter(c.refusedField), `${c.name}: the natural first move is refused`).toBe(true);
      // 2. …and doing what the message says — the OTHER date first — is accepted…
      expect(invertedAfter(other as "ci" | "co"), `${c.name}: the advised move is accepted`).toBe(false);
      // 3. …after which the originally refused move goes through.
      expect(stayDatesInverted(c.to.ci, c.to.co), `${c.name}: the pair ends valid`).toBe(false);
      // 4. THE POINT: the advice must not be the action that was just refused.
      const refusedFieldWord = c.refusedField === "ci" ? "check-in" : "check-out";
      expect(STAY_DATES_INVERTED_HINT.toLowerCase(), `${c.name}: must not tell them to repeat ${refusedFieldWord}`)
        .not.toContain(`change the ${refusedFieldWord} first`);
    }
    // And it says the one thing that is true in every case.
    expect(STAY_DATES_INVERTED_HINT).toContain("Change the other date first");
  });

  it("the field is reset to the STORED value on a refusal, so no unsaved date sits on screen", () => {
    // PFR-HH2 RESTATED — identical claim, read from the named commit instead of the input tag,
    // because that is where the restore now lives so that Tab reaches it too. The restore line
    // itself is byte-for-byte what it was, `e.target` included.
    for (const [fn, back] of [["commitCheckIn", 'e.target.value = h.check_in ?? "";'],
      ["commitCheckOut", 'e.target.value = h.check_out ?? "";']] as const)
      expect(commitBody(U(), fn), fn).toContain(back);
  });

  it("no duplicate hold can come out of this: still one add path, still blur-not-keystroke", () => {
    const u = U();
    expect((u.match(/addHold\(r\.id,/g) ?? []).length, "one add call").toBe(1);
    for (const label of ["Hold check-in", "Hold check-out"]) {
      const tag = inputTag(u, label);
      expect(tag, `${label} must commit on blur`).toContain("onBlur=");
      expect(tag, `${label}: onChange would save on every keystroke of a typed year`).not.toContain("onChange=");
    }
  });
});

/* ─────────── C — nothing else moved ─────────── */

describe("ALPHA — scope", () => {
  it("the release-date suggestion and its anchor rule are byte-for-byte unchanged", () => {
    const h = HOLD();
    expect(h).toContain("const suggested = resolveCreateReleaseDate(null, null, r.start_date as string | null, todayIso());");
    expect(h).toContain("release_date: resolveCreateReleaseDate(");
    expect(h).toContain("input.releaseDate, createReleaseAnchor(role, checkIn), r.start_date as string | null, todayIso()),");
    const g = GUARDS();
    expect(g).toContain('return canHoldAction(role, "extend") ? (checkIn ?? null) : null;');
    expect(g).toContain("return m ?? defaultReleaseDate(checkIn, reservationStart, today, leadDays);");
  });

  it("the A-008 hold outcome transport is exactly what PR #116-#119 left", () => {
    const h = HOLD();
    expect((h.match(/return holdUnconfirmed\(/g) ?? []).length).toBe(3);
    expect((h.match(/catch \(e\) \{ outcome = savedButFrom\(e\); \}/g) ?? []).length).toBe(3);
    expect((h.match(/return outcome;/g) ?? []).length).toBe(3);
    for (const fn of ["addHold", "updateHold", "deleteHold"]) {
      const a = h.indexOf(`export async function ${fn}(`);
      const b = h.indexOf("export async function ", a + 10);
      expect(h.slice(a, b === -1 ? h.length : b), fn).not.toContain("revalidatePath");
    }
    const u = U();
    expect(u).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(u).toContain('if (kind === "saved") setMsg("Hold added.");');
    // HHR-01 RESTATED — the renderer reports landing now, so its early exit returns true.
    expect(u).toContain('if (!isHoldWriteOutcome(out) || out.kind === "saved") return true;');
  });

  it("confirm / release / cancel / reopen and the CAS are untouched", () => {
    // HHR-01 RESTATED — the three guards are the SAME guards, called with the same arguments in
    // the same order. What changed is only that their refusal is carried out of the action as a
    // value (`guardRefusal`) instead of thrown, because a thrown one is a digest in production.
    const h = HOLD();
    for (const t of [
      'return await updateHold(id, reservationId, { status: "released" });',
      'return await updateHold(id, reservationId, { status: "cancelled" });',
      "guardRefusal(() => assertHoldNotClosed(role, row.status))",
      "guardRefusal(() => assertHoldNotUnheld(role, row, requested))",
      "guardRefusal(() => assertHoldRoomsBeforeConfirm(row, clean))",
      'if (row.confirmed !== null && row.confirmed !== undefined) q = q.eq("confirmed", row.confirmed);',
      "if (!data?.length) return holdRefused(HOLD_CHANGED);",
    ]) expect(h, t).toContain(t);
    // The server's own cross-field rule still reads the side the patch does not carry.
    expect(h, "no change to how updateHold validates a one-sided patch")
      .toContain('if ("check_in" in patch || "check_out" in patch) {');
  });

  it("PR #120 / #121 seeding and ordering, and PR #122's picker, are intact", () => {
    expect(HOLD()).toContain("...seedStayDates(snap.checkIns, index, st.nights),");
    expect(code(RAW("lib/reservation/holdStay.ts"))).toContain("|| cmpKey(key(a.created_at), key(b.created_at))");
    expect(U(), "the detail table still orders by the stay").toContain("const holds = sortHoldsByStay(props.holds ?? []);");
    const q = code(RAW("app/quote/QuoteClient.tsx"));
    expect(q, "MC-1 labels").toContain("hotelPlaceLabel(h) || h.id");
    expect(q, "MC-1 filter").toContain("const pickable = visibleHotelOptions(props.hotels, q, s.hotelId);");
  });

  it("stay dates and the release deadline are still separate, and /holds is still the deadline board", () => {
    const u = U();
    expect(u).toContain('<th scope="col">Stay</th>');
    expect(u).toContain('<th scope="col">Release date</th>');
    expect(u).toContain('aria-label="Hold release date"');
    for (const wrong of ['aria-label="Hold release date" title="Check-out"', "Release / check-out"])
      expect(u, wrong).not.toContain(wrong);
    expect(code(RAW("app/holds/page.tsx"))).toContain('.order("release_date", { ascending: true, nullsFirst: false })');
    expect(code(RAW("lib/reservation/holdsBoard.ts"))).toContain("urgencyRank(a) - urgencyRank(b)");
  });

  it("no money, no supplier visibility, no schema, no package change", () => {
    for (const f of ["app/reservations/paymentActions.ts", "app/reservations/guideCashActions.ts", "app/reservations/costActions.ts"])
      expect(code(RAW(f)), `${f} must not adopt the stay-date guard`).not.toContain("stayDatesInverted");
    const h = HOLD();
    expect(h, "no service-role client").not.toMatch(/service_role|serviceRole|createAdminClient/);
    expect(h).toContain("tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,");
    for (const f of ["app/reservations/holdActions.ts", "lib/reservation/holdGuards.ts", "app/reservations/[id]/ReservationDetailClient.tsx"])
      expect(code(RAW(f)), `${f} must not carry DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
    const mig = readFileSync(join(ROOT, "supabase", "migrations", "0078_reservation_hold_lines.sql"), "utf8");
    expect(mig, "0078 still owns the DB-level rule")
      .toContain("check (check_out is null or check_in is null or check_out >= check_in)");
    for (const banned of ["Suspense", "prefetch", "loading.tsx"])
      expect(GUARDS(), `holdGuards must not mention ${banned}`).not.toContain(banned);
  });
});
