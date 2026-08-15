// HHR-01 — EVERY CONTROL ON A HOTEL-HOLD ROW EITHER SAVES CLEARLY OR REFUSES CLEARLY.
//
// THE ALPHA REPORTED THREE THINGS AND THEY HAVE ONE ROOT.
//
//   B3  Ticking Confirmed answered HTTP 500 with a Next digest on the screen. Reproducible.
//   B2  An inverted stay on an EXISTING row was not blocked and produced no authored red refusal.
//   B1  Row edits "did not save", with the refusal nowhere on the screen.
//
// The root is the transport, not the rules. Every decided refusal in `updateHold` — the role
// matrix, "this hold is released", "a hold of nothing cannot be confirmed", the compare-and-swap,
// the database's own no — was reported by THROWING an authored sentence out of a server action.
// Next replaces a thrown message in a production build with a generic error plus a digest and
// answers the action call 500 (the project recorded this as A-008 and applied it to the hold
// SAVED_BUT path, to the two seeders, and to quote conversion in PRs #138/#139). So the carefully
// worded refusals were written for a screen that could never show them.
//
// B3's trigger is the sharpest case: PR #137 seeds a converted quotation's holds at 0 rooms, and
// `assertHoldRoomsBeforeConfirm` refuses to confirm a hold standing on no rooms. Tick the box on a
// freshly converted booking and you get the digest, every time, on every such row.
//
// B2 has a second, client-side half proven here: the existing-row inversion guard compared the
// date being blurred with the OTHER date AS THE SERVER LAST SENT IT, so a stay retyped in one pass
// was judged against values no longer on the screen.
//
// WHAT THIS FILE PROVES. The refusal is now a RETURNED `refused` outcome carrying an authored
// sentence; the cell state it maps to is the one state allowed to put the stored value back; the
// stay guard reads the boxes that are actually on screen; and the release-date cell stops being a
// disabled control that accepts a click and does nothing.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  holdSaved, holdSavedBut, holdUnconfirmed, holdRefused, holdLanded, isHoldWriteOutcome,
} from "../../lib/reservation/holdOutcome";
import { holdOutcomeState, restoresServerValue, cellKey } from "../../lib/reservation/rowSaveState";
import { currentStayValue } from "../../lib/reservation/holdStay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
/** Comments are prose about the code, not the code. Every "this file does / does not say X"
 *  assertion below reads THIS, never the raw text — the project has been bitten five times by a
 *  pin that matched its own explanatory comment. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const HOLD = () => RAW("app/reservations/holdActions.ts");
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");
const GUARDS = () => RAW("lib/reservation/holdGuards.ts");
const OUTCOME = () => RAW("lib/reservation/holdOutcome.ts");
const H = () => code(HOLD());
const U = () => code(UI());
const G = () => code(GUARDS());

/** Pull a declared sentence out of source, joining every literal in the declaration. */
const sentence = (src: string, name: string): string => {
  const decl = (src.match(new RegExp(`const ${name} =[\\s\\S]*?;`)) ?? [""])[0];
  return (decl.match(/"([^"]*)"/g) ?? []).map((q) => q.slice(1, -1)).join("");
};

/** One function's body, by brace matching from its signature. Validated at every call site, so a
 *  brace inside a string can never quietly shorten the region a "no throw" claim is made over. */
const body = (src: string, signature: string): string => {
  const at = src.indexOf(signature);
  expect(at, `signature present in source: ${signature}`).toBeGreaterThan(-1);
  const open = src.indexOf("{", at);
  let depth = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") { depth--; if (depth === 0) return src.slice(open, k + 1); }
  }
  throw new Error(`unbalanced braces after ${signature}`);
};
const UPDATE = () => body(H(), "export async function updateHold(");
const DELETE = () => body(H(), "export async function deleteHold(");

