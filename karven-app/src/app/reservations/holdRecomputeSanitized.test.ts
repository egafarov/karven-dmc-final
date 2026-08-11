// HOLD RECOMPUTE — the amber message stops carrying Postgres text.
//
// `recomputeOptionRelease` runs AFTER the hold itself has committed (server actions are not
// transactional), so its failure is the saved-but-follow-up-failed shape. holdActions.ts already
// got that right: it throws `${RECOMPUTE_FAILED}: <cause>`, and ReservationDetailClient.wrap
// matches the PREFIX to paint the message amber instead of red and to report the write as LANDED,
// so the add-form clears rather than inviting the row to be entered twice.
//
// What it got wrong was the cause. Three sites appended `err.message` — raw PostgREST text — and
// `wrap` prints the whole string verbatim. The one message an operator is told to trust ended in
// a column name.
//
// This slice changes the SUFFIX only. The prefix is load-bearing in a way a rename would silently
// break: it is not a marker the client decodes, it is a plain string comparison against a sentinel
// the client declares independently. Both sides are pinned here, and against each other.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDatabaseInternalMessage } from "../../lib/ui/saveOutcome";

const SRC = join(process.cwd(), "src");
const RAW = readFileSync(join(SRC, "app", "reservations", "holdActions.ts"), "utf8");
const RAW_UI = readFileSync(join(SRC, "app", "reservations", "[id]", "ReservationDetailClient.tsx"), "utf8");
const mig = (f: string) => readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8");

/** Comments stripped: the forbidden-shape scans must read CODE. The module's own docblock quotes
 *  `err.message` while explaining why it was removed, and a guard that punishes a file for writing
 *  down its own rule teaches people to delete the explanation. */
const strip = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");
const code = strip(RAW);
const ui = strip(RAW_UI);

it("the comment stripper removes prose and keeps code", () => {
  const sample = ['/* block eh.message */', '// line eh.message', 'const kept = "eh.message";'].join("\n");
  const out = strip(sample);
  expect(out).toContain('const kept = "eh.message";');
  expect(out).not.toContain("block eh.message");
  expect(out).not.toContain("line eh.message");
});

