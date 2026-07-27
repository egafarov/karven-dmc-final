// S3B-FU1 — PHASE 3: the builder preview ECHOES availability blackouts as a WARNING only and NEVER
// splits price ranges (F5). SOURCE-pinned wiring (the repo's structural-guard convention) plus a
// data-layer check of the SAME overlap helper the panel uses. The panel's warning UI is pre-existing
// (shipped in S3b); this change only wires REAL blackout data into the builder (previously []).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { blackoutsForRange, type Blackout } from "../../lib/blackout";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const PAGE = read("app", "quote", "page.tsx");
const CLIENT = read("app", "quote", "QuoteClient.tsx");
const PANEL = read("components", "pricing-range", "DateRangePreviewPanel.tsx");
const DERIVE = read("lib", "pricing-range", "deriveHotelDateRanges.ts");

describe("S3B-FU1 PHASE 3 — blackout echo wired into the builder (source pins)", () => {
  it("the quote page LOADS blackouts from the blackout table", () => {
    expect(PAGE).toContain('from("blackout")');
    expect(PAGE).toContain("country, city, name, kind, from_date, to_date, note");
    expect(PAGE).toContain("blackouts={(blackouts ?? [])");
  });

  it("the builder forwards real blackouts to the panel (no empty-array stub)", () => {
    expect(CLIENT).toContain("blackouts={props.blackouts ?? []}");
    expect(CLIENT).not.toContain("blackouts={[]}");
    expect(CLIENT).toContain('import { type Blackout } from "@/lib/blackout";');
  });

  it("the panel echoes overlapping blackouts as a WARNING and states it does NOT split ranges", () => {
    expect(PANEL).toContain("blackoutsForRange(blackouts, win.start, win.end)");
    expect(PANEL).toContain("Availability note —");
    expect(PANEL).toContain("never splits the date ranges below");
  });

  it("the derivation lib stays blackout-agnostic — blackout never creates a price split", () => {
    expect(DERIVE.toLowerCase()).not.toContain("blackoutsforrange");
  });
});

describe("S3B-FU1 PHASE 3 — the overlap helper the panel echoes (data layer)", () => {
  const bo = (from: string, to: string): Blackout =>
    ({ country: "Azerbaijan", city: "Baku", name: "Public holiday", kind: "warning", from_date: from, to_date: to });

  it("reports a blackout overlapping the window and ignores one outside it", () => {
    expect(blackoutsForRange([bo("2026-07-15", "2026-07-18")], "2026-07-10", "2026-08-16")).toHaveLength(1);
    expect(blackoutsForRange([bo("2026-09-01", "2026-09-05")], "2026-07-10", "2026-08-16")).toHaveLength(0);
  });
});
