// S1 Phase A — source pins for controlled Partner geography (LEG-001; FINAL discovery
// architecture). Client components use hooks, so — like paxTierAuthoringS3.test — we pin
// SOURCE regions instead of rendering: 0069 migration contracts (RPC-only city requests,
// DB Country guard, independently safe Partner audit, ACLs), action allowlists, UI rules
// and the complete removal of Source market from every active path.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// PARTNER-WRITE-01 — the authored sentences moved from thrown strings into this module. Imported
// with a RELATIVE path: the `@/` alias is not resolvable under vitest.
import {
  CITY_REQUEST_COUNTRY_FIRST, CITY_REQUEST_EXISTS, CITY_REQUEST_ALREADY_PENDING,
  PARTNER_LANGUAGE_UNKNOWN,
} from "../../lib/partner/writeOutcome";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const m69 = readFileSync(join(process.cwd(), "supabase", "migrations", "0069_partner_geography_reference.sql"), "utf8");
const partnerActions = read("app", "partners", "actions.ts");
const geoCard = read("app", "partners", "GeographyCard.tsx");
const requestsPanel = read("app", "partners", "CityRequestsPanel.tsx");
const partnersClient = read("app", "partners", "PartnersClient.tsx");
const partnersPage = read("app", "partners", "page.tsx");
const partnerDetail = read("app", "partners", "[id]", "PartnerDetailClient.tsx");
const partnerDetailPage = read("app", "partners", "[id]", "page.tsx");
const reservationsPage = read("app", "reservations", "page.tsx");
const reservationsClient = read("app", "reservations", "ReservationsClient.tsx");
const libraryPage = read("app", "library", "page.tsx");
const libraryClient = read("app", "library", "LibraryClient.tsx");
const toursLib = read("lib", "library", "tours.ts");

describe("0069 — city requests are RPC-only (FINAL Blocker A)", () => {
  it("no client INSERT/UPDATE/DELETE policy exists on city_request", () => {
    expect(m69).not.toMatch(/create policy\s+\w*city_request\w*\s+on public\.city_request for (insert|update|delete|all)/i);
    expect(m69).toMatch(/create policy city_request_select on public\.city_request for select/);
  });
  it("request_city derives context internally and enforces strict Country rules", () => {
    expect(m69).toContain("create or replace function public.request_city(p_partner_id uuid, p_country_code text, p_name text)");
    expect(m69).toContain("PARTNER_COUNTRY_REQUIRED");
    expect(m69).toContain("CITY_REQUEST_COUNTRY_MISMATCH");
    expect(m69).toContain("CITY_REQUEST_NAME_INVALID");
    // trusted boundary: office/tenant anchored from the Partner row, requester from auth.uid()
    expect(m69).toContain("values (prt.tenant_id, prt.office_id, prt.id, v_cc, v_name, auth.uid())");
    // narrow result kinds
    expect(m69).toContain("'kind', 'exists'");
    expect(m69).toContain("'kind', 'already_pending'");
    expect(m69).toContain("'kind', 'requested'");
  });
  it("approval stays Admin-global / Master-tree and never assigns partner.city_id", () => {
    expect(m69).toContain("CITY_APPROVAL_FORBIDDEN");
    expect(m69).toContain("private.auth_can_manage_office(req.office_id)");
    expect(m69).not.toMatch(/update public\.partner[\s\S]{0,120}set[\s\S]{0,120}city_id/i);
  });
});

describe("0069 — DB Country transition guard (FINAL Blocker A/§2)", () => {
  it("partner_geography_guard exists with the exact trigger surface", () => {
    expect(m69).toContain("create or replace function private.partner_geography_guard()");
    expect(m69).toContain("before insert or update of country_code, city_id on public.partner");
  });
  it("INSERT requires Country; UPDATE has the byte-equivalence grandfather escape", () => {
    expect(m69).toMatch(/tg_op = 'INSERT'[\s\S]{0,200}PARTNER_COUNTRY_REQUIRED/);
    expect(m69).toContain("(new.country_code, new.city_id) is not distinct from (old.country_code, old.city_id)");
  });
  it("tenant-bound composite FK + city-needs-country CHECK stay in place", () => {
    expect(m69).toContain("foreign key (tenant_id, city_id, country_code)");
    expect(m69).toContain("references public.city (tenant_id, id, country_code)");
    expect(m69).toContain("partner_city_requires_country");
  });
});

