// S3 — source pins for the pax-tier authoring role matrix, confirmations and wiring
// (LEG-009/010, AQA-019). Client components use hooks, so — like transportVehicles.test /
// profitDisplayCleanupS02.test — we pin the SOURCE regions instead of rendering.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const quoteClient = read("app", "quote", "QuoteClient.tsx");
const quoteActions = read("app", "quote", "actions.ts");
const quotePage = read("app", "quote", "page.tsx");
const partnerActions = read("app", "partners", "actions.ts");
const partnerDetail = read("app", "partners", "[id]", "PartnerDetailClient.tsx");
const partnerPage = read("app", "partners", "[id]", "page.tsx");
const pricingPage = read("app", "pricing", "page.tsx");
const migration = readFileSync(join(process.cwd(), "supabase", "migrations", "0067_partner_pax_tiers.sql"), "utf8");

describe("S3 roles — server actions", () => {
  it("quotation authoring rejects Finance in BOTH save paths (LEG-010)", () => {
    expect(quoteActions).toContain('if (role === "finance") throw new Error("Finance is read-only for quotation authoring.")');
    expect(quoteActions.match(/assertQuotationAuthor\(role\)/g)?.length).toBe(2);
  });

  it("savePartnerPaxTiers is Admin/Master-only and strictly validates the payload", () => {
    expect(partnerActions).toContain('if (role !== "admin" && role !== "master")');
    expect(partnerActions).toContain("validatePartnerPaxTiersInput(tiers)");
    expect(partnerActions).toContain("PARTNER_PAX_TIERS_FORBIDDEN");
  });

  it("updatePartner's whitelist can NOT touch default_pax_tiers (dedicated action only)", () => {
    const allowed = partnerActions.slice(partnerActions.indexOf("const allowed"), partnerActions.indexOf("];", partnerActions.indexOf("const allowed")));
    expect(allowed).not.toContain("default_pax_tiers");
  });
});

describe("S3 roles — Quotation Builder UI", () => {
  it("Finance is read-only: flag + badge + disabled saves", () => {
    expect(quoteClient).toContain('const tiersReadOnly = props.role === "finance"');
    expect(quoteClient).toContain("Finance · read-only");
    expect(quoteClient).toContain("disabled={saving || !durationDecision.ok || tiersReadOnly}");
  });

  it("save-as-partner-default is Admin/Master-only, needs a partner and a CONFIRM step", () => {
    expect(quoteClient).toContain('(props.role === "admin" || props.role === "master") && Boolean(partnerId)');
    expect(quoteClient).toContain("Save current tiers as partner default");
    expect(quoteClient).toContain("REPLACES the partner’s complete default setup");
    expect(quoteClient).toContain("are NOT rewritten");
  });

  it("origin badge + explicit override lifecycle + confirmed reset", () => {
    expect(quoteClient).toContain("PAX_TIERS_ORIGIN_LABEL[tiersOrigin]");
    expect(quoteClient).toContain("markTiersEdited");
    expect(quoteClient).toContain("Reset to inherited tiers");
    expect(quoteClient).toContain("tiers, overrides, tiersOrigin");
    expect(quoteClient).toContain('tiersOrigin === "quotation") return;'); // partner pick never clobbers an override
  });

  it("no blocking window.confirm dialogs (inline confirmations only)", () => {
    for (const src of [quoteClient, partnerDetail, pricingPage]) {
      expect(src).not.toMatch(/window\.confirm|[^.\w]confirm\(/);
    }
  });
});

describe("S3 roles — Partner detail UI", () => {
  it("PaxTiersCard is role-gated server-side via the F1 capability layer", () => {
    expect(partnerPage).toContain("canAccessOffice(");
    expect(partnerPage).toContain('role === "admin"');
    expect(partnerPage).toContain('role === "master" && canAccessOffice');
    expect(partnerDetail).toContain("canManagePaxTiers");
  });

  it("inherit vs custom states + confirmed replace/remove + no silent quote rewrites", () => {
    expect(partnerDetail).toContain("Inherits global defaults");
    expect(partnerDetail).toContain("Custom full setup");
    expect(partnerDetail).toContain("Replace this partner’s COMPLETE default setup?");
    expect(partnerDetail).toContain("Remove the custom setup?");
    expect(partnerDetail).toContain("Saved quotations and their versions are never rewritten");
    expect(partnerDetail).toContain("Finance · read-only");
  });

  it("row controls: move/duplicate/remove/add via the shared pure ops", () => {
    for (const op of ["moveTierRow", "duplicateTierRow", "removeTierRow", "addTierRow"]) {
      expect(partnerDetail).toContain(op);
      expect(quoteClient).toContain(op);
      expect(pricingPage).toContain(op);
    }
  });
});

describe("S3 — migration 0067 pins", () => {
  it("envelope CHECK, column guard trigger and audit attach are all present", () => {
    expect(migration).toContain("add column if not exists default_pax_tiers jsonb");
    expect(migration).toContain("jsonb_array_length(default_pax_tiers) between 1 and 10");
    expect(migration).toContain("create or replace function private.partner_pax_tiers_guard()");
    expect(migration).toContain("security definer set search_path to 'public'");
    expect(migration).toContain("before insert or update of default_pax_tiers on public.partner");
    expect(migration).toContain("private.auth_can_see_office(new.office_id)");
    expect(migration).toContain("PARTNER_PAX_TIERS_FORBIDDEN");
    expect(migration).toContain("execute function private.audit_capture()");
    expect(migration).not.toMatch(/00000000-0000-0000-0000-000000000001/); // no hardcoded ids
  });
});

describe("S3 — AQA-019 stays intact (tiers never imply actual pax)", () => {
  it("the tier surfaces never write reservation pax fields", () => {
    for (const src of [quoteClient, partnerDetail, pricingPage, partnerActions]) {
      expect(src).not.toContain("expected_pax");
      expect(src).not.toContain("actual_pax");
    }
  });

  it("quote page passes role + partner setups; new quotes resolve Global → Partner", () => {
    expect(quotePage).toContain("default_pax_tiers");
    expect(quotePage).toContain('supabase.from("profile").select("role")');
    expect(quoteClient).toContain("resolvePaxTiers({ globalDefault: globalDefaultTiers");
    expect(quoteClient).toContain("parsePartnerPaxTiers");
  });
});
