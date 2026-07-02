import { describe, it, expect } from "vitest";
import {
  renderNumber, isValidNumberPattern, coerceNumbering, quoteNumberFromSnapshot,
  DEFAULT_NUMBERING, PATTERN_MAX,
} from "./numbering";
import { makeReservationCode } from "../quote/status";
import { parseTenantConfig } from "./config";

const NOW = new Date("2026-07-02T10:00:00Z");
const RAND = () => 0.5;

describe("renderNumber — token matrix", () => {
  it("replaces all supported tokens with injected date/rand", () => {
    expect(renderNumber("X-{YYYY}/{YY}{MM}{DD}-{RAND4}", NOW, RAND)).toBe("X-2026/260702-7FFF");
  });
  it("REGRESSION: default reservation pattern ≡ legacy makeReservationCode (byte-equal, same inputs)", () => {
    expect(renderNumber(DEFAULT_NUMBERING.reservation, NOW, RAND)).toBe(makeReservationCode(NOW, RAND));
    expect(renderNumber(DEFAULT_NUMBERING.reservation, NOW, RAND)).toBe("R-260702-7FFF");
  });
  it("quotation default renders Q-…", () => {
    expect(renderNumber(DEFAULT_NUMBERING.quotation, NOW, RAND)).toBe("Q-260702-7FFF");
  });
  it("invalid pattern falls back to the reservation default (never throws)", () => {
    expect(renderNumber("{SEQ}-{RAND4}", NOW, RAND)).toBe("R-260702-7FFF");
    expect(renderNumber("", NOW, RAND)).toBe("R-260702-7FFF");
  });
  it("RAND4 shape: 4 uppercase hex chars", () => {
    for (const r of [0, 0.0001, 0.42, 0.9999]) {
      expect(renderNumber("{RAND4}", NOW, () => r)).toMatch(/^[0-9A-F]{4}$/);
    }
  });
});

describe("isValidNumberPattern (D8 rules)", () => {
  it("accepts defaults and safe custom patterns", () => {
    expect(isValidNumberPattern(DEFAULT_NUMBERING.reservation)).toBe(true);
    expect(isValidNumberPattern(DEFAULT_NUMBERING.quotation)).toBe(true);
    expect(isValidNumberPattern("KRV/{YYYY}-{RAND4}")).toBe(true);
    expect(isValidNumberPattern("Q_{YY}{RAND4}")).toBe(true);
  });
  it("rejects missing {RAND4}, unknown tokens, {SEQ}, bad literals, too long, empty", () => {
    expect(isValidNumberPattern("INV-{YY}{MM}")).toBe(false);           // no RAND4
    expect(isValidNumberPattern("Q-{SEQ}-{RAND4}")).toBe(false);        // SEQ forbidden (D6)
    expect(isValidNumberPattern("Q-{FOO}-{RAND4}")).toBe(false);        // unknown token
    expect(isValidNumberPattern("Q {RAND4}")).toBe(false);              // space literal
    expect(isValidNumberPattern("Q€{RAND4}")).toBe(false);              // unsafe char
    expect(isValidNumberPattern("Q".repeat(PATTERN_MAX) + "{RAND4}")).toBe(false); // > 40
    expect(isValidNumberPattern("")).toBe(false);
  });
});

describe("coerceNumbering + config integration", () => {
  it("missing/junk → defaults; valid custom kept; per-field fallback", () => {
    expect(coerceNumbering(undefined)).toEqual({ ...DEFAULT_NUMBERING });
    expect(coerceNumbering("junk")).toEqual({ ...DEFAULT_NUMBERING });
    expect(coerceNumbering({ reservation: "RES-{YYYY}-{RAND4}", quotation: "{SEQ}" })).toEqual({
      reservation: "RES-{YYYY}-{RAND4}",
      quotation: DEFAULT_NUMBERING.quotation,
    });
  });
  it("parseTenantConfig exposes numbering and leaves other sections untouched", () => {
    const c = parseTenantConfig({
      fxDefaults: { AZN: 1.7 },
      numbering: { quotation: "Q-{YYYY}-{RAND4}" },
    });
    expect(c.numbering).toEqual({ reservation: DEFAULT_NUMBERING.reservation, quotation: "Q-{YYYY}-{RAND4}" });
    expect(c.fxDefaults).toEqual({ AZN: 1.7 });
    expect(c.quoteDefaults.validityDays).toBe(30); // S1 untouched
  });
});

describe("quoteNumberFromSnapshot (option A, D3)", () => {
  it("reads stored number; old snapshots without the key → ''", () => {
    expect(quoteNumberFromSnapshot({ quoteNumber: "Q-260702-7FFF" })).toBe("Q-260702-7FFF");
    expect(quoteNumberFromSnapshot({ stays: [], tiers: [] })).toBe("");
    expect(quoteNumberFromSnapshot(null)).toBe("");
    expect(quoteNumberFromSnapshot({ quoteNumber: 42 })).toBe("");
  });
});
