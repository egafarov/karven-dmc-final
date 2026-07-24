// Reservation profit/commercial-income visibility — source-pin (this client component uses
// hooks and is large, so no render; mirrors lib/reports/profitDisplayCleanupS02.test.ts).
// Commission income ("Commissions & partner charges") and the co-work partner-invoice REVENUE
// amount are commercial-income surfaces → visible to Admin/Master/Finance only. Supervisor and
// Regular must never see them (ROLE-009 "Supervisor never sees profit/P&L"; INF-002 "P&L =
// Admin/Master/Finance only"; owner decision D-A). Defense-in-depth: page.tsx must ALSO withhold
// the underlying data from the client component when showProfit=false, not merely hide the render.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const clientSrc = read("ReservationDetailClient.tsx");
const pageSrc = read("page.tsx");

describe("reservation detail — commission + co-work revenue are finance-only surfaces", () => {
  it("page.tsx does NOT pass real commissions to the client when showProfit=false", () => {
    expect(pageSrc).toContain("commissions={showProfit ? (commissions ?? []) : []}");
    expect(pageSrc).not.toContain("commissions={commissions ?? []}"); // old always-pass form gone
  });

  it("page.tsx neutralizes revenueUSD passed to the client when showProfit=false", () => {
    expect(pageSrc).toContain("revenueUSD={showProfit ? revenueUSD : 0}");
    expect(pageSrc).not.toMatch(/revenueUSD=\{revenueUSD\}/); // old always-pass form gone
  });

  it("Commissions & partner charges (income) section is rendered only when showProfit=true", () => {
    // the section opens immediately inside a {showProfit && ( … )} block
    expect(clientSrc).toMatch(
      /\{showProfit && \(\s*<section[\s\S]{0,300}?Commissions &amp; partner charges \(income\)/,
    );
  });

  it("co-work partner-invoice revenue AMOUNT renders only when showProfit=true", () => {
    expect(clientSrc).toContain("invoices the partner{showProfit ?");
    expect(clientSrc).not.toContain("invoices the partner (revenue {usd(props.revenueUSD)})"); // old ungated form gone
  });

  it("finance profit surfaces are gated (not removed) — Admin/Master/Finance behavior unchanged", () => {
    expect(clientSrc).toContain("Reservation P&amp;L (USD)"); // P&L section still present
    // hardened: gated by the fail-closed showProfit local (=== true) — a missing prop hides profit.
    expect(clientSrc).toContain("const showProfit = props.showProfit === true");
    expect(clientSrc).toContain("{showProfit && ("); // P&L still behind the profit gate
    expect(clientSrc).not.toContain("{props.showProfit !== false && ("); // old fail-open form gone
    // optionals net-profit + settlement remain keyed on showProfit
    expect(clientSrc).toMatch(/rsegs\.length > 0 && showProfit/);
  });
});
