/**
 * HARDENING (data-loss safety) — savePlanItems must validate/normalize EVERY incoming item and build the
 * full insert `rows` set BEFORE it deletes any existing itinerary_plan_item rows. Previously the delete ran
 * first, so an invalid payload threw AFTER the plan had already been wiped — a data-loss window in the
 * constructor "save whole plan" path.
 *
 * constructor/actions.ts is a "use server" module with no injectable Supabase seam (the client comes from
 * actionContext()) and must NOT be refactored to add one (see programmeItemPersistence.test.ts). The repo's
 * established way to pin ordering/safety in such an un-mockable server action is a SOURCE-PIN scan (cf.
 * lib/itinerary/contributionSecuritySweep.test.ts). We isolate the savePlanItems body and assert its
 * control-flow order, then link behaviourally to the pure normalizer that produces the {ok:false} gate.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizePlanItemForPersistence, type PlanItemInputLike } from "../../lib/constructor/programmeItemPersistence";

const HERE = dirname(fileURLToPath(import.meta.url));
const ACTIONS = readFileSync(resolve(HERE, "actions.ts"), "utf8");
// savePlanItems is the LAST export in actions.ts, so slicing from its signature to EOF is exactly its body.
const BODY = ACTIONS.slice(ACTIONS.indexOf("export async function savePlanItems"));

// Control-flow anchors inside the function body (character offsets, -1 when absent).
const iPlanCheck = BODY.indexOf('from("itinerary_plan").select("id")');
const iNormalize = BODY.indexOf("normalizePlanItemForPersistence(");
const iInvalidThrow = BODY.indexOf("if (!res.ok) throw");
const iRowsPush = BODY.indexOf("rows.push(");
const iDelete = BODY.indexOf('from("itinerary_plan_item").delete()');
const iInsertGuard = BODY.indexOf("if (rows.length)");
const iInsert = BODY.indexOf('from("itinerary_plan_item").insert(rows)');

describe("savePlanItems — validate/normalize before any delete (data-loss safety)", () => {
  it("isolates a non-empty savePlanItems body with every anchor present", () => {
    expect(BODY.startsWith("export async function savePlanItems")).toBe(true);
    for (const [name, idx] of Object.entries({
      iPlanCheck, iNormalize, iInvalidThrow, iRowsPush, iDelete, iInsertGuard, iInsert,
    })) {
      expect(idx, `anchor ${name} present`).toBeGreaterThan(-1);
    }
  });

  it("normalization/validation and the full rows[] build run BEFORE the delete", () => {
    expect(iNormalize).toBeLessThan(iDelete);
    expect(iRowsPush).toBeLessThan(iDelete);
  });

  it("an invalid item throws BEFORE the delete is reached (closes the data-loss window)", () => {
    expect(iInvalidThrow).toBeLessThan(iDelete);
  });

  it("has EXACTLY ONE delete on itinerary_plan_item (no earlier/bypass delete)", () => {
    const deletes = BODY.match(/from\("itinerary_plan_item"\)\.delete\(\)/g) ?? [];
    expect(deletes.length).toBe(1);
  });

  it("the successful path still deletes THEN inserts, in the same order/targets as before", () => {
    expect(iDelete).toBeLessThan(iInsert);
    expect(BODY).toContain('from("itinerary_plan_item").delete().eq("plan_id", planId)');
    expect(BODY).toContain('from("itinerary_plan_item").insert(rows)');
  });

  it("an empty valid payload still clears the plan (delete unconditional; insert guarded)", () => {
    // delete precedes the `if (rows.length)` guard => rows=[] clears the plan and skips the insert.
    expect(iDelete).toBeLessThan(iInsertGuard);
    expect(iInsertGuard).toBeLessThan(iInsert);
  });

  it("keeps the read-only plan-writable check first (before delete)", () => {
    expect(iPlanCheck).toBeLessThan(iNormalize);
    expect(iPlanCheck).toBeLessThan(iDelete);
  });

  it("preserves the legacy empty-title drop and introduces no RPC / DB function", () => {
    expect(BODY).toContain("if (!i.title?.trim()) continue");
    expect(BODY.includes(".rpc(")).toBe(false);
  });

  it("does NOT assume S4b provenance columns (PR #33 not merged)", () => {
    expect(BODY).toContain("rows.push({ tenant_id: tenantId, plan_id: planId, ...res.row });");
    expect(BODY.includes("auto_hash")).toBe(false);
    expect(/\borigin\b/.test(BODY)).toBe(false);
  });
});

describe("savePlanItems — the {ok:false} gate that now aborts BEFORE the delete", () => {
  // The loop throws exactly when normalizePlanItemForPersistence returns {ok:false}; these payloads
  // previously wiped the plan (delete ran first) and now abort while the plan is still intact.
  const invalid: [string, PlanItemInputLike][] = [
    ["programme note with non-zero fee", { dayNo: 1, sourceKind: "custom", type: "note", sourceId: null, fee: 3, title: "Meet at lobby" }],
    ["note with non-custom source_kind", { dayNo: 1, sourceKind: "restaurant", type: "note", title: "X" }],
    ["typical meal carrying a source_id", { dayNo: 1, sourceKind: "custom", type: "meal", sourceId: "s1", fee: 0, title: "Lunch" }],
  ];
  it.each(invalid)("%s is rejected {ok:false}", (_label, input) => {
    expect(normalizePlanItemForPersistence(input).ok).toBe(false);
  });

  it("a valid catalogue row normalizes ok (successful path still deletes+inserts)", () => {
    const r = normalizePlanItemForPersistence({ dayNo: 1, sourceKind: "landmark", sourceId: "l1", type: "museum", title: "Old City" });
    expect(r.ok).toBe(true);
  });
});
