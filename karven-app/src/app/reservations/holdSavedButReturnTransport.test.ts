// A-008 HOLD TRANSPORT — the post-write SAVED_BUT outcome travels as DATA, not as an exception.
//
// THE DEFECT. `recomputeOptionRelease` runs AFTER the hold has COMMITTED — server actions are not
// transactional — so when it fails the hold IS on the record and only the reservation's deadline is
// stale. PRs #110/#111 said exactly that: "The hold was saved, but the reservation option-release
// deadline could not be updated…", THROWN, with `wrap` picking amber by matching the prefix
// (`landed = m.startsWith(SAVED_BUT)`).
//
// That match cannot succeed in production. Next replaces a thrown server-action message with a
// fixed generic sentence plus a digest, so `m` is never the authored sentence, `landed` is false,
// and a hold that genuinely saved is reported RED — which is how an operator is taught to add it
// again, onto a table with no unique constraint. The message existed to prevent that exact
// duplicate and, in production, produced it.
//
// THREE OUTCOMES, AND THIS FILE EXISTS TO KEEP THEM APART:
//   red    a DECIDED refusal — still thrown, nothing was written.
//   amber  `unconfirmed` — the write itself got no answer. May or may not be there. Do NOT reset.
//   amber  `saved_but`   — the write LANDED; the follow-up failed. Reset exactly as for a success.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type HoldWriteOutcome, holdSaved, holdSavedBut, holdUnconfirmed, holdLanded, isHoldWriteOutcome,
  holdRefused,
} from "../../lib/reservation/holdOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const HOLD = () => RAW("app/reservations/holdActions.ts");
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");
const H = () => code(HOLD()); const U = () => code(UI());

/** Pull a declared sentence out of source, joining every literal in the declaration. */
const sentence = (src: string, name: string): string => {
  const decl = (src.match(new RegExp(`const ${name} =[\\s\\S]*?;`)) ?? [""])[0];
  return (decl.match(/"([^"]*)"/g) ?? []).map((q) => q.slice(1, -1)).join("");
};
const RECOMPUTE_FAILED = () => sentence(HOLD(), "RECOMPUTE_FAILED");
const RECOMPUTE_DB_CAUSE = () => sentence(HOLD(), "RECOMPUTE_DB_CAUSE");
const SAVED_BUT = () => sentence(UI(), "SAVED_BUT");

/** The shipped `savedButFrom`, rebuilt from source rather than re-typed, then EXECUTED. holdActions
 *  is "use server" and imports through "@/…", which this repo's vitest cannot resolve, so the proof
 *  is in two halves that must both hold: the shipped expression is pinned, and its shape is run. */
const shippedSavedButFrom = (): ((e: unknown) => HoldWriteOutcome) => {
  const h = H();
  expect(h, "the helper is present in the shipped source").toContain("function savedButFrom(e: unknown): HoldWriteOutcome {");
  expect(h, "…and it is the guarded, replacing form")
    .toContain("return holdSavedBut(m.startsWith(RECOMPUTE_FAILED) ? m : `${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);");
  const FAILED = RECOMPUTE_FAILED(); const CAUSE = RECOMPUTE_DB_CAUSE();
  return (e: unknown) => {
    const m = e instanceof Error ? e.message : String(e);
    return holdSavedBut(m.startsWith(FAILED) ? m : `${FAILED}: ${CAUSE}`);
  };
};

