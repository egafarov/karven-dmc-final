import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Source-pin the S3e-2 structural guarantees: hotel-hold authorization is APP-ONLY.
// It adds PURE guards (lib/reservation/holdGuards.ts) that every hold server action must call,
// it does NOT touch the database — no migration, no policy change, no grant change. DB-level RLS
// tightening for reservation_hold is deliberately DEFERRED to a future backup-gated 0079.

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const migrations = () =>
  readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));

describe("S3e-2 structural guard — app-only hold guards, ZERO migrations", () => {
  it("S3e-2 adds NO database migration — migration count for this slice is 0", () => {
    const migs = migrations();
    for (const f of migs) {
      expect(f, `unexpected S3e-2 migration ${f}`).not.toMatch(/s3e[_-]?2|hold[_-]?guard|hold[_-]?rls/i);
    }
    // S3e-1 stopped at 0078 and S3e-2 adds nothing on top. A LATER slice may legitimately add
    // 0079+, but it must be registered here against its owning slice — an unregistered migration
    // above 0078 fails this guard, which is exactly "S3e-2 migration count = 0".
    const above78 = migs.filter((f) => (parseInt(f.slice(0, 4), 10) || 0) > 78).sort();
    expect(above78, "register the new migration and its owning slice in this guard").toEqual([
      "0079_partner_catalogue_lockdown.sql", // PCL-01 — partner catalogue RLS. NOT S3e-2.
      "0080_partner_binding_visibility.sql", // PCL-02 — partner binding visibility. NOT S3e-2.
      "0081_itinerary_readview_anon_revoke.sql", // SEC-01 — anon EXECUTE revoke. NOT S3e-2.
      "0082_old_write_rpcs_anon_revoke.sql", // SEC-02 — anon revoke, four write RPCs. NOT S3e-2.
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT S3e-2.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT S3e-2.
    ]);
    // The ceiling assertion is retired in favour of the register above: it said the same thing
    // less precisely, and it is the half that cannot survive ANY legitimate migration — which the
    // comment above it already anticipated. The register still fails on an unnamed 0079+.
    const highest = Math.max(...migs.map((f) => parseInt(f.slice(0, 4), 10) || 0));
    expect(highest, "S3e-2 must not raise the ceiling beyond the highest registered migration")
      .toBe(Math.max(...above78.map((f) => parseInt(f.slice(0, 4), 10))));
  });

  it("holdGuards.ts is PURE — no supabase, no server/client directive, no DB write, no React", () => {
    const src = read("lib", "reservation", "holdGuards.ts");
    for (const forbidden of ["supabase", "createClient", "use server", "use client", 'from "react"',
      ".insert(", ".update(", ".upsert(", ".delete(", "revalidatePath"]) {
      expect(src.toLowerCase(), `holdGuards.ts must not contain "${forbidden}"`).not.toContain(forbidden.toLowerCase());
    }
    // The same purity applies to the rules module the guards and the UI share.
    const holds = read("lib", "reservation", "holds.ts");
    for (const forbidden of ["supabase", "use server", "use client", ".insert(", ".update("]) {
      expect(holds, `holds.ts must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });

  it("EVERY hold write action goes through the app guards (no ungated write path)", () => {
    const src = read("app", "reservations", "holdActions.ts");
    expect(src).toContain('import { revalidatePath }');
    // one guard call per exported write action: create / add / update / delete
    expect((src.match(/assertHoldAction\(role, "create"\)/g) ?? []).length).toBe(1); // createDefaultHolds
    expect(src).toContain('assertHoldAction(role, "delete")');                       // deleteHold
    expect(src).toContain("assertHoldPatchAllowed(role, requested)");                // updateHold (field-level)
    // addHold runs the FIELD matrix too, not a bare `create`: an explicit deadline is an `extend`
    // and a released/cancelled birth status is a `release`/`cancel`. Guarding only `create` made
    // "+ Add hold" a way around the matrix — a Regular could pick any deadline and roll it up.
    expect(src).toContain("assertHoldCreateAllowed(role, input);");                  // addHold (field-level)
    const add = src.slice(src.indexOf("export async function addHold"), src.indexOf("export async function updateHold"));
    expect(add, "addHold must not fall back to the bare create right").not.toContain('assertHoldAction(role, "create")');
    // …and the deadline ANCHOR is gated as well. check_in is an ordinary `edit` field, but on the
    // CREATE path it FEEDS the suggested deadline (anchor − lead days), so checkIn = target + 30d
    // handed a Regular the very date it is refused on an edit — and 0079 cannot close that, because
    // `regular` sits INSIDE the DB manage scope. The regex pins the ARGUMENT, not merely the call:
    // handing the raw `checkIn` back to resolveCreateReleaseDate re-opens the escalation and fails.
    expect(add, "the suggested deadline must anchor on the ROLE-GATED check-in, never the raw one")
      .toMatch(/resolveCreateReleaseDate\(\s*input\.releaseDate,\s*createReleaseAnchor\(role,\s*checkIn\)/);
    expect(src, "createReleaseAnchor must actually be imported").toContain("createReleaseAnchor,");
    // The check_in COLUMN is still written exactly as supplied — what is withheld is the deadline
    // anchor, never the stay dates a Regular must be able to record.
    expect(add, "withholding the anchor must not withhold the stay dates").toContain("check_in: checkIn,");
    // release/cancel are NOT separate raw writes — they delegate to the gated updateHold.
    expect(src).toContain('await updateHold(id, reservationId, { status: "released" })');
    expect(src).toContain('await updateHold(id, reservationId, { status: "cancelled" })');
    // The exported write surface is EXACTLY these six: createDefaultHolds, addHold, updateHold,
    // releaseHold, cancelHold, deleteHold. releaseHold/cancelHold deliberately carry no guard of
    // their own — they delegate to the gated updateHold (pinned two lines above), so the matrix
    // still runs. A SEVENTH export breaks this count and forces its author to register a gate here.
    const exported = (src.match(/export async function \w+/g) ?? []).length;
    expect(exported, "a new exported hold action must be given a gate and registered in this guard").toBe(6);
  });

  it("a released/cancelled hold can only be changed by whoever could have closed it", () => {
    const src = read("app", "reservations", "holdActions.ts");
    // BOUNDED to updateHold — an open-ended slice would span releaseHold/cancelHold/deleteHold too
    // and could pass on a string that lives in a different function.
    const fn = src.slice(src.indexOf("export async function updateHold"),
      src.indexOf("export async function releaseHold"));
    expect(fn.length, "the updateHold slice must be bounded and non-empty").toBeGreaterThan(200);
    expect(fn, "the slice must stop before releaseHold").not.toContain("export async function releaseHold");
    // assertHoldPatchAllowed cannot see the row, so updateHold re-checks the CURRENT status:
    // without this a `regular` could undo a Supervisor's release with { status: "held" }
    // (classified as `edit`). The rule itself is unit-tested behaviourally in holdGuards.test.ts;
    // this pin only proves the action still CALLS it, with the row's own status.
    // HHR-01 RESTATED — the guard, its argument and its position are all unchanged; only its
    // refusal is now carried out of the action as a value (`guardRefusal`) rather than thrown,
    // because a thrown sentence is replaced by Next with a digest in a production build.
    expect(fn).toContain("guardRefusal(() => assertHoldNotClosed(role, row.status))");
    expect(src).toContain("assertHoldNotClosed");   // and that it is actually imported
    // …and it must run BEFORE the write, not merely appear somewhere in the function
    expect(fn.indexOf("guardRefusal(() => assertHoldNotClosed(role, row.status))"),
      "the closed-hold check must precede the update").toBeLessThan(fn.indexOf(".update(clean)"));
    expect(fn.indexOf(".update(clean)"), "the update call must exist to order against").toBeGreaterThan(0);
    // …and its refusal must actually stop the write, not merely be recorded.
    expect(fn, "the carried refusal short-circuits the action").toContain("if (closed) return holdRefused(closed);");
    // the ROW decides which reservation is recomputed — never the caller-supplied argument
    expect(fn).toContain('.select("reservation_id, rooms, rooms_released, check_in, check_out, status, confirmed")');
    expect(fn).toContain("if (reservationId && ownerId && ownerId !== reservationId) return holdRefused(NOT_FOUND);");
    expect(fn).toContain("await recomputeOptionRelease(supabase, target);");
    // a blank status must not silently coerce to the default and un-confirm a held hold
    expect(fn).toContain("return holdRefused(HOLD_STATUS_REQUIRED);");
    expect(src, "…and that constant is the same sentence it always was")
      .toContain('const HOLD_STATUS_REQUIRED = "Hold status is required.";');
  });

  it("status and confirmed can never be written into disagreement", () => {
    const src = read("app", "reservations", "holdActions.ts");
    const fn = src.slice(src.indexOf("function normalizeHoldState"), src.indexOf("type Stay"));
    // status present → confirmed is DERIVED from it, whatever the caller also sent
    expect(fn).toContain("out.confirmed = out.status === \"held\";");
    expect(fn).toContain('} else if ("confirmed" in patch) {');
    expect(fn).not.toContain('if (!("confirmed" in patch)) out.confirmed');
    // …AND on the CREATE path, which is where the disagreement was actually writable: addHold
    // resolved `confirmed` from the caller independently of the resolved status, so
    // {status:'held', confirmed:false} inserted verbatim — a row that BINDS the deadline while the
    // UI chip reads "Waiting". Pinning only normalizeHoldState left the real hole untested.
    const add = src.slice(src.indexOf("export async function addHold"), src.indexOf("export async function updateHold"));
    expect(add).toContain('const confirmed = status === "held";');
    expect(add, "confirmed must never be taken from the caller on create").not.toContain("!!input.confirmed");
  });

  it("the reservation-level deadline editor carries the same Supervisor+ gate as a hold deadline", () => {
    const src = read("app", "reservations", "costActions.ts");
    const start = src.indexOf("export async function setOptionReleaseDate");
    expect(start, "setOptionReleaseDate must exist in costActions").toBeGreaterThan(0);
    // BOUND the slice at the next exported action. setOptionReleaseDate is currently the LAST
    // function in the file, so an unbounded slice happens to work today — and would silently start
    // reading a NEIGHBOUR's body the moment anything is appended below it, letting that neighbour's
    // guard satisfy every pin here while setOptionReleaseDate itself quietly lost them.
    const next = src.indexOf("export async function", start + 1);
    const fn = src.slice(start, next === -1 ? src.length : next);
    expect(fn.length, "the slice must be bounded and non-empty").toBeGreaterThan(200);
    expect(fn).toContain('assertHoldAction(role, "extend");');
    // The import is pinned by SHAPE, not as one exact line: the guard must keep coming from
    // holdGuards, but a second named import beside it is not a regression.
    expect(src).toMatch(/import \{[^}]*\bassertHoldAction\b[^}]*\} from "@\/lib\/reservation\/holdGuards";/);
    // …and the date is validated exactly like the per-hold deadline: blank → null (clearing stays
    // deliberate and possible), garbage → a readable message instead of a raw Postgres
    // "invalid input syntax for type date" reaching the screen.
    expect(fn).toContain('const clean = parseHoldDate(date, "Release date");');
    expect(fn, "the validated value must be what is written").toContain("option_release_date: clean");
    expect(fn, "a write RLS filtered out must not read as success")
      .toContain('if (!data?.length) throw new Error("Not found or not permitted.");');
  });

  it("the app matrix is the owner matrix — finance READ-ONLY, Supervisor+ lifecycle, Admin/Master delete", () => {
    const src = read("lib", "reservation", "holdGuards.ts");
    expect(src).toContain('HOLD_READ_ONLY_ROLES');
    expect(src).toContain('Object.freeze(["finance"] as const)');
    // finance appears ONLY as a read-only role, never inside an action allow-list
    const matrix = src.slice(src.indexOf("HOLD_ACTION_ROLES"), src.indexOf("HOLD_READ_ONLY_ROLES"));
    expect(matrix, "finance must not appear in any hold action allow-list").not.toContain("finance");
    // regex, not a substring: the rule must hold whatever the formatter does to the whitespace
    expect(matrix).toMatch(/delete:\s*Object\.freeze\(\["admin",\s*"master"\]\)/);
  });

  it("the DATABASE is untouched by S3e-2 — RLS stays as it is, 0079 is deferred", () => {
    // policySpec pins LIVE DB reality. reservation_hold must still read/write via can_see:
    // changing it here without a migration would make the spec lie about production.
    const policy = read("lib", "db", "policySpec.ts");
    expect(policy).toContain('{ table: "reservation_hold", select: "can_see", write: "can_see" }');
    // the money-write spec records that the gate is now an APP gate, with the DB target unchanged
    const money = read("lib", "db", "moneyWriteSpec.ts");
    // BOUND the slice at this entry's own terminator. A fixed-width window overruns the
    // reservation_hold entry (~300 chars) into the NEXT table, so a neighbour's `appGate` or
    // `currentDbWrite` could satisfy these pins while reservation_hold itself said something else.
    const start = money.indexOf('table: "reservation_hold"');
    expect(start, "the reservation_hold entry must exist in the money-write spec").toBeGreaterThan(0);
    const row = money.slice(start, money.indexOf("\n  },", start));
    expect(row.length, "the reservation_hold slice must be bounded and non-empty").toBeGreaterThan(200);
    expect(row, "the slice must not spill into the next table entry").not.toContain("table: \"reservation_segment\"");
    expect(row).toContain('appGate: "holdGuards"');
    expect(row).toContain('currentDbWrite: "can_see"');
    expect(row).toContain("INSERT: \"keep_current\"");
    // no DDL smuggled into application code
    for (const f of [read("app", "reservations", "holdActions.ts"), read("lib", "reservation", "holdGuards.ts")]) {
      for (const ddl of ["CREATE POLICY", "ALTER POLICY", "DROP POLICY", "ALTER TABLE", "GRANT ", "REVOKE "]) {
        expect(f, `application code must not contain "${ddl}"`).not.toContain(ddl);
      }
    }
  });

  it("recomputeOptionRelease can NEVER overwrite a manual deadline with null", () => {
    const src = read("app", "reservations", "holdActions.ts");
    const fn = src.slice(src.indexOf("async function recomputeOptionRelease"), src.indexOf("type CurrentHold"));
    expect(fn).toContain("if (!holds || holds.length === 0) return;");   // no holds → keep manual date
    expect(fn).toContain("if (derived === null) return;");               // nothing binds → keep manual date
    // the ONLY update in this function writes the DERIVED value, never a bare null
    expect(fn).toContain("update({ option_release_date: derived");
    expect(fn).not.toContain("option_release_date: null");
    // …and BOTH early returns must come BEFORE that update. Containing the guards is not enough:
    // an update placed above them is exactly the reported bug — a hand-entered deadline erased
    // because no hold binds one. Order is the property; the strings alone are not.
    const upd = fn.indexOf("update({ option_release_date: derived");
    expect(upd, "the derived update must exist to order against").toBeGreaterThan(0);
    expect(fn.indexOf("if (!holds || holds.length === 0) return;"),
      "the no-holds guard must precede the update").toBeLessThan(upd);
    expect(fn.indexOf("if (derived === null) return;"),
      "the nothing-binds guard must precede the update").toBeLessThan(upd);
    // A failed read must NOT be swallowed — silently skipping the recompute would report success
    // while leaving a stale deadline. But every caller reaches here AFTER its own write committed
    // (server actions are not transactional), so EVERY message must say the hold WAS saved:
    // a bare "failed" makes the user press "+ Add hold" again and duplicate the row.
    expect((fn.match(/RECOMPUTE_FAILED/g) ?? []).length).toBe(4);
    // The rule here is "surfaced, never swallowed" — NOT "surfaced as Postgres text". The error
    // sanitation slice kept every throw and replaced only the appended cause, because `wrap` prints
    // this message verbatim and the raw suffix put a column name on the one line an operator is
    // told to trust. Pinning the old spelling would have made that fix look like a regression.
    for (const e of ["eh", "er", "eu"])
      expect(fn, `${e} must be surfaced, never swallowed`)
        .toContain("if (" + e + ") throw new Error(`${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`)");
    expect(fn, "and no driver message may be appended to the prefix again")
      .not.toMatch(/RECOMPUTE_FAILED\}:\s*\$\{\w+\.message\}/);
    // The FOURTH failure has no error object to surface: an UPDATE that RLS filters out comes back
    // SUCCESSFUL with zero rows. Without this the action reports the hold saved and quietly keeps
    // the stale deadline — the same wrong-date outcome as a swallowed error, minus the error.
    expect(fn, "a zero-row update must fail loudly, not silently keep the stale deadline")
      .toContain("if (!upd?.length) throw new Error(`${RECOMPUTE_FAILED}: the reservation was not writable.`);");
    expect(fn.indexOf("if (!upd?.length)"), "the zero-row check must follow the update it inspects")
      .toBeGreaterThan(upd);
    expect(src).toContain('const RECOMPUTE_FAILED = "The hold was saved, but the reservation option-release deadline could not be updated"');
  });

  it("a committed hold ALWAYS refreshes the screen — even when the recompute that follows throws", () => {
    const src = read("app", "reservations", "holdActions.ts");
    // Server actions are NOT transactional. By the time recomputeOptionRelease runs, each of these
    // three actions has already COMMITTED its row — and that helper throws on four distinct
    // failures. While the two revalidatePath calls sat BELOW the await, any of those four skipped
    // them both: the user read "The hold was saved…" beside a table that still did not show the
    // row, and entered it a second time. That duplicate is the very outcome the message exists to
    // prevent, and there is no unique constraint on (reservation, hotel, room_type) to catch it.
    const calls = src.match(/await recomputeOptionRelease\(supabase, \w+\);/g) ?? [];
    expect(calls.length, "addHold, updateHold and deleteHold must each recompute").toBe(3);
    // …and every one of them must sit in a try whose `finally` revalidates BOTH paths.
    //
    // UPDATED BY THE A-008 HOLD TRANSPORT SLICE. This used to match try/FINALLY with no catch
    // between them, and said so: "the failure must still reach the user". It still must — but it
    // now reaches them as a RETURNED outcome instead of a thrown one, because a thrown sentence is
    // replaced by Next in a production build and the amber prefix never arrived. So a `catch` is
    // now REQUIRED rather than forbidden, and what this pins is that it converts rather than
    // swallows: the catch must assign the saved-but outcome, and the finally must still revalidate
    // both paths so the refresh cannot be skipped.
    // ── UPDATED BY THE OUTCOME-SURVIVABILITY SLICE, and the old pin became WRONG, not merely
    // stale. It required every hold write to end in two `revalidatePath` calls so "the refresh
    // cannot be skipped". That was right about refreshing and wrong about the mechanism: Next
    // decides whether to render the page INTO THE ACTION RESPONSE from exactly that flag —
    //   skipPageRendering ||= workStore.pathWasRevalidated === undefined || … ActionDidNotRevalidate
    // (next/dist/server/app-render/action-handler.js) — so the pin was requiring the very coupling
    // that can destroy the outcome it exists to protect: a committed hold, a failed same-response
    // render of two force-dynamic routes, and a RED message over a hold that landed.
    //
    // The REQUIREMENT is unchanged and is asserted below: the screen, including the list, must
    // refresh after every hold write, and the refresh must not depend on the recompute. It is met
    // by `router.refresh()` in the client wrapper's own `finally`, which bumps the GLOBAL
    // segment-cache version — same decision PR #113 made for headerActions / dayActions.
    const guarded = src.match(
      /try \{ await recomputeOptionRelease\(supabase, \w+\); \}\s*catch \(e\) \{ outcome = savedButFrom\(e\); \}/g) ?? [];
    expect(guarded.length, "every recompute must convert, never swallow").toBe(3);
    // …and nothing may run between the conversion and the return that could throw the outcome away.
    for (const fn of ["addHold", "updateHold", "deleteHold"]) {
      const from = src.indexOf(`export async function ${fn}(`);
      const tail = src.slice(src.indexOf("catch (e) { outcome = savedButFrom(e); }", from));
      const upToReturn = tail.slice(0, tail.indexOf("return outcome;"));
      expect(upToReturn, `${fn}: nothing between the outcome and its return`).not.toContain("revalidatePath");
      expect(upToReturn, `${fn}: no await between them either`).not.toContain("await ");
    }
    expect(src, "the catch must never silently drop the failure").not.toMatch(/catch \([\w]*\) \{\s*\}/);
    // createDefaultHolds is the deliberate exception — it only seeds rows and never recomputes, so
    // it revalidates directly. Pinned in both directions: a future author must not add a recompute
    // here without the same `finally`, nor drop these two calls as redundant.
    const seed = src.slice(src.indexOf("export async function createDefaultHolds"), src.indexOf("export interface HoldInput"));
    expect(seed.length, "the createDefaultHolds slice must be bounded and non-empty").toBeGreaterThan(200);
    expect(seed, "the seeding action does not recompute").not.toContain("recomputeOptionRelease");
    expect(seed).toContain("revalidatePath(`/reservations/${reservationId}`);");
    expect(seed).toContain('revalidatePath("/reservations");');
    // 2, not 8. The six calls in addHold/updateHold/deleteHold were removed: each sat between a
    // formed HoldWriteOutcome and its `return`, and each opted a committed hold into a
    // same-response render that can fail and take the outcome with it. createDefaultHolds keeps
    // its two — it returns a plain count, has no outcome to lose, and is out of this slice.
    expect((src.match(/revalidatePath\(/g) ?? []).length,
      "only the seeding action still revalidates").toBe(2);
    // Comment-stripped: the code now EXPLAINS why these calls were removed, naming the very thing
    // this scan forbids. Without the strip the prose would fail the assertion it is describing.
    const live = src.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n");
    for (const fn of ["addHold", "updateHold", "deleteHold"]) {
      const a = live.indexOf(`export async function ${fn}(`);
      const b = live.indexOf("export async function ", a + 10);
      const body = live.slice(a, b === -1 ? live.length : b);
      expect(body.length, `${fn} body located`).toBeGreaterThan(200);
      expect(body, `${fn} must not couple its outcome to a route render`).not.toContain("revalidatePath");
    }
  });

  it("createDefaultHolds fails CLOSED — a lost count never seeds a second default set", () => {
    const src = read("app", "reservations", "holdActions.ts");
    const fn = src.slice(src.indexOf("export async function createDefaultHolds"), src.indexOf("export interface HoldInput"));
    // discarding the count error yields count = null → (null ?? 0) > 0 is false → duplicate seed,
    // and there is no unique constraint on (reservation, hotel, room_type) to catch it
    expect(fn).toContain("const { count, error: ec } = await supabase.from(\"reservation_hold\")");
    // The rule is "the count error is CHECKED", not "the check re-throws Postgres text". The
    // red-path sanitation slice kept the throw and replaced only what the operator reads —
    // `wrap` prints this verbatim, so the raw text put a column name on the screen.
    expect(fn).toContain("if (ec) throw new Error(HOLD_READ_FAILED);");
    expect(fn.indexOf("if (ec) throw new Error(HOLD_READ_FAILED);"),
      // PFR-E1-C trimmed the literal: the guard returns `{ kind: "already_has_holds" }` now. The
      // ORDERING claim — a lost count must never be read as "no holds yet" — is what matters here.
      "the error must be checked BEFORE the idempotency decision").toBeLessThan(fn.indexOf("if ((count ?? 0) > 0) return"));
    expect(fn, "and it must not have become a driver message again").not.toMatch(/throw new Error\(ec\.message\)/);
  });

  it("the UI keeps a deliberate path to edit or clear a manual deadline", () => {
    const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
    // the manual editor shows whenever NOTHING binds — not merely when there are zero holds
    expect(ui).toContain("const manualDeadline = holdSum.derivedRelease === null;");
    // …but only for someone allowed to move a deadline; everyone else sees the value read-only
    expect(ui).toContain("{manualDeadline && mayExtendHold ? (");
    expect(ui).toContain("{manualDeadline && !mayExtendHold &&");
    expect(ui).toContain("setOptionReleaseDate(r.id, optDate || null)");   // clearing stays possible
    // …and the editor's draft state must be RE-SEEDED from the server value. `useState(initial)`
    // runs once, so without this the field keeps the date it had at mount: release the last binding
    // hold, the manual editor reappears with the pre-hold date, and Save writes it back over the
    // current one — a silent revert of a deadline the owner asked us to preserve.
    expect(ui, "the manual deadline draft must re-seed from the server value")
      .toContain('if (optSeed !== (r.option_release_date ?? "")) {');
    expect(ui).toContain('setOptSeed(r.option_release_date ?? "");');
    expect(ui).toContain('setOptDate(r.option_release_date ?? "");');
    // PROVENANCE. `manualDeadline` means only "nothing binds" — the date may equally have come from
    // an import, a seed or an earlier hold that has since been released. Both captions must state
    // the CONDITION, never who typed it, or the screen lies whenever the value was not hand-entered.
    expect(ui, "the deadline caption must state the condition, not the author")
      .toContain("No hotel hold below binds a date, so this deadline is kept as it is");
    expect(ui, "the footer must not claim the user typed the deadline")
      .toContain("the deadline above is left exactly as it stands");
    expect(ui, "no caption may assert who entered the date")
      .not.toMatch(/Set by you|Entered by hand|You entered|as you typed|typed by/i);
    // …and the CREATE form must gate the deadline the same way the server does. Offering the field
    // to a Regular would only produce a rejected save (assertHoldCreateAllowed classifies an
    // explicit release date as `extend`) — a dead control that reads as a broken screen.
    const addForm = ui.slice(ui.indexOf("{mayAddHold && ("), ui.indexOf("+ Add hold", ui.indexOf("{mayAddHold && (")));
    expect(addForm.length, "the add-hold form slice must be bounded and non-empty").toBeGreaterThan(200);
    expect(addForm, "the add form must branch on mayExtendHold").toContain("{mayExtendHold");
    expect(addForm.indexOf("{mayExtendHold"), "the deadline input must sit INSIDE the mayExtendHold branch")
      .toBeLessThan(addForm.indexOf('aria-label="New hold release date"'));
    expect(addForm.indexOf('aria-label="New hold release date"'), "the add-form deadline input must exist to order against").toBeGreaterThan(0);
    // the UI mirrors the SAME matrix — it must not invent its own role list
    // ALPHA FIX — the import widened to carry the stay-date predicate and its authored sentence,
    // so the screen can refuse an inverted pair before the action runs. The rule this guard exists
    // for is unchanged: the row controls are still derived from canHoldAction and nowhere else.
    expect(ui).toContain('import { canHoldAction, stayDatesInverted, STAY_DATES_INVERTED, STAY_DATES_INVERTED_HINT } from "@/lib/reservation/holdGuards"');
    for (const cap of ["mayAddHold", "mayEditHold", "mayExtendHold", "mayReleaseHold", "mayCancelHold", "mayDeleteHold"]) {
      expect(ui, `${cap} must be derived from canHoldAction`).toContain(`const ${cap} = canHoldAction(holdRole,`);
    }
    expect(ui).toContain('const holdRole = props.role ?? "";');            // fail-closed
  });

  it("an inline hold edit commits ONCE, on blur — never on every keystroke", () => {
    const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
    // A <input type="date"> fires `change` on EVERY keystroke once its three segments are filled.
    // On the deadline cell that meant typing "2026" saved four updateHold calls — 0002, 0020, 0202,
    // 2026 — and recomputeOptionRelease rolled each garbage year up to the reservation deadline.
    // Whichever call the server finished last won. The two cells beside it already commit on blur.
    // DR-C — the end marker was `/></td>`, i.e. "this input is the last thing in its cell". That
    // was never what this test is about, and it silently stopped being true: DR-C prints a save
    // mark after each of these inputs, inside the same `<td>`. With the old marker the search
    // walked past the cell into the next ones and every slice below covered five columns, so the
    // `onChange=` ban would have been satisfied by a NEIGHBOUR's onChange and passed green while
    // proving nothing. The boundary is now the input's OWN self-close — the same robust shape
    // s3e3StructuralGuard and holdsNightsDr1 already use — which is strictly TIGHTER than before
    // and cannot be widened by anything added after the tag.
    const cell = (label: string) => {
      const at = ui.indexOf(`aria-label="${label}"`);
      expect(at, `the ${label} cell must exist`).toBeGreaterThan(0);
      const end = ui.indexOf("/>", at);
      expect(end, `the ${label} input tag must be self-closing`).toBeGreaterThan(at);
      return ui.slice(at, end + 2);
    };
    for (const label of ["Hotel name", "Rooms held", "Hold release date"]) {
      const c = cell(label);
      expect(c.length, `the ${label} slice must be bounded and non-empty`).toBeGreaterThan(40);
      expect(c, `${label} must commit on blur`).toContain("onBlur={(e) =>");
      expect(c, `${label} must NOT write on every keystroke`).not.toContain("onChange=");
      expect(c, `${label} must stay uncontrolled so a mid-edit refresh cannot fight the typist`)
        .toContain("defaultValue=");
    }
    // The checkbox is the deliberate exception: a checkbox has exactly one `change` per click and
    // no intermediate values, so committing on change is correct there — and it is `checked`, not
    // `defaultChecked`, because the server derives `confirmed` from `status`.
    const chk = cell("Hotel hold confirmed");
    expect(chk, "a checkbox commits on change — there is no partial state to protect").toContain("onChange={(e) =>");
    expect(chk).toContain("checked={h.confirmed}");
    // A `title` on a control that is disabled in exactly the case the tooltip explains never fires
    // — disabled elements emit no mouse events. The visible caption below the table carries it.
    expect(ui, "no dead tooltip on a disabled deadline input")
      .not.toContain('title={mayExtendHold ? undefined :');
    expect(ui, "the visible caption must carry the message instead")
      .toContain("Releasing, cancelling and moving a release date are Supervisor-and-above actions.");
  });

  it("the screen refreshes on failure too, a refusal READS as a refusal, and no deadline is replaced silently", () => {
    const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
    // CLIENT half of the server-side `finally` pinned above. `wrap` used to refresh only after a
    // successful await, so a write that committed and THEN failed its recompute left the success
    // message beside a table that did not show the row. Both halves are needed: the server
    // revalidates the cache, this re-fetches it.
    expect(ui, "the refresh must not depend on the action succeeding")
      .toContain("finally { startRefresh(() => { router.refresh(); }); setSaving(false); }");
    expect(ui, "the failure must still be shown, not swallowed")
      .toContain("catch (e) { const m = e instanceof Error ? e.message : String(e); landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed); }");
    // A guard refusal ("Finance may not change hotel holds.") shared one neutral grey box with
    // "Generated 7-day skeleton." — the single place this slice's whole value is communicated read
    // exactly like a success, and a screen-reader user was told nothing at all.
    expect(ui).toContain("const [msgErr, setMsgErr] = useState(false);");
    expect(ui, "a refusal is announced assertively, a success politely")
      .toContain('role={msgErr || msgWarn ? "alert" : "status"} aria-live={msgErr || msgWarn ? "assertive" : "polite"}');
    expect(ui, "a refusal must be coloured as one").toMatch(/msgErr \? "border-red-300 bg-red-50/);
    expect(ui, "every wrap must clear the previous refusal styling").toContain("setMsg(null); setMsgErr(false);");
  });

  it("a hold that SAVED but could not update the deadline is never dressed as a refusal", () => {
    const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
    const server = read("app", "reservations", "holdActions.ts");
    // Server actions are NOT transactional: recomputeOptionRelease runs after the hold has already
    // COMMITTED, and it throws on four distinct failures. A two-tone client turned every one of
    // them into the red ⛔ refusal box beside an add-form that still held the values — "rejected,
    // press Add again" — which manufactures the duplicate row the server message exists to prevent
    // (there is no unique constraint on reservation/hotel/room_type to catch it). Three tones now:
    // neutral success, red refusal, amber saved-but-incomplete.
    expect(ui).toContain("const [msgWarn, setMsgWarn] = useState(false);");
    // The label on this pin used to read "wrap must report whether the write LANDED, not merely
    // whether it resolved". That was true when every non-throwing outcome was a clean success. It
    // is not true now: a hold write reports `unconfirmed` by RESOLVING, so the boolean means "did
    // not throw" and the OUTCOME says whether anything landed. The assertion — that wrap keeps this
    // exact signature — is unchanged and is what this line actually guards.
    expect(ui, "wrap keeps its signature; the outcome, not the boolean, says what landed")
      .toContain("async function wrap(fn: () => Promise<unknown>): Promise<boolean> {");
    expect(ui, "every wrap must clear the previous warning styling too")
      .toContain("setMsg(null); setMsgErr(false); setMsgWarn(false);");
    // The sentinel is a PREFIX of the server constant, because each message appends its own cause.
    // Pinned on BOTH sides in one assertion pair: change either string alone and this fails.
    expect(ui).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(server, "the client sentinel must be a prefix of the server constant")
      .toContain('const RECOMPUTE_FAILED = "The hold was saved, but');
    expect(ui, "saved-but-incomplete is amber, never the red of a refusal")
      .toMatch(/msgWarn \? "border-amber-300 bg-amber-50/);
    expect(ui, "…and never wears the refusal glyph")
      .toContain('{msgErr ? "⛔ " : msgWarn ? "⚠️ " : ""}{msg}');
    // The other half of the same bug: the form must empty whenever the row LANDED. Clearing inside
    // the wrapped callback (the pattern the other add-forms use) only ever runs on a clean success.
    expect(ui, "the add-hold form clears on LANDED, so a saved row is never re-entered")
      .toContain("if (await wrap(() => addHold(r.id,");
    expect(ui, "…and the clear must not be back inside the wrapped callback")
      .not.toContain("wrap(async () => { await addHold(");
  });

  it("confirming a hold cannot move the reservation deadline silently", () => {
    const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
    // Ticking "Confirmed" stays a Regular action — but a confirmed hold BINDS its release date, so
    // it can replace a deadline the same role is told it may not move. The RULE is unchanged and
    // owner-decided; what changed is that it is no longer silent. The checkbox must therefore route
    // through tickConfirmed, never straight into wrap().
    expect(ui).toContain("const tickConfirmed = (h: Hold, next: boolean) => {");
    expect(ui).toContain("onChange={(e) => tickConfirmed(h, e.target.checked)}");
    expect(ui, "the checkbox must not bypass the confirmation")
      .not.toContain("wrap(() => updateHold(h.id, r.id, { confirmed:");
    // …and it must ask whenever the deadline REALLY moves — no more, no less. The first version
    // guessed from three surface facts (nothing binds yet, a date exists, this hold carries another
    // one), which let the commonest replacement of all through in silence: a SECOND hold confirmed
    // with an earlier date overrides the deadline the first one set, yet nothing bound "yet" was
    // false, so no dialog. Un-ticking — which can push the deadline out or strand it — never asked
    // at all. The predicate must therefore BE the server's own derivation run over the holds as they
    // will look after the write, never a hand-rolled approximation of it.
    expect(ui, "the client prediction must reuse the server's derivation, not re-implement it")
      .toContain('import { holdsSummary, holdIsActive, deriveOptionRelease } from "@/lib/reservation/holds";');
    expect(ui).toContain("const after = deriveOptionRelease(holds.map((x) => (x.id === h.id");
    // the predicted row must mirror normalizeHoldState branch for branch: confirmed → "held";
    // un-confirmed → "requested" ONLY from "held", so a legacy row carrying no status keeps none
    expect(ui, "the predicted row must mirror the server's normalizeHoldState")
      .toContain('? { ...x, confirmed: next, status: next ? "held" : (x.status === "held" ? "requested" : x.status) }');
    // nothing binds afterwards → recomputeOptionRelease KEEPS the stored date (it never writes null),
    // so the prediction must fall back to it. Predicting null instead would raise a phantom
    // "moves to nothing" dialog on every release of a last binding hold.
    expect(ui, "no binding hold left means the stored date stays — the prediction must say so")
      .toContain(": x))) ?? standing;");
    expect(ui, "a dialog on every tick trains people to dismiss it")
      .toContain('if (standing === "" || after === standing) return wrap(save);');
    expect(ui, "the prompt must name BOTH dates, not just warn vaguely")
      .toContain("from ${standing} to ${after}. Continue?");
    expect(ui, "the prompt must say which way the tick went — the two directions read differently")
      .toContain('${next ? "Confirming" : "Un-confirming"} this hold moves');
    // …and it must state the CONDITION, never an author. `manualDeadline` means only "nothing binds":
    // the standing date may have come from an import, a seed, or a hold since released, so "the date
    // you entered" would be a guess. The file-wide provenance guard above enforces this on captions;
    // this pins the positive form the dialog must actually use.
    expect(ui, "the dialog must describe the date by where it lives, not by who typed it")
      .toContain("the ${deadlineWord} for this reservation");
    // One source of truth for the deadline. The value box showed the CLIENT-DERIVED date while the
    // overdue/due-soon chips beside it read the STORED one, so a failed recompute put two different
    // deadlines side by side — and the calmer of the two was the lie.
    expect(ui, "the deadline box must show what is actually on the record")
      .toContain('{r.option_release_date || "—"}</div>');
    expect(ui, "a divergence between holds and record must be visible, not silent")
      .toContain("Holds now point to");
    // "On option with no deadline at all" rendered none of the three chips, so the riskiest state
    // on the screen looked like the calmest one.
    expect(ui).toContain("No release deadline set for this option");
  });

  it("a deadline no hold stands behind is never dressed as a healthy one", () => {
    const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
    // `recomputeOptionRelease` must never write null — the owner's rule, and the right one. Its
    // shadow: release or cancel the LAST binding hold and the stored date survives with NOTHING
    // behind it. If that date is still in the future the calm green "N day(s) left" chip was the
    // only thing on the row, so the state that most needs attention read as the healthiest one.
    // The divergence chip could not catch it either — that one only renders while something binds.
    //
    // S3e-3 CORRECTION — this pin used to require `&& holds.length > 0`, and that clause inverted the
    // warning on the very worst case. An Admin deletes the last line: the table empties, the stored
    // date survives untouched, and the row that most needs attention switched the amber warning OFF
    // and handed the calm green "N day(s) left" chip back. The flag answers "does anything hold rooms
    // behind this date", and the answer is no in BOTH shapes of the state — every hold closed, or no
    // holds at all. Counting rows was never part of that question. The wording lost "any more" for the
    // same reason: it has to be true of an option that never had a hold as well as of one whose last
    // hold was closed a minute ago, and both mean the identical thing to an operator.
    expect(ui, "a stored deadline nothing binds must be flagged, however many rows are left")
      .toContain("const unbackedDeadline = manualDeadline && !!r.option_release_date;");
    expect(ui, "the row count must not decide it — deleting the last hold must not calm the warning")
      .not.toMatch(/const unbackedDeadline = [^;]*holds\.length/);
    expect(ui).toContain("No held rooms behind this deadline");
    // …and the reassuring chip must stand down in BOTH unhealthy states, not just render beside them
    expect(ui, "the green chip must not sit next to a warning that contradicts it")
      .toContain('{opt.state === "ok" && !unbackedDeadline && !deadlineDiverged &&');
    // the divergence chip's own condition must be the record-vs-holds comparison, not a null check
    expect(ui).toContain('const deadlineDiverged = !manualDeadline && (holdSum.derivedRelease ?? "") !== (r.option_release_date ?? "");');
    // it renders ONLY while something binds, so `derivedRelease` is non-null there by construction —
    // the old `?? "no date"` fallback inside its text was unreachable and read as a second state
    expect(ui, "no dead fallback text in a chip that cannot render without a derived date")
      .not.toContain('holdSum.derivedRelease ?? "no date"');
    // CLEARING the deadline is the one edit the screen cannot undo — the previous value is simply
    // gone. Saving a new one is visible and re-editable, so only the emptying is confirmed.
    expect(ui, "clearing a stored deadline must be confirmed").toContain("const saveOptDate = () => {");
    expect(ui).toContain('if (optDate !== "" || !r.option_release_date) return wrap(save);');
    expect(ui).toContain("Clear the ${deadlineWord} (${r.option_release_date})?");
    expect(ui, "the Save button must route through the guard, not straight into wrap")
      .toContain("<button onClick={saveOptDate}");
    // the manual-deadline caption must not offer an edit to a role that cannot make one
    expect(ui, "the caption must know whether this role may touch the date")
      .toContain('kept as it is${mayExtendHold ? " — edit or clear it here." : "."}');
  });

  it("giving hotel space back needs release authority however it is done, and closing a hold is reversible", () => {
    const guards = read("lib", "reservation", "holdGuards.ts");
    const actions = read("app", "reservations", "holdActions.ts");
    const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
    // `rooms` sits in HOLD_FIELD_ACTIONS as a plain `edit`, so a Regular could take a 20-room HELD
    // allotment to 0: heldRooms() reads 0, the hotel space is handed back, status still says "Held".
    // That is Release by another name, and Release is Supervisor+. The rule needs the CURRENT row to
    // tell a cut from an increase, so it cannot live in the value-only field matrix.
    expect(guards).toContain("export function roomsChangeAction(current: number, next: number, binds: boolean): HoldAction {");
    expect(guards, "only a CUT on a BINDING hold is a release — raising is an ordinary edit")
      .toContain('return binds && next < before ? "release" : "edit";');
    expect(actions, "the rooms guard must run on every patch that carries rooms").toContain('if ("rooms" in requested) {');
    expect(actions, "binding must be judged by the SAME function the deadline uses")
      .toContain("const binds = holdBinds({");
    // HHR-01 RESTATED — the same guard on the same values, its refusal carried out as a value.
    expect(actions).toContain('guardRefusal(() => assertHoldAction(role, roomsChangeAction(row.rooms, parseRooms(requested.rooms), binds)));');
    expect(actions, "and the carried refusal stops the write").toContain("if (cut) return holdRefused(cut);");
    // …and it must run against the row as it stands BEFORE the patch is normalised, or a patch that
    // also flips the status would be judged against the value it is about to become
    expect(actions.indexOf('if ("rooms" in requested) {'), "the rooms guard must precede normalisation")
      .toBeLessThan(actions.indexOf("clean = normalizeHoldPatch(requested, row);"));
    // Release and Cancel were one-way on screen: a mis-click left the line frozen with only ✕
    // (Admin) beside it, so the practical recovery was "delete the history and retype it". The
    // server always allowed the way back; only the button was missing.
    expect(ui, "a closed hold must be re-openable").toContain("Re-open this hold? It goes back to Waiting");
    expect(ui, "re-opening returns it to Waiting, never straight to Held — the hotel must say yes again")
      .toContain('updateHold(h.id, r.id, { status: "requested" })');
    // the gate must mirror assertHoldNotClosed branch for branch: released → `release`,
    // cancelled → `cancel`. Anything looser offers a click the server would refuse.
    expect(ui, "the re-open gate must mirror assertHoldNotClosed")
      .toContain('{!active && (h.status === "cancelled" ? mayCancelHold : mayReleaseHold) &&');
    // Blur fires on tab-out even when nothing was typed. Without a no-op check, merely TABBING
    // across a Regular's rooms cell now runs the release check and answers a refusal to someone who
    // changed nothing — the new guard above would have turned a keyboard walk into an error box.
    // PFR-HH2 RESTATED for the release date only. The claim — an untouched cell must cost no
    // write — is unchanged and its guard line is byte-for-byte what it was; it simply moved out
    // of the input tag into the named `commitRelease`, so that Tab could reach the same code. A
    // date input's Tab walks between its day/month/year segments rather than leaving it, so until
    // PFR-HH2 that cell committed on nothing but a real blur. The other two cells are untouched
    // and are still read from their tags.
    for (const [label, guard] of [
      ["Hotel name", "if (e.target.value === h.hotel_name) return;"],
      ["Rooms held", "if (v === h.rooms) return;"],
    ] as const) {
      const at = ui.indexOf(`aria-label="${label}"`);
      expect(at, `the ${label} cell must exist`).toBeGreaterThan(0);
      // DR-C — same boundary change, same reason as above: the tag's own `/>`, not the cell's end.
      expect(ui.slice(at, ui.indexOf("/>", at) + 2), `${label} must not write when nothing changed`).toContain(guard);
    }
    const relAt = ui.indexOf("const commitRelease = (");
    expect(relAt, "commitRelease must exist").toBeGreaterThan(0);
    expect(ui.slice(relAt, ui.indexOf("\n                      };", relAt)),
      "Hold release date must not write when nothing changed")
      .toContain("if (v === (h.release_date ?? null)) return;");
    const relTag = ui.indexOf('aria-label="Hold release date"');
    expect(ui.slice(relTag, ui.indexOf("/>", relTag) + 2),
      "…and the box really does call it, on blur and on Tab")
      .toContain("onBlur={(e) => commitRelease(e)}");
  });

  it("the room-cut guard cannot be laundered by un-holding first", () => {
    const guards = read("lib", "reservation", "holdGuards.ts");
    const actions = read("app", "reservations", "holdActions.ts");
    // roomsChangeAction is judged against `binds`, and a hold that binds NOTHING may be cut to 0 as
    // an ordinary edit — correct for the pure function, and a two-step bypass for its caller. Send
    // {confirmed:false} (or {status:"requested"}), which the field matrix classifies as a plain
    // `edit`, and the 20-room HELD allotment now binds nothing; send {rooms:0} next and the cut is
    // an `edit` too. Two Regular-level writes, and the hotel space is handed back with neither of
    // them ever asking for `release`. Taking a hold OUT of `held` IS the release.
    expect(guards).toContain("export function unholdAction(row: HoldRowState, patch: Record<string, unknown>): HoldAction | null {");
    expect(guards, "binding must be judged by the SAME reading the deadline uses")
      .toContain("const bound = holdBinds({");
    expect(guards, "a legacy row carries no status, only confirmed — both readings must un-hold")
      .toContain('if (Object.prototype.hasOwnProperty.call(patch, "confirmed")) next = patch.confirmed ? "held" : "requested";');
    expect(guards).toContain("export function assertHoldNotUnheld(");
    // HHR-01 RESTATED — same guard, same arguments, same position; refusal carried out as a value.
    expect(actions, "every hold patch must be checked for a disguised un-hold")
      .toContain("guardRefusal(() => assertHoldNotUnheld(role, row, requested))");
    expect(actions, "and the carried refusal stops the write").toContain("if (unheld) return holdRefused(unheld);");
    // …and it must run against the row BEFORE normalisation, exactly like the rooms guard, or the
    // pre-patch state it needs has already been overwritten.
    expect(actions.indexOf("guardRefusal(() => assertHoldNotUnheld(role, row, requested))"), "the un-hold guard must precede normalisation")
      .toBeLessThan(actions.indexOf("clean = normalizeHoldPatch(requested, row);"));
    // The same bypass reached by two users instead of two calls: a Supervisor reads the row, a
    // Regular un-holds it, the Supervisor's rooms-cut then writes against a row that no longer
    // matches what its guard judged. The UPDATE must therefore re-assert the judged state.
    expect(actions, "the write must re-assert the state its guards judged").toContain("let q = supabase.from(\"reservation_hold\").update(clean).eq(\"id\", id);");
    expect(actions, "PostgREST eq never matches NULL, so a legacy status needs is()")
      .toContain('q = row.status === null || row.status === undefined ? q.is("status", null) : q.eq("status", row.status);');
    // HHR-01 RESTATED — same authored sentence on the same branch, answered rather than thrown.
    expect(actions, "a lost race must not be reported as a missing row").toContain("if (!data?.length) return holdRefused(HOLD_CHANGED);");
  });

  it("block_archived_edit — 0078 deferred it to S3e-2 by name, so every hold write enforces it", () => {
    const actions = read("app", "reservations", "holdActions.ts");
    const costs = read("app", "reservations", "costActions.ts");
    const truth = read("app", "reservations", "truthActions.ts");
    // 0037_archived_financial_lock covers reservation_cost / commission / segment / invoice —
    // NOT reservation_hold. Until 0079 there is no DB-level rule at all, so the app layer is the
    // only one there is, and it must read exactly like the project's existing closed-record test.
    expect(truth, "the canonical closed-record test lives here").toContain('r.status === "archived" || r.status === "cancelled"');
    expect(actions).toContain('const isClosedReservation = (status: unknown): boolean => status === "cancelled" || status === "archived";');
    expect(actions).toContain('const RESERVATION_CLOSED = "This reservation is read-only (cancelled/archived).";');
    expect(actions).toContain("async function assertReservationOpen(");
    // createDefaultHolds and addHold already hold the reservation row, so they test it inline off
    // that row; updateHold and deleteHold reach it through the helper. Four write paths, four checks.
    expect((actions.match(/isClosedReservation\(/g) ?? []).length,
      "the helper plus the two actions that already hold the row").toBe(3);
    // HHR-01 RESTATED — both actions still call the helper on every write; the call now sits
    // inside `guardRefusalAsync` so its authored refusal is RETURNED rather than thrown out of
    // the server action, where production would have replaced it with a digest.
    expect((actions.match(/guardRefusalAsync\(\(\) => assertReservationOpen\(/g) ?? []).length,
      "updateHold and deleteHold must both call the helper").toBe(2);
    expect((actions.match(/if \(readOnly\) return holdRefused\(readOnly\);/g) ?? []).length,
      "…and both must stop on its refusal").toBe(2);
    // deleteHold resolves the owner from the ROW, never from the argument — after the delete there
    // is nothing left to resolve it from, so the read must come first.
    expect(actions.indexOf("guardRefusalAsync(() => assertReservationOpen(supabase, owner || reservationId))"),
      "the reservation must be read BEFORE the row is deleted")
      .toBeLessThan(actions.indexOf('const del = supabase.from("reservation_hold").delete().eq("id", id);'));
    // The reservation-level twin of the per-hold deadline carries the same rule. Without it the one
    // field that survives on a cancelled reservation is the deadline itself.
    expect(costs, "setOptionReleaseDate must refuse a closed reservation too")
      .toContain('if (res.status === "cancelled" || res.status === "archived")');
    expect(costs.indexOf('throw new Error("This reservation is read-only (cancelled/archived).");'),
      "…and it must refuse BEFORE it writes")
      .toBeLessThan(costs.indexOf("option_release_date: clean"));
  });
});

// ── HOLD-SEED-0-ROOMS[B] — the confirm guard must actually be WIRED, not merely written ───────
// A pure guard nobody calls is worth nothing. holdGuards.test.ts proves the RULE; these pin that
// both doors into 'held' — create and update — really pass through it, and at the right moment.
describe("HOLD-SEED-0-ROOMS[B] — confirming an empty hold is refused on BOTH write paths", () => {
  const actions = read("app", "reservations", "holdActions.ts");
  const guards = read("lib", "reservation", "holdGuards.ts");

  it("the rule lives in the pure guards, with the operator's sentence in ONE place", () => {
    expect(guards).toContain('export const HOLD_CONFIRM_NEEDS_ROOMS = "Enter room count before confirming this hold.";');
    expect(guards).toContain("export function assertHoldRoomsBeforeConfirm(");
    // the sentence is never hand-typed into an action — it is imported from the one constant
    expect(actions, "the message must not be restated in the action layer")
      .not.toContain("Enter room count before confirming");
  });

  it("UPDATE refuses AFTER normalization, so both spellings of confirm are covered", () => {
    // HHR-01 RESTATED — this is the guard the alpha's B3 actually hit: PR #137 seeds a converted
    // quotation's holds at 0 rooms, so the first tick of Confirmed on a fresh booking lands here.
    // The refusal is right and unchanged; it is now RETURNED, so the operator reads the sentence
    // instead of a Next digest and an HTTP 500.
    expect(actions).toContain("guardRefusal(() => assertHoldRoomsBeforeConfirm(row, clean))");
    expect(actions, "and the carried refusal stops the write").toContain("if (noRooms) return holdRefused(noRooms);");
    // …and it must be judged on the NORMALIZED patch: normalizeHoldState resolves `status` vs the
    // legacy `confirmed` boolean, so checking the raw patch could miss one spelling.
    expect(actions.indexOf("clean = normalizeHoldPatch(requested, row);"),
      "the guard must read the normalized patch, not the raw one")
      .toBeLessThan(actions.indexOf("guardRefusal(() => assertHoldRoomsBeforeConfirm(row, clean))"));
    // …and it must refuse BEFORE the row is written.
    expect(actions.indexOf("guardRefusal(() => assertHoldRoomsBeforeConfirm(row, clean))"),
      "the guard must run BEFORE the update")
      .toBeLessThan(actions.indexOf('let q = supabase.from("reservation_hold").update(clean).eq("id", id);'));
  });

  it("CREATE refuses a hold born 'held' with no rooms, before the insert", () => {
    expect(actions).toContain("assertHoldRoomsBeforeConfirm({ rooms, rooms_released: 0 }, { status });");
    // judged on the RESOLVED status, which addHold derives itself — never on the caller's fields
    expect(actions.indexOf('const confirmed = status === "held";'),
      "the status must be resolved before the guard reads it")
      .toBeLessThan(actions.indexOf("assertHoldRoomsBeforeConfirm({ rooms, rooms_released: 0 }, { status });"));
    expect(actions.indexOf("assertHoldRoomsBeforeConfirm({ rooms, rooms_released: 0 }, { status });"),
      "the guard must run BEFORE the insert")
      .toBeLessThan(actions.indexOf('const { error: ei } = await supabase.from("reservation_hold").insert({'));
  });

  it("SEEDING is untouched — createDefaultHolds still inserts rooms: 0, and is not blocked", () => {
    // The owner's decision was to refuse the CONFIRMATION, explicitly not to seed a fake room.
    expect(actions, "seeded holds must still be born with no room count")
      .toContain("rooms: 0, rooms_released: 0, release_date: suggested,");
    expect(actions, "…and still born WAITING, which the guard does not judge")
      .toContain("status: HOLD_DEFAULT_STATUS, confirmed: false, created_by: userId,");
  });

  it("no migration, no RLS, no policy or grant rides along with this rule", () => {
    for (const src of [guards, actions])
      for (const forbidden of ["CREATE POLICY", "ALTER POLICY", "DROP POLICY", "GRANT ", "ALTER TABLE", "CREATE INDEX"])
        // DDL only. "0079" is NOT forbidden and must not be: both files deliberately carry prose
        // saying the deferred migration is still required, and deleting that warning to satisfy a
        // string check would be exactly the wrong trade. The warning is re-asserted below.
        expect(src.includes(forbidden), `${forbidden} must not appear in an app-only slice`).toBe(false);
    expect(actions, "the standing 0079 warning must survive this slice, unweakened")
      .toContain("0079 REMAINS REQUIRED");
  });
});
