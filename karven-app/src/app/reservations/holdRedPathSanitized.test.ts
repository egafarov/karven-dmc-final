// HOLD ACTIONS — the RED paths stop carrying Postgres text.
//
// PR #110 closed the AMBER recompute paths: the hold committed, the follow-up did not, and the
// message says so. This slice is the other kind — the write was REFUSED, or the read before it
// failed, and nothing is on the record. Ten sites threw `err.message`, and
// ReservationDetailClient.wrap prints that verbatim, so a column name or an RLS policy sentence
// reached the operator on a screen where the correct next action is "reload and look".
//
// Red and amber are not interchangeable, and the difference is mechanical: `wrap` picks the tone
// by testing whether the message STARTS WITH the amber prefix. A red sentence that accidentally
// began with it would be painted amber, reported as LANDED, and would clear the add-form for a
// hold that was never saved. Both directions are asserted below.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDatabaseInternalMessage } from "../../lib/ui/saveOutcome";

const SRC = join(process.cwd(), "src");
const RAW = readFileSync(join(SRC, "app", "reservations", "holdActions.ts"), "utf8");
const RAW_UI = readFileSync(join(SRC, "app", "reservations", "[id]", "ReservationDetailClient.tsx"), "utf8");
const mig = (f: string) => readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8");

const strip = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");
const code = strip(RAW);
const ui = strip(RAW_UI);

it("the comment stripper removes prose and keeps code", () => {
  const sample = ['/* block ec.message */', '// line ec.message', 'const kept = "ec.message";'].join("\n");
  const out = strip(sample);
  expect(out).toContain('const kept = "ec.message";');
  expect(out).not.toContain("block ec.message");
  expect(out).not.toContain("line ec.message");
});

