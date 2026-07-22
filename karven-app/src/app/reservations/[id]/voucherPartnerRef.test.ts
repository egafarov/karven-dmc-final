// ALPHA-001 (owner decision 2026-07-22) — supplier/service-provider-facing documents must NOT
// expose the upstream partner/agent/agency name (prevents disintermediation). The Service Voucher
// now shows the group/booking ref instead, mirroring the hotel-facing Rooming List. These are large
// async server components, so we source-pin the wiring (mirrors reservationProfitVisibility.test.ts):
// the Voucher drops the partner name, the Rooming List stays correct, and the INTERNAL documents
// (Guide Sheet — "not for the client", and the Final Itinerary) keep the agent by design.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => readFileSync(resolve(HERE, p), "utf8");
const voucher = read("voucher/page.tsx");
const rooming = read("rooming-list/page.tsx");
const guideSheet = read("guide-sheet/page.tsx");
const finalItin = read("final-itinerary/page.tsx");

describe("Voucher (supplier-facing) does not expose the partner/agent name — ALPHA-001", () => {
  it("neither fetches nor renders partner_name, and drops the old 'Agent / partner' label", () => {
    expect(voucher).not.toContain("partner_name");
    expect(voucher).not.toContain("Agent / partner");
  });
  it("shows the group/booking ref instead (mirrors the Rooming List)", () => {
    expect(voucher).toContain("Group ref:");
    expect(voucher).toContain('<span className="font-mono">{r.code}</span>');
  });
});

describe("Rooming List (hotel-facing) behaviour is unchanged", () => {
  it("still uses the group ref and never the partner name", () => {
    expect(rooming).toContain("Group ref:");
    expect(rooming).not.toContain("partner_name");
  });
});

describe("Internal documents keep the agent (not unintentionally changed)", () => {
  it("Guide Sheet (internal — not for the client) still renders the agent name", () => {
    expect(guideSheet).toContain("partner_name");
    expect(guideSheet).toContain("Agent:");
  });
  it("Final Itinerary still renders the agent name", () => {
    expect(finalItin).toContain("partner_name");
    expect(finalItin).toContain("Agent:");
  });
});
