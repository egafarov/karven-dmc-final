import { describe, it, expect } from "vitest";
import { freshnessOf, overallStatus, buildTours, filterTours, type NormQuote } from "./tours";

const NOW = new Date("2026-06-30T00:00:00Z");

const q = (over: Partial<NormQuote>): NormQuote => ({
  id: "x", root: "tpl:1", tourName: "AZ-GE Cultural", title: "AZ-GE Cultural", status: "sent",
  partner: "Gezi Tours", version: 1, countries: ["AZ", "GE"], halal: true,
  nights: 6, meal: "BB", fromPp: 600, hasOpt: false, savedAt: "2026-06-20T00:00:00Z",
  createdAt: "2026-06-20T00:00:00Z", createdBy: "u1", ...over,
});

describe("freshnessOf", () => {
  it("fresh within 30 days", () => expect(freshnessOf("2026-06-10T00:00:00Z", NOW)).toBe("cur"));
  it("stale beyond 30 days", () => expect(freshnessOf("2026-05-01T00:00:00Z", NOW)).toBe("old"));
  it("null is stale", () => expect(freshnessOf(null, NOW)).toBe("old"));
});

describe("overallStatus", () => {
  it("won wins", () => expect(overallStatus(["lost", "sent", "won"])).toBe("Won"));
  it("sent family", () => expect(overallStatus(["draft", "follow_up"])).toBe("Sent"));
  it("lost", () => expect(overallStatus(["lost", "draft"])).toBe("Lost"));
  it("draft only", () => expect(overallStatus(["draft"])).toBe("Draft"));
});

describe("buildTours", () => {
  it("groups by root and counts sends/partners/versions", () => {
    const rows = buildTours([
      q({ id: "a", root: "tpl:1", partner: "Gezi Tours", version: 1, status: "lost", createdAt: "2026-05-01T00:00:00Z", savedAt: "2026-05-01T00:00:00Z" }),
      q({ id: "b", root: "tpl:1", partner: "Wingon", version: 2, status: "won", createdAt: "2026-06-25T00:00:00Z", savedAt: "2026-06-25T00:00:00Z" }),
      q({ id: "c", root: "q:9", partner: "Siam", version: 1, status: "sent", countries: ["AZ"], createdAt: "2026-06-10T00:00:00Z", savedAt: "2026-06-10T00:00:00Z" }),
    ], NOW);
    expect(rows.length).toBe(2);
    const tpl = rows.find((r) => r.key === "tpl:1")!;
    expect(tpl.sendCount).toBe(2);
    expect(tpl.partnerCount).toBe(2);
    expect(tpl.status).toBe("Won");        // won present
    expect(tpl.freshness).toBe("cur");     // newest saved 25 Jun within 30d
    expect(tpl.sends[0].partner).toBe("Wingon"); // newest first
  });

  it("fromPp is the cheapest across the group; tags reflect attributes", () => {
    const rows = buildTours([
      q({ id: "a", root: "tpl:2", fromPp: 800, version: 1 }),
      q({ id: "b", root: "tpl:2", fromPp: 650, version: 2, createdAt: "2026-06-28T00:00:00Z" }),
    ], NOW);
    expect(rows[0].fromPp).toBe(650);
    expect(rows[0].tags).toContain("Multi-country"); // AZ+GE
    expect(rows[0].tags).toContain("Halal");
  });

  it("stale when newest snapshot older than 30 days", () => {
    const rows = buildTours([q({ root: "tpl:3", savedAt: "2026-04-01T00:00:00Z", createdAt: "2026-04-01T00:00:00Z" })], NOW);
    expect(rows[0].freshness).toBe("old");
  });
});

describe("filterTours", () => {
  const rows = buildTours([
    q({ id: "a", root: "tpl:1", countries: ["AZ", "GE"], nights: 6, meal: "BB", halal: true, hasOpt: false, partner: "Gezi", status: "won" }),
    q({ id: "b", root: "tpl:2", countries: ["AZ"], nights: 4, meal: "HB", halal: false, hasOpt: true, partner: "Siam", status: "sent", tourName: "Baku Break" }),
  ], NOW);

  it("country subset + exact", () => {
    expect(filterTours(rows, { countries: ["AZ"] }).length).toBe(2);              // both contain AZ
    expect(filterTours(rows, { countries: ["AZ"], exact: true }).length).toBe(1); // only the AZ-only tour
  });
  it("nights range", () => expect(filterTours(rows, { nightsMax: 4 }).length).toBe(1));
  it("halal only", () => expect(filterTours(rows, { halal: true }).length).toBe(1));
  it("optionals", () => expect(filterTours(rows, { opt: "1" }).length).toBe(1));
  it("S1/LEG-001: source market is gone from the library model (removed, not renamed)", () => {
    // structural absence pins — the field/filter can never silently return
    expect(JSON.stringify(rows)).not.toContain("sourceMarket");
    const rowKeys = Object.keys(rows[0]);
    expect(rowKeys).not.toContain("sourceMarkets");
    expect(rowKeys).not.toContain("region"); // no Region replacement either (LEG-001)
  });
  it("meal", () => expect(filterTours(rows, { meal: "BB" }).length).toBe(1));
  it("partner substring", () => expect(filterTours(rows, { partner: "siam" }).length).toBe(1));
  it("status", () => expect(filterTours(rows, { status: "Won" }).length).toBe(1));
  it("search by name", () => expect(filterTours(rows, { q: "baku" }).length).toBe(1));
});
