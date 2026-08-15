// Direct Reservations PR-2 — UI contract (static source pins).
// Same style as directReservationBackend.test.ts: runtime needs Next/Supabase context, so we
// pin the source. What must stay true:
//   * the Services panel exists ONLY for direct reservations — quote-based reservations get
//     NO service-line UI and a byte-identical layout (the slot stays undefined);
//   * every mutation goes through the PR-1 server actions (atomic 0073 RPCs underneath) —
//     the panel itself never touches supabase and never hard-deletes (cancel-only);
//   * money visibility: ALL working roles see & enter the raw line sale and net values, but
//     NO computed per-line profit/margin column exists, and the reservation-level P&L card
//     keeps its existing canSeeProfit gate — PR-2 adds no new profit surface;
//   * one sale currency per reservation — the panel displays it and never lets it be edited;
//   * the /reservations cockpit gains the New-reservation entry WITHOUT losing the quote flow.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

const cockpit = read("./ReservationsClient.tsx");
const detailPage = read("./[id]/page.tsx");
const detailClient = read("./[id]/ReservationDetailClient.tsx");
const panel = read("./[id]/DirectServicesPanel.tsx");
const newPage = read("./new/page.tsx");
const newForm = read("./new/NewDirectReservationForm.tsx");

describe("entry point — /reservations cockpit", () => {
  it("offers New reservation AND keeps the Quotations entry (quote flow unchanged)", () => {
    expect(cockpit).toContain('href="/reservations/new"');
    expect(cockpit).toContain('href="/quotations"');
  });
});

