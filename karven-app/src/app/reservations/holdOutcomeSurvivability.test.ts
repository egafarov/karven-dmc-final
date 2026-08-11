// A-008 HOLD OUTCOME SURVIVABILITY — nothing runs between the outcome and its return.
//
// THE ADVISORY, VERIFIED WITH A CORRECTED MECHANISM. It claimed `revalidatePath` "may throw" and
// destroy the returned outcome. `revalidatePath` does not throw from inside a server action: its
// only throws are "static generation store missing" (no work store) and "used during render", and
// neither is reachable there. That half is disproven.
//
// What IS true is worse, and it is the flag itself. Next decides whether to render the page INTO
// THE ACTION RESPONSE from exactly the flag `revalidatePath` sets:
//
//   skipPageRendering ||= workStore.pathWasRevalidated === undefined
//                      || workStore.pathWasRevalidated === ActionDidNotRevalidate
//   — next/dist/server/app-render/action-handler.js, executeActionAndPrepareForRender
//
// So the six calls in addHold/updateHold/deleteHold were opting every committed hold into a
// same-response render of TWO force-dynamic routes — the heavy render W3-004-A named as the 503
// source. A failure there reaches the browser as an error, `wrap` paints it RED, and the outcome
// the action carefully computed is never read. Red over a hold that landed is how the duplicate is
// entered, on a table with no unique constraint. Same amplification PR #113 removed from
// headerActions / dayActions / serviceLineActions, and CC-26 removed from the money mutations.
//
// NOTHING IS LOST. Both routes are `force-dynamic` (no cached render to invalidate), and the client
// already refreshes unconditionally in `wrap`'s own `finally`. `router.refresh()` increments the
// GLOBAL segment-cache version — entries are evicted lazily on read — so the reservations LIST is
// covered too, which is what the removed calls were reaching for.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const HOLD = () => RAW("app/reservations/holdActions.ts");
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");
const H = () => code(HOLD()); const U = () => code(UI());
const WRITES = ["addHold", "updateHold", "deleteHold"] as const;
const bodyOf = (fn: string): string => {
  const h = H();
  const a = h.indexOf(`export async function ${fn}(`);
  expect(a, `${fn} located`).toBeGreaterThan(-1);
  const b = h.indexOf("export async function ", a + 10);
  return h.slice(a, b === -1 ? h.length : b);
};