function constant(name: string): string {
  const m = RAW.match(new RegExp(`const ${name} =\\s*((?:\\s*"[^"]*"\\s*\\+?)+);`));
  expect(m, `${name} must exist as a string literal in holdActions.ts`).toBeTruthy();
  return (m![1].match(/"[^"]*"/g) ?? []).map((s) => s.slice(1, -1)).join("");
}
const RECOMPUTE_FAILED = constant("RECOMPUTE_FAILED");
const CAUSE = constant("RECOMPUTE_DB_CAUSE");
/** What the operator actually reads, assembled the way the template literal assembles it. */
const FULL = `${RECOMPUTE_FAILED}: ${CAUSE}`;

describe("no raw driver text can reach the operator on a recompute failure", () => {
  it("all three sites append the authored cause, and none appends a driver message", () => {
    const sites = code.match(/throw new Error\(`\$\{RECOMPUTE_FAILED\}: [^`]*`\)/g) ?? [];
    expect(sites.length, "the two reads and the update, plus the zero-row case").toBe(4);
    for (const s of sites)
      expect(/\$\{(?:eh|er|eu|e|err)\.message\}/.test(s), `raw driver text survived: ${s}`).toBe(false);
    // three carry the shared authored cause…
    expect(sites.filter((s) => s.includes("${RECOMPUTE_DB_CAUSE}")).length).toBe(3);
    // …and the fourth was already authored, and stays its own sentence.
    expect(code).toContain("throw new Error(`${RECOMPUTE_FAILED}: the reservation was not writable.`);");
  });

  it("the exact shapes that used to be here cannot come back", () => {
    for (const raw of [
      "${RECOMPUTE_FAILED}: ${eh.message}",
      "${RECOMPUTE_FAILED}: ${er.message}",
      "${RECOMPUTE_FAILED}: ${eu.message}",
    ]) expect(code, `regression: ${raw}`).not.toContain(raw);
    // and no variable-named variant either
    expect(code, "any driver message appended to the prefix").not.toMatch(/RECOMPUTE_FAILED\}:\s*\$\{\w+\.message\}/);
  });

  it("the recompute function still refuses to swallow — it throws on every failed round trip", () => {
    // Sanitising must not turn "never swallow, it would go stale" into silence. The point of the
    // amber message is that a stale deadline is VISIBLE.
    const fn = code.slice(code.indexOf("async function recomputeOptionRelease("));
    const body = fn.slice(0, fn.indexOf("\n}") + 2);
    expect((body.match(/if \((?:eh|er|eu)\) throw/g) ?? []).length, "one per checked round trip").toBe(3);
    expect(body, "the RLS-filtered zero-row case must still be caught")
      .toContain("if (!upd?.length) throw");
  });
});

describe("the prefix is load-bearing, and stays byte-for-byte", () => {
  it("the server constant is unchanged", () => {
    expect(RECOMPUTE_FAILED).toBe("The hold was saved, but the reservation option-release deadline could not be updated");
    expect(RAW).toContain(
      'const RECOMPUTE_FAILED = "The hold was saved, but the reservation option-release deadline could not be updated";',
    );
  });

  it("the client sentinel is still a PREFIX of it — pinned on both sides", () => {
    // s3e2StructuralGuard already pins this pair; repeated here because THIS slice is the one that
    // could break it, and a test that edits the suffix must prove it did not touch the prefix.
    expect(ui).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(RECOMPUTE_FAILED.startsWith("The hold was saved, but"), "the tone switch is a startsWith").toBe(true);
    expect(FULL.startsWith("The hold was saved, but"), "…and it must survive the appended cause").toBe(true);
  });

  it("wrap still reads amber from that prefix, and reports the write as LANDED", () => {
    expect(ui).toContain(
      "catch (e) { const m = e instanceof Error ? e.message : String(e); landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed); }",
    );
  });

  it("the classification is EXECUTED, not just pinned — amber for this, red for everything else", () => {
    const SAVED_BUT = "The hold was saved, but";
    const classify = (m: string) => (m.startsWith(SAVED_BUT) ? "amber" : "red");
    expect(classify(FULL), "a sanitised recompute failure must still be amber").toBe("amber");
    expect(classify(`${RECOMPUTE_FAILED}: the reservation was not writable.`)).toBe("amber");
    // every genuine refusal in this module stays red
    for (const refusal of [
      "Not found or not permitted.",
      "This reservation is read-only (cancelled/archived).",
      "Finance may not change hotel holds.",
      "Hold status is required.",
      constant("HOLD_CHANGED"),
    ]) expect(classify(refusal), `must stay red: ${refusal}`).toBe("red");
    // …and the sanitised cause ALONE, without the prefix, would be red — proving the prefix, not
    // the new wording, is what carries the tone.
    expect(classify(CAUSE)).toBe("red");
  });
});

describe("DENY BY DEFAULT is justified — the migrations say so, not this file", () => {
  it("0037's archived lock is NOT installed on public.reservation, so its sentence is unreachable here", () => {
    const m = mig("0037_archived_financial_lock.sql");
    expect(m, "the sentence exists…").toContain("its financial values are locked");
    const arr = m.match(/array\[[^\]]*\]/i);
    expect(arr, "…and the table list must be findable").toBeTruthy();
    expect(arr![0], "reservation itself is not in the list").not.toMatch(/'reservation'/);
    for (const t of ["reservation_cost", "reservation_commission", "reservation_segment", "invoice"])
      expect(arr![0], `${t} is in the list — non-vacuity`).toContain(t);
  });

  it("the only other raise on a reservation UPDATE cannot fire on this write", () => {
    const m = mig("0070_partner_payment_return_home.sql");
    const fn = m.slice(m.indexOf("create or replace function private.reservation_return_home_mixed_guard"));
    const body = fn.slice(0, fn.indexOf("end $$;"));
    // It is gated on return_home_date CHANGING; the recompute writes option_release_date/updated_at.
    expect(body).toContain("if new.return_home_date is distinct from old.return_home_date");
    expect(body).toContain("raise exception 'RESERVATION_RETURN_HOME_MIXED_UPDATE'");
    const upd = code.slice(code.indexOf('.update({ option_release_date: derived'));
    expect(upd.slice(0, 200), "the recompute UPDATE must not touch return_home_date")
      .not.toContain("return_home_date");
    // …and even if it did, the token is machine text, not an operator sentence worth preserving.
    expect(isDatabaseInternalMessage("RESERVATION_RETURN_HOME_MIXED_UPDATE") ||
      !/[a-z] [a-z]/.test("RESERVATION_RETURN_HOME_MIXED_UPDATE"), "not a sentence").toBe(true);
  });

  it("the hold migrations raise nothing at all", () => {
    for (const f of [
      "0025_reservation_hold.sql", "0032_office_scoped_finance_visibility.sql",
      "0033_office_scoped_write.sql", "0035_integrity_guards.sql", "0055_phase_gate_cost_commission.sql",
    ]) expect(mig(f).toLowerCase(), `${f} now raises — revisit deny-by-default`).not.toContain("raise exception");
  });
});

describe("the sentence an operator reads", () => {
  it("carries no database internals", () => {
    expect(isDatabaseInternalMessage(FULL)).toBe(false);
    for (const leak of [
      "PGRST", "pgrst", "SQLSTATE", "P0001", "23514", "policy", "constraint", "relation",
      "supabase", "postgres", "Postgres", "public.", "private.", "tenant_id", "office_id",
      "option_release_date", "reservation_hold", "updated_at", '"',
    ]) expect(FULL, `"${leak}" must not appear`).not.toContain(leak);
  });

  it("still says the hold LANDED — the whole reason this path is amber", () => {
    const low = FULL.toLowerCase();
    expect(low).toContain("the hold was saved");
    for (const denial of ["was not saved", "could not be saved", "nothing was written", "failed to save"])
      expect(low, `"${denial}" would contradict the prefix: ${FULL}`).not.toContain(denial);
  });

  it("forbids the retry rather than inviting it", () => {
    // A re-entered hold is a duplicate row: there is no unique constraint on reservation_hold.
    const low = CAUSE.toLowerCase();
    expect(low).toContain("do not enter the hold again");
    for (const invite of ["try again", "please retry", "press again", "submit again", "re-enter"])
      expect(low, `"${invite}" is how the duplicate row is created: ${CAUSE}`).not.toContain(invite);
  });

  it("names what to go and look at", () => {
    const low = CAUSE.toLowerCase();
    expect(low).toContain("reload the reservation");
    expect(low, "the field that is now stale").toContain("option-release date");
  });

  it("reads as one sentence when assembled, and stays short enough to read", () => {
    expect(FULL.startsWith(RECOMPUTE_FAILED + ": ")).toBe(true);
    expect(CAUSE.length).toBeGreaterThan(40);   // non-vacuity: a real sentence, not ""
    expect(FULL.length).toBeLessThan(280);
  });
});

describe("the primary save is not recast as a failure", () => {
  it("every recompute call site still swallows nothing AND still reports the hold as saved", () => {
    // The recompute is called in a try/catch at three call sites; the catch re-throws so the
    // amber message reaches the screen. What must never happen is the hold's own success being
    // reported as a failure — which is exactly what the prefix prevents.
    const calls = code.match(/try \{ await recomputeOptionRelease\(supabase, \w+\); \}/g) ?? [];
    // The three DIRECT call sites, named as they actually are. The earlier label said
    // "releaseHold/cancelHold" and omitted addHold — those two reach the recompute only by
    // delegating to updateHold, so they are not call sites of their own.
    expect(calls.length, "addHold, updateHold, deleteHold").toBe(3);
  });

  it("wrap returns LANDED for this message, so the add-form clears instead of re-offering the row", () => {
    expect(ui).toContain("async function wrap(fn: () => Promise<unknown>): Promise<boolean> {");
    expect(ui).toContain("return landed;");
    // Executed: the sanitised message must still produce landed === true.
    const landed = FULL.startsWith("The hold was saved, but");
    expect(landed, "a false here re-offers a row that is already in the table").toBe(true);
  });
});

describe("hold business behaviour is untouched — this slice changed WORDS", () => {
  it("the derive/keep rule for the deadline is unchanged", () => {
    expect(code).toContain("const derived = deriveOptionRelease(holds as Hold[]);");
    expect(code).toContain("if (derived === null) return;");
    expect(code).toContain("if (!holds || holds.length === 0) return;");
    expect(code).toContain("if (cur && cur.option_release_date === derived) return;");
  });

  it("the recompute writes the same two columns and nothing else", () => {
    expect(code).toContain(".update({ option_release_date: derived, updated_at: new Date().toISOString() })");
  });

  it("the rooms / release / status guards are untouched", () => {
    for (const g of [
      "assertHoldAction", "assertHoldCreateAllowed", "assertHoldNotClosed", "assertHoldNotUnheld",
      "assertHoldRoomsBeforeConfirm", "assertHoldPatchAllowed", "roomsChangeAction",
      "parseRooms", "parseRoomsReleased", "resolveCreateReleaseDate", "createReleaseAnchor",
    ]) expect(code, `${g} must still be used`).toContain(g);
    expect(code).toContain("const RESERVATION_CLOSED = \"This reservation is read-only (cancelled/archived).\"");
    expect(code).toContain("const NOT_FOUND = \"Not found or not permitted.\"");
  });

  it("the Baku operational day still anchors suggested release dates", () => {
    expect(code).toContain("const todayIso = (): string => operationalToday();");
    expect(code, "no wall clock may appear here").not.toMatch(/new Date\(\s*\)\.toISOString\(\)\.slice/);
  });

  it("the module still exports exactly its six hold actions", () => {
    const exported = (RAW.match(/export async function (\w+)/g) ?? [])
      .map((m) => m.replace("export async function ", ""));
    expect(exported).toEqual([
      "createDefaultHolds", "addHold", "updateHold", "releaseHold", "cancelHold", "deleteHold",
    ]);
    expect(RAW, "the cause stays module-local — a \"use server\" file may only export async functions")
      .not.toContain("export const RECOMPUTE_DB_CAUSE");
  });
});

describe("the raw-message debt in this file is MEASURED, and is now CLOSED", () => {
  it("no raw driver message is thrown anywhere in the module", () => {
    // HISTORY, because the number moved and the comment must move with it. When PR #110 shipped,
    // ten raw `err.message` sites remained on RED refusal paths and this assertion pinned that ten
    // so the debt could not grow while it waited for its own slice. The red-path slice then closed
    // all ten: reads throw HOLD_READ_FAILED, writes HOLD_WRITE_FAILED, the delete its own sentence,
    // and 0078's authored 'S3E: reservation … not found' is MAPPED to NOT_FOUND rather than
    // surfaced. holdRedPathSanitized.test.ts owns the detail; this keeps the count honest.
    //
    // ONE reference to `.message` survives on purpose: isMissingReservationForHold reads it to
    // RECOGNISE the 0078 sentence and returns a boolean, so the text itself can never be re-thrown.
    // A SECOND read joined the mapper in the hold-transport slice: `savedButFrom` reads the
    // recompute error to keep its own two authored sentences apart ("the database did not answer"
    // vs "the reservation was not writable"). It is not a leak and cannot become one — anything
    // that is not our authored RECOMPUTE_FAILED sentence is REPLACED, not echoed, and the executed
    // test below proves it on real driver text.
    //
    // HHR-01 raised the count from two to FOUR, and the two new reads are the same shape as the
    // second one: `guardRefusal` and `guardRefusalAsync` read a caught APP GUARD's message so the
    // authored refusal can be RETURNED as data instead of thrown out of the action (a thrown
    // sentence is a digest in production — the whole reason the alpha saw HTTP 500 on Confirmed).
    // They cannot leak either: `isAuthoredRefusal` REPLACES anything that does not look like a
    // sentence somebody wrote with HOLD_GUARD_FAILED, and holdRowActionsHhr01.test.ts executes
    // that filter against real driver and stack text.
    const remaining = (code.match(/\.message\b/g) ?? []).length;
    expect(remaining, "the 0078 mapper, savedButFrom, and the two HHR-01 guard boundaries").toBe(4);
    expect(code, "the two new reads are the guard boundaries, and both are filtered")
      .toContain("return isAuthoredRefusal(m) ? m : HOLD_GUARD_FAILED; }");
    expect(code, "the second read is savedButFrom's, and it is guarded")
      .toContain("return holdSavedBut(m.startsWith(RECOMPUTE_FAILED) ? m : `${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);");
    expect(code, "and it must be that mapper, not a throw")
      .toContain('e?.code === "23503" && String(e?.message ?? "").includes("S3E: reservation");');
    expect(code, "nothing may throw a driver message any more").not.toMatch(/throw new Error\(\w+\.message\)/);
    // …and the recompute path this slice owned is still clean.
    const fn = code.slice(code.indexOf("async function recomputeOptionRelease("));
    const body = fn.slice(0, fn.indexOf("\n}") + 2);
    expect(body, "the recompute itself must be clean").not.toContain(".message");
  });

  it("0078 really does author a sentence on the hold write — the reason it is mapped, not masked", () => {
    const m = mig("0078_reservation_hold_lines.sql");
    expect(m).toContain("raise exception 'S3E: reservation % not found'");
  });
});
