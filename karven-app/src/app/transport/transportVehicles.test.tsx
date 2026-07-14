// SLICE-01A / LEG-019 — Transport Vehicles-tab cleanup. Scoped strictly to VehiclesTab
// (LEG-019 is Vehicles-tab-only; Companies/Routes tabs are intentionally untouched).
// Source-pin: the client uses hooks, so we assert on the isolated VehiclesTab source region.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(HERE, "./TransportClient.tsx"), "utf8");
const vtStart = SRC.indexOf("function VehiclesTab");
const vtEnd = SRC.indexOf("function CompaniesTab");
const VT = SRC.slice(vtStart, vtEnd);

describe("LEG-019 — Transport Vehicles tab", () => {
  it("isolated the Vehicles-tab region", () => {
    expect(vtStart).toBeGreaterThan(-1);
    expect(vtEnd).toBeGreaterThan(vtStart);
  });
  it("uses Active / Inactive status wording", () => {
    expect(VT).toContain(">Active<");
    expect(VT).toContain(">Inactive<");
  });
  it("uses Activate / Deactivate action wording", () => {
    expect(VT).toContain("Activate");
    expect(VT).toContain("Deactivate");
  });
  it("removes the old Passive wording", () => {
    expect(VT).not.toContain("Passive");
  });
  it("removes the user-facing off/on toggle", () => {
    expect(VT).not.toContain('"off"');
    expect(VT).not.toContain('? "off" : "on"');
  });
  it("shows an em-dash for a missing numeric value", () => {
    expect(VT).toContain('> 0 ? v.max_capacity : "—"');
  });
  it("right-aligns the numeric columns", () => {
    expect(VT).toContain('<th className="text-right">Max cap.</th>');
    expect(VT).toContain('<th className="text-right">Suggested pax</th>');
  });
  it("provides a controlled narrow-screen representation", () => {
    expect(VT).toContain("overflow-x-auto");
    expect(VT).toContain("min-w-[640px]");
  });
  it("preserves the activate/deactivate behavior (same server action call)", () => {
    expect(VT).toContain("setVehicleActive(v.id, !v.active)");
  });
});
