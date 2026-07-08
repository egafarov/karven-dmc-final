// P2.1C — partner invoice numbering contract tests (mirror of migration 0060).
import { describe, it, expect } from "vitest";
import {
  isValidPartnerCode, isGenericInvoiceNumber, assertSendableInvoiceNumber,
  bakuTodayISO, renderInvoiceSeq, formatPartnerInvoiceNumber, nextInvoiceSeq,
} from "./partnerNumber";
import { DEFAULT_NUMBERING } from "../settings/numbering";

describe("P2.1C — partner code validation", () => {
  it.each(["WGN", "AB", "A1B2C", "12", "Z9"])("accepts %s", (c) => {
    expect(isValidPartnerCode(c)).toBe(true);
  });
  it.each(["wgn", "W GN", "A", "ABCDEF", "WG-1", "", "WGN!", "ÄBC"])("rejects %j", (c) => {
    expect(isValidPartnerCode(c)).toBe(false);
  });
  it("tolerates surrounding whitespace only", () => {
    expect(isValidPartnerCode(" WGN ")).toBe(true);
    expect(isValidPartnerCode("W N")).toBe(false);
    expect(isValidPartnerCode(undefined)).toBe(false);
  });
});

describe("P2.1C — number format CODE-DDMM-SEQ", () => {
  it("owner example: WGN + 27 Jun + seq 3 = WGN-2706-03", () => {
    expect(formatPartnerInvoiceNumber("WGN", "2026-06-27", 3)).toBe("WGN-2706-03");
  });
  it("day and month are zero-padded (1 Jul → 0107)", () => {
    expect(formatPartnerInvoiceNumber("WGN", "2026-07-01", 12)).toBe("WGN-0107-12");
  });
  it("seq 9 → 09, 99 → 99, 100 → 100, 101 → 101 (minimum 2 digits, natural growth, no truncation)", () => {
    expect(renderInvoiceSeq(9)).toBe("09");
    expect(renderInvoiceSeq(99)).toBe("99");
    expect(renderInvoiceSeq(100)).toBe("100");
    expect(renderInvoiceSeq(101)).toBe("101");
    expect(formatPartnerInvoiceNumber("WGN", "2026-06-27", 9)).toBe("WGN-2706-09");
    expect(formatPartnerInvoiceNumber("WGN", "2026-06-27", 100)).toBe("WGN-2706-100");
  });
  it("accepts a Date object (UTC date parts)", () => {
    expect(formatPartnerInvoiceNumber("WGN", new Date("2026-06-27T10:00:00Z"), 3)).toBe("WGN-2706-03");
  });
  it("rejects invalid code / date / seq", () => {
    expect(() => formatPartnerInvoiceNumber("wgn", "2026-06-27", 1)).toThrow();
    expect(() => formatPartnerInvoiceNumber("WGN", "27-06-2026", 1)).toThrow();
    expect(() => renderInvoiceSeq(0)).toThrow();
    expect(() => renderInvoiceSeq(1.5)).toThrow();
  });
});

describe("P2.1C — sequence semantics (pure mirror of the 0060 counter)", () => {
  it("per-partner independent sequences within a tenant", () => {
    const c = new Map<string, number>();
    expect(nextInvoiceSeq(c, "t1", "wagner")).toBe(1);
    expect(nextInvoiceSeq(c, "t1", "tempel")).toBe(1);
    expect(nextInvoiceSeq(c, "t1", "wagner")).toBe(2);
    expect(nextInvoiceSeq(c, "t1", "tempel")).toBe(2);
  });
  it("scope = tenant + partner (same partner key under another tenant is independent)", () => {
    const c = new Map<string, number>();
    nextInvoiceSeq(c, "t1", "p1");
    nextInvoiceSeq(c, "t1", "p1");
    expect(nextInvoiceSeq(c, "t2", "p1")).toBe(1);
  });
  it("no annual reset: the counter key has no date component; 31 Dec seq 99 → 1 Jan seq 100", () => {
    const c = new Map<string, number>();
    let last = 0;
    for (let i = 0; i < 99; i++) last = nextInvoiceSeq(c, "t1", "p1");
    expect(formatPartnerInvoiceNumber("WGN", "2026-12-31", last)).toBe("WGN-3112-99");
    expect(formatPartnerInvoiceNumber("WGN", "2027-01-01", nextInvoiceSeq(c, "t1", "p1"))).toBe("WGN-0101-100");
  });
  it("cancel/re-issue consumes the next number (03 cancelled → re-issue gets 04, 03 never reused)", () => {
    const c = new Map<string, number>();
    nextInvoiceSeq(c, "t1", "p1");
    nextInvoiceSeq(c, "t1", "p1");
    expect(nextInvoiceSeq(c, "t1", "p1")).toBe(3); // this one gets cancelled with a reason (Option A)
    expect(nextInvoiceSeq(c, "t1", "p1")).toBe(4); // re-issue: next number, never 3 again
  });
});

describe("P2.1C — send guard (generic INV-% can never go live)", () => {
  it("blocks INV-% with a human-readable message", () => {
    expect(isGenericInvoiceNumber("INV-00001")).toBe(true);
    expect(() => assertSendableInvoiceNumber("INV-00001")).toThrow(/cannot be sent/i);
  });
  it("partner numbers are sendable", () => {
    expect(isGenericInvoiceNumber("WGN-2706-03")).toBe(false);
    expect(() => assertSendableInvoiceNumber("WGN-2706-03")).not.toThrow();
  });
});

describe("P2.1C — Asia/Baku issue-date fallback (fixed UTC+4, no DST)", () => {
  it("late UTC evening is already the next day in Baku", () => {
    expect(bakuTodayISO(new Date("2026-01-01T21:30:00Z"))).toBe("2026-01-02");
  });
  it("before 20:00 UTC it is still the same day", () => {
    expect(bakuTodayISO(new Date("2026-12-31T19:59:00Z"))).toBe("2026-12-31");
  });
});

describe("P2.1C — quotation/reservation numbering untouched (P1-A3 regression pin)", () => {
  it("built-in defaults are unchanged", () => {
    expect(DEFAULT_NUMBERING).toEqual({
      reservation: "R-{YY}{MM}{DD}-{RAND4}",
      quotation: "Q-{YY}{MM}{DD}-{RAND4}",
    });
  });
});
