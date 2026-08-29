// Direct Reservations PR-1 — backend contract (static source pins).
// Runtime execution needs Next/Supabase context, so we pin the source, mirroring the
// assignmentActions.test.ts / reservationDetailQueryParallelism.test.ts style:
//   * revenue priority is cancelled → invoice → DIRECT service lines → quoted snapshot,
//     on BOTH consumers (reservation detail + reports) — the quote path stays the final
//     fallback, byte-identical (regression pin);
//   * raw `quotation_id === null` checks never leak outside lib/reservation/direct.ts;
//   * service-line MUTATIONS go only through the atomic RPCs (no raw table writes);
//   * the 0073 migration keeps the safety rails (invoker RPCs, no delete policy, restrict FK).
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");

const directActions = read("./directActions.ts");
/** PFR-CD1 — where create's refusals live, and the ONE place their rules are spelled. */
const createOutcome = read("../../lib/reservation/createDirectOutcome.ts");
const mirrorUi = read("../../lib/reservation/directUi.ts");
const serviceActions = read("./serviceLineActions.ts");
/** A-008 MONEY-02 — where the service-line refusals live, and the ONE place their rules are spelled. */
const serviceOutcome = read("../../lib/reservation/serviceLineWriteOutcome.ts");
const costActions = read("./costActions.ts");
const detailPage = read("./[id]/page.tsx");
const reportsPage = read("../reports/page.tsx");
const helperSrc = read("../../lib/reservation/direct.ts");
const migration = read("../../../supabase/migrations/0073_direct_reservation_service_lines.sql");

describe("revenue priority — cancelled → invoice → direct service lines → quoted snapshot", () => {
  it("reservation detail keeps the exact priority order (quote path = final fallback, unchanged)", () => {
    // MONEYCURR-04 RESTATED, not deleted, and for the third time only the NAME on the left of the
    // expression moved. The branch order this test owns is unchanged. The expression now answers
    // into `revenueOrNull`, because an invoice or a direct sale in a currency with no exchange rate
    // has no USD figure at all; `revenueUSD` still exists one line below as the plain number the
    // finance-gating pins guard. Anchoring on the old name would have made this test pass by
    // finding nothing, which is the failure mode a source pin exists to prevent.
    const iCancelled = detailPage.indexOf("const revenueOrNull: number | null = cancelled ? 0");
    const iInvoice = detailPage.indexOf(": inv ? costLineUSD(", iCancelled);
    const iDirect = detailPage.indexOf(": direct ? serviceLinesRevenueUSD(", iCancelled);
    // REVTIER01 RESTATED, not deleted. The quote path is still the final fallback and still last;
    // only the helper it calls changed name, because the old one took whichever tier had the most
    // pax instead of the tier the partner agreed to. The claim this line owns — ORDER — is intact.
    const iQuoted = detailPage.indexOf(": quotedRevenueUsd(quoted);", iCancelled);
    expect(iCancelled).toBeGreaterThan(-1);
    expect(iInvoice).toBeGreaterThan(iCancelled);
    expect(iDirect).toBeGreaterThan(iInvoice);   // invoice override WINS over service lines
    expect(iQuoted).toBeGreaterThan(iDirect);    // quote path is still the final fallback
  });
  it("reports keep the same priority (invoice override wins for direct too)", () => {
    const iCancelled = reportsPage.indexOf('r.status === "cancelled" ? 0');
    const iInvoice = reportsPage.indexOf(": inv ? costLineUSD(", iCancelled);
    const iDirect = reportsPage.indexOf("isDirectReservation(r)", iCancelled);
    // REVTIER01 RESTATED, same reason as the detail pin above: order unchanged, helper renamed.
    // REVTIER02 RESTATED AGAIN, and again only the tail of the same expression moved: the quote
    // path is still the final fallback and still last, but it now answers with NO NUMBER when the
    // agreed tier cannot be resolved, instead of the zero that used to enter every total. The
    // claim this line owns — ORDER — is intact.
    const iQuoted = reportsPage.indexOf(": isRevenueUnavailable(quoted) ? null : quotedRevenueUsd(quoted);", iCancelled);
    expect(iCancelled).toBeGreaterThan(-1);
    expect(iInvoice).toBeGreaterThan(iCancelled);
    expect(iDirect).toBeGreaterThan(iInvoice);
    expect(iQuoted).toBeGreaterThan(iDirect);
  });
  it("detail page fetches service lines ONLY behind the direct guard (zero extra quote-path queries)", () => {
    expect(detailPage).toContain("const direct = isDirectReservation(r);");
    expect(detailPage).toMatch(/const \{ data: serviceLines \} = direct\s*\n?\s*\? await supabase\.from\("reservation_service_line"\)/);
  });
  it("detail page reservation select includes quotation_id (the direct guard's input column)", () => {
    expect(detailPage).toMatch(/from\("reservation"\)\.select\("[^"]*quotation_id[^"]*"\)/);
  });
  it("reports fetch service lines only for direct ids (guarded by directIds.length)", () => {
    expect(reportsPage).toContain("const directIds = res.filter((r) => isDirectReservation(r)).map((r) => r.id);");
    expect(reportsPage).toMatch(/directIds\.length\s*\n?\s*\? await supabase\.from\("reservation_service_line"\)/);
    expect(reportsPage).toContain("quotation_id, snapshot");   // quotation_id added to the select
  });
  it("profit gating is untouched: revenue/commissions still withheld when showProfit=false", () => {
    expect(detailPage).toContain("revenueUSD={showProfit ? revenueUSD : 0}");
    expect(detailPage).toContain("commissions={showProfit ? (commissions ?? []) : []}");
  });
});

