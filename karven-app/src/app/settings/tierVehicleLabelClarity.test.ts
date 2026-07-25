// Tier/vehicle label clarity (no-migration UI/copy task, 2026-07-25). Source-pins the
// clarifying copy that frames same-pax rows as transport options of ONE group, plus a
// regression that the shipped two-row 10+1 model (LEG-008) is unchanged. Client components
// use hooks, so we pin SOURCE regions (same approach as paxTierAuthoringS3.test).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GLOBAL_PAX_TIER_LADDER } from "../../lib/pricing/paxTiers";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const commercial = read("app", "settings", "CommercialDefaultsManager.tsx");
const pricing = read("app", "pricing", "page.tsx");
const quote = read("app", "quote", "QuoteClient.tsx");

describe("tier/vehicle label clarity — copy pins", () => {
  it("settings default-ladder editor explains same-group transport options", () => {
    expect(commercial).toContain("transport options");
    expect(commercial).toContain("one 10+1 group, not two separate tiers");
  });
  it("pricing tier editor explains same-pax rows are transport options", () => {
    expect(pricing).toContain("transport options");
    expect(pricing).toContain("not separate pax tiers");
  });
  it("quote builder keeps its same-pax-range explanation (regression guard)", () => {
    expect(quote).toContain("options for the same pax range");
    expect(quote).toContain("10+1 FOC Sprinter");
  });
});

describe("tier/vehicle model unchanged — LEG-008 two-row 10+1 ladder", () => {
  it("GLOBAL_PAX_TIER_LADDER still has exactly 8 rows", () => {
    expect(GLOBAL_PAX_TIER_LADDER).toHaveLength(8);
  });
  it("both 10-pax rows are Midi and Sprinter with unchanged markup + note", () => {
    const tens = GLOBAL_PAX_TIER_LADDER.filter((t) => t.pax === 10);
    expect(tens).toHaveLength(2);
    expect(tens.find((t) => t.veh === "midi")).toMatchObject({ pax: 10, veh: "midi", pct: 16, note: "Midi" });
    expect(tens.find((t) => t.veh === "sprinter")).toMatchObject({ pax: 10, veh: "sprinter", pct: 17, note: "Sprinter" });
  });
});
