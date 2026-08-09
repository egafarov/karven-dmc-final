// A-005 (alpha) — ROUTE / ARRIVAL FLIGHT / DEPARTURE FLIGHT PERSIST, AND SAY SO.
//
// Reported: type into the three header fields, reload, they are blank, and nothing ever explained
// why. Persistence was never missing — `reservation.snapshot` (JSONB) is the store and
// `mergeHeaderIntoSnapshot` is the merge, both already unit-tested in header.test.ts. Three app-
// level defects sat on top of it:
//
//   1. `ReservationHeader.save()` ended in a bare `catch { }` whose comment claimed the failure was
//      "surfaced via unchanged UI". Nothing surfaced it. A refusal — including the very reachable
//      "you may READ this reservation but not UPDATE it", because select and update are governed
//      by two different policies — vanished without a word.
//   2. All three inputs were `disabled={busy}`. Tabbing Route -> Arrival fired Route's save, which
//      disabled the box the operator had just moved into; the browser dropped focus and the next
//      keystrokes went nowhere.
//   3. Every failure left the action as raw `error.message` — Postgres/PostgREST text — and the
//      action ended in `revalidatePath`, coupling a committed UPDATE to the same heavy render
//      W3-004-A removed that coupling from serviceLineActions.ts for.
//
// WHY THE SENTENCES ARE TESTED HERE AND THE FLOW IS SOURCE-PINNED.
// headerActions.ts is a "use server" module that imports `@/lib/supabase/...`, and this repo's
// vitest config defines no "@/" alias, so it cannot be loaded. The repo's established answer
// (optionalActionsSanitized.test.ts, dayActionsStartDateRefusal.test.ts) is to pin the source and
// prove the pure parts separately. Every scan below is paired with a non-vacuity assertion.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  HEADER_READ_FAILED, HEADER_NOT_PERMITTED, HEADER_LOCKED_STATUS,
  HEADER_SAVE_UNCONFIRMED, HEADER_SAVED, HEADER_FIELDS,
} from "../../lib/reservation/headerSave";
import { mergeHeaderIntoSnapshot, headerFieldsFromSnapshot } from "../../lib/reservation/header";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
/** Comments stripped — the scans must read CODE, not the prose that explains the rule. Both files
 *  below quote the defect they removed (`catch { }`, `disabled={busy}`, `revalidatePath`) in their
 *  own comments, so an un-stripped scan would fail for the wrong reason. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const ACTIONS = () => RAW("app/reservations/headerActions.ts");
const A = () => code(ACTIONS());
const UI = () => RAW("app/reservations/[id]/ReservationHeader.tsx");
const U = () => code(UI());

describe("the scans are not vacuous", () => {
  it("both files are really there, and really the ones this test means", () => {
    expect(ACTIONS()).toMatch(/^\s*["']use server["']/);
    expect(UI()).toMatch(/^\s*["']use client["']/);
    expect(A()).toContain("export async function updateHeaderFields(");
    expect(U()).toContain("export default function ReservationHeader(");
    expect(A().length).toBeGreaterThan(800);
    expect(U().length).toBeGreaterThan(2000);
  });

  it("the comment stripper leaves live code alone but really does strip a comment", () => {
    expect(A(), "live code survives").toContain('.from("reservation").update({ snapshot: merged })');
    expect(U(), "live JSX survives").toContain('aria-label="Arrival flight"');
    const sample = ["// disabled={busy}", "/* revalidatePath(`/x`) */", "{/* catch { } */}", "const live = keep();"].join("\n");
    expect(code(sample)).not.toContain("disabled={busy}");
    expect(code(sample)).not.toContain("revalidatePath");
    expect(code(sample)).not.toContain("catch { }");
    expect(code(sample), "while the live statement survives").toContain("const live = keep();");
  });
});

/* ─────────── 1. the storage. no new column, no migration, no invented store ─────────── */