describe("create page — /reservations/new", () => {
  it("requires auth and blocks finance from authoring (read-only notice, no form)", () => {
    expect(newPage).toContain('redirect("/login")');
    expect(newPage).toContain('if (role === "finance")');
    expect(newPage).toContain("Finance is read-only for reservation authoring.");
  });
  it("offers only the creator's own-office partners (same rule the action enforces)", () => {
    expect(newPage).toContain("p.office_id === officeId");
  });
  it("form submits through the PR-1 action only, with validation mirror + double-submit guard", () => {
    expect(newForm).toContain('import { createDirectReservation } from "../directActions";');
    expect(newForm).toContain("createDirectReservation({");
    // PFR-CD3 RESTATED — "with validation mirror" is still true and is still the point of the
    // line. The mirror the form calls is `directCreateProblem`, which returns the same authored
    // sentences plus the control they are about; `validateDirectCreate` is derived from it and is
    // what the server-side mirror still reads. One rule, two readers, no second copy.
    expect(newForm).toContain("directCreateProblem(");
    expect(newForm, "and the mirror still gates the action, not the other way round")
      .toMatch(/directCreateProblem\([\s\S]*createDirectReservation\(\{/);
    expect(newForm).toContain("if (busy) return; // double-submit guard");
  });
  it("sale currency is USD/EUR only and pax input floors at 1", () => {
    expect(newForm).toContain('<option value="USD">USD</option>');
    expect(newForm).toContain('<option value="EUR">EUR</option>');
    expect(newForm).not.toContain("AZN");
    expect(newForm).toContain('type="number" min={1}');
  });
});

describe("detail wiring — Services panel is direct-only (quote regression shield)", () => {
  it("page passes the panel ONLY under the direct guard; quote-based pages pass undefined", () => {
    expect(detailPage).toContain("directServices={direct ? (");
    expect(detailPage).toContain('locked={!moneyEditable || cancelled || r.status === "archived"}');
    expect(detailPage).toContain("lines={(serviceLines ?? []) as ServiceLineRow[]}");
  });
  it("supplier directory + catalog are fetched ONLY when direct (zero extra quote-path queries)", () => {
    // The rule is "fetched ONLY when direct", not "exactly two fetches". The typical-meal quick-add
    // added a third read to the same guarded batch, so the pin follows the batch rather than its
    // length — and still fails if any of them escapes the `direct ?` guard onto the quote path.
    expect(detailPage).toMatch(
      /const \[\{ data: directSuppliers \}, \{ data: directCatalog \}, \{ data: directMealLabels \}\] = direct\s*\n?\s*\? await Promise\.all\(/
    );
    expect(detailPage, "the quote path still gets nulls, not queries")
      .toContain("[{ data: null }, { data: null }, { data: null }]");
  });
  it("shared detail client stays panel-agnostic: optional slot, no panel import", () => {
    expect(detailClient).toContain("directServices?: ReactNode");
    expect(detailClient).toContain("{props.directServices}");
    expect(detailClient).not.toContain("DirectServicesPanel");
  });
  it("reservation-level P&L card keeps its existing profit gate (unchanged by PR-2)", () => {
    expect(detailClient).toContain("{showProfit && ("); // hardened: fail-closed showProfit local gate
    expect(detailPage).toContain("revenueUSD={showProfit ? revenueUSD : 0}");
  });
});

describe("Services panel — role rule & money surface", () => {
  it("mutations go ONLY through the PR-1 actions (no raw supabase, no hard delete)", () => {
    expect(panel).toContain('from "../serviceLineActions"');
    expect(panel).toContain("upsertServiceLine(");
    expect(panel).toContain("cancelServiceLine(");
    expect(panel).not.toContain("supabase");
    expect(panel).not.toMatch(/\.delete\(/);
  });
  it("shows raw sale + net columns but computes NO per-line profit/margin anywhere", () => {
    expect(panel).toContain("Sale ({props.saleCurrency})");
    expect(panel).toContain("Net cost");
    // comment-stripped source must not even mention profit/margin — the panel is a raw-value surface
    expect(stripComments(panel)).not.toMatch(/profit|margin/i);
  });
  it("sale currency is shown but locked (no sale-currency field in the draft/UI)", () => {
    expect(panel).toContain("(reservation currency)");
    expect(panel).not.toContain('set("saleCurrency"');
    expect(panel).toContain("COST_CURRENCIES.map"); // currency choice exists on the COST side only
  });
  it("supplier is required exactly when there is a supplier cost (UI mirror of the RPC rule)", () => {
    expect(panel).toContain(
      'Supplier {lineTotal(d.costBasis, d.costQty, d.costUnitPrice) > 0 ? "*" : "(optional — no supplier cost)"}'
    );
  });
  it("pp default pax comes from the reservation; catalog quick-pick still demands a real supplier", () => {
    expect(panel).toContain("emptyServiceLineDraft(props.expectedPax)");
    expect(panel).toContain("pick the matching supplier from the directory");
  });
  it("double-submit guarded; cancel is idempotent-safe (busy gate on both paths)", () => {
    expect(panel).toContain("if (busy) return; // double-submit guard");
    expect(panel).toContain("async function cancelLine(");
  });
});

describe("adversarial-review fixes — pinned so they cannot silently regress", () => {
  it("cancelling a line asks for confirmation (irreversible by DB guard)", () => {
    expect(panel).toContain("window.confirm(");
  });
  it("quick-pick offers only ACTIVE catalog services", () => {
    expect(detailPage).toMatch(/from\("extra_service"\)[\s\S]{0,140}\.eq\("active", true\)/);
  });
  it("panel locks on cancelled/archived reservations, not only via the money-phase rule", () => {
    expect(detailPage).toContain('locked={!moneyEditable || cancelled || r.status === "archived"}');
  });
  it("editor is unreachable while locked (survives a live lock flip)", () => {
    expect(panel).toContain("{!props.locked && editingId !== null && (");
  });
  it("quick-pick maps catalog type → category and clamps off-list currencies to USD", () => {
    expect(panel).toContain("categoryFromLabel(");
    expect(panel).toContain('ccyOk ? rawCcy : "USD"');
  });
  it("cost sheet on direct: no quotation-draft CTA; service-line-owned rows tagged, hard delete blocked", () => {
    expect(detailClient).toContain("!props.directServices && <button onClick={generate}");
    expect(detailClient).toContain("linkedCost.has(l.id)");
    expect(detailClient).toContain("from service line");
  });
  it("save-to-catalog convenience is offered only to catalog-editor roles", () => {
    expect(panel).toContain("props.canSaveCatalog");
    expect(detailPage).toContain('canSaveCatalog={["admin", "master", "supervisor"].includes(role)}');
  });
});
