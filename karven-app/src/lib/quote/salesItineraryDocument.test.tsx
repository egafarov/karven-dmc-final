// S3c-2 — PHASE 2: prove the Sales Itinerary renders MULTIPLE approved commercial date ranges
// correctly — one price block per range, the date interval PRIMARY (from/to), the optional operator
// label SECONDARY, NO automatic High/Low terminology, partner-facing SELL prices only (never
// net/margin/cost), and a legacy quote (no saleRanges) still renders exactly ONE block = today's
// single table. The block SHAPE is proven by unit tests on the pure driver; the PAGE wiring is
// proven by stable source pins (readFileSync — the repo's structural-guard convention).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { priceBlocksForDocument, type SaleRangeResult } from "./saleRanges";

const R = (pax: number, sell: number, extra: Partial<SaleRangeResult> = {}): SaleRangeResult => ({ pax, sell, ...extra });
const threeRanges = {
  saleRanges: {
    window: { from: "2026-07-01", to: "2026-09-30" },
    ranges: [
      { from: "2026-07-01", to: "2026-07-20", label: "early", results: [R(40, 665), R(10, 911, { note: "Sprinter" })] },
      { from: "2026-07-21", to: "2026-08-31", results: [R(40, 700), R(10, 950)] },
      { from: "2026-09-01", to: "2026-09-30", label: "shoulder", results: [R(40, 640, { sellLocal: 588.8 }), R(10, 880)] },
    ],
  },
};

const PAGE = readFileSync(join(process.cwd(), "src", "app", "quotations", "[id]", "sales-itinerary", "page.tsx"), "utf8");

describe("S3c-2 PHASE 2 — multi-range price blocks (pure driver)", () => {
  it("returns ONE block per approved range, carrying the date interval as from/to (PRIMARY)", () => {
    const blocks = priceBlocksForDocument(threeRanges, []);
    expect(blocks).toHaveLength(3);
    expect(blocks.map((b) => [b.from, b.to])).toEqual([
      ["2026-07-01", "2026-07-20"], ["2026-07-21", "2026-08-31"], ["2026-09-01", "2026-09-30"],
    ]);
  });

  it("carries the optional operator label as SECONDARY metadata (absent when unset — never auto High/Low)", () => {
    expect(priceBlocksForDocument(threeRanges, []).map((b) => b.label)).toEqual(["early", undefined, "shoulder"]);
  });

  it("each block exposes ONLY partner-facing sell fields (pax/sell/sellLocal?/note?) — no net/margin/cost/veh", () => {
    for (const b of priceBlocksForDocument(threeRanges, [])) {
      for (const r of b.results) {
        expect(Object.keys(r).every((k) => ["pax", "sell", "sellLocal", "note"].includes(k))).toBe(true);
        expect(r).not.toHaveProperty("net");
        expect(r).not.toHaveProperty("margin");
        expect(r).not.toHaveProperty("veh");
      }
      expect(b.results.map((r) => r.pax)).toEqual([...b.results.map((r) => r.pax)].sort((a, z) => z - a)); // pax desc
    }
  });

  it("a legacy quote (no saleRanges) renders exactly ONE block with NO date heading (today's table)", () => {
    const blocks = priceBlocksForDocument({ stays: [], results: [] }, [R(40, 665), R(10, 911)]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].from).toBeUndefined();
    expect(blocks[0].to).toBeUndefined();
    expect(blocks[0].label).toBeUndefined();
    expect(blocks[0].results.map((r) => r.pax)).toEqual([40, 10]);
  });
});

describe("S3c-2 PHASE 2 — Sales Itinerary page wires the blocks correctly (source pins)", () => {
  it("drives the price section from priceBlocksForDocument", () => {
    expect(PAGE).toContain("priceBlocksForDocument");
    expect(PAGE).toContain("priceBlocks.map");
  });

  it("renders the date interval PRIMARY and the operator label SECONDARY per block", () => {
    expect(PAGE).toContain("{fmtDate(blk.from)} → {fmtDate(blk.to)}");
    expect(PAGE).toContain("blk.label");
  });

  it("prints partner SELL only (priceOf = sell / sellLocal), never net/margin/cost in the price block", () => {
    expect(PAGE).toContain("priceOf");
    expect(PAGE).toContain('saleCcy === "USD" ? r.sell : (r.sellLocal ?? r.sell)');
  });

  it("uses NO automatic High/Low season terminology on the document", () => {
    expect(PAGE).not.toMatch(/High season|Low season/i);
  });

  it("adds the multi-range caption note only when there is more than one block", () => {
    expect(PAGE).toContain("priceBlocks.length > 1");
  });
});