describe("the scans are not vacuous", () => {
  it("both files load and the constants really came out", () => {
    expect(HOLD()).toMatch(/^\s*["']use server["']/);
    expect(UI()).toMatch(/^\s*["']use client["']/);
    expect(RECOMPUTE_FAILED()).toBe("The hold was saved, but the reservation option-release deadline could not be updated");
    expect(SAVED_BUT()).toBe("The hold was saved, but");
    expect(RECOMPUTE_DB_CAUSE().length).toBeGreaterThan(40);
    expect(RECOMPUTE_FAILED().startsWith(SAVED_BUT()), "the authored prefix still matches").toBe(true);
  });
});

/* ─────────── 1. SAVED_BUT no longer depends on a thrown server-action message ─────────── */

describe("PROOF 1 — the amber warning does not cross the boundary as an exception", () => {
  it("all three actions CATCH the recompute and RETURN the outcome", () => {
    const h = H();
    const guarded = h.match(
      /try \{ await recomputeOptionRelease\(supabase, \w+\); \}\s*catch \(e\) \{ outcome = savedButFrom\(e\); \}/g) ?? [];
    expect(guarded.length, "addHold, updateHold, deleteHold").toBe(3);
    expect((h.match(/return outcome;/g) ?? []).length, "…and each returns it").toBe(3);
  });

  it("no action lets a SAVED_BUT sentence escape by throwing", () => {
    const h = H();
    // The prefix may be THROWN only inside recomputeOptionRelease itself, which is an internal
    // helper — every one of its callers now catches it. Nothing may re-throw it outward.
    expect(h, "the outcome is never re-thrown").not.toMatch(/throw new Error\(\s*outcome/);
    expect(h, "nor the converted warning").not.toMatch(/throw\s+savedButFrom/);
    const fn = h.slice(h.indexOf("async function recomputeOptionRelease("));
    const body = fn.slice(0, fn.indexOf("\n}") + 2);
    expect((body.match(/RECOMPUTE_FAILED/g) ?? []).length, "the helper still throws its four").toBe(4);
  });

  it("the exported signatures carry the outcome, so the caller cannot miss it", () => {
    const h = H();
    for (const sig of [
      "export async function addHold(reservationId: string, input: HoldInput): Promise<HoldWriteOutcome> {",
      "export async function updateHold(id: string, reservationId: string, patch: Record<string, unknown>): Promise<HoldWriteOutcome> {",
      "export async function releaseHold(id: string, reservationId: string): Promise<HoldWriteOutcome> {",
      "export async function cancelHold(id: string, reservationId: string): Promise<HoldWriteOutcome> {",
      "export async function deleteHold(id: string, reservationId: string): Promise<HoldWriteOutcome> {",
    ]) expect(h).toContain(sig);
    // release/cancel still delegate — they are not separate writes, and must return what they get.
    expect(h).toContain('return await updateHold(id, reservationId, { status: "released" });');
    expect(h).toContain('return await updateHold(id, reservationId, { status: "cancelled" });');
    // createDefaultHolds is the deliberate exception: it never recomputes, so it has no outcome.
    // PFR-E1-C: the signature now carries the discriminated result. The claim — "createDefaultHolds
    // is the deliberate exception: it never recomputes, so it has no outcome" — is unchanged, and
    // the second assertion states it directly rather than leaving it to the return type's name.
    expect(h).toContain("export async function createDefaultHolds(reservationId: string): Promise<DraftHoldsResult> {");
    expect(h.slice(h.indexOf("export async function createDefaultHolds"), h.indexOf("export interface HoldInput")),
      "still no outcome, still no recompute").not.toContain("recomputeOptionRelease");
  });
});

/* ─────────── 2 + 9. the exact authored text survives, and driver text never joins it ─────────── */

describe("PROOF 2/9 — the warning is the authored sentence, and only ever that", () => {
  it("EXECUTED: the two authored recompute failures come back verbatim", () => {
    const savedButFrom = shippedSavedButFrom();
    for (const [label, thrown] of [
      ["the database did not answer", `${RECOMPUTE_FAILED()}: ${RECOMPUTE_DB_CAUSE()}`],
      ["the reservation was not writable", `${RECOMPUTE_FAILED()}: the reservation was not writable.`],
    ] as const) {
      const out = savedButFrom(new Error(thrown));
      expect(out.kind, label).toBe("saved_but");
      if (out.kind !== "saved_but") throw new Error("unreachable");
      expect(out.message, `${label}: verbatim`).toBe(thrown);
      expect(out.message.startsWith(SAVED_BUT()), `${label}: keeps the amber prefix`).toBe(true);
    }
  });

  it("EXECUTED: raw driver text is REPLACED, never appended", () => {
    const savedButFrom = shippedSavedButFrom();
    for (const raw of [
      'duplicate key value violates unique constraint "reservation_hold_pkey"',
      'permission denied for relation reservation',
      "canceling statement due to statement timeout",
      "sorry, too many clients already",
      'new row violates row-level security policy for table "reservation"',
      "",
    ]) {
      const out = savedButFrom(new Error(raw));
      if (out.kind !== "saved_but") throw new Error("unreachable");
      expect(out.message, `driver text leaked: ${raw.slice(0, 40)}`).toBe(`${RECOMPUTE_FAILED()}: ${RECOMPUTE_DB_CAUSE()}`);
      if (raw) expect(out.message).not.toContain(raw);
      expect(out.message.startsWith(SAVED_BUT()), "and it is still amber").toBe(true);
    }
  });

  it("EXECUTED: a non-Error throw cannot smuggle text in either", () => {
    const savedButFrom = shippedSavedButFrom();
    for (const weird of ["relation \"reservation\" does not exist", { code: "42501" }, null, undefined, 42]) {
      const out = savedButFrom(weird);
      if (out.kind !== "saved_but") throw new Error("unreachable");
      expect(out.message).toBe(`${RECOMPUTE_FAILED()}: ${RECOMPUTE_DB_CAUSE()}`);
    }
  });

  it("the source never interpolates a driver message into the warning", () => {
    expect(H(), "no driver message appended to the prefix").not.toMatch(/RECOMPUTE_FAILED\}:\s*\$\{\w+\.message\}/);
    expect(H(), "and holdSavedBut is never handed a raw message").not.toMatch(/holdSavedBut\(\s*\w+\.message/);
  });
});

/* ─────────── 3 + 4. the client: amber, LANDED, refreshed, and the form reset ─────────── */

describe("PROOF 3/4 — the client reads it as a landed write, not as a refusal", () => {
  it("EXECUTED: the outcome model itself keeps landed and lost apart", () => {
    expect(holdLanded(holdSaved())).toBe(true);
    expect(holdLanded(holdSavedBut("x")), "saved-but LANDED — that is the whole point").toBe(true);
    expect(holdLanded(holdUnconfirmed("x")), "a lost answer did NOT land").toBe(false);
  });

  it("EXECUTED: the type guard ignores everything that is not a hold outcome", () => {
    // This is what keeps the shared wrapper from retoning every other panel on the screen.
    for (const v of [undefined, null, 0, "saved", { kind: "other" }, { kind: "saved_but" }, [], { message: "x" }])
      expect(isHoldWriteOutcome(v), String(JSON.stringify(v))).toBe(false);
    for (const v of [holdSaved(), holdSavedBut("m"), holdUnconfirmed("m")])
      expect(isHoldWriteOutcome(v)).toBe(true);
  });

  it("wrap inspects the RESOLVED value, and its catch is untouched", () => {
    const u = U();
    // HHR-01 RESTATED — same call, same place, and `wrap` now takes its landed answer from it,
    // because the renderer gained a `refused` kind that did NOT land.
    expect(u).toContain("try { landed = renderHoldOutcome(await fn()); }");
    // The catch stays byte-for-byte: `wrap` is shared, and it remains the right reading of any
    // message that still carries the prefix. It is simply no longer how the hold warning arrives.
    expect(u).toContain("catch (e) { const m = e instanceof Error ? e.message : String(e); landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed); }");
    expect(u).toContain("async function wrap(fn: () => Promise<unknown>): Promise<boolean> {");
    expect(u).toContain("return landed;");
  });

  it("the renderer paints BOTH amber kinds amber, and stays silent on a clean save", () => {
    const u = U();
    // HHR-01 RESTATED — the renderer now REPORTS landing, so its early exit returns true. Both
    // amber kinds are still painted amber by the line below, which is unchanged.
    expect(u).toContain('if (!isHoldWriteOutcome(out) || out.kind === "saved") return true;');
    expect(u).toContain("setMsg(out.message); setMsgErr(false); setMsgWarn(true);");
    // msgErr false + msgWarn true IS the amber channel — pinned against the render itself.
    expect(u).toContain('msgErr ? "border-red-300 bg-red-50 font-semibold text-red-800" : msgWarn ? "border-amber-300 bg-amber-50');
    expect(u).toContain('{msgErr ? "Refused. " : msgWarn ? "Not confirmed. " : ""}');
  });

  it("the refresh cannot be skipped — the client refreshes on every outcome", () => {
    // UPDATED BY THE OUTCOME-SURVIVABILITY SLICE: the `finally { revalidatePath… }` that used to
    // close this shape was REMOVED. It sat between the formed outcome and its return, and it set
    // the very flag Next reads to render the page into the action response, so it could destroy
    // the outcome it was standing next to. The convert-never-swallow property this pin exists for
    // is unchanged; the refresh is `router.refresh()` in the client wrapper.
    const h = H();
    const guarded = h.match(/catch \(e\) \{ outcome = savedButFrom\(e\); \}/g) ?? [];
    expect(guarded.length, "addHold, updateHold, deleteHold all convert").toBe(3);
    // Scoped to the three WRITE actions: createDefaultHolds keeps its two calls on purpose — it
    // returns a plain count, so it has no outcome for a same-response render to destroy.
    for (const fn of ["addHold", "updateHold", "deleteHold"]) {
      const a = h.indexOf(`export async function ${fn}(`);
      const b = h.indexOf("export async function ", a + 10);
      const body = h.slice(a, b === -1 ? h.length : b);
      expect(body.length, `${fn} body located`).toBeGreaterThan(200);
      expect(body, `${fn} still revalidates`).not.toContain("revalidatePath");
    }
    // The refresh now lives entirely in the client, in a finally, so it runs on every outcome.
    expect(U()).toContain("finally { startRefresh(() => { router.refresh(); }); setSaving(false); }");
  });

  it("the add form RESETS on a landed warning, exactly as on a clean save", () => {
    const u = U();
    const guard = u.indexOf('if (kind === "unconfirmed") {');
    const clear = u.indexOf('setHd({ hotelName: "", rooms: "", roomType: String(HOLD_DEFAULT_ROOM_TYPE), releaseDate: "", checkIn: "", checkOut: "" });');
    expect(guard, "the unconfirmed arm exists").toBeGreaterThan(-1);
    expect(clear, "the reset exists").toBeGreaterThan(-1);
    // The reset is in the ELSE — reached by `saved` AND by `saved_but`, because both landed. That
    // is the behaviour requirement: a saved-but-incomplete add must not re-offer the same row.
    expect(clear, "the reset is the else arm — both landed kinds reach it").toBeGreaterThan(guard);
    // …and the success line is narrower than the reset: only a CLEAN save may print it, or it
    // would paint over the very warning this slice exists to deliver.
    expect(u).toContain('if (kind === "saved") setMsg("Hold added.");');
  });
});

/* ─────────── 5. the lost answer stays its own amber, and borrows nothing ─────────── */

describe("PROOF 5 — a lost answer is not a saved-but", () => {
  it("EXECUTED: the two amber kinds are distinct values with distinct sentences", () => {
    const lost = holdUnconfirmed(sentence(HOLD(), "HOLD_ADD_UNCONFIRMED"));
    const landed = holdSavedBut(`${RECOMPUTE_FAILED()}: ${RECOMPUTE_DB_CAUSE()}`);
    expect(lost.kind).toBe("unconfirmed");
    expect(landed.kind).toBe("saved_but");
    expect(holdLanded(lost)).toBe(false);
    expect(holdLanded(landed)).toBe(true);
    if (lost.kind !== "unconfirmed") throw new Error("unreachable");
    expect(lost.message, "the lost answer must NOT borrow the saved-but prefix")
      .not.toContain(SAVED_BUT());
  });

  it("none of the three lost-answer sentences borrows the prefix, claims a save, or invites a retry", () => {
    const h = HOLD();
    for (const name of ["HOLD_ADD_UNCONFIRMED", "HOLD_UPDATE_UNCONFIRMED", "HOLD_DELETE_UNCONFIRMED"]) {
      const s = sentence(h, name);
      expect(s.length, `${name} extracted`).toBeGreaterThan(60);
      expect(s, `${name} borrows SAVED_BUT`).not.toContain(SAVED_BUT());
      expect(s.toLowerCase(), `${name} claims it landed`).toMatch(/cannot confirm whether/);
      expect(s.toLowerCase(), `${name} invites a blind retry`).not.toMatch(/\btry again\b/);
      expect(s.toLowerCase(), `${name} says what to reload`).toMatch(/reload/);
      expect(s.toLowerCase(), `${name} says to check first`).toMatch(/check/);
    }
  });

  it("addHold RETURNS its lost answer as the unconfirmed kind, before the recompute", () => {
    const h = H();
    const body = h.slice(h.indexOf("export async function addHold("), h.indexOf("export async function updateHold("));
    expect(body).toContain("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);");
    expect(body, "…and it never becomes a saved-but").not.toContain("holdSavedBut(HOLD_ADD_UNCONFIRMED)");
    // Returned BEFORE the recompute — a hold that may not exist must not report a stale deadline.
    expect(body.indexOf("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);"))
      .toBeLessThan(body.indexOf("await recomputeOptionRelease(supabase, reservationId);"));
  });
});

/* ─────────── 6. a DECIDED refusal is still red, and still resets nothing ─────────── */

describe("PROOF 6 — red stays red", () => {
  it("every decided refusal is still RED, and none of them turned amber", () => {
    // HHR-01 RESTATED. The title was "still THROWS", and the throw was the mechanism, not the
    // claim. The claim — red, nothing written, never amber — is unchanged. HHR-01 changed the
    // mechanism on the two ROW actions for the same reason this whole file exists: a THROWN
    // sentence does not survive a production build, so the red the operator was promised arrived
    // as a Next digest and an HTTP 500 instead. `refused` is returned, and `renderHoldOutcome`
    // paints it red with setMsgErr(true) — pinned in holdRowActionsHhr01.test.ts.
    // addHold still throws its two (out of HHR-01's scope), and they are pinned here unchanged.
    const h = H();
    for (const t of [
      "if (isMissingReservationForHold(ei)) throw new Error(NOT_FOUND);",
      "if (wasRefusedByDatabase(ei)) throw new Error(HOLD_WRITE_FAILED);",
      "if (!data?.length) return holdRefused(HOLD_CHANGED);",
      // UPDATED: the delete branch split when its LOST answer became a return. The DECIDED half
      // is what this test is about, and it is still red.
      "if (wasRefusedByDatabase(error)) return holdRefused(HOLD_DELETE_FAILED);",
      "if (wasRefusedByDatabase(error)) return holdRefused(HOLD_WRITE_FAILED);",
      "if (isMissingReservationForHold(error)) return holdRefused(NOT_FOUND);",
    ]) expect(h, t).toContain(t);
    // None of them was converted into an outcome — that would have turned red into amber.
    expect(h).not.toMatch(/holdSavedBut\(\s*(NOT_FOUND|HOLD_WRITE_FAILED|HOLD_CHANGED|HOLD_DELETE_FAILED)/);
    expect(h).not.toMatch(/holdUnconfirmed\(\s*(NOT_FOUND|HOLD_WRITE_FAILED|HOLD_CHANGED|HOLD_DELETE_FAILED)/);
  });

  it("the outcome type names a refusal, and keeps it apart from the two amber kinds", () => {
    // HHR-01 RESTATED, and REVERSED on purpose. The old assertion said "no refused variant, on
    // purpose" — the purpose being that a refusal travelled as a throw. The alpha proved that
    // purpose unreachable in production, so `refused` is now the fourth kind. What this test
    // really protects is that the four do not COLLAPSE, and that is asserted below: the two amber
    // kinds keep their own spellings, and `holdLanded` is false for a refusal.
    const t = RAW("lib/reservation/holdOutcome.ts");
    expect(t).toContain('| { readonly kind: "saved" }');
    expect(t).toContain('| { readonly kind: "saved_but"; readonly message: string }');
    expect(t).toContain('| { readonly kind: "unconfirmed"; readonly message: string }');
    expect(t).toContain('| { readonly kind: "refused"; readonly message: string };');
    expect(holdLanded(holdRefused("no.")), "a refusal wrote nothing, so it did not land").toBe(false);
    expect(holdRefused("no.").kind).not.toBe("unconfirmed");
    expect(t, "…and no fifth spelling of failure crept in").not.toMatch(/kind: "failed"|kind: "error"/);
  });

  it("a thrown refusal still reaches wrap's red branch and resets nothing", () => {
    const u = U();
    // `landed` is false for any message without the prefix, so msgErr is set — red.
    const SB = SAVED_BUT();
    const classify = (m: string) => (m.startsWith(SB) ? "amber" : "red");
    expect(classify(sentence(HOLD(), "HOLD_WRITE_FAILED"))).toBe("red");
    expect(classify(sentence(HOLD(), "HOLD_READ_FAILED"))).toBe("red");
    expect(classify("Not found or not permitted.")).toBe("red");
    // The add form only resets inside the `wrap` success branch, so a throw skips it entirely.
    expect(u).toContain("if (await wrap(() => addHold(r.id,");
  });
});

/* ─────────── 7 + 8. the business rules under all of this did not move ─────────── */

describe("PROOF 7/8 — recompute placement, payloads and permissions are unchanged", () => {
  it("recomputeOptionRelease is still called at exactly the same three sites", () => {
    const h = H();
    const calls = h.match(/await recomputeOptionRelease\(supabase, \w+\);/g) ?? [];
    expect(calls.length, "addHold, updateHold, deleteHold").toBe(3);
    expect(h).toContain("try { await recomputeOptionRelease(supabase, reservationId); }");
    expect((h.match(/try \{ await recomputeOptionRelease\(supabase, target\); \}/g) ?? []).length,
      "updateHold and deleteHold both recompute their resolved target").toBe(2);
    // The seeding action is still the deliberate exception.
    const seed = h.slice(h.indexOf("export async function createDefaultHolds"), h.indexOf("export interface HoldInput"));
    expect(seed.length, "the createDefaultHolds slice is bounded and non-empty").toBeGreaterThan(200);
    expect(seed, "the seeding action does not recompute").not.toContain("recomputeOptionRelease");
  });

  it("the recompute helper itself is untouched — same throws, same never-write-null rule", () => {
    const h = H();
    const fn = h.slice(h.indexOf("async function recomputeOptionRelease("));
    const body = fn.slice(0, fn.indexOf("\n}") + 2);
    expect((body.match(/if \((?:eh|er|eu)\) throw/g) ?? []).length, "one per checked round trip").toBe(3);
    expect(body).toContain("if (!upd?.length) throw new Error(`${RECOMPUTE_FAILED}: the reservation was not writable.`);");
    expect((body.match(/RECOMPUTE_FAILED/g) ?? []).length).toBe(4);
    expect(body, "it still refuses to swallow").not.toMatch(/catch\s*\(/);
  });

  it("the permission guards are all still there, on the same paths", () => {
    const h = H();
    expect(h).toContain("assertHoldCreateAllowed(role, input);");
    expect(h).toContain("assertHoldPatchAllowed(role, requested)");
    expect(h).toContain('assertHoldAction(role, "delete")');
    // release/cancel deliberately carry no guard of their own — they delegate to the gated update.
    const rel = h.slice(h.indexOf("export async function releaseHold"), h.indexOf("export async function deleteHold"));
    expect(rel, "release/cancel must not grow their own guard").not.toContain("assertHoldAction(role,");
  });

  it("the insert payload, the dates and the status derivation are unchanged", () => {
    const h = H();
    expect(h).toContain("const confirmed = status === \"held\";");
    expect(h).toContain("assertHoldRoomsBeforeConfirm({ rooms, rooms_released: 0 }, { status });");
    expect(h).toContain("release_date: resolveCreateReleaseDate(");
    expect(h).toContain("input.releaseDate, createReleaseAnchor(role, checkIn), r.start_date as string | null, todayIso()),");
    expect(h).toContain("supplier_id: uuidOrNull(input.supplierId), hotel_name: parseHotelName(input.hotelName),");
    // addHold inserts ONE row with an object literal; createDefaultHolds bulk-inserts an array and
    // so does not match this shape. One is the right answer, and the seeder is checked separately.
    expect((h.match(/\.from\("reservation_hold"\)\.insert\(\{/g) ?? []).length, "addHold: exactly one row insert").toBe(1);
    const addBody = h.slice(h.indexOf("export async function addHold("), h.indexOf("export async function updateHold("));
    expect((addBody.match(/\.insert\(/g) ?? []).length, "and it is addHold's").toBe(1);
    // Scoped to addHold. `createDefaultHolds` has always used an exact count for its OWN
    // idempotency check (a second press finds rows and returns 0) — that is pre-existing and
    // deliberate, and a file-wide ban would have failed on it.
    expect(addBody, "no idempotency probe or constraint was introduced on the add path")
      .not.toMatch(/count:\s*"exact"|\.upsert\(|onConflict/);
  });

  it("the compare-and-swap on update is intact", () => {
    const h = H();
    expect(h).toContain('q = row.status === null || row.status === undefined ? q.is("status", null) : q.eq("status", row.status);');
    expect(h).toContain('if (row.rooms !== null && row.rooms !== undefined) q = q.eq("rooms", row.rooms);');
    expect(h).toContain('if (row.confirmed !== null && row.confirmed !== undefined) q = q.eq("confirmed", row.confirmed);');
  });
});

/* ─────────── 10. what earlier slices protected is still protected ─────────── */

describe("PROOF 10 — the PR #110 / #111 / #115 / #116 protections still hold", () => {
  it("#110/#111 — the authored sentence and its prefix are byte-for-byte what they were", () => {
    expect(HOLD()).toContain('const RECOMPUTE_FAILED = "The hold was saved, but the reservation option-release deadline could not be updated";');
    expect(UI()).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(RECOMPUTE_FAILED().startsWith(SAVED_BUT())).toBe(true);
  });

  it("#115 — addHold's lost answer is still RETURNED, and still not marked or thrown", () => {
    const h = H();
    expect(h).toContain("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);");
    const body = h.slice(h.indexOf("export async function addHold("), h.indexOf("export async function updateHold("));
    expect(body, "addHold must not THROW the lost answer").not.toMatch(/:\s*HOLD_ADD_UNCONFIRMED\)/);
    // createDefaultHolds still throws the same constant on purpose — it is idempotent.
    const seed = h.slice(h.indexOf("export async function createDefaultHolds"), h.indexOf("export interface HoldInput"));
    expect(seed, "the idempotent seeder keeps its red lost answer").toContain("HOLD_ADD_UNCONFIRMED)");
  });

  it("#116 — the money transport is untouched by this slice", () => {
    const p = code(RAW("app/reservations/paymentActions.ts"));
    const c = code(RAW("app/reservations/guideCashActions.ts"));
    for (const [name, src] of [["paymentActions", p], ["guideCashActions", c]] as const) {
      expect(src, `${name} still returns its refusals`).toMatch(/return refused\("/);
      expect(src, `${name} must not adopt the hold outcome`).not.toContain("holdOutcome");
    }
    expect(U()).toContain("if (!res.ok) throw asRefusal(res.message);");
  });

  it("the hold outcome type did NOT get forced onto the money SaveResult, or vice versa", () => {
    // They model different questions. SaveResult is ok-or-refused; a hold write also has
    // landed-with-warning, which SaveResult cannot say without making it look like a clean success.
    const t = RAW("lib/reservation/holdOutcome.ts");
    // Comment-stripped: the header EXPLAINS why SaveResult was not reused, so the raw file names
    // it on purpose. What must not exist is a real import or reference in the code itself.
    expect(code(t), "the hold type does not import the money one").not.toContain("saveResult");
    expect(code(t), "nor reference its constructors").not.toMatch(/\brefused\(|\bsaved\(/);
    expect(RAW("lib/ui/saveResult.ts"), "and the money one knows nothing about holds").not.toContain("hold");
  });

  it("nothing outside the hold path started returning a hold outcome", () => {
    // Only holdActions may produce one, and only the reservation detail screen may read one.
    for (const f of [
      "app/reservations/dayActions.ts", "app/reservations/headerActions.ts",
      "app/reservations/costActions.ts", "app/reservations/serviceLineActions.ts",
    ]) expect(code(RAW(f)), `${f} must not adopt the hold outcome`).not.toContain("holdOutcome");
  });
});