describe("§0 the scans are not vacuous", () => {
  it("every file loads, and each extracted region really is the function it claims", () => {
    expect(HOLD()).toMatch(/^\s*["']use server["']/);
    expect(UI()).toMatch(/^\s*["']use client["']/);
    const u = UPDATE();
    expect(u.length, "updateHold body is a real region").toBeGreaterThan(1500);
    expect(u).toContain("recomputeOptionRelease");
    expect(u, "the region stopped at the end of updateHold").not.toContain("export async function deleteHold");
    const d = DELETE();
    expect(d.length).toBeGreaterThan(700);
    expect(d).toContain(".delete()");
    expect(code(u), "comment stripping actually removed prose").not.toContain("HHR-01");
  });
});

describe("§1 the fourth outcome exists, and it is not amber", () => {
  it("refused is a hold outcome, it did not land, and it is not confusable with the amber pair", () => {
    const r = holdRefused("This hold is released — only Supervisor and above can change it.");
    expect(isHoldWriteOutcome(r)).toBe(true);
    expect(r.kind).toBe("refused");
    expect(holdLanded(r), "a decided refusal wrote nothing").toBe(false);
    // …and the three it must never be mistaken for.
    expect(holdLanded(holdSaved())).toBe(true);
    expect(holdLanded(holdSavedBut("The hold was saved, but x."))).toBe(true);
    expect(holdLanded(holdUnconfirmed("no answer."))).toBe(false);
    expect(holdSavedBut("x.").kind).not.toBe("refused");
    expect(holdUnconfirmed("x.").kind).not.toBe("refused");
  });

  it("the type guard accepts it, and still rejects everything that is not an outcome", () => {
    expect(isHoldWriteOutcome({ kind: "refused", message: "no." })).toBe(true);
    expect(isHoldWriteOutcome({ kind: "refused" }), "a refusal with no sentence is not one").toBe(false);
    expect(isHoldWriteOutcome({ kind: "whatever", message: "no." })).toBe(false);
    expect(isHoldWriteOutcome(null)).toBe(false);
    expect(isHoldWriteOutcome("refused")).toBe(false);
  });

  it("the union in holdOutcome.ts declares exactly four kinds", () => {
    const o = code(OUTCOME());
    const kinds = [...o.matchAll(/readonly kind: "(\w+)"/g)].map((m) => m[1]);
    expect(new Set(kinds)).toEqual(new Set(["saved", "saved_but", "unconfirmed", "refused"]));
  });
});

describe("§2 a refusal puts the stored value back; a lost answer never does", () => {
  it("refused is the one hold outcome that restores the box", () => {
    expect(holdOutcomeState(holdRefused("no."))).toBe("refused");
    expect(restoresServerValue("refused"), "nothing was written, so the stored value is the truth").toBe(true);
    // The three that must NOT overwrite what the operator typed.
    expect(holdOutcomeState(holdSaved())).toBe("saved");
    expect(holdOutcomeState(holdSavedBut("The hold was saved, but x."))).toBe("saved");
    expect(holdOutcomeState(holdUnconfirmed("no answer."))).toBe("unconfirmed");
    expect(restoresServerValue("unconfirmed"), "it may have landed — never destroy the only copy").toBe(false);
    expect(restoresServerValue("saved")).toBe(false);
    expect(restoresServerValue("saving")).toBe(false);
  });

  it("anything that is not a recognised outcome is still unconfirmed, never refused", () => {
    expect(holdOutcomeState({ kind: "nonsense" })).toBe("unconfirmed");
    expect(holdOutcomeState(undefined)).toBe("unconfirmed");
    expect(holdOutcomeState(true)).toBe("unconfirmed");
  });

  it("a cell is identified by the hold's id and field, never by its position in the table", () => {
    expect(cellKey("hold-b", "rooms")).not.toBe(cellKey("hold-a", "rooms"));
    expect(cellKey(1, "rooms"), "an index-shaped key is still the row's own id, not its place").toBe("1:rooms");
    const u = U();
    for (const f of ["hotel_name", "rooms", "release_date", "room_type", "check_in", "check_out"]) {
      expect(u, `the ${f} cell is keyed by the row's own id`).toContain(`hKey("${f}")`);
    }
    expect(u).toContain("const hKey = (f: string) => cellKey(h.id, f);");
    expect(u, "no cell key is built from a map index").not.toMatch(/cellKey\(\s*(i|idx|index)\b/);
  });
});

describe("§3 the row actions stop throwing their refusals", () => {
  it("updateHold contains no throw at all — every decision is a returned answer", () => {
    expect(code(UPDATE()), "a thrown sentence is a digest in production, not a message").not.toContain("throw ");
  });

  it("deleteHold contains no throw at all either", () => {
    expect(code(DELETE())).not.toContain("throw ");
  });

  it("every decided path in updateHold returns holdRefused with an authored constant", () => {
    const u = code(UPDATE());
    for (const line of [
      "if (!isUuid(String(id ?? \"\").trim())) return holdRefused(NOT_FOUND);",
      "return holdRefused(HOLD_STATUS_REQUIRED);",
      "if (ec) return holdRefused(isMissingRow(ec) ? NOT_FOUND : HOLD_READ_FAILED);",
      "if (!cur) return holdRefused(NOT_FOUND);",
      "if (reservationId && ownerId && ownerId !== reservationId) return holdRefused(NOT_FOUND);",
      "if (isMissingReservationForHold(error)) return holdRefused(NOT_FOUND);",
      "if (wasRefusedByDatabase(error)) return holdRefused(HOLD_WRITE_FAILED);",
      "if (!data?.length) return holdRefused(HOLD_CHANGED);",
    ]) expect(u, `decided path returns rather than throws: ${line}`).toContain(line);
    // …and every guard is carried out through the boundary helper rather than allowed to fly.
    for (const guard of [
      "assertHoldPatchAllowed(role, requested)",
      "assertHoldNotClosed(role, row.status)",
      "assertHoldNotUnheld(role, row, requested)",
      "assertHoldRoomsBeforeConfirm(row, clean)",
    ]) expect(u, `carried out as a value: ${guard}`).toContain(`guardRefusal(() => ${guard}`);
    expect(u, "the 0078 shape rules are carried out as a value too")
      .toContain("guardRefusal(() => { clean = normalizeHoldPatch(requested, row); })");
    expect(u).toContain("await guardRefusalAsync(() => assertReservationOpen(supabase, target))");
    // Six guards, six refusal returns. Counted so a new guard cannot be added un-carried.
    expect((u.match(/guardRefusal\(/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect((u.match(/return holdRefused\(/g) ?? []).length).toBeGreaterThanOrEqual(14);
  });

  it("the LOST answer is still amber and still returned before the recompute", () => {
    const u = code(UPDATE());
    expect(u).toContain("return holdUnconfirmed(HOLD_UPDATE_UNCONFIRMED);");
    expect(u.indexOf("return holdUnconfirmed(HOLD_UPDATE_UNCONFIRMED);"))
      .toBeLessThan(u.indexOf("await recomputeOptionRelease"));
    // The discriminator itself is untouched: a code means the database ANSWERED and refused.
    expect(u).toContain("if (wasRefusedByDatabase(error)) return holdRefused(HOLD_WRITE_FAILED);");
    expect(code(DELETE())).toContain("return holdUnconfirmed(HOLD_DELETE_UNCONFIRMED);");
  });

  it("the SAVED_BUT path is untouched — a committed hold is still amber, never refused", () => {
    const u = code(UPDATE());
    expect(u).toContain("try { await recomputeOptionRelease(supabase, target); }");
    expect(u).toContain("catch (e) { outcome = savedButFrom(e); }");
    expect(u, "a follow-up failure must never be reported as a refusal").not.toMatch(/catch \(e\) \{ outcome = holdRefused/);
  });

  it("delete keeps its own sentences and its own lost-answer rule", () => {
    const d = code(DELETE());
    expect(d).toContain("if (wasRefusedByDatabase(error)) return holdRefused(HOLD_DELETE_FAILED);");
    expect(d).toContain("if (!row) return holdRefused(NOT_FOUND);");
    expect(d).toContain("guardRefusal(() => assertHoldAction(role, \"delete\"))");
  });

  it("release and cancel still go through updateHold, so they inherit all of it", () => {
    const h = H();
    expect(h).toContain("return await updateHold(id, reservationId, { status: \"released\" });");
    expect(h).toContain("return await updateHold(id, reservationId, { status: \"cancelled\" });");
  });

  it("addHold and createDefaultHolds are OUT of this slice and keep their own transport", () => {
    const add = code(body(H(), "export async function addHold("));
    expect(add, "PR #132/#137 territory — untouched here").toContain("throw ");
    expect(code(body(H(), "export async function createDefaultHolds(")), "PR #137 seeder untouched").toContain("throw ");
  });
});

/** The shipped sentence filter, rebuilt from source and then EXECUTED. holdActions is "use server"
 *  and imports through "@/…", which this repo's vitest cannot resolve, so the proof is in two
 *  halves that must both hold: the shipped expression is pinned, and its behaviour is run. */
const shippedIsAuthoredRefusal = (): ((m: string) => boolean) => {
  const h = H();
  expect(h).toContain("function isAuthoredRefusal(message: string): boolean {");
  expect(h).toContain("if (m === \"\" || m.length > 400) return false;");
  expect(h).toContain("if (!/[.!?]$/.test(m)) return false;");
  expect(h).toContain("return !NOT_AUTHORED.test(m);");
  const src = (h.match(/const NOT_AUTHORED =\s*([\s\S]*?);/) ?? [])[1] ?? "";
  const re = new RegExp((src.match(/\/(.*)\/[a-z]*$/) ?? [])[1] ?? "$^", "i");
  return (message: string) => {
    const m = message.trim();
    if (m === "" || m.length > 400) return false;
    if (!/[.!?]$/.test(m)) return false;
    return !re.test(m);
  };
};

describe("§4 a guard's refusal is carried out as words, and nothing else is", () => {
  it("the authored sentences the guards actually throw are passed through", () => {
    const ok = shippedIsAuthoredRefusal();
    for (const m of [
      "Only Supervisor and above can move a release date.",
      "Finance is read-only for hotel holds.",
      "This hold is released — only Supervisor and above can change it.",
      "Nothing to update on this hold.",
      "This reservation is read-only (cancelled/archived).",
      "Not found or not permitted.",
      "Release date must be a calendar date (YYYY-MM-DD).",
      "This hold has 3 released room(s) — it cannot be reduced to 1.",
    ]) expect(ok(m), `authored: ${m}`).toBe(true);
  });

  it("framework, driver and stack text is NOT passed through", () => {
    const ok = shippedIsAuthoredRefusal();
    for (const m of [
      // The dangerous shape: driver text that DOES end like a sentence, so only the word list
      // stands between it and the operator.
      "Cannot read properties of undefined (reading 'rooms').",
      "new row violates row-level security policy for table reservation_hold.",
      "permission denied for table reservation_hold.",
      "Cannot read properties of undefined (reading 'rooms')",
      "x is not a function",
      "new row violates row-level security policy for table \"reservation_hold\"",
      "permission denied for table reservation_hold",
      "PGRST116",
      "An error occurred in the Server Components render. digest: 3821771139",
      "",
      "   ",
    ]) expect(ok(m), `must not reach an operator: ${m}`).toBe(false);
  });

  it("a rejected message falls back to an authored sentence, never to silence", () => {
    const h = H();
    // BOTH boundaries, counted. Found by a surviving mutant: pinning the string once matched the
    // async helper, so removing the filter from the SYNCHRONOUS one — the boundary every role and
    // shape guard goes through — slipped past. A guard boundary that hands back what it caught is
    // exactly the leak this slice exists to close, so neither may be the unguarded one.
    expect((h.match(/return isAuthoredRefusal\(m\) \? m : HOLD_GUARD_FAILED;/g) ?? []).length,
      "guardRefusal AND guardRefusalAsync both filter").toBe(2);
    expect(h, "no boundary may hand back a caught message unfiltered")
      .not.toMatch(/catch \(e\) \{ const m = [^}]*?; return m; \}/);
    expect(h).toContain("isAuthoredRefusal(m) ? m : HOLD_GUARD_FAILED");
    const fallback = sentence(HOLD(), "HOLD_GUARD_FAILED");
    expect(fallback.length).toBeGreaterThan(40);
    expect(shippedIsAuthoredRefusal()(fallback), "the fallback is itself authored").toBe(true);
    expect(fallback, "a guard runs before the write, so this may say so").toContain("nothing was saved");
  });

  it("holdGuards refuses only with authored Errors — never by re-throwing driver text", () => {
    const g = G();
    const throws = [...g.matchAll(/throw\s+([\s\S]{0,40})/g)].map((m) => m[1]);
    expect(throws.length, "the module does refuse by throwing").toBeGreaterThan(5);
    for (const t of throws) expect(t, "every guard refusal is a constructed Error").toMatch(/^new Error\(/);
    expect(g, "no guard interpolates a caught error's message").not.toMatch(/throw new Error\([^)]*\be\.message\b/);
    expect(g, "…nor a driver error's").not.toMatch(/throw new Error\([^)]*\berror\.message\b/);
  });
});

describe("§5 the screen paints a refusal red and puts the value back", () => {
  it("renderHoldOutcome answers red for refused, amber for the other two, and reports landing", () => {
    const u = U();
    expect(u).toContain("const renderHoldOutcome = (out: unknown): boolean => {");
    expect(u).toContain("if (!isHoldWriteOutcome(out) || out.kind === \"saved\") return true;");
    expect(u, "refused is RED: error tone on, warn tone off, did not land")
      .toContain("if (out.kind === \"refused\") { setMsg(out.message); setMsgErr(true); setMsgWarn(false); return false; }");
    expect(u, "the amber pair is unchanged").toContain("setMsg(out.message); setMsgErr(false); setMsgWarn(true);");
  });

  it("wrap takes its landed answer FROM the outcome, not from the absence of a throw", () => {
    expect(U()).toContain("try { landed = renderHoldOutcome(await fn()); }");
  });

  it("the cell settles from the reported outcome, so a refusal restores the stored value", () => {
    const u = U();
    expect(u).toContain("reported = holdOutcomeState(out);");
    expect(u).toContain(".then((landed) => cellSettle(key, el, previous, reported ?? (landed ? \"saved\" : \"refused\")));");
    expect(u).toContain("if (el && restoresServerValue(state)) el.value = previous;");
  });

  it("the Confirmed box cannot show a tick the record does not carry", () => {
    const u = U();
    expect(u, "controlled by the SERVER's value, so a refused tick snaps back")
      .toContain("<input type=\"checkbox\" aria-label=\"Hotel hold confirmed\" checked={h.confirmed}");
    expect(u, "…and the green line is written only on a CLEAN save")
      .toContain("if (isHoldWriteOutcome(out) && out.kind === \"saved\") {");
    expect(u).toContain("const out = await updateHold(h.id, r.id, { confirmed: next });");
  });
});

describe("§6 every editable cell reaches the real update path", () => {
  const CELLS: ReadonlyArray<readonly [string, string]> = [
    ["hotel_name", "updateHold(h.id, r.id, { hotel_name: e.target.value })"],
    ["rooms", "updateHold(h.id, r.id, { rooms: v })"],
    ["release_date", "updateHold(h.id, r.id, { release_date: v })"],
    ["room_type", "updateHold(h.id, r.id, { room_type: e.target.value })"],
    ["check_in", "updateHold(h.id, r.id, { check_in: v })"],
    ["check_out", "updateHold(h.id, r.id, { check_out: v })"],
  ];
  for (const [field, call] of CELLS) {
    it(`${field} is wired to updateHold, through holdCell, addressed by the hold's own id`, () => {
      const u = U();
      expect(u, `${field} calls the action`).toContain(call);
      expect(u, `${field} reports its own outcome in its own cell`).toContain(`holdCell(hKey("${field}")`);
    });
  }

  it("the boxes stay UNCONTROLLED, so an unrelated refresh cannot wipe an edit in progress", () => {
    const u = U();
    for (const a of ["Hotel name", "Rooms held", "Hold release date", "Hold check-in", "Hold check-out"]) {
      const at = u.indexOf(`aria-label="${a}"`);
      expect(at, `${a} is on the row`).toBeGreaterThan(-1);
      const tag = u.slice(at, u.indexOf("/>", at));
      expect(tag, `${a} is defaultValue, never value`).toContain("defaultValue=");
      expect(tag, `${a} must not become controlled — a refresh would retype the operator's edit`).not.toMatch(/\svalue=\{/);
    }
  });

  it("a commit is a blur, and Enter commits by blurring — one write path, not two", () => {
    const u = U();
    expect(u).toContain("const saveOnEnter = (ev: { key: string; currentTarget: { blur: () => void } }) => { if (isSaveKey(ev.key)) ev.currentTarget.blur(); };");
    expect((u.match(/onKeyDown=\{saveOnEnter\}/g) ?? []).length).toBeGreaterThanOrEqual(5);
  });
});

describe("§7 the stay guard reads the screen, not the last server render", () => {
  it("currentStayValue prefers what the sibling box shows, and falls back only when there is none", () => {
    // The box is on screen and holds a date → that is the stay being edited.
    expect(currentStayValue("2026-09-20", "2026-09-10")).toBe("2026-09-20");
    // The operator has CLEARED that half. Empty is a real answer, not a missing one: a half
    // written stay cannot be inverted, so the stored date must not creep back in and refuse it.
    expect(currentStayValue("", "2026-09-10")).toBe(null);
    expect(currentStayValue(null, "2026-09-10")).toBe(null);
    // No box at all (server render, read-only row) → the stored value is the best truth there is.
    expect(currentStayValue(undefined, "2026-09-10")).toBe("2026-09-10");
    expect(currentStayValue(undefined, null)).toBe(null);
    expect(currentStayValue(undefined, undefined)).toBe(null);
  });

  it("the alpha's pair is now caught: a stay retyped in one pass is judged against the screen", () => {
    // Stored 10 → 12 Sep. The operator moves check-in to the 20th (saved), then types the 18th
    // into check-out before the refresh has landed, so `h.check_out` is still the OLD 12 Sep and
    // `h.check_in` is still the OLD 10 Sep. Judged against the props the pair reads 10 → 18: fine.
    // Judged against the screen it reads 20 → 18: inverted, which is the truth.
    const storedIn = "2026-09-10";
    const onScreenIn = "2026-09-20";
    const typedOut = "2026-09-18";
    const byProps = String(currentStayValue(undefined, storedIn));
    const byScreen = String(currentStayValue(onScreenIn, storedIn));
    expect(byProps < typedOut, "the OLD rule let it through").toBe(true);
    expect(byScreen > typedOut, "the new rule sees the inversion").toBe(true);
  });

  it("both date cells ask the live boxes, and neither reads the stale prop any more", () => {
    const u = U();
    expect(u).toContain("const liveStayIn = (h: Hold) => currentStayValue(stayBoxes.current[h.id]?.in?.value, h.check_in);");
    expect(u).toContain("const liveStayOut = (h: Hold) => currentStayValue(stayBoxes.current[h.id]?.out?.value, h.check_out);");
    expect(u, "check-in is judged against the check-out ON SCREEN").toContain("if (stayDatesInverted(v, liveStayOut(h)))");
    expect(u, "check-out is judged against the check-in ON SCREEN").toContain("if (stayDatesInverted(liveStayIn(h), v))");
    expect(u, "the stale-prop comparison is gone").not.toContain("stayDatesInverted(v, h.check_out)");
    expect(u, "…in both directions").not.toContain("stayDatesInverted(h.check_in, v)");
    // The refs that make it possible, keyed by the hold's own id.
    expect(u).toContain("ref={(el) => { stayBox(h.id).in = el; }}");
    expect(u).toContain("ref={(el) => { stayBox(h.id).out = el; }}");
  });

  it("an inverted pair is refused BEFORE any write, in the project's own words, and put back", () => {
    const u = U();
    expect(u).toContain("import { canHoldAction, stayDatesInverted, STAY_DATES_INVERTED, STAY_DATES_INVERTED_HINT }");
    // PFR-HH2 RESTATED — same claim, read from where the logic now lives.
    //
    // This used to slice the `<input …/>` TAG and look for the guard inside it, because the whole
    // commit sat in that tag's `onBlur`. PFR-HH2 moved each date commit into a NAMED function so a
    // second door — Tab — can reach the identical code; a date input's Tab walks between its
    // day/month/year segments instead of blurring it, so those cells never committed on Tab at
    // all. The tag no longer holds the logic, so the pin reads the function. Every claim below is
    // the one this test always made, unchanged, plus one the move makes worth stating: the tag
    // must actually CALL the function it is judged by.
    //
    // PFR-HH2 ADDENDUM (option B) RESTATED. "A second door — Tab" is no longer accurate and was
    // the thing review rejected: a segmented date box reads back a complete, unchosen value the
    // instant one segment changes, so committing on the Tab KEY could write — or refuse — a date
    // the operator never picked. There is now ONE door, the real blur. Tab's job is to make that
    // blur happen by moving focus to the next field. The claim here is therefore the original
    // one: the guard lives in the named commit, and the tag calls that commit from `onBlur`.
    for (const field of ["check_in", "check_out"]) {
      const label = field === "check_in" ? "check-in" : "check-out";
      const fn = field === "check_in" ? "commitCheckIn" : "commitCheckOut";
      const at = u.indexOf(`aria-label="Hold ${label}"`);
      const tag = u.slice(at, u.indexOf("/>", at));
      expect(tag, `the ${label} box commits through ${fn}`).toContain(`${fn}(`);
      expect(tag, "the real blur is the commit").toContain(`onBlur={(e) => ${fn}(e)}`);
      expect(tag, "and Tab reaches it by leaving the box, never by calling it")
        .toContain("onKeyDown={commitOnKey}");
      const fnAt = u.indexOf(`const ${fn} = (`);
      expect(fnAt, `${fn} must exist`).toBeGreaterThan(0);
      const body = u.slice(fnAt, u.indexOf("\n                      };", fnAt));
      expect(body, "the refusal is the shared authored sentence").toContain("refuse(STAY_DATES_INVERTED_HINT)");
      expect(body, "the box goes back to what is actually stored").toContain("e.target.value = h.");
      expect(body, "and the cell says Not saved").toContain("\"refused\"");
      expect(body, "no write leaves the screen for an inverted pair")
        .toMatch(/return refuse\(STAY_DATES_INVERTED_HINT\);[\s\S]*?\}\s*holdCell\(/);
    }
  });
});

describe("§8 the release-date cell stops being a control that does nothing", () => {
  it("a role that may not move the date reads WORDS, not a dead input", () => {
    const u = U();
    expect(u).toContain("<td>{mayExtendHold && active ? (");
    expect(u, "the disabled release box is gone").not.toContain("aria-label=\"Hold release date\" defaultValue={h.release_date ?? \"\"} disabled=");
    expect(u).toContain("{active ? HOLD_RELEASE_READ_ONLY : HOLD_RELEASE_CLOSED}");
    const readOnly = sentence(UI(), "HOLD_RELEASE_READ_ONLY");
    const closed = sentence(UI(), "HOLD_RELEASE_CLOSED");
    expect(readOnly).toContain("Supervisor");
    expect(closed.length).toBeGreaterThan(20);
    expect(readOnly).not.toBe(closed);
  });

  it("the live input still commits on blur — and, since PFR-HH2, Tab makes that blur happen", () => {
    const u = U();
    const at = u.indexOf("aria-label=\"Hold release date\"");
    const tag = u.slice(at, u.indexOf("/>", at));
    expect(tag, "onBlur, never onChange — a date input fires change on every keystroke").toContain("onBlur=");
    expect(tag).not.toContain("onChange=");
    // PFR-HH2 RESTATED. The `holdCell(hKey("release_date")` call moved out of this tag and into
    // `commitRelease`, so that Tab can reach it too: Tab walks between a date input's segments
    // instead of leaving it, so this cell never committed on Tab and the edit vanished with no
    // request and no message. The claim is unchanged — the box commits, and it reports into ITS
    // OWN cell key.
    //
    // PFR-HH2 ADDENDUM (option B) RESTATED: "both doors" was the wrong shape and review rejected
    // it. Tab no longer calls the commit — a segmented date box exposes a complete, unchosen
    // value mid-edit, so a key-time write records a date nobody picked. Tab moves focus instead;
    // the resulting real blur runs the one commit. So the pin is the ONE door plus the key
    // handler that leads to it.
    expect(tag, "the real blur is the commit").toContain("onBlur={(e) => commitRelease(e)}");
    expect(tag, "and Tab reaches it by leaving the box").toContain("onKeyDown={commitOnKey}");
    const fnAt = u.indexOf("const commitRelease = (");
    expect(fnAt, "commitRelease must exist").toBeGreaterThan(0);
    const body = u.slice(fnAt, u.indexOf("\n                      };", fnAt));
    expect(body).toContain("holdCell(hKey(\"release_date\")");
    expect(body, "and it is still the same action with the same column")
      .toContain("updateHold(h.id, r.id, { release_date: v })");
  });
});

describe("§9 nothing technical reaches the operator on any handled path", () => {
  const FORBIDDEN = [
    "digest", "Application error", "PGRST", "42501", "23505", "23503", "23514",
    "row-level security", "permission denied", "SQLSTATE", "postgrest", "supabase",
  ];
  it("every authored sentence this slice can show is free of framework and driver text", () => {
    const named = [
      "NOT_FOUND", "HOLD_READ_FAILED", "HOLD_WRITE_FAILED", "HOLD_DELETE_FAILED",
      "HOLD_CHANGED", "HOLD_STATUS_REQUIRED", "HOLD_GUARD_FAILED",
      "HOLD_UPDATE_UNCONFIRMED", "HOLD_DELETE_UNCONFIRMED", "RESERVATION_CLOSED",
    ];
    for (const n of named) {
      const s = sentence(HOLD(), n);
      expect(s.length, `${n} is a real sentence`).toBeGreaterThan(10);
      for (const bad of FORBIDDEN) {
        expect(s.toLowerCase(), `${n} must not carry "${bad}"`).not.toContain(bad.toLowerCase());
      }
    }
    for (const n of ["HOLD_RELEASE_READ_ONLY", "HOLD_RELEASE_CLOSED", "HOLD_ROW_VERIFY"]) {
      const s = sentence(UI(), n);
      expect(s.length).toBeGreaterThan(10);
      for (const bad of FORBIDDEN) expect(s.toLowerCase()).not.toContain(bad.toLowerCase());
    }
  });

  it("no refusal returned by a row action is built from a caught driver message", () => {
    const u = code(UPDATE()); const d = code(DELETE());
    for (const region of [u, d]) {
      expect(region).not.toMatch(/holdRefused\([^)]*\berror\.message\b/);
      expect(region).not.toMatch(/holdRefused\([^)]*\be\.message\b/);
      expect(region).not.toMatch(/holdRefused\(`/);
    }
  });

  it("a refusal never borrows the amber SAVED_BUT prefix", () => {
    const savedBut = sentence(UI(), "SAVED_BUT");
    for (const n of ["NOT_FOUND", "HOLD_READ_FAILED", "HOLD_WRITE_FAILED", "HOLD_DELETE_FAILED", "HOLD_CHANGED", "HOLD_GUARD_FAILED"]) {
      expect(sentence(HOLD(), n).startsWith(savedBut), `${n} must not read as "it landed, but"`).toBe(false);
    }
  });
});

describe("§10 the slices this one stands on are still standing", () => {
  it("PR #123 — the stay-date inversion vocabulary is still the shared one", () => {
    const g = G();
    expect(g).toContain("STAY_DATES_INVERTED");
    expect(g).toContain("STAY_DATES_INVERTED_HINT");
    expect(g, "the server still refuses an inverted stay itself").toContain("parseStayDates");
    expect(code(UPDATE()), "…and updateHold still runs it").toContain("normalizeHoldPatch(requested, row)");
  });

  it("PR #125 — the save feedback and the busy refresh are untouched", () => {
    const u = U();
    expect(u).toContain("const busy = saving || refreshing;");
    expect(u).toContain("finally { startRefresh(() => { router.refresh(); }); setSaving(false); }");
    expect(u).toContain("const SAVED_BUT = \"The hold was saved, but\";");
    expect(u).toContain("HOLD_ROW_VERIFY");
  });

  it("PR #132 — the ADD row still refuses an invalid stay in its own words", () => {
    const u = U();
    expect(u).toContain("addStayInverted");
    expect(u).toContain("aria-label=\"New hold check-in\"");
    expect(u).toContain("aria-label=\"New hold check-out\"");
  });

  it("PR #137 — conversion still auto-seeds draft holds, through the shared seeder, once", () => {
    const q = code(RAW("app/quote/actions.ts"));
    expect(q).toContain("import { createDefaultHolds } from \"../reservations/holdActions\";");
    expect([...q.matchAll(/createDefaultHolds\(/g)].length, "exactly one seeding call").toBe(1);
    const seeder = code(body(H(), "export async function createDefaultHolds("));
    expect(seeder, "the seeder is idempotent").toContain("already_has_holds");
    expect(seeder, "and it still seeds at 0 rooms — which is why B3 was reproducible").toContain("rooms: 0");
  });

  it("PR #138/#139 — quote conversion still answers instead of throwing", () => {
    const c = code(RAW("lib/quote/convertOutcome.ts"));
    expect(c).toContain("already_converted");
    expect(c).toContain("converted_not_marked_won");
    expect(c).toContain("export function databaseAnswered(code: unknown): boolean {");
  });

  it("no supplier cost-line behaviour was touched by this slice", () => {
    const u = U();
    expect(u).toContain("async function wrapMoney(");
    expect(u, "the money wrapper still owns its own three-state reading").toContain("outcome = classifySaveError(e);");
    expect(u, "and it is still a different wrapper from the hold one").not.toContain("wrapMoney(() => updateHold(");
  });
});