describe("the scans are not vacuous", () => {
  it("the files load and all three write actions are found", () => {
    expect(HOLD()).toMatch(/^\s*["']use server["']/);
    for (const fn of WRITES) expect(bodyOf(fn).length, fn).toBeGreaterThan(300);
  });
});

/* ─────────── 1. no outcome is formed and then exposed to a later failure ─────────── */

describe("PROOF 1 — nothing stands between the outcome and its return", () => {
  it("no write action calls revalidatePath at all any more", () => {
    for (const fn of WRITES)
      expect(bodyOf(fn), `${fn} must not couple its outcome to a route render`).not.toContain("revalidatePath");
  });

  it("the span from the conversion to the return contains no await and no revalidate", () => {
    for (const fn of WRITES) {
      const b = bodyOf(fn);
      const from = b.indexOf("catch (e) { outcome = savedButFrom(e); }");
      expect(from, `${fn}: the conversion is present`).toBeGreaterThan(-1);
      const span = b.slice(from + "catch (e) { outcome = savedButFrom(e); }".length, b.indexOf("return outcome;", from));
      expect(span, `${fn}: nothing awaited between outcome and return`).not.toContain("await ");
      expect(span, `${fn}: nothing revalidated between them`).not.toContain("revalidatePath");
      // The span should be essentially empty — a couple of lines of nothing.
      expect(span.replace(/\s/g, "").length, `${fn}: the span is empty`).toBe(0);
    }
  });

  it("only the SEEDING action still revalidates — it has no outcome to lose", () => {
    const h = H();
    expect((h.match(/revalidatePath\(/g) ?? []).length, "two calls, both in createDefaultHolds").toBe(2);
    const seed = h.slice(h.indexOf("export async function createDefaultHolds"), h.indexOf("export interface HoldInput"));
    expect(seed).toContain("revalidatePath(`/reservations/${reservationId}`);");
    expect(seed).toContain('revalidatePath("/reservations");');
    // PFR-E1-C widened the bare count to a discriminated `DraftHoldsResult`. The CLAIM here was
    // never "it returns a number" — it was "the seeder is not part of the outcome transport", i.e.
    // it never recomputes and therefore has no HoldWriteOutcome to survive. That is what is
    // asserted now, and it has more teeth than the old literal: returning an outcome from the
    // seeder would fail, where before only changing the word `number` would.
    expect(seed, "and it returns its own result type, not a hold outcome").toContain("Promise<DraftHoldsResult>");
    expect(seed, "no outcome is constructed here").not.toMatch(/holdSaved\(|holdSavedBut\(|holdUnconfirmed\(/);
    expect(seed, "and it still never recomputes").not.toContain("recomputeOptionRelease");
  });

  it("the lost-answer returns never reached a revalidate in the first place", () => {
    // They return BEFORE the recompute block, so they were always survivable. Pinned so a future
    // author cannot "tidy" them down into the block this slice just cleared.
    for (const [fn, konst] of [["addHold", "HOLD_ADD_UNCONFIRMED"], ["updateHold", "HOLD_UPDATE_UNCONFIRMED"],
                               ["deleteHold", "HOLD_DELETE_UNCONFIRMED"]] as const) {
      const b = bodyOf(fn);
      expect(b.indexOf(`return holdUnconfirmed(${konst});`), `${fn}: lost answer precedes the recompute`)
        .toBeLessThan(b.indexOf("await recomputeOptionRelease("));
    }
  });
});

/* ─────────── 2/3/4. the three tones still arrive, unchanged ─────────── */

describe("PROOF 2/3/4 — saved_but, unconfirmed and red are untouched", () => {
  it("saved_but still reaches the client as data, with its exact sentence", () => {
    const h = H();
    expect(HOLD()).toContain('const RECOMPUTE_FAILED = "The hold was saved, but the reservation option-release deadline could not be updated";');
    expect(h).toContain("return holdSavedBut(m.startsWith(RECOMPUTE_FAILED) ? m : `${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);");
    expect((h.match(/catch \(e\) \{ outcome = savedButFrom\(e\); \}/g) ?? []).length).toBe(3);
    expect((h.match(/return outcome;/g) ?? []).length).toBe(3);
  });

  it("unconfirmed still reaches the client as data, on all three writes", () => {
    const h = H();
    expect((h.match(/return holdUnconfirmed\(/g) ?? []).length).toBe(3);
  });

  it("red decided refusals are still RED — the two row actions now say so as data", () => {
    // HHR-01 RESTATED. "Still THROW" was the mechanism; "still red, still nothing written" is the
    // property. HHR-01 kept the property and replaced the mechanism on updateHold and deleteHold,
    // because a throw is a digest in production and the operator never saw the red at all.
    // addHold keeps its throws (out of that slice's scope) and is pinned here unchanged.
    const h = H();
    for (const t of [
      "if (isMissingReservationForHold(ei)) throw new Error(NOT_FOUND);",
      "if (wasRefusedByDatabase(ei)) throw new Error(HOLD_WRITE_FAILED);",
      "if (wasRefusedByDatabase(error)) return holdRefused(HOLD_WRITE_FAILED);",
      "if (wasRefusedByDatabase(error)) return holdRefused(HOLD_DELETE_FAILED);",
      "if (!data?.length) return holdRefused(HOLD_CHANGED);",
    ]) expect(h, t).toContain(t);
  });
});

/* ─────────── 5/6. the refresh mechanism, and the recompute ─────────── */

describe("PROOF 5/6 — router.refresh() is the refresh, and the recompute still runs", () => {
  it("the client refreshes unconditionally, in a finally, on every outcome", () => {
    const u = U();
    expect(u).toContain("finally { startRefresh(() => { router.refresh(); }); setSaving(false); }");
    expect((u.match(/finally \{ startRefresh\(\(\) => \{ router\.refresh\(\); \}\); setSaving\(false\); \}/g) ?? []).length, "wrap and wrapMoney").toBe(2);
    expect(u).toContain('import { useRouter } from "next/navigation";');
    expect(u).toContain("const router = useRouter();");
  });

  it("recomputeOptionRelease is still called at the same three sites, and still throws its four", () => {
    const h = H();
    expect((h.match(/await recomputeOptionRelease\(supabase, \w+\);/g) ?? []).length).toBe(3);
    const fn = h.slice(h.indexOf("async function recomputeOptionRelease("));
    const body = fn.slice(0, fn.indexOf("\n}") + 2);
    expect((body.match(/RECOMPUTE_FAILED/g) ?? []).length).toBe(4);
    expect(body, "it still refuses to swallow").not.toMatch(/catch\s*\(/);
  });

  it("both routes are force-dynamic, so there was no cached render to invalidate", () => {
    // This is why dropping the calls costs nothing server-side.
    for (const f of ["app/reservations/page.tsx", "app/reservations/[id]/page.tsx"])
      expect(RAW(f), f).toContain('export const dynamic = "force-dynamic"');
  });
});

/* ─────────── 7/8/10. behaviour and scope ─────────── */

describe("PROOF 7/8/10 — behaviour and scope are unchanged", () => {
  it("saved_but still lands and suppresses the success line; unconfirmed still does not land", () => {
    const u = U();
    expect(u).toContain('if (kind === "unconfirmed") {');
    expect(u).toContain('if (kind === "saved") setMsg("Hold added.");');
    const guard = u.indexOf('if (kind === "unconfirmed") {');
    const clear = u.indexOf('setHd({ hotelName: "", rooms: "", roomType: String(HOLD_DEFAULT_ROOM_TYPE), releaseDate: "", checkIn: "", checkOut: "" });');
    expect(clear, "the reset is the else arm — both landed kinds reach it").toBeGreaterThan(guard);
    // HHR-01 RESTATED — the renderer reports landing now, so its early exit returns true.
    expect(u).toContain('if (!isHoldWriteOutcome(out) || out.kind === "saved") return true;');
    expect(u).toContain("setMsg(out.message); setMsgErr(false); setMsgWarn(true);");
  });

  it("no route-lightening, Suspense, prefetch or loading boundary was added", () => {
    for (const f of ["app/reservations/holdActions.ts", "app/reservations/[id]/ReservationDetailClient.tsx"]) {
      const s = code(RAW(f));
      for (const banned of ["<Suspense", "next/dynamic", "prefetch", "loading.tsx", "unstable_cache"])
        expect(s, `${f} must not introduce ${banned}`).not.toContain(banned);
    }
    // The route configs themselves are untouched — no route-lightening by the back door.
    for (const f of ["app/reservations/page.tsx", "app/reservations/[id]/page.tsx"])
      expect(RAW(f), f).toContain('export const dynamic = "force-dynamic"');
  });

  it("payloads, permissions, dates, CAS filters and the delete binding are unchanged", () => {
    const h = H();
    expect(h).toContain("assertHoldCreateAllowed(role, input);");
    expect(h).toContain("assertHoldPatchAllowed(role, requested)");
    expect(h).toContain('assertHoldAction(role, "delete")');
    expect(h).toContain("release_date: resolveCreateReleaseDate(");
    expect(h).toContain('if (row.confirmed !== null && row.confirmed !== undefined) q = q.eq("confirmed", row.confirmed);');
    expect(h).toContain('const { data, error } = await (reservationId ? del.eq("reservation_id", reservationId) : del)');
    expect(h).toContain('return await updateHold(id, reservationId, { status: "released" });');
    expect(h).toContain('return await updateHold(id, reservationId, { status: "cancelled" });');
  });

  it("payment / guide-cash / service-line / cost behaviour was not touched", () => {
    for (const f of ["app/reservations/paymentActions.ts", "app/reservations/guideCashActions.ts"]) {
      const s = code(RAW(f));
      expect(s, `${f} still returns its refusals`).toMatch(/return refused\("/);
      expect(s, `${f} must not adopt the hold outcome`).not.toContain("holdOutcome");
    }
    expect(code(RAW("app/reservations/serviceLineActions.ts")), "service lines already had none")
      .not.toContain("revalidatePath");
  });
});
