// S3c-3 — BLACKOUT POLISH. The builder's blackout echo is an AVAILABILITY note ONLY: it must say so
// in operator language, must never claim to move a price, must not flood the panel when a long
// validity window overlaps many blackouts (and must let the operator open the full list), and must
// not appear next to the "Invalid window" error. Source-pinned (the repo's structural-guard
// convention) + a data-layer check of the SAME helper and the SAME cap arithmetic the panel uses.
// NOTHING here touches pricing, snapshot or approval.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { blackoutsForRange, type Blackout } from "../../lib/blackout";
import { deriveHotelDateRanges } from "../../lib/pricing-range/deriveHotelDateRanges";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const PANEL = read("components", "pricing-range", "DateRangePreviewPanel.tsx");
const DOC = read("app", "quotations", "[id]", "sales-itinerary", "page.tsx");

/** The blackout note block only — everything between it and the pricing table. */
const BLOCK = PANEL.slice(
  PANEL.indexOf("{windowBlackouts.length > 0 && ("),
  PANEL.indexOf("{win && derived?.ok && commercial.length > 0 && ("),
);

const CAP = 5;

describe("S3c-3 — blackout copy is availability-only and price-neutral", () => {
  it("isolates a real block (the slice can never go vacuous)", () => {
    expect(BLOCK.length).toBeGreaterThan(200);
  });

  it("labels the box an AVAILABILITY NOTE and counts the overlaps", () => {
    expect(BLOCK).toContain("Availability note —");
    expect(BLOCK).toContain('"1 blackout overlaps"');
    expect(BLOCK).toContain("blackouts overlap");
    expect(BLOCK).toContain("this validity window");
    // "warning" is a blackout KIND in the data — never reuse it as the box title.
    expect(BLOCK).not.toContain("Availability warning");
  });

  it("states explicitly that it neither splits ranges nor changes any price (F5)", () => {
    expect(BLOCK).toContain("never splits the date ranges below and never changes a price");
    expect(BLOCK).not.toContain("does NOT split price ranges");
  });

  it("says OVERLAP, not 'fall inside' — the helper matches on overlap, not containment", () => {
    expect(BLOCK).toContain("Blackouts that overlap the tour");
    expect(BLOCK).toContain("dates are also shown to the partner in the offer and the final itinerary.");
    expect(BLOCK).not.toContain("fall inside");
    // the old unconditional wording must be gone — the builder filters by the VALIDITY window,
    // the partner document filters by the TOUR dates, so they are not the same set.
    expect(PANEL).not.toContain("shown in the offer;");
    expect(PANEL).not.toContain("Blackout in this window");
  });

  it("the partner document really does filter by the TOUR dates (keeps the copy honest)", () => {
    expect(DOC).toContain("blackoutsForRange((allBlackouts ?? []) as Blackout[], q.start_date, q.end_date)");
  });

  it("marks HARD blackouts distinctly and explains the badge on hover", () => {
    expect(BLOCK).toContain('b.kind === "hard"');
    expect(BLOCK).toContain("bg-rose-200");
    expect(BLOCK).toContain("title=\"Hard blackout —");
    // it must NOT imply the F4 partner-price block — only a missing hotel rate blocks a price.
    expect(BLOCK).not.toContain("blocked");
  });
});

