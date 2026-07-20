// S4b / LEG-011 — source-pin for the provenance wiring: the 0072 migration is additive-only and the
// savePlanItems action round-trips origin/auto_hash (the page + client are async/large, so no render;
// mirrors reservations/[id]/finalMenusRender.test.ts and lib/reports/profitDisplayCleanupS02.test.ts).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const actionsSrc = readFileSync(resolve(HERE, "actions.ts"), "utf8");
const migSrc = readFileSync(
  resolve(HERE, "../../../supabase/migrations/0072_itinerary_plan_item_provenance.sql"), "utf8");

describe("0072 migration is additive provenance only", () => {
  it("adds origin (NOT NULL default manual) and auto_hash to itinerary_plan_item", () => {
    expect(migSrc).toMatch(/add column if not exists origin\s+text not null default 'manual'/);
    expect(migSrc).toMatch(/add column if not exists auto_hash text/);
  });
  it("constrains origin to manual|auto and backfills existing rows to manual", () => {
    expect(migSrc).toContain("check (origin in ('manual','auto'))");
    expect(migSrc).toContain("set origin = 'manual' where origin is null");
  });
  it("has no destructive DDL in the executable body (drops live only in rollback comments)", () => {
    const executable = migSrc.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(executable).not.toMatch(/drop\s+column/i);
    expect(executable).not.toMatch(/drop\s+table/i);
    expect(executable).not.toMatch(/drop\s+constraint/i);
  });
});

describe("savePlanItems round-trips provenance", () => {
  it("PlanItemInput exposes origin + autoHash", () => {
    expect(actionsSrc).toMatch(/origin\?:\s*string;\s*autoHash\?:/);
  });
  it("persists via the normalizer spread, so origin/auto_hash flow into the insert unchanged", () => {
    expect(actionsSrc).toContain("normalizePlanItemForPersistence(i)");
    expect(actionsSrc).toContain("...res.row");
  });
});
