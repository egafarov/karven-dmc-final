import { describe, it, expect } from "vitest";
import { effectiveStatus, isOverdue, kpiCounts, winRate, overdueCount, dealValue, type PipelineQuote } from "./pipeline";

const TODAY = "2026-06-30";
const Q = (over: Partial<PipelineQuote>): PipelineQuote => ({ status: "sent", validUntil: null, followUpDate: null, ...over });

describe("effectiveStatus", () => {
  it("expires an active offer past validity", () => expect(effectiveStatus(Q({ status: "sent", validUntil: "2026-06-01" }), TODAY)).toBe("expired"));
  it("does not expire a won offer", () => expect(effectiveStatus(Q({ status: "won", validUntil: "2026-06-01" }), TODAY)).toBe("won"));
  it("does not expire a lost offer", () => expect(effectiveStatus(Q({ status: "lost", validUntil: "2026-06-01" }), TODAY)).toBe("lost"));
  it("keeps status when validity is in the future", () => expect(effectiveStatus(Q({ status: "sent", validUntil: "2026-12-01" }), TODAY)).toBe("sent"));
  it("keeps status when no validity", () => expect(effectiveStatus(Q({ status: "draft" }), TODAY)).toBe("draft"));
});

describe("isOverdue", () => {
  it("active + past follow-up = overdue", () => expect(isOverdue(Q({ status: "follow_up", followUpDate: "2026-06-20" }), TODAY)).toBe(true));
  it("future follow-up is not overdue", () => expect(isOverdue(Q({ status: "sent", followUpDate: "2026-07-10" }), TODAY)).toBe(false));
  it("won is never overdue", () => expect(isOverdue(Q({ status: "won", followUpDate: "2026-06-20" }), TODAY)).toBe(false));
  it("expired (via validity) is not overdue", () => expect(isOverdue(Q({ status: "sent", validUntil: "2026-06-01", followUpDate: "2026-06-20" }), TODAY)).toBe(false));
});

describe("kpiCounts + winRate + overdueCount", () => {
  const quotes = [
    Q({ status: "won" }), Q({ status: "won" }), Q({ status: "lost" }),
    Q({ status: "sent", followUpDate: "2026-06-01" }),                 // overdue
    Q({ status: "sent", validUntil: "2026-05-01" }),                  // → expired
    Q({ status: "draft" }),
  ];
  it("counts by effective status", () => {
    const c = kpiCounts(quotes, TODAY);
    expect(c.won).toBe(2); expect(c.lost).toBe(1); expect(c.expired).toBe(1);
    expect(c.sent).toBe(1); expect(c.draft).toBe(1);
  });
  it("win rate = 2/(2+1) = 67%", () => expect(winRate(quotes, TODAY)).toBe(67));
  it("null win rate with no decided", () => expect(winRate([Q({ status: "draft" })], TODAY)).toBeNull());
  it("overdue count", () => expect(overdueCount(quotes, TODAY)).toBe(1));
});

describe("dealValue", () => {
  it("largest tier total (pax × sell)", () =>
    expect(dealValue({ results: [{ pax: 10, sell: 900 }, { pax: 30, sell: 700 }] })).toBe(21000));
  it("null when no results", () => expect(dealValue({ results: [] })).toBeNull());
  it("null when missing", () => expect(dealValue(null)).toBeNull());
});
