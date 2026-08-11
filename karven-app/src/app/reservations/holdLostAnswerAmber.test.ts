// A-008 HOLD LOST-ANSWER FINISH — all three hold writes report an unknown outcome the same way.
//
// PR #117 gave hold writes a three-way outcome (saved / saved_but / unconfirmed) and moved the
// post-write SAVED_BUT warning onto it. It converted only ONE lost answer, addHold's, because that
// was the one already returning. updateHold and deleteHold kept throwing theirs, and a thrown
// sentence is replaced by Next in a production build — so `wrap` saw an unrecognised message,
// `landed` came back false, and "we do not know whether this landed" was painted RED.
//
// Red is the tone that says "it failed, do it again". On a write that may well have committed, on
// tables with no unique constraint, that is the instruction that produces the duplicate. addHold
// was fixed for exactly this reason; update and delete are the same hazard with the same cure.
//
// This slice is cheap and safe precisely BECAUSE PR #117 landed first: the return type, the client
// renderer, the type guard and the amber channel already exist and are already pinned. Nothing new
// is invented here — two branches change from `throw` to `return holdUnconfirmed(...)`.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { holdSaved, holdSavedBut, holdUnconfirmed, holdLanded, isHoldWriteOutcome } from "../../lib/reservation/holdOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const HOLD = () => RAW("app/reservations/holdActions.ts");
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");
const H = () => code(HOLD()); const U = () => code(UI());
const sentence = (src: string, name: string): string => {
  const decl = (src.match(new RegExp(`const ${name} =[\\s\\S]*?;`)) ?? [""])[0];
  return (decl.match(/"([^"]*)"/g) ?? []).map((q) => q.slice(1, -1)).join("");
};
const SAVED_BUT = () => sentence(UI(), "SAVED_BUT");
const RECOMPUTE_FAILED = () => sentence(HOLD(), "RECOMPUTE_FAILED");
const LOST = ["HOLD_ADD_UNCONFIRMED", "HOLD_UPDATE_UNCONFIRMED", "HOLD_DELETE_UNCONFIRMED"] as const;

/** The body of one exported action, bounded so a scan cannot drift into its neighbour. */
const bodyOf = (name: string, next: string): string => {
  const h = H();
  const a = h.indexOf(`export async function ${name}(`);
  const b = h.indexOf(`export async function ${next}(`);
  expect(a, `${name} located`).toBeGreaterThan(-1);
  expect(b, `${next} located, and after it`).toBeGreaterThan(a);
  return h.slice(a, b);
};

