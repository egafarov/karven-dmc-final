/**
 * F5.4 — tests for the read-view panel. MOCKS/fixtures only; no live Supabase,
 * no jsdom. Static pins keep the connected wrapper minimal and the panel
 * unwired from pages/routes.
 */
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseReadview, NO_ACCESS_MSG, BLOCKED_MSG } from "./readviewPanelLogic";
import { ItineraryReadviewPanel } from "./ItineraryReadviewPanel";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");

const SAFE = {
  objectType: "reservation", code: "RES-00012", title: "Baku group", status: "confirmed",
  startDate: "2026-08-01", endDate: "2026-08-05",
  stays: [{ hotelName: "Hotel A", nights: 3, orSimilar: true }],
  program: [{ title: "Baku old city", items: [{ name: "Palace" }, { name: "Carpet museum" }] }],
  days: [{ dayNo: 1, dayDate: "2026-08-01", title: "Arrival", summary: "", hotel: "Hotel A",
    guide: "G. Aliyev", transport: "sedan", meals: "D", notes: "flight at 14:20", officeId: "o-az" }],
  contributions: [{ officeId: "o-ge", stage: "sales", status: "ready", note: "GE part",
    returnedReason: null, requestedAt: "t1", readyAt: "t2", approvedAt: null }],
};

const LABELS = { "o-az": "Azerbaijan — Baku", "o-ge": "Georgia — Tbilisi" };

describe("F5.4 — parseReadview", () => {
  it("null → none; forbidden key → blocked; safe → whitelisted model", () => {
    expect(parseReadview(null)).toEqual({ kind: "none" });
    expect(parseReadview({ ...SAFE, results: { x: 1 } })).toEqual({ kind: "blocked" });
    expect(parseReadview({ days: [{ meta: { unitPrice: 5 } }] })).toEqual({ kind: "blocked" });
    const ok = parseReadview(SAFE);
    expect(ok.kind).toBe("ok");
    if (ok.kind === "ok") {
      expect(ok.model.code).toBe("RES-00012");
      expect(ok.model.stays[0]).toEqual({ hotelName: "Hotel A", nights: "3", orSimilar: true });
      expect(ok.model.program[0].items).toEqual(["Palace", "Carpet museum"]);
      expect(ok.model.contributions[0].status).toBe("ready");
      expect(JSON.stringify(ok.model)).not.toContain("unitPrice");
    }
  });

  it("unexpected-but-harmless keys cannot reach the model (whitelist copy)", () => {
    const parsed = parseReadview({ objectType: "quotation", weirdExtra: "dropped", title: "Q" });
    expect(parsed.kind).toBe("ok");
    if (parsed.kind === "ok") expect(JSON.stringify(parsed.model)).not.toContain("weirdExtra");
  });
});

describe("F5.4 — rendered panel", () => {
  const html = renderToStaticMarkup(<ItineraryReadviewPanel data={SAFE} officeLabels={LABELS} />);

  it("renders object info, stays (no prices), program, final days, contributions", () => {
    expect(html).toContain("RES-00012 · Baku group");
    expect(html).toContain("confirmed");
    expect(html).toContain("2026-08-01 → 2026-08-05");
    expect(html).toContain("Hotel A · 3 night(s) · or similar");
    expect(html).toContain("Baku old city");
    expect(html).toContain("Palace, Carpet museum");
    expect(html).toContain("Day 1 (2026-08-01) — Arrival");
    expect(html).toContain("Guide: G. Aliyev");
    expect(html).toContain("Ready"); // contribution status chip
    expect(html).toContain("GE part");
  });

  it("marks office ownership with labels", () => {
    expect(html).toContain("Azerbaijan — Baku");   // day badge
    expect(html).toContain("Georgia — Tbilisi");   // contribution badge
  });

  it("has NO edit buttons — read-only", () => {
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<form");
  });

  it("no forbidden money labels/keys are rendered", () => {
    for (const term of ["price", "amount", "cost", "sell", "margin", "fx", "tier", "markup",
      "invoice", "payment", "commission", "guide_cash", "segment_sell", "supplier_cost",
      "report", "export", "gross", "currency", "subtotal"]) {
      expect(html.toLowerCase().includes(term), `panel renders "${term}"`).toBe(false);
    }
  });

  it("free-text values with money words are allowed when keys are safe", () => {
    const h = renderToStaticMarkup(<ItineraryReadviewPanel
      data={{ ...SAFE, days: [{ ...SAFE.days[0], notes: "entrance price included" }] }} officeLabels={LABELS} />);
    expect(h).toContain("entrance price included");
  });

  it("null → no-access; blocked payload → safety message; error/loading states", () => {
    expect(renderToStaticMarkup(<ItineraryReadviewPanel data={null} />)).toContain(NO_ACCESS_MSG);
    expect(renderToStaticMarkup(<ItineraryReadviewPanel data={{ results: 1 }} />)).toContain(BLOCKED_MSG);
    expect(renderToStaticMarkup(<ItineraryReadviewPanel data={null} error="Safety guard: withheld" />))
      .toContain("Safety guard: withheld");
    expect(renderToStaticMarkup(<ItineraryReadviewPanel data={null} loading />)).toContain("Loading itinerary");
  });
});

/* ── static pins ──────────────────────────────────────────────────────────── */
const PANEL = readFileSync(resolve(SRC, "components/itinerary-contributions/ItineraryReadviewPanel.tsx"), "utf8");
const LOGIC = readFileSync(resolve(SRC, "components/itinerary-contributions/readviewPanelLogic.ts"), "utf8");
const CONNECTED = readFileSync(resolve(SRC, "components/itinerary-contributions/ItineraryReadviewPanel.connected.tsx"), "utf8");

describe("F5.4 — static safety pins", () => {
  it("connected wrapper binds ONLY getItineraryReadview; other actions absent everywhere", () => {
    expect(CONNECTED).toContain("getItineraryReadview");
    for (const forbidden of ["approveContribution", "requestContribution", "saveContributionDraft",
      "markContributionReady", "returnContribution", "deleteContributionRequest"]) {
      for (const text of [PANEL, LOGIC, CONNECTED]) {
        expect(text.includes(forbidden), `found ${forbidden}`).toBe(false);
      }
    }
  });

  it("no direct object selects / Supabase / env / fetch / pricing imports", () => {
    for (const text of [PANEL, LOGIC, CONNECTED]) {
      expect(text.includes(".from(")).toBe(false);
      expect(text.includes("@/lib/supabase") || text.includes("createClient")).toBe(false);
      expect(text.includes("process.env")).toBe(false);
      expect(/service[-_]?role/i.test(text)).toBe(false);
      expect(/\bfetch\s*\(/.test(text)).toBe(false);
      for (const p of ["lib/pricing", "lib/reports", "lib/invoice", "lib/payment", "lib/rates"]) {
        expect(text.includes(p), `imports ${p}`).toBe(false);
      }
    }
  });

  it("read-view panel is NOT imported by any page/route/navigation", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        if (p.replace(/\\/g, "/").includes("components/itinerary-contributions/")) continue;
        if (p.replace(/\\/g, "/").includes("app/qa/itinerary-collab/")) continue; // F6.1 sanctioned harness
        if (/(from\s+["']|import\s*\(\s*["'])[^"']*itinerary-contributions\/(ItineraryReadviewPanel|readviewPanelLogic)/.test(readFileSync(p, "utf8"))) {
          offenders.push(p);
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });
});