describe("S3c-3 — display cap so a busy window cannot flood the panel", () => {
  it("caps the inline list at a named constant and keeps the remainder reachable", () => {
    expect(PANEL).toContain(`const BLACKOUT_DISPLAY_CAP = ${CAP};`);
    expect(PANEL).toContain("windowBlackouts.slice(0, BLACKOUT_DISPLAY_CAP)");
    expect(PANEL).toContain("showAllBlackouts ? windowBlackouts : cappedBlackouts");
    expect(PANEL).toContain("windowBlackouts.length - cappedBlackouts.length");
    expect(BLOCK).toContain("shownBlackouts.map");
    expect(BLOCK).toContain("moreBlackouts > 0 &&");
  });

  it("the '+ N more' affordance is a real control, not a dead end", () => {
    expect(BLOCK).toContain('<button type="button"');
    expect(BLOCK).toContain("setShowAllBlackouts((v) => !v)");
    expect(BLOCK).toContain('"Show fewer"');
    expect(BLOCK).toContain("more in this window");
  });

  it("stays announced and semantic for assistive tech", () => {
    expect(BLOCK).toContain('role="status"');
    expect(BLOCK).toContain('role="list"');
  });

  it("never renders next to the 'Invalid window' error — the echo is gated on a valid window", () => {
    expect(PANEL).toContain("win && derived?.ok ? blackoutsForRange(blackouts, win.start, win.end) : []");
  });

  it("the note block reads NO pricing state — no cost, no sell, no margin, no approval", () => {
    for (const forbidden of ["costs", "commercial", "sell", "margin", "profit", "net ", "approved", "usd(", "signed("]) {
      expect(BLOCK).not.toContain(forbidden);
    }
  });
});

describe("S3c-3 — cap arithmetic over the REAL overlap helper (data layer)", () => {
  const bo = (name: string, from: string, to: string, kind = "warning"): Blackout =>
    ({ country: "Azerbaijan", city: "Baku", name, kind, from_date: from, to_date: to });

  const many: Blackout[] = Array.from({ length: 9 }, (_, i) =>
    bo(`Holiday ${i + 1}`, `2026-07-${String(i + 2).padStart(2, "0")}`, `2026-07-${String(i + 3).padStart(2, "0")}`));

  it("shows the first CAP and reports the exact remainder", () => {
    const hits = blackoutsForRange(many, "2026-07-01", "2026-07-31");
    expect(hits).toHaveLength(9);
    const capped = hits.slice(0, CAP);
    expect(capped).toHaveLength(CAP);
    expect(hits.length - capped.length).toBe(4);
  });

  it("expanding shows every overlap and nothing more", () => {
    // mirrors the panel's `showAllBlackouts ? windowBlackouts : cappedBlackouts`
    const hits = blackoutsForRange(many, "2026-07-01", "2026-07-31");
    const capped = hits.slice(0, CAP);
    const shown = (showAll: boolean) => (showAll ? hits : capped);
    expect(shown(false)).toHaveLength(CAP);
    expect(shown(true)).toHaveLength(hits.length);
  });

  it("does not render the '+ N more' line when everything fits", () => {
    const hits = blackoutsForRange(many.slice(0, 3), "2026-07-01", "2026-07-31");
    expect(hits.length - hits.slice(0, CAP).length).toBe(0);
  });

  it("keeps HARD blackouts visible above the cap — severity is never truncated away", () => {
    const list = [...many.slice(0, 8), bo("Grand Prix", "2026-07-20", "2026-07-22", "hard")];
    const shown = blackoutsForRange(list, "2026-07-01", "2026-07-31").slice(0, CAP);
    expect(shown.some((b) => b.kind === "hard")).toBe(true);
  });

  it("stays empty when nothing overlaps — the panel renders no box at all", () => {
    expect(blackoutsForRange(many, "2026-10-01", "2026-10-31")).toHaveLength(0);
  });
});

describe("S3c-3 — the valid-window gate the echo depends on (data layer)", () => {
  it("a sane window is ok:true, so the availability note may render", () => {
    expect(deriveHotelDateRanges([], { start: "2026-07-01", end: "2026-07-31" }).ok).toBe(true);
  });

  it("an inverted / half-typed window is ok:false, so the note is suppressed", () => {
    expect(deriveHotelDateRanges([], { start: "2026-07-31", end: "2026-07-01" }).ok).toBe(false);
    expect(deriveHotelDateRanges([], { start: "2026-07-01", end: "" }).ok).toBe(false);
  });
});