describe("persistence uses the EXISTING snapshot store and nothing else", () => {
  it("the action writes the snapshot column of the reservation it was given", () => {
    expect(A()).toContain('.from("reservation").update({ snapshot: merged }).eq("id", reservationId)');
    expect(A(), "and the merge is the audited one, not a fresh object").toContain("mergeHeaderIntoSnapshot(r.snapshot, clean)");
  });

  it("the whole snapshot is never accepted from the client - it is re-read server-side", () => {
    const a = A();
    expect(a, "re-read before merging").toContain('.from("reservation").select("id, status, snapshot")');
    expect(a.indexOf('.select("id, status, snapshot")'), "the read precedes the write")
      .toBeLessThan(a.indexOf(".update({ snapshot: merged })"));
    expect(a, "only the three known keys are copied out of the patch").toContain('if ("route" in patch) clean.route = patch.route;');
    expect(a).toContain('if ("flightsArrival" in patch) clean.flightsArrival = patch.flightsArrival;');
    expect(a).toContain('if ("flightsDeparture" in patch) clean.flightsDeparture = patch.flightsDeparture;');
  });

  it("no new column, table or migration is referenced anywhere in the save path", () => {
    const a = A();
    for (const invented of ["route_text", "arrival_flight", "departure_flight", "flight_arrival", "header_field", "alter table", "create table"]) {
      expect(a.toLowerCase(), `invented storage: ${invented}`).not.toContain(invented);
    }
    // The only table this action touches at all.
    expect((a.match(/\.from\("/g) ?? []).length, "one table, twice (read then write)").toBe(2);
    expect((a.match(/\.from\("reservation"\)/g) ?? []).length).toBe(2);
  });

  it("round-trip: what the operator types is what the header reads back", () => {
    // The pure halves of the real path, composed the way the action composes them.
    const stored = mergeHeaderIntoSnapshot(
      mergeHeaderIntoSnapshot(
        mergeHeaderIntoSnapshot({ fx: 1.7, program: ["keep me"] }, { route: "Baku → Sheki → Baku" }),
        { flightsArrival: "J2 023 · 10:40" }),
      { flightsDeparture: "J2 024 · 18:15" });
    expect(headerFieldsFromSnapshot(stored)).toEqual({
      route: "Baku → Sheki → Baku", arrival: "J2 023 · 10:40", departure: "J2 024 · 18:15",
    });
    expect(stored.fx, "and nothing else in the snapshot was disturbed").toBe(1.7);
    expect(stored.program).toEqual(["keep me"]);
  });

  it("the three fields the UI writes are exactly the three the store knows", () => {
    expect([...HEADER_FIELDS]).toEqual(["route", "flightsArrival", "flightsDeparture"]);
    for (const f of HEADER_FIELDS) expect(U(), `${f} is wired`).toContain(`save("${f}", {`);
    expect((U().match(/save\("/g) ?? []).length, "no fourth field crept in").toBe(3);
  });
});

/* ─────────── 2. the failure is visible. this is the actual alpha bug ─────────── */

describe("failures reach the operator instead of being swallowed", () => {
  it("the bare catch that discarded every failure is gone", () => {
    const u = U();
    expect(u, "the exact swallow").not.toMatch(/catch\s*\{\s*\}/);
    expect(u, "and no empty-bodied catch in any spelling").not.toMatch(/catch\s*(\([^)]*\))?\s*\{\s*\}/);
    // ...and the claim that used to excuse it is gone from the live code too.
    expect(u).not.toContain("surfaced via unchanged UI");
  });

  it("every branch of the save sets a message - there is no silent path left", () => {
    // ADDENDUM (MINOR-2): every sentence is now wrapped in `headerFieldMessage(field, …)` so the
    // shared message box says WHICH field it means. The tones are unchanged.
    const u = U();
    expect(u, "refused").toContain('setMsg(headerFieldMessage(field, refusal)); setTone("refused");');
    expect(u, "saved").toContain('setMsg(headerFieldMessage(field, HEADER_SAVED)); setTone("ok");');
    expect(u, "unconfirmed").toContain('setMsg(headerFieldMessage(field, HEADER_SAVE_UNCONFIRMED)); setTone("unconfirmed");');
    // Three tones set, and the only setMsg(null) is the deliberate clear at the start of a save.
    expect((u.match(/setMsg\(/g) ?? []).length, "three outcomes + one clear").toBe(4);
    expect(u).toContain("setMsg(null);");
  });

  it("the message is actually RENDERED, with the right tone and the right ARIA role", () => {
    const u = U();
    expect(u, "the region exists").toContain("{msg && (");
    expect(u, "failures interrupt a screen reader").toContain('role={tone === "ok" ? "status" : "alert"}');
    expect(u, "and are announced assertively").toContain('aria-live={tone === "ok" ? "polite" : "assertive"}');
    expect(u, "red for a decision").toContain("border-red-300");
    expect(u, "amber for a lost answer").toContain("border-amber-300");
    expect(u, "green for a save").toContain("border-emerald-200");
    // The three tones are distinguishable without colour, for the same reason the detail card is.
    expect(u).toContain('tone === "refused" ? "Refused. " : tone === "unconfirmed" ? "Not confirmed. " : ""');
  });

  it("a refusal is RED and a lost answer is AMBER - never the other way round", () => {
    const u = U();
    const refused = u.indexOf('setMsg(headerFieldMessage(field, refusal)); setTone("refused");');
    const unconfirmed = u.indexOf('setMsg(headerFieldMessage(field, HEADER_SAVE_UNCONFIRMED)); setTone("unconfirmed");');
    expect(refused, "the refusal is set in the RETURN branch").toBeGreaterThan(-1);
    expect(unconfirmed, "the amber is set in the CATCH branch").toBeGreaterThan(refused);
    // The catch is what turns an unusable answer amber. If the amber ever moved out of the catch,
    // a dropped socket would be reported as a decision the database never made.
    const catchAt = u.indexOf("} catch {");
    expect(catchAt).toBeGreaterThan(-1);
    expect(unconfirmed, "amber lives inside the catch").toBeGreaterThan(catchAt);
    expect(refused, "...and red lives above it, in the returned-value branch").toBeLessThan(catchAt);
  });
});

/* ─────────── 3. no raw database text, on any path ─────────── */

describe("no raw Postgres / PostgREST text can reach the screen", () => {
  it("the action never reads a driver message AT ALL", () => {
    // ADDENDUM (Revisor MAJOR). This used to allow exactly one `.message`, routed through
    // `safeDatabaseMessage`. That was not good enough and the count made it look as if it were:
    // the helper masks a FIXED LIST of Postgres fragments and passes everything else through, so
    // a statement timeout, "sorry, too many clients already", a closed connection or an aborted
    // transaction all reached the operator verbatim (proved by execution in the block below).
    // The count is now ZERO — the guarantee is structural instead of heuristic.
    const a = A();
    expect(a, "the old raw throw").not.toContain("new Error(error.message)");
    expect(a).not.toContain("new Error(eu.message)");
    expect(a, "no driver message is read on any path").not.toMatch(/\.message/);
    expect((a.match(/\.message/g) ?? []).length, "zero, not one").toBe(0);
    expect(a, "and the heuristic is no longer imported").not.toContain("safeDatabaseMessage");
    expect(a, "nor anything else from the sanitiser module").not.toContain("saveOutcome");
  });

  it("the authored sentences name nothing internal", () => {
    for (const s of [HEADER_READ_FAILED, HEADER_NOT_PERMITTED, HEADER_LOCKED_STATUS, HEADER_SAVE_UNCONFIRMED, HEADER_SAVED]) {
      for (const leak of [
        "snapshot", "reservation_id", "row-level security", "policy", "constraint", "PGRST",
        "postgres", "supabase", "null", "undefined", "NaN", "Error", "throw", "auth_can_",
        "relation", "column \"", "SQLSTATE",
      ]) expect(s, `"${s.slice(0, 40)}…" leaks "${leak}"`).not.toContain(leak);
    }
  });

  it("the failure sentences are full sentences; the success line is deliberately short", () => {
    // Split out from the leak scan above, which used one length floor for all five and therefore
    // failed on "Saved." — a success line that sits beside the field it just saved has no business
    // being a paragraph. The floor belongs only on the sentences that must EXPLAIN something.
    for (const s of [HEADER_READ_FAILED, HEADER_NOT_PERMITTED, HEADER_LOCKED_STATUS, HEADER_SAVE_UNCONFIRMED]) {
      expect(s.length, `"${s.slice(0, 40)}…" must actually explain itself`).toBeGreaterThan(40);
      expect(s.trim().endsWith("."), "and end as a sentence").toBe(true);
    }
    expect(HEADER_SAVED).toBe("Saved.");
  });

  it("the UI prints only authored text - it never renders a caught error", () => {
    const u = U();
    expect(u, "the catch takes no binding, so it cannot print one").toContain("} catch {");
    expect(u).not.toMatch(/catch\s*\(\s*e\s*\)/);
    expect(u, "and no error object is formatted anywhere").not.toMatch(/e\s*instanceof\s*Error/);
    expect(u).not.toContain("String(e)");
  });
});

/* ─────────── 4. the sentences themselves ─────────── */

describe("the authored sentences say what happened and what to do", () => {
  it("a decided refusal states that nothing was written", () => {
    for (const s of [HEADER_READ_FAILED, HEADER_NOT_PERMITTED, HEADER_LOCKED_STATUS]) {
      expect(s.toLowerCase(), `"${s.slice(0, 40)}…"`).toMatch(/nothing was (saved|changed)|nothing was written/);
    }
  });

  it("the AMBER sentence claims neither success nor failure, and does not say 'try again'", () => {
    const s = HEADER_SAVE_UNCONFIRMED.toLowerCase();
    expect(s, "it says we do not know").toContain("cannot confirm");
    expect(s, "it names what to check").toContain("reload");
    // The rule this whole vocabulary exists for: an unconfirmed save must not be described as a
    // failure, because the operator then re-enters work that may already be stored.
    expect(s, "must not claim nothing was saved").not.toMatch(/nothing was (saved|written|changed)/);
    expect(s, "must not invite a blind retry").not.toMatch(/\btry again\b/);
  });

  it("the not-permitted sentence explains the read/write split instead of saying 'try again'", () => {
    // The operator is LOOKING at the reservation, so a bare refusal reads as a bug. This is the
    // sentence that has to do real explaining, and it must point at a person, not a retry.
    const s = HEADER_NOT_PERMITTED.toLowerCase();
    expect(s).toContain("open this reservation");
    expect(s).toContain("not allowed");
    expect(s, "names who can help").toMatch(/administrator|office that owns/);
    expect(s, "a retry cannot fix a permission").not.toMatch(/\btry again\b/);
  });

  it("the sentences are all distinct - a shared string would hide which branch fired", () => {
    const all = [HEADER_READ_FAILED, HEADER_NOT_PERMITTED, HEADER_LOCKED_STATUS, HEADER_SAVE_UNCONFIRMED, HEADER_SAVED];
    expect(new Set(all).size).toBe(all.length);
  });
});

/* ─────────── 5. the decided / lost-answer split ─────────── */

describe("CC-26 - a lost answer is not a refusal", () => {
  it("the SQLSTATE is what decides, and only a coded error is reported as a decision", () => {
    const a = A();
    expect(a).toContain('if (String(eu.code ?? "")) return HEADER_SAVE_REFUSED;');
    expect(a, "no code -> thrown, so the caller shows amber").toContain('throw new Error("HEADER_SAVE_LOST_ANSWER");');
  });

  it("an empty result set is a DECISION, not a lost answer - the server did reply", () => {
    expect(A()).toContain("if (!upd?.length) return HEADER_NOT_PERMITTED;");
  });

  it("the pre-write read is safely a refusal, because the UPDATE had not been attempted", () => {
    const a = A();
    const read = a.indexOf("if (error) return HEADER_READ_FAILED;");
    expect(read, "the read guard exists").toBeGreaterThan(-1);
    expect(read, "and it precedes the update").toBeLessThan(a.indexOf(".update({ snapshot: merged })"));
  });

  it("the contract is two-valued: null saved, string refused, throw unconfirmed", () => {
    const a = A();
    expect(a, "the success value").toContain("return null;");
    expect(a, "declared as such").toContain("Promise<string | null>");
    // Exactly one throw in the module, and it is the lost-answer one.
    expect((a.match(/throw new Error\(/g) ?? []).length, "one throw, and it means 'lost answer'").toBe(1);
  });

  it("the caller reads that contract the same way round", () => {
    const u = U();
    expect(u).toContain("const refusal = await updateHeaderFields(h.reservationId, patch);");
    expect(u, "a returned string is a refusal").toContain("if (refusal) { setMsg(headerFieldMessage(field, refusal));");
    expect(u, "and no string means saved").toContain("else { setMsg(headerFieldMessage(field, HEADER_SAVED));");
  });
});

/* ─────────── 6. revalidatePath, per the analyst addendum ─────────── */

describe("the heavy revalidatePath coupling is gone, matching serviceLineActions", () => {
  it("neither header nor day actions call revalidatePath any more", () => {
    expect(A(), "header").not.toContain("revalidatePath");
    expect(code(RAW("app/reservations/dayActions.ts")), "day").not.toContain("revalidatePath");
    expect(A(), "and the import went with it").not.toContain("next/cache");
    expect(code(RAW("app/reservations/dayActions.ts"))).not.toContain("next/cache");
  });

  it("...which is the accepted pattern, not a new one - serviceLineActions did it first", () => {
    // Non-vacuity: if serviceLineActions ever reintroduced it, copying it would stop being safe.
    expect(code(RAW("app/reservations/serviceLineActions.ts"))).not.toContain("revalidatePath");
  });

  it("the client still refreshes, so removing it cannot strand a stale screen", () => {
    const u = U();
    expect(u, "the header refreshes itself").toContain("router.refresh();");
    // MUTATION FIX: this used to be `indexOf(refresh) > indexOf("} finally {")`. When a mutant
    // DELETED the finally block, indexOf returned -1 and any real position beat it, so the guard
    // passed while asserting the opposite of what it meant. Assert the anchor exists first, then
    // extract the block and look inside it — a position comparison against a possibly-absent
    // anchor is never a safe test.
    const fin = u.indexOf("} finally {");
    expect(fin, "the finally block exists at all").toBeGreaterThan(-1);
    const block = u.slice(fin, u.indexOf("}", u.indexOf("setSaving(null);", fin)) + 1);
    expect(block, "the refresh is INSIDE it, so it also runs on the path that threw").toContain("router.refresh();");
    expect(block, "…and so is the busy reset").toContain("setSaving(null);");
    // The refresh must not ALSO sit outside the try/finally, which is how a mutant moved it.
    // Scoped to the FIELD-SAVE function rather than the whole file. The claim was always "the
    // field save refreshes once, and does not ALSO refresh outside its try/finally" — counting
    // the file worked only while runSave was the sole thing here. PCL-02 added a separate
    // one-shot action (doLinkPartner) that legitimately refreshes on success, and a bare `toBe(2)`
    // would have stopped saying anything about where runSave's refresh lives.
    const runSaveBody = u.slice(u.indexOf("async function runSave("), u.indexOf("async function doLinkPartner("));
    expect(runSaveBody.length, "runSave still precedes the link handler").toBeGreaterThan(0);
    expect((runSaveBody.match(/router\.refresh\(\);/g) ?? []).length, "exactly one refresh on the field-save path").toBe(1);
    // And the day plan's caller has always refreshed in its own `finally` (`wrap`).
    expect(code(RAW("app/reservations/[id]/ReservationDetailClient.tsx")))
      .toContain("finally { startRefresh(() => { router.refresh(); }); setSaving(false); }");
  });
});

/* ─────────── 7. duplicate-click / focus safety ─────────── */

describe("concurrent and dropped saves", () => {
  it("saves are queued, so two blurs cannot race the same snapshot", () => {
    const u = U();
    expect(u, "a chain, not a boolean gate").toContain("chain.current = chain.current.then(() => runSave(field, patch));");
    expect(u).toContain("const chain = useRef<Promise<void>>(Promise.resolve());");
  });

  it("...and no save is DROPPED, which a plain busy-guard would have done", () => {
    const u = U();
    // The bug a naive fix introduces: `if (busy) return` silently discards the second field.
    expect(u, "no early return on an in-flight save").not.toMatch(/if\s*\(\s*(busy|saving)\s*\)\s*return\s*;/);
  });

  it("the inputs are no longer disabled mid-save - that is what stole the operator's focus", () => {
    const u = U();
    expect(u, "the exact defect").not.toContain("disabled={busy}");
    // MUTATION FIX: this used to read /disabled=\{(busy|saving)/, which a `disabled={!!saving}`
    // mutant walked straight past — the very next character was `!`, not the state name. The rule
    // is not "not disabled by these two variables", it is "these three inputs are never disabled
    // at all", so that is what is asserted: no `disabled` attribute anywhere in the component.
    expect(u, "no header input may carry a disabled attribute, in any spelling").not.toMatch(/disabled\s*=/);
    // Non-vacuity: the inputs really are still there to have been un-disabled.
    expect((u.match(/aria-label="(Route \(editable override\)|Arrival flight|Departure flight)"/g) ?? []).length).toBe(3);
  });

  it("an in-flight save is announced instead, so the operator is not left guessing", () => {
    const u = U();
    expect(u).toContain("{saving && (");
    expect(u).toContain("Saving…");
    expect(u, "politely - it must not interrupt typing").toContain('role="status" aria-live="polite"');
  });

  it("a save is still skipped when the value did not change, and only then", () => {
    const u = U();
    expect(u).toContain('if (route.trim() !== h.routeOverride) save("route", { route: route.trim() });');
    expect(u).toContain('if (arr.trim() !== h.flightsArrival) save("flightsArrival", { flightsArrival: arr.trim() });');
    expect(u).toContain('if (dep.trim() !== h.flightsDeparture) save("flightsDeparture", { flightsDeparture: dep.trim() });');
  });

  it("a read-only reservation still writes nothing", () => {
    expect(U()).toContain("if (!h.editable) return;");
    expect(A(), "and the server enforces it too, independently of the screen")
      .toContain('if (r.status === "cancelled" || r.status === "archived") return HEADER_LOCKED_STATUS;');
  });
});

// ================================================================================================
// ADDENDUM (Revisor: one MAJOR, one MINOR)
//
// MAJOR — the coded-error branch returned `safeDatabaseMessage(eu.message)`, and the PR claimed
// that made the path authored. It did not. `safeDatabaseMessage` masks a FIXED LIST of Postgres
// fragments (DB_INTERNAL_SIGNS) and passes ANYTHING ELSE through unchanged, so that it can let our
// own `raise`d sentences survive. Realistic operational failures are not on that list. The tests
// below EXECUTE the shipped helper against real Postgres wording rather than arguing about it.
//
// The heuristic is only worth its risk where an authored message is actually reachable — and on a
// snapshot-only UPDATE of public.reservation none is: the only `raise` in reach is 0070's
// RESERVATION_RETURN_HOME_MIXED_UPDATE, gated on `return_home_date` changing, and a machine token
// rather than an operator sentence. That is asserted from the migrations below, because "nothing
// authored is reachable" is the whole justification for dropping the allow-list.
//
// MINOR-2 — the three inputs share one message box and it never said WHICH field it meant.
// ================================================================================================

import { safeDatabaseMessage, DB_REFUSAL_TEXT } from "../../lib/ui/saveOutcome";
import { HEADER_SAVE_REFUSED, HEADER_FIELD_LABEL, headerFieldMessage } from "../../lib/reservation/headerSave";

/** Postgres/PostgREST wording an operator can do nothing with. Every one is a real server string. */
const REAL_DB_MESSAGES: ReadonlyArray<readonly [string, string]> = [
  ["statement timeout", "canceling statement due to statement timeout"],
  ["lock timeout", "canceling statement due to lock timeout"],
  ["too many clients", "sorry, too many clients already"],
  ["connection closed", "server closed the connection unexpectedly"],
  ["connection terminated", "terminating connection due to administrator command"],
  ["transaction aborted", "current transaction is aborted, commands ignored until end of transaction block"],
  ["idle-in-transaction", "terminating connection due to idle-in-transaction timeout"],
  ["out of memory", "out of memory for query result"],
  ["disk full", 'could not extend file "base/16384/2619": No space left on device'],
  ["ssl closed", "SSL connection has been closed unexpectedly"],
  ["RLS", 'new row violates row-level security policy for table "reservation"'],
  ["check violation", 'new row for relation "reservation" violates check constraint "reservation_status_check"'],
];

describe("ADDENDUM MAJOR — the coded branch is authored, not heuristically sanitised", () => {
  it("PROOF the heuristic was not enough: most real Postgres text passes straight through it", () => {
    // This is the finding, executed. If a future change to DB_INTERNAL_SIGNS ever made
    // safeDatabaseMessage total, this test would fail and tell the next reader the constraint has
    // changed — which is exactly the signal wanted, not a nuisance.
    const leaked = REAL_DB_MESSAGES.filter(([, m]) => safeDatabaseMessage(m) !== DB_REFUSAL_TEXT);
    expect(leaked.length, `these reach the operator verbatim: ${leaked.map(([n]) => n).join(", ")}`).toBeGreaterThan(0);
    // Named individually so the failure message is useful, not just a count.
    for (const name of ["statement timeout", "too many clients", "connection closed", "transaction aborted"]) {
      const [, msg] = REAL_DB_MESSAGES.find(([n]) => n === name)!;
      expect(safeDatabaseMessage(msg), `${name} is NOT masked by the heuristic`).toBe(msg);
    }
  });

  it("...so the header no longer uses it - the coded branch returns one authored sentence", () => {
    const a = A();
    expect(a).toContain('if (String(eu.code ?? "")) return HEADER_SAVE_REFUSED;');
    expect(a, "the heuristic is gone from this module").not.toContain("safeDatabaseMessage");
    expect(a, "and so is any read of the driver message").not.toMatch(/\.message/);
  });

  it("NONE of those strings can be the returned sentence, because none of them is reachable", () => {
    // The structural form of the guarantee: the only value this branch can return is a constant.
    for (const [name, msg] of REAL_DB_MESSAGES) {
      expect(HEADER_SAVE_REFUSED, `${name} must not be echoed`).not.toContain(msg);
      expect(msg.includes(HEADER_SAVE_REFUSED), `${name}`).toBe(false);
    }
  });

  it("the authored refusal says what happened, what to do, and nothing internal", () => {
    expect(HEADER_SAVE_REFUSED).toContain("Nothing was saved.");
    expect(HEADER_SAVE_REFUSED.toLowerCase()).toContain("reload");
    for (const leak of [
      "timeout", "connection", "transaction", "postgres", "postgrest", "pgrst", "sqlstate",
      "policy", "constraint", "relation", "supabase", "snapshot", "null", "undefined", "socket",
    ]) expect(HEADER_SAVE_REFUSED.toLowerCase(), `leaks "${leak}"`).not.toContain(leak);
  });

  it("it is distinct from the amber sentence - a decision must not read like a lost answer", () => {
    expect(HEADER_SAVE_REFUSED).not.toBe(HEADER_SAVE_UNCONFIRMED);
    expect(HEADER_SAVE_REFUSED, "red states it plainly").toContain("Nothing was saved.");
    expect(HEADER_SAVE_UNCONFIRMED, "amber must never claim that").not.toContain("Nothing was saved.");
    expect(HEADER_SAVE_UNCONFIRMED.toLowerCase()).toContain("cannot confirm");
  });

  it("dropping the allow-list lost nothing: no authored message is reachable on this UPDATE", () => {
    // The justification, asserted from the migrations rather than remembered. If someone later
    // adds a trigger that DOES raise an operator sentence on this table, this test fails and the
    // decision gets revisited instead of silently becoming wrong.
    const mig = (f: string) => readFileSync(join(SRC, "..", "supabase", "migrations", f), "utf8");
    const m70 = mig("0070_partner_payment_return_home.sql");
    // (a) the sole reachable raise is gated on return_home_date CHANGING…
    expect(m70).toContain("if new.return_home_date is distinct from old.return_home_date");
    expect(m70).toContain("raise exception 'RESERVATION_RETURN_HOME_MIXED_UPDATE'");
    // …and this action writes `snapshot` alone, so it cannot move return_home_date.
    expect(A()).toContain(".update({ snapshot: merged })");
    expect(A(), "no other column is ever written by this action").not.toContain("return_home_date");
    // (b) …and even if it fired it is a MACHINE TOKEN, not an operator sentence: no spaces, no
    // punctuation, nothing to read. Masking it costs the operator nothing.
    expect("RESERVATION_RETURN_HOME_MIXED_UPDATE").toMatch(/^[A-Z_]+$/);
    // (c) 0037's archived-edit lock does not cover this table at all.
    const m37 = mig("0037_archived_financial_lock.sql");
    const arr = (m37.match(/array\[([^\]]*)\]/i) ?? [])[1] ?? "";
    expect(arr, "the archived lock covers the child tables, not reservation").not.toMatch(/'reservation'/);
    expect(arr, "non-vacuity: it really does list the child tables").toContain("reservation_cost");
  });
});

describe("ADDENDUM MINOR-2 — the message names the field it belongs to", () => {
  it("every field has a label, and it matches what the operator sees on screen", () => {
    expect(HEADER_FIELD_LABEL.route).toBe("Route");
    expect(HEADER_FIELD_LABEL.flightsArrival).toBe("Arrival flight");
    expect(HEADER_FIELD_LABEL.flightsDeparture).toBe("Departure flight");
    // The same words the <Cell> headings and the aria-labels use — one vocabulary, not two.
    const u = U();
    for (const label of Object.values(HEADER_FIELD_LABEL)) {
      expect(u, `"${label}" must exist on screen for the message to point at`).toContain(label);
    }
    expect(Object.keys(HEADER_FIELD_LABEL).sort()).toEqual([...HEADER_FIELDS].sort());
  });

  it("builds `Route: Saved.`", () => {
    expect(headerFieldMessage("route", HEADER_SAVED)).toBe("Route: Saved.");
    expect(headerFieldMessage("flightsArrival", HEADER_SAVED)).toBe("Arrival flight: Saved.");
    expect(headerFieldMessage("flightsDeparture", HEADER_SAVED)).toBe("Departure flight: Saved.");
  });

  it("labels all THREE tones, not just the happy one", () => {
    for (const field of HEADER_FIELDS) {
      for (const body of [HEADER_SAVED, HEADER_SAVE_REFUSED, HEADER_SAVE_UNCONFIRMED, HEADER_NOT_PERMITTED]) {
        const out = headerFieldMessage(field, body);
        expect(out.startsWith(HEADER_FIELD_LABEL[field] + ": "), `${field} / ${body.slice(0, 24)}`).toBe(true);
        expect(out, "the sentence itself is untouched").toContain(body);
      }
    }
  });

  it("the UI routes all three outcomes through it", () => {
    const u = U();
    expect(u, "refused").toContain("setMsg(headerFieldMessage(field, refusal));");
    expect(u, "saved").toContain("setMsg(headerFieldMessage(field, HEADER_SAVED));");
    expect(u, "unconfirmed").toContain("setMsg(headerFieldMessage(field, HEADER_SAVE_UNCONFIRMED));");
    // No unlabelled setMsg survives except the deliberate clear at the start of a save.
    expect((u.match(/setMsg\(headerFieldMessage\(/g) ?? []).length, "all three").toBe(3);
    expect((u.match(/setMsg\(/g) ?? []).length, "three labelled + one clear").toBe(4);
  });

  it("an unrecognised field degrades to the bare sentence, never a raw state name", () => {
    expect(headerFieldMessage("nope" as never, HEADER_SAVED)).toBe(HEADER_SAVED);
    expect(headerFieldMessage("nope" as never, HEADER_SAVED)).not.toContain("nope");
  });

  it("the queue is untouched - labelling must not have changed the save ordering", () => {
    const u = U();
    expect(u).toContain("chain.current = chain.current.then(() => runSave(field, patch));");
    expect(u).toContain("const chain = useRef<Promise<void>>(Promise.resolve());");
    expect(u, "still no drop-on-busy guard").not.toMatch(/if\s*\(\s*(busy|saving)\s*\)\s*return\s*;/);
    // `field` really is the queued argument, so the label can never describe a different save.
    expect(u).toContain("function save(field: HeaderField, patch:");
    expect(u).toContain("async function runSave(field: HeaderField, patch:");
  });
});
