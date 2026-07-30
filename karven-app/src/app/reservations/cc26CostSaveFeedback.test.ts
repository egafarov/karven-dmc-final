/**
 * CC-26 — COST-LINE SAVE FEEDBACK.
 *
 * A money screen must say which of three things happened: it saved, we refused it, or we do not
 * know. Before this slice the cost-line area had two tones and one of them was a lie — every
 * failure, including a lost answer, read as a confident red "failed", and the operator pressed
 * save again. That is how a second cost line lands on a reservation.
 *
 * These tests pin BOTH halves and the ORDER between them, because the order is the safety
 * property: `classifySaveError` treats only MARKED errors as refusals and everything else as
 * unconfirmed. Wire the UI up first and real refusals turn amber "maybe saved" — worse than what
 * we started with. So the server marks first; these tests fail if it ever stops.
 *
 * The sharpest rule here is dbFailure(): a database `error` object is NOT evidence of a decision.
 * supabase-js returns transport failures in the same field as constraint violations, so only the
 * Postgres/PostgREST CODE can tell "we said no" from "we never answered".
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  REFUSAL_MARKER, DB_REFUSAL_TEXT, classifySaveError, refusalMessage, isDatabaseInternalMessage,
} from "../../lib/ui/saveOutcome";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const actions = read("app", "reservations", "costActions.ts");
const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");

/** Pull an exported string constant out of the client source rather than importing it.
 *  ReservationDetailClient is a `"use client"` module pulling in server actions and Next runtime
 *  imports; importing it here to reach three strings would make this test depend on that whole
 *  graph loading under vitest. Extracting keeps the pin exact — reword the constant and this fails. */
function uiConst(name: string): string {
  const m = ui.match(new RegExp(`export const ${name}\\s*=\\s*\\n?\\s*"([^"]+)";`));
  expect(m, `${name} must be exported from ReservationDetailClient`).toBeTruthy();
  return m![1];
}
const AMBER_EDIT = uiConst("UNCONFIRMED_COST_LINE");
const AMBER_ADD = uiConst("UNCONFIRMED_COST_LINE_ADD");
const AMBER_DELETE = uiConst("UNCONFIRMED_COST_LINE_DELETE");

/** Every cost/commission mutation CC-26 owns. setOptionReleaseDate is deliberately NOT here. */
const MONEY_ACTIONS = [
  "createDefaultCostLines", "addCostLine", "updateCostLine", "deleteCostLine",
  "addCommission", "updateCommission", "deleteCommission",
] as const;

/** Slice out one exported function's body so a pin cannot be satisfied by a neighbour. */
function body(src: string, name: string): string {
  const start = src.indexOf(`export async function ${name}(`);
  expect(start, `${name} must exist in costActions.ts`).toBeGreaterThan(-1);
  const rest = src.slice(start + 10);
  const next = rest.indexOf("\nexport ");
  return next === -1 ? rest : rest.slice(0, next);
}

/** Every index at which `needle` occurs — the reviewers caught this test checking only the first. */
function allIndexes(hay: string, needle: string): number[] {
  const out: number[] = [];
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) out.push(i);
  return out;
}