describe("0069 — independently safe Partner audit (FINAL Blocker B/§3)", () => {
  it("S3 audit_partner is narrowed to REAL tier changes only (0068 untouched)", () => {
    expect(m69).toMatch(/create trigger audit_partner\s+after update of default_pax_tiers on public\.partner\s+for each row\s+when \(old\.default_pax_tiers is distinct from new\.default_pax_tiers\)/);
    expect(m69).toContain("execute function private.partner_audit_capture()");
  });
  it("S1 capture emits lifecycle + geography events with exact allowlist payloads", () => {
    expect(m69).toContain("'audit_event', 'partner_created'");
    expect(m69).toContain("'audit_event', 'partner_deleted'");
    expect(m69).toContain("'audit_event', 'partner_geography_changed'");
    expect(m69).toContain("after insert or delete or update of country_code, city_id on public.partner");
    // lifecycle reuses the 0068 redact (tenant/office/pax_tiers_origin/pax_tiers_rows) — allowlist, not full row
    expect(m69).toMatch(/partner_audit_redact\(to_jsonb\(new\)\) \|\| jsonb_build_object\('audit_event', 'partner_created'\)/);
  });
  it("languages RPC writes exactly one event with old/new sorted code arrays", () => {
    expect(m69).toContain("'audit_event', 'partner_languages_changed'");
    expect(m69).toContain("'old_language_codes', to_jsonb(v_old), 'new_language_codes', to_jsonb(v_new)");
  });
  it("city workflow events carry audit_event discriminators", () => {
    expect(m69).toContain("'city_request_created'");
    expect(m69).toContain("'city_request_approved'");
    expect(m69).toContain("'city_request_rejected'");
    expect(m69).toContain("'audit_event', 'city_created'");
  });
  it("payloads are built ONLY via jsonb_build_object allowlists (never full-row minus keys)", () => {
    expect(m69).not.toMatch(/to_jsonb\((new|old)\)\s*-\s*'/);
  });
});

describe("0069 — least-privilege ACLs (FINAL §9)", () => {
  it("geo_normalize is internal-only (authenticated revoked too — Blocker E)", () => {
    expect(m69).toContain("revoke all on function private.geo_normalize(text) from public, anon, authenticated;");
    expect(m69).not.toMatch(/grant execute on function private\.geo_normalize/);
  });
  it("exactly the four intentional RPCs are granted to authenticated", () => {
    const grants = m69.match(/grant execute on function public\.\w+/g) ?? [];
    expect(grants.sort()).toEqual([
      "grant execute on function public.approve_city_request",
      "grant execute on function public.reject_city_request",
      "grant execute on function public.request_city",
      "grant execute on function public.set_partner_languages",
    ]);
    for (const fn of ["partner_geography_guard()", "city_request_guard()", "partner_s1_audit_capture()",
      "city_request_audit_redact(jsonb)", "city_request_audit_capture()", "city_audit_capture()"]) {
      expect(m69).toContain(`revoke all on function private.${fn} from public, anon, authenticated;`);
    }
  });
});

describe("actions.ts — controlled geography surface", () => {
  it("requestCity goes through the request_city RPC (no direct table insert anywhere)", () => {
    expect(partnerActions).toContain('supabase.rpc("request_city"');
    expect(partnerActions).not.toContain('from("city_request").insert');
    // HISTORICAL GUARD, RESTATED — PARTNER-WRITE-01 moved this sentence out of the action and
    // into lib/partner/writeOutcome, because a THROWN sentence is replaced by a digest in a
    // production build and never reaches the operator at all. The claim is unchanged and now
    // reaches further: the action still answers the PARTNER_COUNTRY_REQUIRED condition with that
    // exact wording, and the wording is proved here rather than assumed.
    expect(partnerActions).toContain("CITY_REQUEST_COUNTRY_FIRST");
    expect(CITY_REQUEST_COUNTRY_FIRST).toBe("Save the Partner Country first, then request a missing City.");
  });
  it("createPartner requires a valid Country; updatePartner allowlist is geography-controlled", () => {
    expect(partnerActions).toContain('if (!countryCode) throw new Error("Country is required.")');
    expect(partnerActions).toContain("isValidCountryCode(countryCode)");
    const allowed = partnerActions.slice(partnerActions.indexOf("const allowed"), partnerActions.indexOf("];", partnerActions.indexOf("const allowed")));
    expect(allowed).toContain('"country_code"');
    expect(allowed).toContain('"city_id"');
    expect(allowed).not.toContain('"country"');
    expect(allowed).not.toContain('"source_markets"');
    expect(allowed).not.toContain('"languages"');
  });
  it("languages are replaced ONLY via the set_partner_languages RPC with loud unknown-code rejection", () => {
    expect(partnerActions).toContain('supabase.rpc("set_partner_languages"');
    // HISTORICAL GUARD, RESTATED — PARTNER-WRITE-01. The rejection is still LOUD, and it is now
    // also readable: the old sentence interpolated the offending codes into a thrown string, so
    // in production the operator got a digest instead. It is an authored `invalid` answer now.
    expect(partnerActions).toContain('return { kind: "invalid", message: PARTNER_LANGUAGE_UNKNOWN };');
    expect(PARTNER_LANGUAGE_UNKNOWN).toMatch(/language codes are not on the approved list/);
    expect(partnerActions).not.toContain('from("partner_language").insert');
  });
});

describe("UI — geography card, create form, approval panel", () => {
  it("country change with a selected city requires explicit confirmation (no silent clear)", () => {
    expect(geoCard).toContain("setConfirmCountry(next)");
    expect(geoCard).toContain("Change &amp; clear city");
    expect(geoCard).toMatch(/setCountry\(confirmCountry\); setCity\(null\); setConfirmCountry\(null\)/);
  });
  it("city requests are gated on the SAVED partner country with the pinned hint", () => {
    expect(geoCard).toContain("const canRequestCity = props.countryCode !== null && country === props.countryCode;");
    // The visible hint beside the disabled button is unchanged and still lives on the card.
    expect(geoCard).toContain("Save the Partner Country first, then request a missing City.");
    // HISTORICAL GUARD, RESTATED — PARTNER-WRITE-01. The card used to branch on the raw
    // `"exists"` / `"already_pending"` strings and author its own three sentences beside the
    // three the ACTION could throw, which is how the same decision came to exist in two places
    // with two wordings. The action decides now and hands back one message with its tone; the
    // card's job is to render it and to keep the request box OPEN unless a request was filed.
    expect(geoCard, "the card no longer re-decides the RPC's three answers").not.toContain('kind === "exists"');
    expect(geoCard, "…nor the pending one").not.toContain('kind === "already_pending"');
    expect(partnerActions, "the action owns 'that city already exists'").toContain('return { kind: "noted", message: CITY_REQUEST_EXISTS };');
    expect(partnerActions, "…and 'already requested'").toContain('return { kind: "noted", message: CITY_REQUEST_ALREADY_PENDING };');
    expect(CITY_REQUEST_EXISTS).toMatch(/already in the approved catalogue/);
    expect(CITY_REQUEST_ALREADY_PENDING).toMatch(/still pending approval/);
  });
  it("create form requires Country via the searchable select", () => {
    expect(partnersClient).toContain("SearchableSelect");
    expect(partnersClient).toContain("!f.countryCode");
    expect(partnersClient).toContain("searchCountries");
  });
  it("approval panel uses only the approve/reject RPC actions", () => {
    expect(requestsPanel).toContain("approveCityRequest");
    expect(requestsPanel).toContain("rejectCityRequest");
    expect(partnersPage).toContain('role === "admin" || role === "master"');
  });
  it("segment focus stays free text; pending requests render as visibly pending", () => {
    expect(partnerDetail).toContain('label="Segment focus"');
    expect(geoCard).toContain("Pending:");
    expect(partnerDetailPage).toContain('.eq("status", "pending")');
  });
});

describe("Source market — removed from EVERY active path (LEG-001)", () => {
  // identifier-level pins (snake_case + camelCase); prose comments explaining the removal are fine
  const GONE = /source_markets|sourceMarket/;
  it("partners surface has no source market", () => {
    for (const src of [partnerActions, partnersClient, partnerDetail, partnersPage, partnerDetailPage, geoCard]) {
      expect(src).not.toMatch(GONE);
    }
  });
  it("reservations cockpit has no source market", () => {
    expect(reservationsPage).not.toMatch(GONE);
    expect(reservationsClient).not.toMatch(GONE);
  });
  it("tour library has no source market but keeps the pinned filterTours name", () => {
    expect(libraryPage).not.toMatch(GONE);
    expect(libraryClient).not.toMatch(GONE);
    expect(toursLib).not.toMatch(GONE);
    expect(toursLib).toContain("export function filterTours");
  });
  it("0069 preserves legacy values as evidence and drops the column (no rename, no Region)", () => {
    expect(m69).toContain("'source_markets', p.source_markets, 'preserved'");
    expect(m69).toContain("alter table public.partner drop column if exists source_markets;");
    expect(m69).not.toMatch(/rename\s+column\s+source_markets/i);
    expect(m69).not.toMatch(/add column\s+region/i);
  });
});

describe("owner correction 2026-07-17 — rejection reason is REQUIRED at every layer", () => {
  const normalizeLib = read("lib", "geo", "normalize.ts");
  it("0069 RPC validates a trimmed 1..300 reason with stable error codes", () => {
    expect(m69).toContain("CITY_REJECTION_REASON_REQUIRED");
    expect(m69).toContain("CITY_REJECTION_REASON_TOO_LONG");
    expect(m69).toContain("v_reason := btrim(coalesce(p_reason, ''));");
    expect(m69).toContain("if length(v_reason) > 300 then");
    // the silent-truncation path is GONE
    expect(m69).not.toContain("nullif(left(btrim(coalesce(p_reason, '')), 300), '')");
  });
  it("0069 durable CHECKs pin trimmed non-empty 1..300 + rejected-requires-reason", () => {
    expect(m69).toContain("rejection_reason = btrim(rejection_reason)");
    expect(m69).toContain("and length(rejection_reason) between 1 and 300");
    expect(m69).toMatch(/else\s+reviewed_by is not null and reviewed_at is not null and approved_city_id is null\s+and rejection_reason is not null/);
  });
  it("server action requires the reason and maps the DB codes to clear messages", () => {
    expect(partnerActions).toContain("rejectCityRequest(requestId: string, reason: string");
    expect(partnerActions).toContain('if (clean === "") throw new Error("A rejection reason is required (1–300 characters).");');
    expect(partnerActions).toContain('if (clean.length > 300) throw new Error("The rejection reason must be at most 300 characters.");');
    expect(partnerActions).toContain("CITY_REJECTION_REASON_REQUIRED");
    expect(partnerActions).toContain("CITY_REJECTION_REASON_TOO_LONG");
  });
  it("approval panel blocks empty input with a visible message (DB stays authoritative)", () => {
    expect(requestsPanel).toContain('placeholder="Reason (required)"');
    expect(requestsPanel).toContain('busy === r.id || reason.trim() === ""');
    expect(requestsPanel).toContain("A rejection reason is required (1–300 characters).");
    expect(requestsPanel).toContain("rejectCityRequest(r.id, reason.trim())");
    expect(requestsPanel).not.toContain("Reason (optional)");
  });
  it("SQL/TS/seed normalization is ONE NFKD-based algorithm (cross-pinned)", () => {
    expect(m69).toContain("NFKD)");
    expect(m69).toContain("chr(768)");
    expect(m69).toContain("'eEiIoOdDlLdD'");
    expect(normalizeLib).toContain('.normalize("NFKD")');
    expect(normalizeLib).toContain("TRANSLIT");
    // the old ASCII-strip-only SQL rule is GONE
    expect(m69).not.toContain("'[^a-zA-Z0-9]'");
  });
});
