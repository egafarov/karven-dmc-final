import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Source-pin tests for Spec Pack S · Phase S1 (restaurant multi-cuisine + typical meal defaults).
// These guard the wiring that pure unit tests cannot see (server actions, loaders, migrations, UI).
const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

describe("migration 0075 — restaurant multi-cuisine", () => {
  const sql = read("../../../supabase/migrations/0075_restaurant_multi_cuisine.sql");
  it("adds cuisines text[] additively and keeps the legacy cuisine column", () => {
    expect(sql).toMatch(/add column if not exists cuisines text\[\]/i);
    expect(sql).not.toMatch(/drop column .*cuisine\b/i);
  });
  it("backfills from the existing single cuisine", () => {
    expect(sql).toMatch(/set cuisines = array\[cuisine\]/i);
  });
  it("is apply-before-merge gated and has a rollback block", () => {
    expect(sql).toMatch(/MIGRATION GATE/);
    expect(sql).toMatch(/ROLLBACK BLOCK/);
    expect(sql).toMatch(/drop column if exists cuisines/i);
  });
  it("does NOT implement restaurant working-days (owner exclusion)", () => {
    expect(sql).not.toMatch(/closed_days|working_days/i);
  });
});

describe("migration 0076 — meal_price_default", () => {
  const sql = read("../../../supabase/migrations/0076_meal_price_default.sql");
  it("creates the table with the expected columns", () => {
    expect(sql).toMatch(/create table if not exists public\.meal_price_default/i);
    expect(sql).toMatch(/meal_kind text not null default 'Both' check \(meal_kind in \('Lunch','Dinner','Both'\)\)/i);
    expect(sql).toMatch(/price_pp numeric\(12,2\) not null default 0 check \(price_pp >= 0\)/i);
    expect(sql).toMatch(/office_id uuid references public\.office\(id\)/i);
  });
  it("does NOT lock currency to a USD/EUR enum (free text, requirement 7)", () => {
    expect(sql).toMatch(/currency text not null default 'USD'/i);
    expect(sql).not.toMatch(/check\s*\(\s*currency\s+in/i);   // no `check (currency in ('USD','EUR'))`
  });
  it("mirrors restaurant RLS — read=tenant, write=admin/master/supervisor", () => {
    expect(sql).toMatch(/for select using \(tenant_id = private\.auth_tenant_id\(\)\)/i);
    expect(sql).toMatch(/private\.auth_role\(\) = any \(array\['admin','master','supervisor'\]\)/i);
  });
  it("has no seed rows (no demo prices injected onto prod) + rollback block", () => {
    expect(sql).not.toMatch(/insert into public\.meal_price_default/i);
    expect(sql).toMatch(/drop table if exists public\.meal_price_default/i);
  });
});

describe("restaurant actions — multi-cuisine write", () => {
  const src = stripComments(read("./actions.ts"));
  it("normalises cuisines and derives the legacy primary cuisine", () => {
    expect(src).toMatch(/normalizeCuisines/);
    expect(src).toMatch(/primaryCuisine/);
    expect(src).toMatch(/cuisine: cc\.cuisine, cuisines: cc\.cuisines/);
  });
  it("applies to BOTH create and update (two write sites)", () => {
    expect(src.match(/cuisine: cc\.cuisine, cuisines: cc\.cuisines/g)?.length).toBe(2);
  });
});

describe("meal defaults actions — guarded writes", () => {
  const src = stripComments(read("./mealDefaultsActions.ts"));
  it("guards writes to admin/master/supervisor (defense-in-depth over RLS)", () => {
    expect(src).toMatch(/WRITE_ROLES = \["admin", "master", "supervisor"\]/);
    expect(src.match(/if \(!WRITE_ROLES\.includes\(role\)\) throw/g)?.length).toBe(2);
  });
  it("scopes inserts to the tenant and validates meal_kind", () => {
    expect(src).toMatch(/tenant_id: tenantId/);
    expect(src).toMatch(/oneOf\(input\.mealKind, MEAL_KINDS, "Both"\)/);
  });
});

describe("loaders wire the new data", () => {
  it("restaurants page loads meal_price_default + offices and passes them down", () => {
    const src = read("./page.tsx");
    expect(src).toMatch(/from\("meal_price_default"\)/);
    expect(src).toMatch(/from\("office"\)\.select\("id,name"\)/);
    expect(src).toMatch(/mealDefaults=\{mealDefaults \?\? \[\]\}/);
    expect(src).toMatch(/offices=\{offices \?\? \[\]\}/);
  });
  it("quote page loads ACTIVE meal defaults and passes them to QuoteClient", () => {
    const src = read("../quote/page.tsx");
    expect(src).toMatch(/from\("meal_price_default"\)[\s\S]*\.eq\("active", true\)/);
    expect(src).toMatch(/mealDefaults=\{mealDefaults \?\? \[\]\}/);
  });
});

describe("QuoteClient — explicit meal insert, no blind auto-seed, immutable loaded snapshots", () => {
  const src = read("../quote/QuoteClient.tsx");
  it("a NEW quote is NOT auto-seeded from defaults — it uses the original base lines", () => {
    expect(src).toMatch(/init\?\.lines\.length \? structuredClone\(init\.lines\) : structuredClone\(DEMO_INPUT\.lines\)/);
    expect(src).not.toMatch(/seedQuoteLines/);
  });
  it("provides an EXPLICIT 'Add typical meal' picker that inserts exactly one line via mealDefaultToLine", () => {
    expect(src).toMatch(/Add typical meal/);
    expect(src).toMatch(/setLines\(\(p\) => \[\.\.\.p, mealDefaultToLine\(md\)\]\)/);
  });
  it("a LOADED quote still uses its frozen snapshot lines verbatim (immutability)", () => {
    expect(src).toMatch(/init\?\.lines\.length \? structuredClone\(init\.lines\)/);
  });
});

describe("RestaurantsClient UI wiring", () => {
  const src = read("./RestaurantsClient.tsx");
  it("renders the meal-defaults management section", () => {
    expect(src).toMatch(/<MealDefaultsSection defaults=\{mealDefaults\} offices=\{offices\} canEdit=\{canEdit\}/);
  });
  it("uses a multi-cuisine chip control writing cuisines[]", () => {
    expect(src).toMatch(/set\(\{ cuisines:/);
    expect(src).toMatch(/cuisinesLabel\(r\)/);
  });
});

describe("adversarial-review hardening (S1)", () => {
  it("0076 enforces same-tenant office_id via a BEFORE trigger", () => {
    const sql = read("../../../supabase/migrations/0076_meal_price_default.sql");
    expect(sql).toMatch(/meal_price_default_office_tenant_check/);
    expect(sql).toMatch(/before insert or update on public\.meal_price_default/i);
    expect(sql).toMatch(/o\.tenant_id = new\.tenant_id/);
  });
  it("0076 is policy-idempotent and constrains dates + currency length + created_by default", () => {
    const sql = read("../../../supabase/migrations/0076_meal_price_default.sql");
    expect(sql.match(/drop policy if exists/gi)?.length).toBe(2);
    expect(sql).toMatch(/valid_from is null or valid_to is null or valid_from <= valid_to/i);
    expect(sql).toMatch(/char_length\(currency\) between 1 and 8/i);
    expect(sql).toMatch(/created_by uuid default auth\.uid\(\)/i);
  });
  it("meal defaults action checks same-tenant office + uppercases currency + guards date order", () => {
    const src = stripComments(read("./mealDefaultsActions.ts"));
    expect(src).toMatch(/from\("office"\)\.select\("id"\)\.eq\("id", input\.officeId\)/);
    expect(src).toMatch(/\(cap\(input\.currency, 8\) \|\| "USD"\)\.toUpperCase\(\)/);
    expect(src).toMatch(/valid-from must be on or before valid-to/i);
  });
  it("meal-default helper normalises currency case and the blind seed helper is GONE", () => {
    const src = read("../../lib/restaurant/mealPriceDefault.ts");
    expect(src).toMatch(/\.trim\(\)\.toUpperCase\(\)/);
    expect(src).not.toMatch(/seedQuoteLines/);
    expect(src).not.toMatch(/resolveMealPriceDefault/);
  });
});
