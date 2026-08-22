// S3 — source pins for the pax-tier authoring role matrix, confirmations and wiring
// (LEG-009/010, AQA-019). Client components use hooks, so — like transportVehicles.test /
// profitDisplayCleanupS02.test — we pin the SOURCE regions instead of rendering.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// PCL-01 — the catalogue role rule moved into a pure module, so this guard can now EXECUTE it
// rather than pin the characters that used to spell it out inline.
import { canUsePartnerCatalogue } from "../../lib/partner/catalogueAccess";
// A-008 QUOTE-01 — the Finance authoring gate moved into a pure module for the same reason, so
// LEG-010 is now executed over every role instead of matched as a string inside "use server".
import { checkQuotationAuthor, QUOTATION_FINANCE_READ_ONLY } from "../../lib/quote/quotationSaveOutcome";
// A-008 PARTNER-01 — the pax-tier role SENTENCE and the 0067 condition both moved into the shared
// partner vocabulary when the action started RETURNING its decision. Executed here, not pinned.
import {
  PARTNER_WRITE_SUBJECTS, PARTNER_PAX_TIERS_OTHER_OFFICE,
  partnerWriteMessage, classifyPaxTiersWriteError,
} from "../../lib/partner/writeOutcome";

const ALL_ROLES = ["admin", "master", "supervisor", "regular", "finance"] as const;
const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const quoteClient = read("app", "quote", "QuoteClient.tsx");
const quoteActions = read("app", "quote", "actions.ts");
const quotePage = read("app", "quote", "page.tsx");
const partnerActions = read("app", "partners", "actions.ts");
const partnerWriteOutcome = read("lib", "partner", "writeOutcome.ts");
const partnerDetail = read("app", "partners", "[id]", "PartnerDetailClient.tsx");
const partnerPage = read("app", "partners", "[id]", "page.tsx");
const pricingPage = read("app", "pricing", "page.tsx");
const migration = readFileSync(join(process.cwd(), "supabase", "migrations", "0067_partner_pax_tiers.sql"), "utf8");
const migration0068 = readFileSync(join(process.cwd(), "supabase", "migrations", "0068_finance_tier_guard_audit_redaction.sql"), "utf8");

