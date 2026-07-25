import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Source-pin tests for Spec Pack S · Phase S2 (catalog country scoping).
// They lock the migration SHAPE and the server wiring that pure unit tests can't see, and
// they enforce the LOCKED S2 SCOPE (restaurant/guide/transport_company/supplier IN;
// hotels/landmark/optional_catalog/extra_service OUT) plus the safety invariants
// (RLS untouched, controlled FK, canonical backfill, hardened function).
const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const sql = read("../../supabase/migrations/0077_catalog_country_scoping.sql");

describe("migration 0077 — catalog country scoping: IN-scope shape", () => {
  it("adds controlled country_code (FK -> public.country(code)) to the four in-scope catalogs", () => {
    for (const t of ["restaurant", "guide", "transport_company", "supplier"]) {
      expect(sql).toMatch(new RegExp(`alter table public\\.${t}\\s+add column if not exists country_code text references public\\.country\\(code\\)`, "i"));
    }
  });
  it("adds soft home_office_id (FK -> office, ON DELETE SET NULL) to the three tenant-wide catalogs", () => {
    for (const t of ["restaurant", "guide", "transport_company"]) {
      expect(sql).toMatch(new RegExp(`alter table public\\.${t}\\s+add column if not exists home_office_id uuid references public\\.office\\(id\\) on delete set null`, "i"));
    }
  });
  it("does NOT put a redundant home_office_id on the office-scoped supplier", () => {
    expect(sql).not.toMatch(/alter table public\.supplier\s+add column if not exists home_office_id/i);
  });
  it("locks the post-condition counts (4 country_code, 3 home_office)", () => {
    expect(sql).toMatch(/\('restaurant','guide','transport_company','supplier'\)\) <> 4/);
    expect(sql).toMatch(/\('restaurant','guide','transport_company'\)\) <> 3/);
  });
});

describe("migration 0077 — respects the LOCKED S2 exclusions", () => {
  it("does NOT alter landmark, optional_catalog or extra_service (optional tours/landmarks = separate package)", () => {
    for (const t of ["landmark", "optional_catalog", "extra_service"]) {
      expect(sql).not.toMatch(new RegExp(`alter table public\\.${t}\\b`, "i"));
    }
  });
  it("does NOT touch hotels (already country-aware via the city table)", () => {
    expect(sql).not.toMatch(/alter table public\.hotel/i);
  });
});

describe("migration 0077 — safety invariants", () => {
  it("backfills via the canonical private.geo_normalize() against country.aliases", () => {
    expect(sql).toMatch(/private\.geo_normalize\(t\.country\)\s*=\s*any\s*\(c\.aliases\)/i);
  });
  it("excludes hotel rows (category='hotel') from the supplier backfill (hotels stay OUT)", () => {
    expect(sql).toMatch(/coalesce\(t\.category, ''\)\s*<>\s*'hotel'/i);
  });
  it("never clears or drops the legacy free-text country column", () => {
    expect(sql).not.toMatch(/drop column[^\n]*\bcountry\b(?!_code)/i);
    expect(sql).not.toMatch(/set country\s*=\s*null/i);
  });
  it("leaves RLS entirely UNCHANGED (no policy DDL at all)", () => {
    expect(sql).not.toMatch(/\b(create|drop|alter)\s+policy\b/i);
  });
  it("hardens the tenant-guard function search_path (no function_search_path_mutable)", () => {
    expect(sql).toMatch(/create or replace function private\.catalog_home_office_tenant_check/i);
    expect(sql).toMatch(/set search_path\s*=\s*''/i);
    expect(sql).toMatch(/security invoker/i);
  });
  it("is a single additive transaction with a rollback aid", () => {
    expect(sql).toMatch(/^begin;/m);
    expect(sql).toMatch(/^commit;/m);
    expect(sql).toMatch(/ROLLBACK \(manual/i);
  });
});

describe("S2 server wiring — in-scope catalog actions persist country_code", () => {
  const restaurants = read("./restaurants/actions.ts");
  const transport = read("./transport/actions.ts");
  const guides = read("./guides/actions.ts");

  it("restaurant create/update write country_code + home_office_id via the shared helpers", () => {
    expect(restaurants).toMatch(/catalogCountryCode\(input\.countryCode\)/);
    expect(restaurants).toMatch(/catalogHomeOfficeId\(supabase, tenantId, input\.homeOfficeId\)/);
    expect(restaurants).toMatch(/country_code,\s*home_office_id/);
  });
  it("transport company writes controlled country_code + soft home_office_id (keeps legacy country too)", () => {
    expect(transport).toMatch(/country_code:\s*catalogCountryCode\(input\.countryCode\)/);
    expect(transport).toMatch(/catalogHomeOfficeId\(supabase, tenantId, input\.homeOfficeId\)/);
    expect(transport).toMatch(/country:\s*cap\(input\.country/);
  });
  it("guide writes country_code + home_office_id (guide had no geography before)", () => {
    expect(guides).toMatch(/catalogCountryCode\(input\.countryCode\)/);
    expect(guides).toMatch(/catalogHomeOfficeId\(supabase, tenantId, input\.homeOfficeId\)/);
  });
});

describe("S2 lib — country helpers exist and are pure", () => {
  const scope = read("../lib/catalog/countryScope.ts");
  const geoWrite = read("../lib/catalog/geoWrite.ts");
  it("countryScope re-uses lib/geo (single source of truth) and exposes the soft sort", () => {
    expect(scope).toMatch(/from "\.\.\/geo\/countries"/);
    expect(scope).toMatch(/export function sortByCountryRelevance/);
  });
  it("geoWrite validates country against the controlled list and home office same-tenant", () => {
    expect(geoWrite).toMatch(/isValidCountryCode/);
    expect(geoWrite).toMatch(/eq\("tenant_id", tenantId\)/);
  });
});
