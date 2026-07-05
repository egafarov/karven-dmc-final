/**
 * F5.1 — tests for the presentational UI shell. NO jsdom, NO new deps:
 * components are pure, so react-dom/server renderToStaticMarkup + string
 * assertions cover them. Static pins verify safety (no actions/Supabase/env)
 * and that the shell is NOT wired into any page/route/navigation.
 */
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ContributionStatusChip, STATUS_LABELS } from "./ContributionStatusChip";
import { OfficeContributionsPanel, type OwnerContributionItem } from "./OfficeContributionsPanel";
import { MyContributionsList, type MyContributionItem } from "./MyContributionsList";
import { CONTRIBUTION_STATUSES } from "../../lib/itinerary/contributionTypes";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");

const ownerFixture: OwnerContributionItem[] = [
  { id: "c1", officeLabel: "Georgia — Tbilisi", stage: "sales", status: "ready",
    note: "GE days 3-4", requestedAt: "04 Jul", readyAt: "05 Jul" },
  { id: "c2", officeLabel: "Armenia (virtual)", stage: "final", status: "in_progress",
    returnedReason: "please adjust day 2 order", requestedAt: "04 Jul" },
  { id: "c3", officeLabel: "Georgia — Tbilisi", stage: "final", status: "requested" },
  { id: "c4", officeLabel: "Armenia (virtual)", stage: "sales", status: "approved", approvedAt: "05 Jul" },
];

const myFixture: MyContributionItem[] = [
  { id: "m1", objectLabel: "RES-00012 · Baku group", stage: "final", status: "in_progress",
    returnedReason: "fix day 2", updatedAt: "05 Jul 10:20" },
  { id: "m2", objectLabel: "Quote · Silk Road 8D", stage: "sales", status: "ready", updatedAt: "05 Jul 09:00" },
];

describe("F5.1 — status chip", () => {
  it("renders all four statuses with their labels and semantic styles", () => {
    for (const s of CONTRIBUTION_STATUSES) {
      const html = renderToStaticMarkup(<ContributionStatusChip status={s} />);
      expect(html).toContain(STATUS_LABELS[s]);
      expect(html).toContain("rounded-full");
    }
    expect(renderToStaticMarkup(<ContributionStatusChip status="ready" />)).toContain("amber");
    expect(renderToStaticMarkup(<ContributionStatusChip status="approved" />)).toContain("emerald");
    expect(renderToStaticMarkup(<ContributionStatusChip status="in_progress" />)).toContain("blue");
    expect(renderToStaticMarkup(<ContributionStatusChip status="requested" />)).toContain("slate");
  });
});

