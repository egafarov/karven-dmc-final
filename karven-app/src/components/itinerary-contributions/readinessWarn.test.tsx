/**
 * F5.5 — tests for the readiness widget and WARN banners. Fixtures only;
 * no live Supabase, no jsdom. Static pins keep both components pure and
 * unwired from pages/routes/headers.
 */
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ContributionReadinessWidget } from "./ContributionReadinessWidget";
import { ContributionWarnBanner, contributionWarnState } from "./ContributionWarnBanner";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");

const ITEMS = [
  { officeLabel: "GE", status: "ready" as const },
  { officeLabel: "AM", status: "in_progress" as const },
  { officeLabel: "AZ", status: "approved" as const },
  { officeLabel: "TR", status: "requested" as const },
];

describe("F5.5 — readiness widget", () => {
  it("compact mode renders office:status chips for all four statuses", () => {
    const html = renderToStaticMarkup(<ContributionReadinessWidget items={ITEMS} />);
    expect(html).toContain("GE: Ready");
    expect(html).toContain("AM: In progress");
    expect(html).toContain("AZ: Approved");
    expect(html).toContain("TR: Requested");
    expect(html).toContain("amber");   // ready chip
    expect(html).toContain("emerald"); // approved chip
  });

  it("overflow renders +N; maxChips respected", () => {
    const html = renderToStaticMarkup(<ContributionReadinessWidget items={ITEMS} maxChips={2} />);
    expect(html).toContain("GE: Ready");
    expect(html).toContain("AM: In progress");
    expect(html).not.toContain("AZ: Approved");
    expect(html).toContain("+2");
  });

  it("empty state and detail mode", () => {
    expect(renderToStaticMarkup(<ContributionReadinessWidget items={[]} />)).toContain("No contributions");
    const detail = renderToStaticMarkup(<ContributionReadinessWidget items={ITEMS.slice(0, 2)} mode="detail" />);
    expect(detail).toContain("<ul");
    expect(detail).toContain("GE");
    expect(detail).toContain("Ready");
  });
});

describe("F5.5 — WARN banner state machine", () => {
  it("none: empty or all approved", () => {
    expect(contributionWarnState([])).toBe("none");
    expect(contributionWarnState(["approved", "approved"])).toBe("none");
  });

  it("all_ready: everything ready (or ready+approved mix)", () => {
    expect(contributionWarnState(["ready", "ready"])).toBe("all_ready");
    expect(contributionWarnState(["ready", "approved"])).toBe("all_ready");
  });

  it("unapproved: any requested/in_progress part", () => {
    expect(contributionWarnState(["requested"])).toBe("unapproved");
    expect(contributionWarnState(["in_progress", "ready"])).toBe("unapproved");
    expect(contributionWarnState(["approved", "in_progress"])).toBe("unapproved");
  });
});

describe("F5.5 — WARN banner rendering (non-blocking)", () => {
  it("sales/final unapproved texts + office summary", () => {
    const sales = renderToStaticMarkup(
      <ContributionWarnBanner stage="sales" statuses={["in_progress"]} officeSummary="GE: In progress" />,
    );
    expect(sales).toContain("Sales itinerary has office contributions that are not approved yet");
    expect(sales).toContain("(GE: In progress)");
    const final = renderToStaticMarkup(<ContributionWarnBanner stage="final" statuses={["requested"]} />);
    expect(final).toContain("Final itinerary has office contributions");
  });

  it("all-ready state renders the waiting-for-approve notice", () => {
    const html = renderToStaticMarkup(<ContributionWarnBanner stage="sales" statuses={["ready", "approved"]} />);
    expect(html).toContain("All office contributions are ready — waiting for approve.");
  });

  it("no-warning state renders NOTHING; banner is non-blocking (no buttons/links)", () => {
    expect(renderToStaticMarkup(<ContributionWarnBanner stage="sales" statuses={["approved"]} />)).toBe("");
    const warn = renderToStaticMarkup(<ContributionWarnBanner stage="final" statuses={["in_progress"]} />);
    expect(warn).not.toContain("<button");
    expect(warn).not.toContain("<a ");
    expect(warn).toContain("border-amber-300"); // amber notice, not red/blocking
  });

  it("no money labels rendered by widget or banner", () => {
    const html =
      renderToStaticMarkup(<ContributionReadinessWidget items={ITEMS} />) +
      renderToStaticMarkup(<ContributionWarnBanner stage="sales" statuses={["ready"]} />);
    for (const term of ["price", "cost", "amount", "margin", "invoice", "payment", "commission",
      "currency", "subtotal", "markup", "supplier"]) {
      expect(html.toLowerCase().includes(term), `renders "${term}"`).toBe(false);
    }
  });
});

/* ── static pins ──────────────────────────────────────────────────────────── */
const WIDGET = readFileSync(resolve(SRC, "components/itinerary-contributions/ContributionReadinessWidget.tsx"), "utf8");
const BANNER = readFileSync(resolve(SRC, "components/itinerary-contributions/ContributionWarnBanner.tsx"), "utf8");

describe("F5.5 — static safety pins", () => {
  it("widget/banner are pure: no actions, no Supabase/env/fetch, no pricing imports", () => {
    for (const text of [WIDGET, BANNER]) {
      expect(text.includes("itinerary-contributions/actions")).toBe(false);
      expect(text.includes("@/lib/supabase") || text.includes("createClient")).toBe(false);
      expect(text.includes("process.env")).toBe(false);
      expect(/\bfetch\s*\(/.test(text)).toBe(false);
      for (const p of ["lib/pricing", "lib/reports", "lib/invoice", "lib/payment", "lib/rates"]) {
        expect(text.includes(p)).toBe(false);
      }
      // freeze pins: no segment/usageCount/numbering references
      expect(text.includes("reservation_segment") || text.includes("segment_sell")).toBe(false);
      expect(text.includes("usageCount")).toBe(false);
    }
  });

  it("widget/banner are NOT imported by any page/route/header/navigation", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        if (p.replace(/\\/g, "/").includes("components/itinerary-contributions/")) continue;
        if (p.replace(/\\/g, "/").includes("app/qa/itinerary-collab/")) continue; // F6.1 sanctioned harness
        if (/(from\s+["']|import\s*\(\s*["'])[^"']*itinerary-contributions\/(ContributionReadinessWidget|ContributionWarnBanner)/.test(readFileSync(p, "utf8"))) {
          offenders.push(p);
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });
});