describe("CC-26 · server first — refusals are MARKED, database text is sanitised", () => {
  it("imports the three-tone vocabulary rather than restating it", () => {
    expect(actions).toContain('import { refuse, asRefusal, safeDatabaseMessage, DB_REFUSAL_TEXT } from "@/lib/ui/saveOutcome";');
    expect(actions).not.toContain("KARVEN_REFUSED");
  });

  it("actionContext refusals are marked at the call site, not at their definition", () => {
    expect(actions).toContain("const saveContext = () => actionContext().catch((e) => { throw asRefusal(e); });");
    for (const fn of MONEY_ACTIONS)
      expect(body(actions, fn), `${fn} must obtain its context through saveContext`).toContain("await saveContext()");
  });

  it("a DATABASE error is only a refusal when it carries a CODE — the whole point of dbFailure", () => {
    // supabase-js returns a dropped socket / aborted request / non-JSON 5xx in the SAME `error`
    // field as a constraint violation, and never retries writes. Marking those as refusals would
    // promise "nothing was written" on the one failure that may well have committed.
    expect(actions).toContain("function dbFailure(err: { message?: string | null; code?: string | null } | null | undefined): Error {");
    expect(actions).toContain('const ours = code === "P0001";');
    expect(actions).toContain("const text = ours ? safeDatabaseMessage(err?.message) : DB_REFUSAL_TEXT;");
    expect(actions).toContain("return code ? new Error(refuse(text)) : new Error(text);");
    // and the comment must NOT re-assert the old, false rollback guarantee
    expect(actions).not.toContain("An RPC error means the transaction ROLLED BACK");
  });

  it("NO cost/commission path throws a bare or raw-database error any more", () => {
    for (const fn of MONEY_ACTIONS) {
      const b = body(actions, fn);
      const throws = b.match(/throw (?:new Error\([^)]*|dbFailure\([^)]*\))/g) ?? [];
      expect(throws.length, `${fn} should still refuse things`).toBeGreaterThan(0);
      for (const t of throws)
        expect(t, `${fn} has an unmarked throw: ${t}`).toMatch(/refuse\(|dbFailure\(/);
      // no path hands a driver message straight to the browser, under ANY variable name
      expect(b, `${fn} must not surface a raw driver message`).not.toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
      // …and no path re-wraps a raw driver message either
      expect(b, `${fn} must route database text through dbFailure`).not.toMatch(/refuse\(\s*\w+\.message\s*\)/);
    }
  });

  it("the two SHARED guards are marked too — they are the phase gate and the archive rule", () => {
    // These are module-private, so the per-export scan above cannot see them. Unmark either and the
    // money gate or the archived-adjustment rule silently turns amber "may have completed".
    expect(actions).toContain('throw new Error(refuse("Not found or not permitted."));');
    expect(actions).toContain('throw new Error(refuse("Tour has started — only Finance, Master or Admin can edit prices/costs."));');
    expect(actions).toContain('throw new Error(refuse("This reservation is archived — an adjustment entry requires a reason (fill the note)."));');
    expect(actions).toContain('throw new Error(refuse("The tour has started — a correction reason is required (it is recorded in the audit log)."));');
  });

  it("the idempotency probe on the cost-sheet draft FAILS CLOSED", () => {
    // `count` is null when the probe errors, and (null ?? 0) > 0 is false — so a transient failure
    // used to read as "no cost lines yet" and seeded the whole default sheet twice.
    const b = body(actions, "createDefaultCostLines");
    expect(b).toContain('const { count, error: ec } = await supabase.from("reservation_cost").select("id", { count: "exact", head: true })');
    expect(b).toContain("if (ec) throw dbFailure(ec);");
    expect(b.indexOf("if (ec) throw dbFailure(ec);"), "the probe must be judged BEFORE the seed decision")
      .toBeLessThan(b.indexOf("if ((count ?? 0) > 0) return 0;"));
  });

  it("revalidatePath is gone from the money mutations — the client already refreshes", () => {
    for (const fn of MONEY_ACTIONS)
      expect(body(actions, fn), `${fn} must not couple a committed write to a route render`)
        .not.toContain("revalidatePath");
  });

  it("setOptionReleaseDate is UNTOUCHED — it belongs to the hold slice, not to CC-26", () => {
    const b = body(actions, "setOptionReleaseDate");
    expect(b, "still uses the unmarked shared context").toContain("await actionContext()");
    expect(b, "still keeps its Supervisor+ gate").toContain('assertHoldAction(role, "extend")');
    expect(b, "still revalidates the detail route").toContain("revalidatePath(`/reservations/${reservationId}`)");
    expect(b, "…and the list route").toContain('revalidatePath("/reservations")');
    expect(b).toContain('throw new Error("This reservation is read-only (cancelled/archived).");');
  });

  it("BUSINESS RULES are untouched — only the words and the tone changed", () => {
    expect(actions).toContain("if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))");
    expect(actions).toContain("This cost line belongs to a service line — cancel the service line instead.");
    expect(actions).toContain("const { direct } = await assertCanEditMoney(");
    expect(actions).toContain('supabase.rpc("correct_reservation_cost"');
    expect(actions).toContain('supabase.rpc("correct_reservation_commission"');
    expect(actions).toContain("p_reason: reason.trim().slice(0, 500)");
    expect(actions).toContain('return started && status !== "archived";');
    // zero-row (RLS-filtered) checks survive on every non-RPC mutation
    expect(allIndexes(actions, 'if (!data?.length) throw new Error(refuse("Not found or not permitted."));').length)
      .toBe(4);
    for (const forbidden of ["service_role", "serviceRole", "createAdminClient", "SUPABASE_SERVICE"])
      expect(actions.includes(forbidden), `${forbidden} must never appear here`).toBe(false);
  });
});

describe("CC-26 · UI second — three tones, amber by default on a money row", () => {
  it("the money wrapper classifies, and the shared hold wrapper is left alone", () => {
    expect(ui).toContain('import { classifySaveError, refusalMessage } from "@/lib/ui/saveOutcome";');
    expect(ui).toContain("async function wrapMoney(fn: () => Promise<unknown>, unconfirmed = UNCONFIRMED_COST_LINE): Promise<boolean> {");
    expect(ui).toContain('if (classifySaveError(e) === "refused") { setMsg(refusalMessage(e)); setMsgErr(true); setMsgWarn(false); }');
    expect(ui).toContain("else { setMsg(unconfirmed); setMsgErr(false); setMsgWarn(true); }");
    expect(ui).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(ui).toContain("catch (e) { const m = e instanceof Error ? e.message : String(e); landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed); }");
  });

  it("wrapMoney refreshes the screen ITSELF — not merely somewhere in this file", () => {
    const start = ui.indexOf("async function wrapMoney(");
    const end = ui.indexOf("\n  const generate =", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(ui.slice(start, end)).toContain("finally { router.refresh(); setBusy(false); }");
  });

  it("EVERY cost/commission call site goes through the money wrapper — all occurrences", () => {
    // If one were left on plain `wrap`, the operator would read the raw marker on screen. The first
    // version of this test used indexOf and so checked only ONE of the three updateCostLine sites.
    const CALLS: Record<string, number> = {
      "createDefaultCostLines(r.id)": 1,
      "addCostLine(r.id,": 1,
      "updateCostLine(l.id, r.id,": 3,
      "deleteCostLine(id, r.id)": 1,
      "addCommission(r.id,": 1,
      "updateCommission(c.id, r.id,": 1,
      "deleteCommission(c.id, r.id)": 1,
    };
    for (const [call, expected] of Object.entries(CALLS)) {
      const hits = allIndexes(ui, call);
      expect(hits.length, `${call} occurrence count changed — re-check every site`).toBe(expected);
      for (const at of hits) {
        const before = ui.slice(Math.max(0, at - 320), at);
        const lastWrap = Math.max(
          before.lastIndexOf("wrap("), before.lastIndexOf("wrapMoney("),
          before.lastIndexOf("confirmWrap("), before.lastIndexOf("confirmWrapMoney("),
        );
        expect(before.slice(lastWrap), `${call} at ${at} is not wrapped by the money wrapper`)
          .toMatch(/^(wrapMoney|confirmWrapMoney)\(/);
      }
    }
  });

  it("each cost-line action reports SUCCESS in words, and names its object", () => {
    expect(ui).toContain("setMsg(`Cost line saved: ${l.description}.`);");
    expect(ui).toContain('setMsg("Cost line deleted.");');
    expect(ui).toContain('setMsg("Cost line added.");');
    expect(ui).toContain('setMsg("Cost line office saved.");');
    expect(ui).toContain('setMsg("Cost line variance reason saved.");');
    expect(ui).toContain('setMsg("Commission added.");');
    expect(ui).toContain('setMsg("Commission status saved.");');
    expect(ui).toContain('setMsg("Commission deleted.");');
    // "Commission saved." would overstate a patch that only carried { status }
    expect(ui).not.toContain('setMsg("Commission saved.");');
  });

  it("ADD and DELETE get their OWN amber sentence — 'check the row' is wrong for both", () => {
    expect(ui).toContain("}, UNCONFIRMED_COST_LINE_ADD);");
    expect(ui).toContain("}, UNCONFIRMED_COST_LINE_DELETE)");
    expect(AMBER_ADD).toContain("check the list");
    expect(AMBER_DELETE).toContain("check the list");
    expect(AMBER_EDIT).toContain("check the row");
  });

  it("all three amber sentences say what to do, and why pressing again is not free", () => {
    for (const [name, s] of [["edit", AMBER_EDIT], ["add", AMBER_ADD], ["delete", AMBER_DELETE]] as const) {
      expect(s, `${name}: must admit uncertainty`).toMatch(/may have completed/);
      // "Reload the page", never the bare "refresh": the cost table is client state seeded once at
      // mount, so the in-app router.refresh() cannot change a single row.
      expect(s, `${name}: must ask for a real page load`).toContain("Reload the page");
      for (const wrong of ["failed", "not saved", "was not saved"])
        expect(s.toLowerCase(), `${name}: must not claim failure`).not.toContain(wrong);
    }
    // the ADD sentence is the one where a retry costs money, so it must name that cost
    expect(AMBER_ADD.toLowerCase()).toContain("twice");
  });

  it("the inline selectors cannot fire a second save over the first message", () => {
    // Each wrapMoney opens with setMsg(null); two overlapping selector saves would wipe an amber
    // warning before it could be read. Every money control is disabled while one is in flight.
    for (const s of [
      "value={l.office_id} disabled={busy || lock}",
      'value={l.variance_reason ?? "none"} disabled={busy || lock}',
      "defaultValue={c.status} disabled={busy || lock}",
    ]) expect(ui, `selector must be disabled while busy: ${s}`).toContain(s);
  });

  it("the HOTEL HOLDS block is untouched — its pinned wiring still reads as before", () => {
    expect(ui).toContain('import { holdsSummary, holdIsActive, deriveOptionRelease } from "@/lib/reservation/holds";');
    expect(ui).toContain("const binds = holdBinds(h);");
    expect(ui).toContain('const afterClose = setsDeadline ? (deriveOptionRelease(holds.filter((x) => x.id !== h.id)) ?? "") : "";');
    expect(ui).toContain('confirmWrap("Re-open this hold?');
    expect(ui).toContain("confirmWrap(`Release — give the rooms back to the hotel.");
    for (const holdCall of ["releaseHold", "cancelHold", "deleteHold", "addHold", "updateHold", "createDefaultHolds"])
      expect(ui, `${holdCall} must not have been moved onto the money wrapper`)
        .not.toMatch(new RegExp(`wrapMoney\\([^;]{0,80}${holdCall}\\(`));
  });
});

describe("CC-26 · what the operator actually reads", () => {
  const marked = (s: string) => new Error(`${REFUSAL_MARKER} ${s}`);

  it("an authored refusal is RED, with the guard's own sentence and no marker", () => {
    const e = marked("Tour has started — only Finance, Master or Admin can edit prices/costs.");
    expect(classifySaveError(e)).toBe("refused");
    expect(refusalMessage(e)).toBe("Tour has started — only Finance, Master or Admin can edit prices/costs.");
    expect(refusalMessage(e)).not.toContain(REFUSAL_MARKER);
  });

  it("a 503-like, transport or unknown failure is AMBER, never red", () => {
    for (const e of [
      new Error("Failed to fetch"),
      new Error("TypeError: fetch failed"),
      new Error("503 Service Unavailable"),
      new Error("An unexpected response was received from the server."),
      new Error(""),
      "a bare string",
      undefined,
      { message: "not an Error at all" },
    ]) {
      expect(classifySaveError(e), JSON.stringify(e)).toBe("unconfirmed");
    }
  });

  it("RAW DATABASE TEXT never reaches the screen, marked or not", () => {
    for (const raw of [
      'new row violates row-level security policy for table "reservation_cost"',
      'duplicate key value violates unique constraint "reservation_cost_pkey"',
      'column "amount" does not exist',
      "Could not find the function public.correct_reservation_cost in the schema cache",
      "permission denied for table reservation_commission",
    ]) {
      expect(isDatabaseInternalMessage(raw), raw).toBe(true);
      expect(refusalMessage(marked(raw)), raw).toBe(DB_REFUSAL_TEXT);
    }
    expect(DB_REFUSAL_TEXT).not.toContain("reservation_cost");
    expect(DB_REFUSAL_TEXT).not.toContain("policy");
  });

  it("…including the sentences no message list happens to name — dbFailure denies by default", () => {
    // These are reachable from THIS screen (an oversized amount, a slow query, a bad date) and none
    // of them is in DB_INTERNAL_SIGNS. dbFailure never shows them because it only ever shows P0001.
    for (const uncatalogued of [
      "numeric field overflow",
      "canceling statement due to statement timeout",
      'date/time field value out of range: "31/02/2026"',
    ]) {
      expect(isDatabaseInternalMessage(uncatalogued), `${uncatalogued} is NOT in the sign list`).toBe(false);
    }
    // …which is exactly why dbFailure must not consult that list for non-P0001 codes
    expect(actions).toContain("const text = ours ? safeDatabaseMessage(err?.message) : DB_REFUSAL_TEXT;");
  });

  it("our OWN raised sentences survive — they say what to fix", () => {
    for (const ours of [
      "Tour has started — only Finance, Master or Admin can edit prices/costs.",
      "This cost line belongs to a service line — cancel the service line instead.",
      "This reservation is archived — an adjustment entry requires a reason (fill the note).",
      "Not found or not permitted.",
    ]) {
      expect(isDatabaseInternalMessage(ours), ours).toBe(false);
      expect(refusalMessage(marked(ours))).toBe(ours);
    }
  });
});

describe("CC-26 · app-only", () => {
  it("adds NO migration — nothing above 0078 exists", () => {
    const files = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    // A registration pin, not an absolute count: a legitimate future migration must not fail this
    // test, but CC-26 itself must not introduce one. 0079/0080/0081 are reserved elsewhere.
    const above = files.filter((f) => /^00(79|8\d|9\d)/.test(f)).sort();
    expect(above, "CC-26 is app-only — it must add no migration").toEqual([]);
    expect(files).toContain("0078_reservation_hold_lines.sql");
  });

  it("touches no RLS, policy, grant or DDL", () => {
    for (const src of [actions, ui])
      for (const forbidden of ["CREATE POLICY", "ALTER POLICY", "DROP POLICY", "GRANT ", "ALTER TABLE", "CREATE INDEX", "SECURITY DEFINER"])
        expect(src.includes(forbidden), `${forbidden} must not appear in an app-only slice`).toBe(false);
  });

  it("leaves lib/ui/saveOutcome.ts alone — CC-26 consumes the vocabulary, it does not edit it", () => {
    const vocab = read("lib", "ui", "saveOutcome.ts");
    expect(vocab, "the marker contract must be unchanged").toContain('export const REFUSAL_MARKER = "KARVEN_REFUSED:";');
    expect(vocab, "CC-26 must not have added its own sentence here").not.toContain("UNCONFIRMED_COST_LINE");
  });
});
