// SLICE-01A / LEG-018 — the reservation's source-Quotation link opens in a new tab.
// Source-pin (the component uses useRouter/useState client hooks, so it is not rendered
// under react-dom/server; per repo convention we assert via a stable readFileSync pin).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(HERE, "./ReservationHeader.tsx"), "utf8");
const linkLine = SRC.split("\n").find((l) => l.includes("/sales-itinerary")) ?? "";

describe("LEG-018 — source Quotation opens in a new tab", () => {
  it("still points at the correct sales-itinerary route (href unchanged)", () => {
    expect(linkLine).toContain("/quotations/${h.quotationId}/sales-itinerary");
    expect(linkLine).toContain("<Link");
  });
  it('adds target="_blank"', () => {
    expect(linkLine).toContain('target="_blank"');
  });
  it("adds rel containing BOTH noopener and noreferrer", () => {
    expect(/rel="[^"]*noopener[^"]*"/.test(linkLine)).toBe(true);
    expect(/rel="[^"]*noreferrer[^"]*"/.test(linkLine)).toBe(true);
  });
  it("gives an accessible (screen-reader) new-tab indication without visual clutter", () => {
    expect(linkLine).toContain("sr-only");
    expect(linkLine.toLowerCase()).toContain("new tab");
  });
  it("preserves the current tab — declarative link, no window.open / programmatic nav", () => {
    expect(SRC).not.toContain("window.open");
  });
});