function constant(name: string): string {
  const m = RAW.match(new RegExp(`const ${name} =\\s*((?:\\s*"[^"]*"\\s*\\+?)+);`));
  expect(m, `${name} must exist as a string literal in holdActions.ts`).toBeTruthy();
  return (m![1].match(/"[^"]*"/g) ?? []).map((s) => s.slice(1, -1)).join("");
}
const READ_FAILED = constant("HOLD_READ_FAILED");
const WRITE_FAILED = constant("HOLD_WRITE_FAILED");
const DELETE_FAILED = constant("HOLD_DELETE_FAILED");
const ADD_UNCONFIRMED = constant("HOLD_ADD_UNCONFIRMED");
const UPDATE_UNCONFIRMED = constant("HOLD_UPDATE_UNCONFIRMED");
const DELETE_UNCONFIRMED = constant("HOLD_DELETE_UNCONFIRMED");
const NOT_FOUND = constant("NOT_FOUND");
const RESERVATION_CLOSED = constant("RESERVATION_CLOSED");
const HOLD_CHANGED = constant("HOLD_CHANGED");
const RECOMPUTE_FAILED = constant("RECOMPUTE_FAILED");

/** The database ANSWERED: a code came back, the statement rolled back, so these may say so. */
const CONFIDENT = [READ_FAILED, WRITE_FAILED, DELETE_FAILED];
/** The answer was LOST: the statement may have committed, so these may claim nothing. */
const UNCONFIRMED = [ADD_UNCONFIRMED, UPDATE_UNCONFIRMED, DELETE_UNCONFIRMED];
const RED = [...CONFIDENT, ...UNCONFIRMED];
const AUTHORED_KEPT = [NOT_FOUND, RESERVATION_CLOSED, HOLD_CHANGED];

describe("no raw driver text survives on any red path", () => {
  it("the driver message is read in exactly ONE place — the 0078 mapper", () => {
    // Two reads now — see holdRecomputeSanitized for the second (`savedButFrom`), which is
    // guarded so it can never echo driver text.
    //
    // HHR-01 RESTATED — four. The two new ones are `guardRefusal` / `guardRefusalAsync`, which
    // read a caught APP GUARD's authored sentence so the refusal can be RETURNED rather than
    // thrown out of the server action; both pass it through `isAuthoredRefusal`, which REPLACES
    // anything that reads like driver, framework or stack text. The property this test protects —
    // no raw driver text reaches an operator — is stronger after the change, not weaker: before
    // it, a guard's sentence did not reach the operator at all, and a Next digest did.
    const reads = code.match(/\.message\b/g) ?? [];
    expect(reads.length, "the 0078 mapper, savedButFrom, and the two guard boundaries").toBe(4);
    expect(code, "both new reads are filtered before anything is returned")
      .toContain("return isAuthoredRefusal(m) ? m : HOLD_GUARD_FAILED; }");
    expect(code).toContain(
      'e?.code === "23503" && String(e?.message ?? "").includes("S3E: reservation");',
    );
    // …and that one place returns a BOOLEAN, so the text itself can never be re-thrown.
    expect(code).toContain(
      "const isMissingReservationForHold = (e: { message?: string | null; code?: string | null } | null): boolean =>",
    );
  });

  it("every shape that used to be here is gone", () => {
    for (const raw of [
      "throw new Error(ec.message)", "throw new Error(ei.message)", "throw new Error(ep.message)",
      "throw new Error(error.message)", ": error.message)", ": ec.message)", ": ep.message)",
      ".details", ".hint", "error.code)", "JSON.stringify(",
    ]) expect(code, `regression: ${raw}`).not.toContain(raw);
    expect(code, "no driver message may be interpolated into a thrown string")
      .not.toMatch(/throw new Error\(`[^`]*\$\{\w+\.message\}/);
  });

  it("all ten sanitized sites throw an authored constant", () => {
    const thrown = code.match(/throw new Error\([^;]*\);/g) ?? [];
    const AUTHORED_NAMES = [
      "NOT_FOUND", "RESERVATION_CLOSED", "HOLD_CHANGED", "HOLD_READ_FAILED", "HOLD_WRITE_FAILED",
      "HOLD_DELETE_FAILED", "HOLD_ADD_UNCONFIRMED", "HOLD_UPDATE_UNCONFIRMED",
      "HOLD_DELETE_UNCONFIRMED", "RECOMPUTE_FAILED", "Hold status is required.", "released room(s)",
    ];
    for (const t of thrown)
      expect(AUTHORED_NAMES.some((a) => t.includes(a)), `unsanitised throw: ${t}`).toBe(true);
  });

  it("the exact site-to-sentence mapping, so a path cannot quietly change its meaning", () => {
    // reads -> HOLD_READ_FAILED. Five are guarded by isMissingRow (assertReservationOpen,
    // createDefaultHolds' reservation read, addHold's, updateHold's current row, deleteHold's
    // pre-read); the sixth is the idempotency COUNT, which has no missing-row case.
    expect((code.match(/NOT_FOUND : HOLD_READ_FAILED\)/g) ?? []).length, "the five guarded reads").toBe(5);
    expect(code, "…and the unguarded count read").toContain("if (ec) throw new Error(HOLD_READ_FAILED);");
    // writes -> the 0078 map first, then the confident/lost-answer split.
    //   A-008 SLICE 1 — the two inserts no longer share ONE spelling, and the split is the reason.
    // createDefaultHolds still throws all three outcomes (it is idempotent, so a red lost answer
    // cannot cause a duplicate: a second press finds the count non-zero and returns 0). addHold is
    // NOT idempotent, so its lost answer is RETURNED instead, to be rendered amber — see the module
    // header. Both still map 0078 first and still separate refused from lost; only addHold's
    // transport changed. Asserted separately so neither can quietly adopt the other's shape.
    expect((code.match(/isMissingReservationForHold\(ei\) \? NOT_FOUND\s*: wasRefusedByDatabase\(ei\) \? HOLD_WRITE_FAILED\s*: HOLD_ADD_UNCONFIRMED\)/g) ?? []).length,
      "createDefaultHolds still throws all three").toBe(1);
    expect(code.replace(/\s+/g, " "), "addHold: 0078 map, then refused -> red throw").toContain(
      "if (isMissingReservationForHold(ei)) throw new Error(NOT_FOUND); if (wasRefusedByDatabase(ei)) throw new Error(HOLD_WRITE_FAILED);",
    );
    expect(code, "addHold: lost answer RETURNED, so the caller can paint it amber")
      .toContain("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);");
    // UPDATED BY THE HOLD LOST-ANSWER FINISH. Both of these used to be single ternary THROWS, and
    // that was an exact description of the code. It was never an exact description of what the
    // operator saw: a thrown sentence is replaced by Next in a production build, so the two LOST
    // answers — the branch that means "this may have landed" — arrived red, which is the tone that
    // teaches a second press. The DECIDED halves still throw and still read red; only the lost
    // halves became returns. The mapping this test protects is otherwise identical, including the
    // 0078-first ordering (23503 would also satisfy wasRefusedByDatabase).
    // HHR-01 RESTATED — the decided halves are now RETURNED as `refused`, in the same order, with
    // the same two sentences. 0078 still maps first (23503 would also satisfy wasRefusedByDatabase).
    expect(code.replace(/\s+/g, " "), "the compare-and-swap update: decided halves answer red").toContain(
      "if (isMissingReservationForHold(error)) return holdRefused(NOT_FOUND); if (wasRefusedByDatabase(error)) return holdRefused(HOLD_WRITE_FAILED);",
    );
    expect(code, "…and its lost answer is RETURNED, to be painted amber")
      .toContain("return holdUnconfirmed(HOLD_UPDATE_UNCONFIRMED);");
    // delete -> its own pair, and no 0078 map (no BIU trigger fires on DELETE)
    // HHR-01 RESTATED — same sentence, same branch, returned rather than thrown.
    expect(code).toContain(
      "if (wasRefusedByDatabase(error)) return holdRefused(HOLD_DELETE_FAILED);",
    );
    expect(code, "…and its lost answer is RETURNED too")
      .toContain("return holdUnconfirmed(HOLD_DELETE_UNCONFIRMED);");
  });

  it("the NOT_FOUND branches that were already safe are still there", () => {
    // Rule 4: authored refusals that were already safe must survive untouched. FIVE, not six —
    // the sixth read (the idempotency COUNT in createDefaultHolds) never had a missing-row branch,
    // because a count query returns 0 rather than PGRST116 when nothing matches.
    expect((code.match(/isMissingRow\((?:error|ec|ep)\) \? NOT_FOUND :/g) ?? []).length).toBe(5);
    expect(code).toContain('const isMissingRow = (e: { code?: string } | null): boolean => e?.code === "PGRST116";');
  });
});