describe("source discriminator — one helper, no scattered raw checks", () => {
  it("the helper is the only place with a raw quotation_id null comparison", () => {
    expect(helperSrc).toContain("r.quotation_id === null");
    for (const [name, src] of [
      ["directActions", directActions], ["serviceLineActions", serviceActions],
      ["costActions", costActions], ["detailPage", detailPage], ["reportsPage", reportsPage],
    ] as const) {
      expect(src, `${name} must use isDirectReservation()`).not.toMatch(/quotation_id\s*[!=]==?\s*null/);
    }
  });
  it("consumers import the helper", () => {
    expect(detailPage).toContain('from "@/lib/reservation/direct"');
    expect(reportsPage).toContain('from "@/lib/reservation/direct"');
    expect(serviceActions).toContain('from "@/lib/reservation/direct"');
  });
});

describe("createDirectReservation — contract", () => {
  it("is a 'use server' module exporting the action", () => {
    expect(directActions.trimStart()).toMatch(/^"use server";/);
    expect(directActions).toMatch(/export async function createDirectReservation\b/);
  });
  it("partner is REQUIRED and office-scoped (mirror of saveQuotation)", () => {
    // RESTATED BY PFR-CD1. These three tests quoted the SENTENCES this action threw. It answers
    // now — a thrown sentence is replaced in production by Next's page text plus a `digest`, so
    // none of them ever reached an operator — and the sentences live in
    // lib/reservation/createDirectOutcome, built from the ONE place each rule is spelled
    // (lib/reservation/directUi) so the browser mirror and the server cannot drift apart.
    //
    // The RULE is what this test was always about, and the rule is unchanged: each check is still
    // here, in the same order, refusing before any write. What follows pins the check and its
    // sentence together, so neither can be dropped without the other being noticed.
    expect(directActions).toContain("if (!input.partnerId) return createDirectRefused(CREATE_PARTNER_REQUIRED);");
    expect(directActions).toContain("if (partner.office_id !== officeId) return createDirectRefused(CREATE_PARTNER_OTHER_OFFICE);");
    expect(createOutcome).toContain("PARTNER_REQUIRED_FOR_DIRECT + NOTHING_CREATED");
    expect(createOutcome, "and the other-office refusal still says which office")
      .toContain("That partner belongs to another office, so nothing was created.");
  });
  it("writes quotation_id: null explicitly and pax into the truth fields", () => {
    expect(directActions).toContain("quotation_id: null");
    expect(directActions).toContain("expected_pax: pax");
    expect(directActions).toContain("expected_foc: foc");
  });
  it("freezes the minimal snapshot { direct, saleCurrency, fx, startDate } with tenant FX", () => {
    expect(directActions).toContain("const snapshot = { direct: true, saleCurrency: sale, fx, startDate: input.startDate }");
    expect(directActions).toContain("fxForNewQuote(cfg, DEMO_INPUT.fx)");
    expect(directActions).toContain("saleCcy(input.saleCurrency)");
  });
  it("snapshots the partner payment policy exactly like the convert flow", () => {
    expect(directActions).toContain("normalizePaymentSnapshot(");
    expect(directActions).toContain("...paymentSnapshot");
  });
  it("uses the tenant numbering pattern for the R-code and blocks finance authoring", () => {
    expect(directActions).toContain("renderNumber(cfg.numbering.reservation)");
    // RESTATED BY PFR-CD1 — see the note on the partner test above. The block itself is unchanged
    // and still runs before anything is read or written.
    expect(directActions).toContain('if (role === "finance") return createDirectRefused(CREATE_FINANCE_READ_ONLY);');
    expect(createOutcome).toContain("Finance cannot create a reservation, so nothing was created.");
  });
  it("dates and pax are validated (required, ordered, pax >= 1)", () => {
    // RESTATED BY PFR-CD1 — see the note on the partner test above. Three checks, three refusals,
    // same order, and each sentence still QUOTES the constant the browser mirror returns for the
    // same rule, so an operator who trips one twice reads the same words both times.
    expect(directActions).toContain("return createDirectRefused(CREATE_DATES_REQUIRED);");
    expect(directActions).toContain("if (input.endDate < input.startDate) return createDirectRefused(CREATE_DATES_ORDER);");
    expect(directActions).toContain("if (!Number.isFinite(pax) || pax < 1) return createDirectRefused(CREATE_PAX_REQUIRED);");
    for (const quoted of ["DATES_REQUIRED_FOR_DIRECT + NOTHING_CREATED",
      "DATE_ORDER_FOR_DIRECT + NOTHING_CREATED", "PAX_REQUIRED_FOR_DIRECT + NOTHING_CREATED"])
      expect(createOutcome, `built from the mirror: ${quoted}`).toContain(quoted);
    expect(mirrorUi).toContain('export const DATES_REQUIRED_FOR_DIRECT = "Start and end dates are required.";');
    expect(mirrorUi).toContain('export const DATE_ORDER_FOR_DIRECT = "End date must not be before the start date.";');
    expect(mirrorUi).toContain('export const PAX_REQUIRED_FOR_DIRECT = "Pax must be at least 1.";');
  });
  it("never uses the service-role/admin client and ships no UI", () => {
    expect(directActions).not.toMatch(/supabase\/admin|service_role/);
    // RESTATED BY PFR-DD1, with the same guarantee and a sharper instrument. The old second half
    // was `/redirect\(|<[A-Z]/`, where the `<[A-Z]` arm was standing in for "no JSX". It survived
    // only because every generic in this file happened to take a lowercase argument
    // (`Promise<string>`, `Promise<void>`, `Record<string, unknown>`); the moment `discardDirectDraft`
    // gained its honest return type, `Promise<DiscardDraftOutcome>` tripped it — a type annotation
    // reported as a React element. JSX cannot occur in this file AT ALL: it is `.ts`, not `.tsx`,
    // and TypeScript will not parse an element here. That is the real guarantee, so it is asserted
    // directly, and the redirect ban — which was always the meaningful half — is kept as it was.
    expect(directActions).not.toMatch(/redirect\(/);
    expect(existsSync(join(HERE, "directActions.tsx")), "there is no .tsx twin").toBe(false);
    expect(directActions, "and no element is returned or rendered")
      .not.toMatch(/return\s*\(?\s*</);
  });
});

describe("service-line actions — atomic RPCs only", () => {
  it("mutations call ONLY the 0073 RPCs (no raw insert/update/delete on the table)", () => {
    expect(serviceActions).toContain('supabase.rpc("upsert_reservation_service_line"');
    expect(serviceActions).toContain('supabase.rpc("cancel_reservation_service_line"');
    expect(serviceActions).not.toMatch(/from\("reservation_service_line"\)\s*\.\s*(insert|update|delete|upsert)\(/);
    expect(serviceActions).not.toMatch(/from\("reservation_cost"\)/);  // cost sync is the RPC's job
  });
  it("reads are a plain RLS-scoped select (list action)", () => {
    expect(serviceActions).toMatch(/from\("reservation_service_line"\)\s*\n?\s*\.select\(/);
  });
  it("no hard-delete path exists (cancel-only)", () => {
    expect(serviceActions).not.toMatch(/\.delete\(/);
    expect(serviceActions).toContain("cancelServiceLine");
  });
  it("guards direct-only + money phase before calling the RPC (friendly errors)", () => {
    // A-008 MONEY-02 RESTATED — the sentence moved to lib/reservation/serviceLineWriteOutcome when
    // the refusals became RETURN values (a thrown one is replaced by Next in production and reached
    // the operator as amber). The guard it names still runs here, still before the RPC.
    expect(serviceOutcome).toContain("Service lines are only for direct reservations");
    expect(serviceActions).toContain('return deny("NOT_PERMITTED", QUOTE_BASED_RESERVATION);');
    expect(serviceActions).toContain("canEditMoney(");
  });
  it("uses actionContext (signed-in user), never the admin client", () => {
    expect(serviceActions).toContain('from "@/lib/supabase/actionContext"');
    expect(serviceActions).not.toMatch(/supabase\/admin|service_role/);
  });
  it("unknown categories are refused (never silently downgraded to 'other')", () => {
    // W3-004-A wrapped every deliberate guard in `refuse(...)` so the browser can tell a decision
    // ("we said no, nothing was written" → red) from a lost answer ("this may already be saved"
    // → amber). A-008 MONEY-02 kept the distinction and fixed the transport: a marked THROW is
    // replaced by Next in a production build, so the decision is RETURNED instead. The guard
    // itself is unchanged — an unknown category is still refused, in the same sentence.
    expect(serviceOutcome).toContain('export const UNKNOWN_SERVICE_CATEGORY = "Unknown service category.";');
    expect(serviceOutcome).toContain('deny("INVALID_INPUT", UNKNOWN_SERVICE_CATEGORY)');
    expect(serviceActions).toContain("const category = resolveServiceCategory(input.category);");
    expect(serviceActions).toContain("if (!category.ok) return category;");
  });
  it("updates require a full echo of the line (partial payloads must not move money)", () => {
    // A-008 MONEY-02 RESTATED — same guard, same sentence, now owned by the pure module and
    // returned rather than thrown. Both halves are pinned: the rule, and the action asking it.
    expect(serviceOutcome).toContain("Service line updates must send the complete line (full echo).");
    expect(serviceOutcome).toContain('deny("INVALID_INPUT", FULL_ECHO_REQUIRED)');
    expect(serviceActions).toContain("const echo = checkFullEcho(id, input);");
    expect(serviceActions).toContain("if (echo) return echo;");
  });
  it("cancel passes the reservation binding to the RPC", () => {
    expect(serviceActions).toContain('supabase.rpc("cancel_reservation_service_line", { p_id: id, p_reservation_id: reservationId })');
  });
});

describe("cost-line protection — a linked cost row cannot be hard-deleted", () => {
  it("deleteCostLine refuses when a service line owns the row", () => {
    expect(costActions).toContain('.from("reservation_service_line").select("id").eq("cost_line_id", id)');
    // A-008 MONEY-01 RESTATED — the sentence lives in lib/reservation/costWriteOutcome now; the
    // refusal it names is still raised from here, and that is what this test is about.
    expect(costActions).toContain('return deny("NOT_PERMITTED", LINKED_SERVICE_LINE);');
  });
  it("the guard runs ONLY for direct reservations — quote deletions issue zero extra queries", () => {
    expect(costActions).toContain("const { direct } = money;");
    expect(costActions).toMatch(/if \(direct\) \{\s*\n\s*const \{ data: linked/);
    expect(costActions).toContain('select("start_date, status, quotation_id")');
  });
});

describe("0073 migration — safety rails pinned", () => {
  it("RPCs are SECURITY INVOKER (no definer anywhere in the migration)", () => {
    expect(migration).not.toMatch(/security\s+definer/i);
  });
  it("no DELETE policy on the table — cancel-only by RLS default-deny", () => {
    expect(migration).not.toMatch(/create policy reservation_service_line_delete/i);
    expect(migration).toMatch(/create policy reservation_service_line_insert/i);
    expect(migration).toMatch(/create policy reservation_service_line_update/i);
  });
  it("quote-based reservations are rejected; supplier required when cost > 0", () => {
    expect(migration).toContain("if v_r.quotation_id is not null then");
    expect(migration).toContain("Supplier is required when the service has a supplier cost.");
  });
  it("linked cost row is protected by ON DELETE RESTRICT + unique link", () => {
    expect(migration).toMatch(/cost_line_id uuid references public\.reservation_cost\(id\) on delete restrict/);
    expect(migration).toMatch(/reservation_service_line_cost_link_uq/);
  });
  it("audit + archived-lock triggers attach (0036/0037 rails)", () => {
    expect(migration).toContain("execute function private.audit_capture()");
    expect(migration).toContain("execute function private.block_archived_edit()");
  });
  it("phase money-gate mirrors 0055 (auth_can_edit_money in insert/update policies)", () => {
    expect(migration).toMatch(/auth_can_edit_money\(reservation_id\)/);
  });
  it("expected_amount: written on create; frozen on update except a ROW-anchored currency re-base", () => {
    expect(migration).toContain("amount, expected_amount, currency, status, created_by");
    // the re-base condition reads the COST ROW's own stored currency (OLD value), NOT the
    // line's last-saved currency — the line-anchored check missed the zero-cost→new-ccy path
    expect(migration).toMatch(/expected_amount = case when v_cost_changed and currency is distinct from v_cost_ccy\s*\n\s*then v_cost_total else expected_amount end/);
    expect(migration).not.toContain("v_ccy_changed");
  });
  it("two-writer contract: money fields move ONLY on a cost-input change (no clobber; no revive on non-cost edits)", () => {
    expect(migration).toContain("v_cost_changed := (v_line.cost_basis is distinct from p_cost_basis)");
    expect(migration).toContain("amount   = case when v_cost_changed then v_cost_total else amount end");
    expect(migration).toContain("status   = case when v_cost_changed and status = 'cancelled' then 'pending' else status end");
  });
  it("concurrency is serialized: advisory xact lock per reservation + FOR UPDATE row locks", () => {
    expect(migration).toContain("pg_advisory_xact_lock(hashtextextended('reservation_service_line:'");
    expect(migration).toMatch(/where id = p_id and reservation_id = p_reservation_id\s*\n\s*for update;/);
  });
  it("cancel RPC binds line to reservation (p_id + p_reservation_id pair)", () => {
    expect(migration).toContain("cancel_reservation_service_line(p_id uuid, p_reservation_id uuid)");
    expect(migration).toMatch(/where id = p_id and reservation_id = p_reservation_id\s*\n\s*for update;[\s\S]{0,400}v_line\.status = 'cancelled' then return/);
  });
  it("tamper guard trigger: no cancelled→active revival, no cost-link rewrite (raw-DML hardening)", () => {
    expect(migration).toContain("create or replace function private.reservation_service_line_guard()");
    expect(migration).toContain("A cancelled service line cannot be reactivated");
    expect(migration).toContain("The cost-row link of a service line cannot be changed.");
    expect(migration).toMatch(/create trigger guard_reservation_service_line\s*\n\s*before update on public\.reservation_service_line/);
  });
  it("RPC input hygiene: 3-letter currency whitelist, post-rounding qty re-check, capped note", () => {
    expect(migration).toContain("Invalid cost currency (expected a 3-letter code).");
    expect(migration).toMatch(/if v_sell_qty <= 0 or v_cost_qty <= 0 then/);
    expect(migration).toContain("left(btrim(coalesce(p_note,'')), 1000)");
  });
  it("basis 'total' forces qty = 1 server-side; unit prices rounded to cents before totals", () => {
    expect(migration).toContain("case when p_sell_basis = 'total' then 1 else round(p_sell_qty, 2) end");
    expect(migration).toContain("case when p_cost_basis = 'total' then 1 else round(p_cost_qty, 2) end");
    expect(migration).toContain("v_cost_total := round(v_cost_qty * v_cost_unit, 2)");
  });
  it("function ACLs: revoked from public/anon, granted to authenticated only", () => {
    expect(migration).toMatch(/revoke all on function public\.upsert_reservation_service_line[\s\S]{0,200}from public, anon/);
    expect(migration).toMatch(/revoke all on function public\.cancel_reservation_service_line\(uuid, uuid\) from public, anon/);
  });
  it("no ALTER of existing tables", () => {
    expect(migration).not.toMatch(/alter table (?!public\.reservation_service_line)/i);
  });
});