describe("the scans are not vacuous", () => {
  it("the file loads and all three lost-answer sentences really came out", () => {
    expect(HOLD()).toMatch(/^\s*["']use server["']/);
    for (const n of LOST) expect(sentence(HOLD(), n).length, n).toBeGreaterThan(60);
    expect(SAVED_BUT()).toBe("The hold was saved, but");
  });
});

/* ─────────── 1. all three lost answers now share ONE transport ─────────── */

describe("add, update and delete report an unknown outcome identically", () => {
  it("each RETURNS holdUnconfirmed with its own sentence", () => {
    const h = H();
    expect(h).toContain("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);");
    expect(h).toContain("return holdUnconfirmed(HOLD_UPDATE_UNCONFIRMED);");
    expect(h).toContain("return holdUnconfirmed(HOLD_DELETE_UNCONFIRMED);");
    expect((h.match(/return holdUnconfirmed\(/g) ?? []).length, "exactly three, one per write").toBe(3);
  });

  it("and none of them is thrown any more, on the three WRITE paths", () => {
    // Scoped past createDefaultHolds on purpose. The seeder still throws HOLD_ADD_UNCONFIRMED and
    // must keep doing so — it is idempotent, so a red lost answer there cannot produce a duplicate
    // (a second press finds rows and returns 0). A file-wide ban would fail on that legitimate
    // sibling, which is exactly the mistake this comment exists to stop someone repeating.
    const h = H();
    const writes = h.slice(h.indexOf("export async function addHold("));
    expect(writes.length, "the write region was located").toBeGreaterThan(1000);
    expect(writes, "the seeder is NOT in this slice").not.toContain("export async function createDefaultHolds");
    for (const n of LOST) {
      expect(writes, `${n} is thrown again`).not.toMatch(new RegExp(`throw new Error\\([^)]*${n}`));
      expect(writes, `${n} is thrown via a ternary again`).not.toMatch(new RegExp(`:\\s*${n}\\s*\\)`));
    }
  });

  it("each lives in its OWN action — no path borrowed another's sentence", () => {
    expect(bodyOf("addHold", "updateHold")).toContain("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);");
    expect(bodyOf("updateHold", "releaseHold")).toContain("return holdUnconfirmed(HOLD_UPDATE_UNCONFIRMED);");
    // deleteHold is the last exported action, so it is bounded by end-of-file rather than a peer.
    const h = H();
    const del = h.slice(h.indexOf("export async function deleteHold("));
    expect(del).toContain("return holdUnconfirmed(HOLD_DELETE_UNCONFIRMED);");
    expect(del, "delete must not use the add or update sentence")
      .not.toMatch(/holdUnconfirmed\(HOLD_(ADD|UPDATE)_UNCONFIRMED\)/);
  });

  it("createDefaultHolds is still the deliberate exception — idempotent, so its red is safe", () => {
    const h = H();
    const seed = h.slice(h.indexOf("export async function createDefaultHolds"), h.indexOf("export interface HoldInput"));
    expect(seed.length, "the seeder slice is bounded and non-empty").toBeGreaterThan(200);
    expect(seed, "the seeder keeps throwing its lost answer").toContain("HOLD_ADD_UNCONFIRMED)");
    expect(seed, "…and does not return one").not.toContain("return holdUnconfirmed(");
  });

  it("each returns BEFORE the recompute — there is no committed write to roll a deadline up from", () => {
    const up = bodyOf("updateHold", "releaseHold");
    expect(up.indexOf("return holdUnconfirmed(HOLD_UPDATE_UNCONFIRMED);"))
      .toBeLessThan(up.indexOf("await recomputeOptionRelease(supabase, target);"));
    const h = H();
    const del = h.slice(h.indexOf("export async function deleteHold("));
    expect(del.indexOf("return holdUnconfirmed(HOLD_DELETE_UNCONFIRMED);"))
      .toBeLessThan(del.indexOf("await recomputeOptionRelease(supabase, target);"));
  });
});

/* ─────────── 2. the wording rules, on all three ─────────── */

describe("no unconfirmed sentence borrows saved-but, or claims the hold landed", () => {
  it("none contains the SAVED_BUT prefix or the recompute sentence", () => {
    for (const n of LOST) {
      const s = sentence(HOLD(), n);
      expect(s, `${n} borrows the amber prefix`).not.toContain(SAVED_BUT());
      expect(s, `${n} borrows the recompute sentence`).not.toContain(RECOMPUTE_FAILED());
      expect(s.toLowerCase(), `${n} says "saved, but"`).not.toContain("saved, but");
    }
  });

  it("each hedges rather than asserting, and names what to check", () => {
    for (const n of LOST) {
      const s = sentence(HOLD(), n);
      const low = s.toLowerCase();
      expect(low, `${n} must hedge`).toMatch(/cannot confirm whether/);
      expect(low, `${n} invites a blind retry`).not.toMatch(/\btry again\b/);
      expect(low, `${n} claims nothing was written`).not.toMatch(/nothing (was|has been) /);
      expect(low, `${n} names the remedy`).toMatch(/reload/);
      expect(low, `${n} says to check first`).toMatch(/check/);
      expect(low, `${n} names the consequence of pressing again`).toMatch(/again/);
    }
  });

  it("the three are distinct — a shared sentence would hide which write it was", () => {
    const all = LOST.map((n) => sentence(HOLD(), n));
    expect(new Set(all).size).toBe(3);
  });

  it("EXECUTED: an unconfirmed outcome never reports as landed", () => {
    for (const n of LOST) {
      const o = holdUnconfirmed(sentence(HOLD(), n));
      expect(o.kind).toBe("unconfirmed");
      expect(holdLanded(o), `${n} must not read as landed`).toBe(false);
      expect(isHoldWriteOutcome(o)).toBe(true);
    }
    // …while both landed kinds still do.
    expect(holdLanded(holdSaved())).toBe(true);
    expect(holdLanded(holdSavedBut("m"))).toBe(true);
  });
});

/* ─────────── 3. the client renders them amber, and does not treat them as landed ─────────── */

describe("the client half is already in place, and covers all three", () => {
  it("the renderer paints any unconfirmed outcome amber, whichever action produced it", () => {
    const u = U();
    // HHR-01 RESTATED, not dropped. The renderer gained a fourth kind (`refused`) and now REPORTS
    // whether the write landed, so its opening line returns `true` instead of falling out. What
    // this test is about is unchanged and still pinned below: an unconfirmed outcome is amber.
    expect(u).toContain('if (!isHoldWriteOutcome(out) || out.kind === "saved") return true;');
    expect(u).toContain("setMsg(out.message); setMsgErr(false); setMsgWarn(true);");
    // msgErr false + msgWarn true IS the amber channel.
    expect(u).toContain('msgErr ? "border-red-300 bg-red-50 font-semibold text-red-800" : msgWarn ? "border-amber-300 bg-amber-50');
    expect(u).toContain('{msgErr ? "Refused. " : msgWarn ? "Not confirmed. " : ""}');
  });

  it("the renderer is reached by EVERY hold call site, because it lives inside wrap", () => {
    const u = U();
    // HHR-01 RESTATED: `wrap` now takes its landed answer FROM the renderer, because a returned
    // `refused` did not land. The call site is the same one, in the same place, inside the try.
    expect(u).toContain("try { landed = renderHoldOutcome(await fn()); }");
    // Row cells, re-open, release, cancel and delete all go through wrap/confirmWrap, so none of
    // them needed its own wiring — this is why the slice is two lines of action code.
    expect(u).toContain("const confirmWrap = (message: string, fn: () => Promise<unknown>) => { if (typeof window === \"undefined\" || window.confirm(message)) wrap(fn); };");
    for (const call of ["releaseHold(h.id, r.id)", "cancelHold(h.id, r.id)", "deleteHold(h.id, r.id)"])
      expect(u, `${call} still routed through the confirm wrapper`).toContain(call);
  });

  it("the screen still refreshes on every outcome, thrown or returned", () => {
    expect(U()).toContain("finally { startRefresh(() => { router.refresh(); }); setSaving(false); }");
  });

  it("only the ADD form resets, and it still asks the outcome's kind, never the boolean", () => {
    const u = U();
    expect(u).toContain('if (kind === "unconfirmed") {');
    expect(u).toContain('if (kind === "saved") setMsg("Hold added.");');
    // Row-level edits have no form to reset, so an unconfirmed there is purely the amber sentence.
    const guard = u.indexOf('if (kind === "unconfirmed") {');
    const clear = u.indexOf('setHd({ hotelName: "", rooms: "", roomType: String(HOLD_DEFAULT_ROOM_TYPE), releaseDate: "", checkIn: "", checkOut: "" });');
    expect(clear, "the reset stays in the else arm").toBeGreaterThan(guard);
  });
});

/* ─────────── 4. the wrap docblock now says what the boolean actually means ─────────── */

describe("the wrap docblock is honest about its boolean", () => {
  it("it no longer claims the boolean means the write LANDED", () => {
    const u = UI();
    const at = u.indexOf("async function wrap(fn: () => Promise<unknown>): Promise<boolean> {");
    expect(at, "wrap located").toBeGreaterThan(-1);
    // The docblock is the comment block immediately above the signature.
    const doc = u.slice(Math.max(0, u.lastIndexOf("/**", at)), at);
    expect(doc.length, "a docblock really is there").toBeGreaterThan(200);
    expect(doc, "the old false claim is gone")
      .not.toContain("Returns whether the write LANDED. True on success — and ALSO true for a saved-but-incomplete");
    expect(doc, "it says what true actually means").toMatch(/did NOT throw|does not mean|not the same as/);
    expect(doc, "it names the unconfirmed case explicitly").toContain("unconfirmed");
    expect(doc, "…and warns about the hazard it creates").toMatch(/clear|reset/i);
  });

  it("the signature and the boolean itself are unchanged — only the description was wrong", () => {
    const u = UI();
    expect(u).toContain("async function wrap(fn: () => Promise<unknown>): Promise<boolean> {");
    expect(u).toContain("let landed = true;");
    expect(u).toContain("return landed;");
    expect(u).toContain("catch (e) { const m = e instanceof Error ? e.message : String(e); landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed); }");
  });
});

/* ─────────── 5. everything PR #117 and earlier established is still true ─────────── */

describe("nothing from PR #117 or before moved", () => {
  it("saved_but is untouched — same sentence, same conversion, same three call sites", () => {
    const h = H();
    expect(HOLD()).toContain('const RECOMPUTE_FAILED = "The hold was saved, but the reservation option-release deadline could not be updated";');
    expect(h).toContain("return holdSavedBut(m.startsWith(RECOMPUTE_FAILED) ? m : `${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);");
    // UPDATED BY THE OUTCOME-SURVIVABILITY SLICE: the `finally { revalidatePath… }` that used to
    // close this shape was REMOVED. It sat between the formed outcome and its return, and it set
    // the very flag Next reads to render the page into the action response, so it could destroy
    // the outcome it was standing next to. The convert-never-swallow property this pin exists for
    // is unchanged; the refresh is `router.refresh()` in the client wrapper.
    const guarded = h.match(
      /try \{ await recomputeOptionRelease\(supabase, \w+\); \}\s*catch \(e\) \{ outcome = savedButFrom\(e\); \}/g) ?? [];
    expect(guarded.length, "addHold, updateHold, deleteHold").toBe(3);
    expect((h.match(/return outcome;/g) ?? []).length).toBe(3);
    expect(RECOMPUTE_FAILED().startsWith(SAVED_BUT())).toBe(true);
  });

  it("every DECIDED refusal is still a refusal, and none became amber", () => {
    // HHR-01 RESTATED. This test was written as "still throws", and the throw was never the point
    // — the point is that a decided refusal must NOT be reported as "it may have landed". The
    // alpha showed the throw defeating that intent in production, where Next replaces a thrown
    // sentence with a digest, so the two ROW actions now RETURN `refused` instead. The claim is
    // unchanged and is asserted more strongly than before: the same sentences, on the same
    // branches, in a kind that `holdLanded` reports as false and the cell renders red.
    //
    // addHold and createDefaultHolds are outside HHR-01 and still throw theirs — pinned as such.
    const h = H();
    for (const t of [
      "if (isMissingReservationForHold(ei)) throw new Error(NOT_FOUND);",
      "if (wasRefusedByDatabase(ei)) throw new Error(HOLD_WRITE_FAILED);",
      "if (isMissingReservationForHold(error)) return holdRefused(NOT_FOUND);",
      "if (wasRefusedByDatabase(error)) return holdRefused(HOLD_WRITE_FAILED);",
      "if (wasRefusedByDatabase(error)) return holdRefused(HOLD_DELETE_FAILED);",
      "if (!data?.length) return holdRefused(HOLD_CHANGED);",
      "if (!row) return holdRefused(NOT_FOUND);",
    ]) expect(h, t).toContain(t);
    expect(h).not.toMatch(/holdUnconfirmed\(\s*(NOT_FOUND|HOLD_WRITE_FAILED|HOLD_CHANGED|HOLD_DELETE_FAILED|HOLD_READ_FAILED)/);
    expect(h).not.toMatch(/holdSavedBut\(\s*(NOT_FOUND|HOLD_WRITE_FAILED|HOLD_CHANGED|HOLD_DELETE_FAILED)/);
  });

  it("the compare-and-swap filters on update are byte-for-byte what they were", () => {
    const h = H();
    expect(h).toContain('q = row.status === null || row.status === undefined ? q.is("status", null) : q.eq("status", row.status);');
    expect(h).toContain('if (row.rooms !== null && row.rooms !== undefined) q = q.eq("rooms", row.rooms);');
    expect(h).toContain('if (row.confirmed !== null && row.confirmed !== undefined) q = q.eq("confirmed", row.confirmed);');
    expect(h).toContain('let q = supabase.from("reservation_hold").update(clean).eq("id", id);');
  });

  it("the delete stays bound to BOTH keys, and still resolves its target from the row", () => {
    const h = H();
    expect(h).toContain('const del = supabase.from("reservation_hold").delete().eq("id", id);');
    expect(h).toContain('const { data, error } = await (reservationId ? del.eq("reservation_id", reservationId) : del)');
    expect(h).toContain('const target = String(row.reservation_id ?? "") || reservationId;');
  });

  it("release and cancel still delegate, and still return what they get", () => {
    const h = H();
    expect(h).toContain('return await updateHold(id, reservationId, { status: "released" });');
    expect(h).toContain('return await updateHold(id, reservationId, { status: "cancelled" });');
    const rel = h.slice(h.indexOf("export async function releaseHold"), h.indexOf("export async function deleteHold"));
    expect(rel, "they must not grow a guard of their own").not.toContain("assertHoldAction(role,");
    expect(rel, "nor a write of their own").not.toContain('.from("reservation_hold")');
  });

  it("permissions, payload and dates are unchanged", () => {
    const h = H();
    expect(h).toContain("assertHoldCreateAllowed(role, input);");
    expect(h).toContain("assertHoldPatchAllowed(role, requested)");
    expect(h).toContain('assertHoldAction(role, "delete")');
    expect(h).toContain("release_date: resolveCreateReleaseDate(");
    expect(h).toContain("assertHoldRoomsBeforeConfirm({ rooms, rooms_released: 0 }, { status });");
  });

  it("PR #116's money transport was not touched", () => {
    for (const f of ["app/reservations/paymentActions.ts", "app/reservations/guideCashActions.ts"]) {
      const s = code(RAW(f));
      expect(s, `${f} still returns its refusals`).toMatch(/return refused\("/);
      expect(s, `${f} must not adopt the hold outcome`).not.toContain("holdOutcome");
    }
    expect(U()).toContain("if (!res.ok) throw asRefusal(res.message);");
    expect(U(), "wrapMoney is untouched").toContain("async function wrapMoney(fn: () => Promise<unknown>, unconfirmed = UNCONFIRMED_COST_LINE, staleOnRefusal = false): Promise<SaveOutcome> {");
  });
});