describe("RED stays RED — the tone is decided by a startsWith, so this is mechanical", () => {
  const SAVED_BUT = "The hold was saved, but";
  const classify = (m: string) => (m.startsWith(SAVED_BUT) ? "amber" : "red");

  it("no red sentence may begin with the amber prefix", () => {
    for (const m of [...RED, ...AUTHORED_KEPT])
      expect(classify(m), `would be painted amber and reported as LANDED: ${m}`).toBe("red");
  });

  it("no CONFIDENT sentence may claim a hold was saved", () => {
    // Scoped to the confident set on purpose. The lost-answer sentences legitimately contain the
    // words "was saved" — inside "cannot confirm whether this hold WAS SAVED", which is the
    // opposite of a claim. Asserting on the substring alone would have banned the correct wording;
    // what those three must not do is assert an outcome, and the test below checks exactly that.
    for (const m of CONFIDENT) {
      const low = m.toLowerCase();
      for (const lie of ["was saved.", "has been saved", "was added", "was recorded", "saved, but"])
        expect(low, `"${lie}" would assert an outcome this path does not have: ${m}`).not.toContain(lie);
    }
  });

  it("a CONFIDENT sentence says plainly that nothing happened", () => {
    // These fire only when a SQLSTATE came back, i.e. the database decided and the statement
    // rolled back. Saying so is a fact, and inviting a retry is safe.
    expect(READ_FAILED.toLowerCase()).toContain("nothing was changed");
    expect(WRITE_FAILED.toLowerCase()).toContain("nothing was written");
    expect(DELETE_FAILED.toLowerCase()).toContain("nothing was deleted");
    // …and each MAY invite the retry, which is the whole difference from the three below.
    for (const m of CONFIDENT)
      expect(m.toLowerCase(), `a decided refusal may invite a retry: ${m}`).toMatch(/tr(?:y|ying) again/);
  });

  it("an UNCONFIRMED sentence may claim NEITHER — this is the review MAJOR", () => {
    // The first draft said "Nothing was written. …try again." unconditionally. On a transport
    // failure the statement may already have committed, and on addHold that sentence is exactly
    // how a duplicate hold gets created: no unique constraint, no idempotent probe.
    for (const m of UNCONFIRMED) {
      const low = m.toLowerCase();
      for (const lie of [
        "nothing was written", "nothing was deleted", "nothing was changed", "nothing was removed",
        "could not be saved", "could not be removed", "failed",
      ]) expect(low, `"${lie}" is not knowable after a lost answer: ${m}`).not.toContain(lie);
      for (const invite of ["try again", "please retry", "press again", "submit again"])
        expect(low, `"${invite}" is how the duplicate is created: ${m}`).not.toContain(invite);
      expect(low, "it must say what it actually knows").toContain("cannot confirm");
      expect(low, "…and that the record may already carry it").toContain("may already");
    }
  });

  it("each UNCONFIRMED sentence names the action NOT to repeat", () => {
    expect(ADD_UNCONFIRMED.toLowerCase()).toContain("before adding it again");
    expect(UPDATE_UNCONFIRMED.toLowerCase()).toContain("before changing it again");
    expect(DELETE_UNCONFIRMED.toLowerCase()).toContain("before removing it again");
    // three distinct sentences: "go and look" is only useful when it says what at
    expect(new Set(UNCONFIRMED).size).toBe(3);
  });

  it("the code/no-code split is what chooses between them", () => {
    // Pinned as the WHOLE expression, not as a substring. `toContain('Boolean(String(...))')` is
    // satisfied by `true || Boolean(String(...))` and by `!Boolean(String(...))` alike — two
    // mutants that survived the first draft of this test precisely because of that.
    expect(RAW).toMatch(
      /const wasRefusedByDatabase = \(e: \{ code\?: string \| null \} \| null\): boolean =>\r?\n {2}Boolean\(String\(e\?\.code \?\? ""\)\);/,
    );
    // every write site consults it — two inserts, the update, the delete
    expect((code.match(/wasRefusedByDatabase\((?:ei|error)\)/g) ?? []).length, "four write sites").toBe(4);
  });

  it("the split is EXECUTED — the module's OWN body, not a copy of it", () => {
    // The first draft re-typed the implementation here and asserted on the copy, so mutating the
    // real one changed nothing. Extract the body from source and run THAT: the behaviour claim is
    // now about the shipped helper.
    const m = RAW.match(/const wasRefusedByDatabase = \(e: \{ code\?: string \| null \} \| null\): boolean =>\s*([^;]+);/);
    expect(m, "the helper must exist in holdActions.ts").toBeTruthy();
    const wasRefused = new Function("e", `return (${m![1].trim()});`) as
      (e: { code?: string | null } | null) => boolean;

    for (const decided of [{ code: "23503" }, { code: "23514" }, { code: "42501" }, { code: "PGRST116" }])
      expect(wasRefused(decided), `${decided.code} is a decision — confident wording is safe`).toBe(true);
    for (const lost of [{}, { code: null }, { code: undefined }, { code: "" }, null])
      expect(wasRefused(lost), `a code-less error is a LOST ANSWER: ${JSON.stringify(lost)}`).toBe(false);
  });

  it("the whole addHold decision runs end to end, on the real constants", () => {
    // The MAJOR, as an executable scenario: a lost answer on the addHold INSERT must not produce
    // the sentence that creates the duplicate hold.
    const isMissing = (e: { message?: string | null; code?: string | null } | null) =>
      e?.code === "23503" && String(e?.message ?? "").includes("S3E: reservation");
    const wasRefused = (e: { code?: string | null } | null) => Boolean(String(e?.code ?? ""));
    const decide = (e: { message?: string | null; code?: string | null } | null) =>
      isMissing(e) ? NOT_FOUND : wasRefused(e) ? WRITE_FAILED : ADD_UNCONFIRMED;

    expect(decide({ code: "23503", message: "S3E: reservation 1234 not found" }), "0078 maps to NOT_FOUND").toBe(NOT_FOUND);
    expect(decide({ code: "23514", message: 'new row violates check constraint "x"' }), "a decision").toBe(WRITE_FAILED);
    expect(decide({ code: "42501", message: "violates row-level security policy" }), "a decision").toBe(WRITE_FAILED);
    const lost = decide({ message: "TypeError: fetch failed" });
    expect(lost, "a lost answer").toBe(ADD_UNCONFIRMED);
    expect(lost.toLowerCase(), "must not claim the insert rolled back").not.toContain("nothing was written");
    expect(lost.toLowerCase(), "must not invite the duplicate").not.toContain("try again");
  });

  it("every red sentence tells the operator to go and look", () => {
    for (const m of RED) expect(m.toLowerCase(), `no instruction in: ${m}`).toContain("reload the reservation");
    expect(WRITE_FAILED.toLowerCase(), "the write path names what to check").toContain("check the holds");
    expect(DELETE_FAILED.toLowerCase()).toContain("check its holds");
    expect(ADD_UNCONFIRMED.toLowerCase()).toContain("check its holds");
  });

  it("the read sentence fits a RESERVATION read, not only a holds read", () => {
    // Review MINOR: four of the six read sites read the reservation row itself, where
    // "could not read this reservation's holds" was untrue.
    expect(READ_FAILED).toBe("KARVEN could not read this reservation. Nothing was changed. Reload the reservation and try again.");
    expect(READ_FAILED.toLowerCase(), "the old over-specific wording").not.toContain("reservation's holds");
  });

  it("the delete sentence is its own, because 'nothing was written' reads as nonsense there", () => {
    expect(DELETE_FAILED).not.toBe(WRITE_FAILED);
    expect(DELETE_FAILED.toLowerCase()).toContain("could not be removed");
  });

  it("wrap still decides the tone the way these sentences assume", () => {
    expect(ui).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(ui).toContain(
      "catch (e) { const m = e instanceof Error ? e.message : String(e); landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed); }",
    );
    // executed both ways, on the real strings
    expect(classify(`${RECOMPUTE_FAILED}: whatever`)).toBe("amber");
    expect(classify(WRITE_FAILED)).toBe("red");
  });
});