describe("F5.1 — owner panel states", () => {
  it("empty state", () => {
    const html = renderToStaticMarkup(<OfficeContributionsPanel contributions={[]} />);
    expect(html).toContain("No contributions yet");
  });

  it("error state wins over the list", () => {
    const html = renderToStaticMarkup(<OfficeContributionsPanel contributions={ownerFixture} error="Load failed" />);
    expect(html).toContain("Load failed");
    expect(html).not.toContain("Georgia — Tbilisi");
  });

  it("loading state", () => {
    const html = renderToStaticMarkup(<OfficeContributionsPanel contributions={[]} loading />);
    expect(html).toContain("Loading contributions");
  });

  it("list renders office, stage, status, note, reason and timestamps", () => {
    const html = renderToStaticMarkup(<OfficeContributionsPanel contributions={ownerFixture} />);
    expect(html).toContain("Georgia — Tbilisi");
    expect(html).toContain("Armenia (virtual)");
    expect(html).toContain("Sales"); expect(html).toContain("Final");
    expect(html).toContain("Ready"); expect(html).toContain("In progress");
    expect(html).toContain("Requested"); expect(html).toContain("Approved");
    expect(html).toContain("GE days 3-4");
    expect(html).toContain("Returned: please adjust day 2 order");
    expect(html).toContain("requested 04 Jul"); expect(html).toContain("ready 05 Jul");
    expect(html).toContain("approved 05 Jul");
  });

  it("all buttons are DISABLED placeholders (no behavior in F5.1)", () => {
    const html = renderToStaticMarkup(<OfficeContributionsPanel contributions={ownerFixture} />);
    const buttons = html.match(/<button/g) ?? [];
    const disabled = html.match(/<button[^>]*disabled/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    expect(disabled.length).toBe(buttons.length); // every button disabled
    expect(html).not.toContain("onClick");
    expect(html).not.toContain("formAction");
  });
});

describe("F5.1 — participant list states", () => {
  it("empty / error / loading", () => {
    expect(renderToStaticMarkup(<MyContributionsList items={[]} />)).toContain("Nothing assigned to your office yet");
    expect(renderToStaticMarkup(<MyContributionsList items={myFixture} error="Boom" />)).toContain("Boom");
    expect(renderToStaticMarkup(<MyContributionsList items={[]} loading />)).toContain("Loading your parts");
  });

  it("rows render object label, stage, status, updated timestamp", () => {
    const html = renderToStaticMarkup(<MyContributionsList items={myFixture} />);
    expect(html).toContain("RES-00012 · Baku group");
    expect(html).toContain("Quote · Silk Road 8D");
    expect(html).toContain("updated 05 Jul 10:20");
    expect(html).toContain("Waiting for the owner");
  });

  it("returned_reason is shown as an amber warning", () => {
    const html = renderToStaticMarkup(<MyContributionsList items={myFixture} />);
    expect(html).toContain("Returned by the owner: fix day 2");
    expect(html).toMatch(/border-amber-300[^>]*>Returned by the owner/);
  });
});

describe("F5.1 — money-field negative scan of rendered output", () => {
  it("no money labels appear in either shell's rendered HTML", () => {
    const html =
      renderToStaticMarkup(<OfficeContributionsPanel contributions={ownerFixture} />) +
      renderToStaticMarkup(<MyContributionsList items={myFixture} />);
    for (const term of ["price", "cost", "amount", "margin", "markup", "invoice", "payment",
      "commission", "tier", "sell", "currency", "subtotal", "total:", "guide cash", "supplier cost"]) {
      expect(html.toLowerCase().includes(term), `rendered UI contains "${term}"`).toBe(false);
    }
  });
});

/* ── static safety + wiring pins ──────────────────────────────────────────── */
const COMPONENT_FILES = [
  "components/itinerary-contributions/ContributionStatusChip.tsx",
  "components/itinerary-contributions/OfficeContributionsPanel.tsx",
  "components/itinerary-contributions/MyContributionsList.tsx",
] as const;

describe("F5.1 — static safety pins", () => {
  it("components import no actions/Supabase/env/fetch and no pricing/report modules", () => {
    for (const rel of COMPONENT_FILES) {
      const text = readFileSync(resolve(SRC, rel), "utf8");
      expect(text.includes("itinerary-contributions/actions"), `${rel}: imports actions`).toBe(false);
      expect(text.includes("@/lib/supabase") || text.includes("supabase/"), `${rel}: supabase`).toBe(false);
      expect(text.includes("process.env"), `${rel}: env`).toBe(false);
      expect(/\bfetch\s*\(/.test(text), `${rel}: fetch`).toBe(false);
      for (const p of ["lib/pricing", "lib/reports", "lib/invoice", "lib/payment", "lib/rates"]) {
        expect(text.includes(p), `${rel}: imports ${p}`).toBe(false);
      }
    }
  });

  it("shell components are NOT imported by any page/route/navigation", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        if (p.replace(/\\/g, "/").includes("components/itinerary-contributions/")) continue;
        if (p.replace(/\\/g, "/").includes("app/qa/itinerary-collab/")) continue; // F6.1 sanctioned harness
        if (/(from\s+["']|import\s*\(\s*["'])[^"']*itinerary-contributions\/(ContributionStatusChip|OfficeContributionsPanel|MyContributionsList)/.test(readFileSync(p, "utf8"))) {
          offenders.push(p);
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });

  it("props whitelists carry no money-typed fields", () => {
    for (const rel of ["components/itinerary-contributions/OfficeContributionsPanel.tsx",
      "components/itinerary-contributions/MyContributionsList.tsx"]) {
      const text = readFileSync(resolve(SRC, rel), "utf8");
      for (const bad of ["price", "amount", "cost", "sell:", "margin", "invoice", "payment",
        "commission", "tier", "currency", "total"]) {
        expect(text.toLowerCase().includes(bad), `${rel}: money-ish prop "${bad}"`).toBe(false);
      }
    }
  });
});