describe("S3 roles — server actions", () => {
  it("quotation authoring rejects Finance in BOTH save paths (LEG-010)", () => {
    // W3-002-A wrapped the guard in `refuse(...)` so the builder can show a real refusal in red
    // and a save whose answer never came back in amber. The rule is untouched: Finance still
    // cannot author, both save paths still assert it, and the sentence is still the same.
    // A-008 QUOTE-01 RESTATED. The RULE is untouched — `finance` and only `finance` is refused, in
    // the same sentence — but it is no longer expressed as a throw inside "use server", so a test
    // no longer has to match the characters that spell it. It is EXECUTED instead, over every role,
    // which is a strictly stronger check than the string pin it replaces.
    expect(checkQuotationAuthor("finance"))
      .toEqual({ ok: false, code: "NOT_PERMITTED", message: "Finance is read-only for quotation authoring." });
    for (const role of ALL_ROLES.filter((r) => r !== "finance"))
      expect(checkQuotationAuthor(role), `${role} may author`).toBeNull();
    expect(QUOTATION_FINANCE_READ_ONLY, "and the sentence itself is unchanged")
      .toBe("Finance is read-only for quotation authoring.");
    // W3-002-A moved the assertion into ONE shared preamble that both save paths must call, so
    // the invariant is now "asserted once, reached twice" instead of "written out twice". Pinned
    // on both halves: the guard is inside the preamble, and both save paths go through it.
    expect(quoteActions).toContain("async function quotationSaveContext(snapshot: unknown): Promise<{ ok: true; ctx: QuoteCtx } | QuotationSaveRefusal> {");
    expect(quoteActions).toContain("const author = checkQuotationAuthor(ctx.role);");
    expect(quoteActions).toContain("if (author) return author;");
    expect(quoteActions.match(/await quotationSaveContext\(input\.snapshot\)/g)?.length).toBe(2);
    // and no save path may quietly bypass it
    expect(quoteActions).not.toMatch(/export async function saveQuotation(Version)?\([^)]*\)[^{]*\{\s*(\/\/[^\n]*\n\s*)*const \{[^}]*\} = await actionContext\(\)/);
  });

  it("savePartnerPaxTiers is Admin/Master-only and strictly validates the payload", () => {
    // PCL-01 replaced the two inline literals with the shared catalogue predicate, so the nine
    // partner actions can no longer drift apart on which roles they admit. The RULE is unchanged
    // and is asserted here by executing it, not by pinning the characters that express it.
    //
    // HISTORICAL PIN, RESTATED — A-008 PARTNER-01. Two needles moved without the RULE moving.
    // The role sentence is no longer written inline: it is derived from the shared write SUBJECT,
    // so the partner card and the quotation builder — which both press this action — cannot spell
    // one rule two ways. And the 0067 condition is matched inside lib/partner/writeOutcome, where
    // the allow-list derivation for this exact statement is written down and executable. Both are
    // still asserted here, at their new addresses.
    expect(partnerActions).toContain("if (!canUsePartnerCatalogue(role))");
    expect(PARTNER_WRITE_SUBJECTS.savePaxTiers.who).toBe("an Admin or the office-tree Master");
    expect(partnerWriteMessage({ kind: "not_permitted" }, PARTNER_WRITE_SUBJECTS.savePaxTiers).text)
      .toBe("Only an Admin or the office-tree Master may change this partner's default pax tiers. Nothing was changed.");
    expect(ALL_ROLES.filter(canUsePartnerCatalogue)).toEqual(["admin", "master"]);
    expect(partnerActions).toContain("validatePartnerPaxTiersInput(tiers)");
    expect(partnerWriteOutcome).toContain("PARTNER_PAX_TIERS_FORBIDDEN");
    // EXECUTED: the 0067 condition still produces the office-tree sentence, and a code-less
    // driver error still produces no decision at all.
    expect(classifyPaxTiersWriteError({ message: "PARTNER_PAX_TIERS_FORBIDDEN", code: "42501" }))
      .toEqual({ kind: "not_permitted", reason: PARTNER_PAX_TIERS_OTHER_OFFICE });
    expect(classifyPaxTiersWriteError({ message: "TypeError: Failed to fetch" }), "a lost answer is not a decision").toBeNull();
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
    const saveBtn = quoteClient.slice(quoteClient.indexOf("<button onClick={onSave}"));
    const disabledExpr = saveBtn.slice(saveBtn.indexOf("disabled={"), saveBtn.indexOf("}", saveBtn.indexOf("disabled={")) + 1);
    expect(disabledExpr, "the Save button is really gated").toMatch(/^disabled=\{/);
    expect(disabledExpr, "finance read-only still disables Save").toContain("tiersReadOnly");
    expect(disabledExpr, "and so does an invalid duration").toContain("!durationDecision.ok");
    expect(disabledExpr, "and so does a missing start date (Q-SD)").toContain("!startDateOk");
    expect(disabledExpr, "and an in-flight save").toContain("saving");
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

describe("S3 — migration 0067 pins (security-hardened)", () => {
  it("envelope CHECK + column guard trigger present; NO partner audit in 0067", () => {
    expect(migration).toContain("add column if not exists default_pax_tiers jsonb");
    expect(migration).toContain("jsonb_array_length(default_pax_tiers) between 1 and 10");
    expect(migration).toContain("create or replace function private.partner_pax_tiers_guard()");
    expect(migration).toContain("security definer set search_path to 'public'");
    expect(migration).toContain("before insert or update of default_pax_tiers on public.partner");
    expect(migration).toContain("private.auth_can_see_office(new.office_id)");
    expect(migration).toContain("PARTNER_PAX_TIERS_FORBIDDEN");
    // security hardening: the unsafe intermediate full-row audit was REMOVED — the partner
    // audit trigger first appears in 0068 as the allowlist capture.
    expect(migration).not.toContain("create trigger audit_partner");
    expect(migration).not.toContain("execute function private.audit_capture");
    expect(migration).toContain("revoke all on function private.partner_pax_tiers_guard() from public, anon, authenticated;");
    expect(migration).not.toMatch(/00000000-0000-0000-0000-000000000001/); // no hardcoded ids
  });
});

describe("S3 — migration 0068 pins (owner directives 2026-07-16)", () => {
  it("finance quotation-tier DB guard: INSERT blocked, tier/tiersOrigin UPDATE blocked", () => {
    expect(migration0068).toContain("create or replace function private.quotation_tiers_guard()");
    expect(migration0068).toContain("security definer set search_path to 'public'");
    expect(migration0068).toContain("if auth.uid() is null then return new; end if;");
    expect(migration0068).toContain("FINANCE_QUOTATION_AUTHORING_FORBIDDEN");
    expect(migration0068).toContain("FINANCE_QUOTATION_TIERS_FORBIDDEN");
    expect(migration0068).toContain("before insert or update of snapshot on public.quotation");
    expect(migration0068).toContain("(new.snapshot -> 'tiers') is distinct from (old.snapshot -> 'tiers')");
    expect(migration0068).toContain("(new.snapshot -> 'tiersOrigin') is distinct from (old.snapshot -> 'tiersOrigin')");
  });

  it("partner audit payload is a strict ALLOWLIST (jsonb_build_object, not row subtraction)", () => {
    expect(migration0068).toContain("create or replace function private.partner_audit_redact");
    expect(migration0068).toContain("select jsonb_build_object(");
    expect(migration0068).toContain("'tenant_id', v_row -> 'tenant_id'");
    expect(migration0068).toContain("'office_id', v_row -> 'office_id'");
    expect(migration0068).toContain("'pax_tiers_origin'");
    expect(migration0068).toContain("'pax_tiers_rows'");
    expect(migration0068).toContain("'pax_tiers_changed'");
    // allowlist, NOT a denylist: the payload is never derived by subtracting keys from the row
    expect(migration0068).not.toMatch(/v_row\s*-\s*'/);
    expect(migration0068).toContain("execute function private.partner_audit_capture()");
    // the generic 0036 capture is never redefined — it stays in use for the other tables
    expect(migration0068).not.toContain("create or replace function private.audit_capture");
    expect(migration0068).not.toMatch(/00000000-0000-0000-0000-000000000001/); // no hardcoded ids
  });

  it("EXECUTE privileges: every 0068 function is locked for public/anon/authenticated", () => {
    for (const fn of [
      "private.quotation_tiers_guard()",
      "private.partner_audit_redact(jsonb)",
      "private.partner_audit_capture()",
    ]) {
      expect(migration0068).toContain(`revoke all on function ${fn} from public, anon, authenticated;`);
    }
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