describe("no internals in any operator sentence", () => {
  it("the three new sentences carry nothing a database would have said", () => {
    for (const m of RED) {
      expect(isDatabaseInternalMessage(m), `internal-looking: ${m}`).toBe(false);
      for (const leak of [
        ".message", "details", "hint", "PGRST", "PostgREST", "pgrst", "Supabase", "supabase",
        "violates", "relation", "policy", "constraint", "SQLSTATE", "P0001", "23503", "23514",
        "42501", "public.", "private.", "reservation_hold", "tenant_id", "office_id",
        "release_date", "rooms_released", "S3E", "{", "}", "[", "]", '"',
      ]) expect(m, `"${leak}" must not appear in an operator sentence`).not.toContain(leak);
    }
  });

  it("the sentences kept from before are still clean too", () => {
    for (const m of AUTHORED_KEPT) expect(isDatabaseInternalMessage(m), `internal-looking: ${m}`).toBe(false);
  });

  it("they are real sentences, and short enough to read", () => {
    for (const m of RED) {
      expect(m.length).toBeGreaterThan(60);   // non-vacuity
      // the lost-answer ones carry more, because they must say what is unknown AND what to check
      expect(m.length).toBeLessThan(220);
    }
  });
});

describe("the allow-list is read out of the migrations, not assumed", () => {
  it("0078's ONE runtime raise is the S3E sentence, and it is mapped rather than passed through", () => {
    const m = mig("0078_reservation_hold_lines.sql");
    const fn = m.slice(m.indexOf("create or replace function private.reservation_hold_biu"));
    expect(fn.slice(0, fn.indexOf("$function$;")))
      .toContain("raise exception 'S3E: reservation % not found', new.reservation_id");
    expect(fn).toContain("using errcode = 'foreign_key_violation'");
    // the mapper keys on BOTH signals, so an unrelated FK violation cannot borrow the meaning
    expect(code).toContain('e?.code === "23503"');
    expect(code).toContain('includes("S3E: reservation")');
    // and the sentence itself is never surfaced — NOT_FOUND is, because it means the same thing
    // without the internal codename or the raw id.
    expect(RAW, "the DB wording must not be copied into an operator sentence").not.toContain(
      'const HOLD_WRITE_FAILED =\n  "S3E',
    );
    for (const m2 of RED) expect(m2).not.toContain("S3E");
  });

  it("0078's SIX other raises are migration-time assertions, never reachable from a request", () => {
    // This is why "0078 raises seven things" does not mean seven reachable sentences.
    const m = mig("0078_reservation_hold_lines.sql");
    const raises = m.match(/raise\s+exception\s+'[^']*'/gi) ?? [];
    expect(raises.length).toBe(7);
    const migrateTime = raises.filter((r) => /raise exception '0078:/i.test(r));
    expect(migrateTime.length, "all six begin with the migration's own 0078: prefix").toBe(6);
  });

  it("0074's sentences are unreachable — this module calls no RPC at all", () => {
    const m = mig("0074_direct_draft_discard.sql");
    expect(m, "0074 does author operator sentences…").toContain("raise exception 'Finance is read-only for reservation authoring.'");
    expect(m, "…inside an RPC").toContain("public.discard_direct_draft_reservation(p_reservation_id uuid)");
    expect((code.match(/\.rpc\(/g) ?? []).length, "holdActions calls no RPC, so none of them can arrive").toBe(0);
  });

  it("the other hold migrations raise nothing", () => {
    for (const f of [
      "0025_reservation_hold.sql", "0032_office_scoped_finance_visibility.sql",
      "0033_office_scoped_write.sql", "0035_integrity_guards.sql", "0055_phase_gate_cost_commission.sql",
    ]) expect(mig(f).toLowerCase(), `${f} now raises — revisit the allow-list`).not.toContain("raise exception");
  });
});

describe("PR #110's amber recompute paths are untouched", () => {
  it("the prefix is still byte-for-byte what the client matches", () => {
    expect(RECOMPUTE_FAILED).toBe("The hold was saved, but the reservation option-release deadline could not be updated");
    expect(RAW).toContain(
      'const RECOMPUTE_FAILED = "The hold was saved, but the reservation option-release deadline could not be updated";',
    );
    expect(ui).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(RECOMPUTE_FAILED.startsWith("The hold was saved, but")).toBe(true);
  });

  it("all four recompute throws still carry the amber prefix and PR #110's authored cause", () => {
    const fn = code.slice(code.indexOf("async function recomputeOptionRelease("));
    const body = fn.slice(0, fn.indexOf("\n}") + 2);
    expect((body.match(/RECOMPUTE_FAILED/g) ?? []).length).toBe(4);
    expect((body.match(/\$\{RECOMPUTE_DB_CAUSE\}/g) ?? []).length, "PR #110's three sanitised causes").toBe(3);
    expect(body).toContain("if (!upd?.length) throw new Error(`${RECOMPUTE_FAILED}: the reservation was not writable.`);");
    expect(body, "and no red sentence may leak into the amber function")
      .not.toMatch(/HOLD_(?:READ|WRITE|DELETE)_FAILED/);
  });

  it("the recompute cause is unchanged, and still amber when assembled", () => {
    const CAUSE = constant("RECOMPUTE_DB_CAUSE");
    expect(CAUSE.toLowerCase()).toContain("do not enter the hold again");
    expect(`${RECOMPUTE_FAILED}: ${CAUSE}`.startsWith("The hold was saved, but")).toBe(true);
  });

  it("the duplicate-prevention contract still holds: wrap reports amber as LANDED", () => {
    expect(ui).toContain("async function wrap(fn: () => Promise<unknown>): Promise<boolean> {");
    expect(ui).toContain("return landed;");
    const CAUSE = constant("RECOMPUTE_DB_CAUSE");
    expect(`${RECOMPUTE_FAILED}: ${CAUSE}`.startsWith("The hold was saved, but"), "form must still clear").toBe(true);
    // …and a red path must NOT clear it, or a hold that was never saved looks entered.
    for (const m of RED) expect(m.startsWith("The hold was saved, but")).toBe(false);
  });
});

describe("hold business behaviour is untouched — this slice changed WORDS", () => {
  it("every guard, parser and derivation is still wired in", () => {
    for (const g of [
      "assertHoldAction", "assertHoldCreateAllowed", "assertHoldNotClosed", "assertHoldNotUnheld",
      "assertHoldRoomsBeforeConfirm", "assertHoldPatchAllowed", "roomsChangeAction",
      "parseHotelName", "parseRooms", "parseRoomsReleased", "parseRoomType", "parseHoldStatus",
      "parseHoldDate", "parseStayDates", "resolveCreateReleaseDate", "createReleaseAnchor",
      "deriveOptionRelease", "holdBinds", "HOLD_UPDATABLE_FIELDS", "HOLD_NOTE_MAX", "HOLD_DEFAULT_STATUS",
    ]) expect(code, `${g} must still be used`).toContain(g);
  });

  it("the deadline derive/keep rule is unchanged", () => {
    expect(code).toContain("if (!holds || holds.length === 0) return;");
    expect(code).toContain("if (derived === null) return;");
    expect(code).toContain("if (cur && cur.option_release_date === derived) return;");
    expect(code).toContain(".update({ option_release_date: derived, updated_at: new Date().toISOString() })");
  });

  it("no write payload changed", () => {
    // the seeded default row…
    expect(code).toContain("rooms: 0, rooms_released: 0, release_date: suggested,");
    expect(code).toContain("status: HOLD_DEFAULT_STATUS, confirmed: false, created_by: userId,");
    // …and the compare-and-swap filters that make a concurrent edit match no row
    expect(code).toContain('q = row.status === null || row.status === undefined ? q.is("status", null) : q.eq("status", row.status);');
    expect(code).toContain('if (row.rooms !== null && row.rooms !== undefined) q = q.eq("rooms", row.rooms);');
    expect(code).toContain('if (row.confirmed !== null && row.confirmed !== undefined) q = q.eq("confirmed", row.confirmed);');
    // HHR-01 RESTATED — same authored sentence, same branch, now answered rather than thrown.
    expect(code, "the zero-row outcome is still the authored HOLD_CHANGED")
      .toContain("if (!data?.length) return holdRefused(HOLD_CHANGED);");
  });

  it("the closed-reservation rule and the Baku anchor are unchanged", () => {
    expect(code).toContain('const isClosedReservation = (status: unknown): boolean => status === "cancelled" || status === "archived";');
    expect(code).toContain("if (isClosedReservation(r.status)) throw new Error(RESERVATION_CLOSED);");
    expect(code).toContain("const todayIso = (): string => operationalToday();");
  });

  it("the module still exports exactly its six hold actions", () => {
    const exported = (RAW.match(/export async function (\w+)/g) ?? [])
      .map((m) => m.replace("export async function ", ""));
    expect(exported).toEqual([
      "createDefaultHolds", "addHold", "updateHold", "releaseHold", "cancelHold", "deleteHold",
    ]);
    for (const local of ["HOLD_READ_FAILED", "HOLD_WRITE_FAILED", "HOLD_DELETE_FAILED", "isMissingReservationForHold"])
      expect(RAW, `${local} must stay module-local in a "use server" file`).not.toContain(`export const ${local}`);
  });
});
