/**
 * F4.1 — unit tests for the PURE contribution guards. No DB, no Supabase.
 * The guards must stay ≡ the 0059 DB guard semantics (proven live in F3.1C).
 */
import { describe, it, expect } from "vitest";
import {
  isContributionObjectType, isContributionStage, isContributionStatus,
  assertObjectType, assertStage, assertStatus,
  isValidContributionTransition, assertTransitionAllowed,
  assertContentEditable, assertDaysIsArray, assertDaysContentAllowed,
  normalizeJsonKey, isMoneyLikeKey, findMoneyKey, CONTRIBUTION_MONEY_TERMS,
} from "./contributionGuards";
import type { ContributionActor, ContributionStatus } from "./contributionTypes";

const owner: ContributionActor = { isOwner: true, isParticipant: false, isAdmin: false };
const participant: ContributionActor = { isOwner: false, isParticipant: true, isAdmin: false };
const admin: ContributionActor = { isOwner: false, isParticipant: false, isAdmin: true };
const outsider: ContributionActor = { isOwner: false, isParticipant: false, isAdmin: false };

describe("F4.1 — enums", () => {
  it("accepts exactly the valid object types / stages / statuses", () => {
    expect(isContributionObjectType("quotation")).toBe(true);
    expect(isContributionObjectType("reservation")).toBe(true);
    expect(isContributionObjectType("invoice")).toBe(false);
    expect(isContributionStage("sales")).toBe(true);
    expect(isContributionStage("final")).toBe(true);
    expect(isContributionStage("draft")).toBe(false);
    for (const s of ["requested", "in_progress", "ready", "approved"]) expect(isContributionStatus(s)).toBe(true);
    expect(isContributionStatus("done")).toBe(false);
  });

  it("assert variants throw on invalid values", () => {
    expect(() => assertObjectType("payment")).toThrow(/Invalid contribution object type/);
    expect(() => assertStage("later")).toThrow(/Invalid contribution stage/);
    expect(() => assertStatus("archived")).toThrow(/Invalid contribution status/);
    expect(() => assertObjectType("quotation")).not.toThrow();
    expect(() => assertStage("final")).not.toThrow();
    expect(() => assertStatus("ready")).not.toThrow();
  });
});

describe("F4.1 — state machine (≡ 0059 trigger)", () => {
  it("allows exactly the 0059 transitions", () => {
    expect(isValidContributionTransition("requested", "in_progress")).toBe(true);
    expect(isValidContributionTransition("in_progress", "ready")).toBe(true);
    expect(isValidContributionTransition("ready", "approved")).toBe(true);
    expect(isValidContributionTransition("ready", "in_progress")).toBe(true);
    expect(isValidContributionTransition("approved", "in_progress")).toBe(true);
  });

  it("denies invalid transitions (incl. requested→approved and any from-approved except return)", () => {
    const denied: Array<[ContributionStatus, ContributionStatus]> = [
      ["requested", "ready"], ["requested", "approved"], ["in_progress", "approved"],
      ["in_progress", "requested"], ["ready", "requested"], ["approved", "ready"],
      ["approved", "requested"], ["approved", "approved"],
    ];
    for (const [from, to] of denied) {
      expect(isValidContributionTransition(from, to)).toBe(false);
      expect(() => assertTransitionAllowed(admin, from, to, "x")).toThrow(/not allowed/);
    }
  });

  it("participant cannot approve; owner and admin can", () => {
    expect(() => assertTransitionAllowed(participant, "ready", "approved")).toThrow(/owner office or admin can approve/);
    expect(() => assertTransitionAllowed(outsider, "ready", "approved")).toThrow(/approve/);
    expect(() => assertTransitionAllowed(owner, "ready", "approved")).not.toThrow();
    expect(() => assertTransitionAllowed(admin, "ready", "approved")).not.toThrow();
  });

  it("return requires owner/admin AND a non-empty reason", () => {
    expect(() => assertTransitionAllowed(owner, "ready", "in_progress")).toThrow(/requires a reason/);
    expect(() => assertTransitionAllowed(owner, "approved", "in_progress", "   ")).toThrow(/requires a reason/);
    expect(() => assertTransitionAllowed(participant, "ready", "in_progress", "fix day 2")).toThrow(/return a part/);
    expect(() => assertTransitionAllowed(owner, "approved", "in_progress", "fix day 2")).not.toThrow();
    expect(() => assertTransitionAllowed(admin, "ready", "in_progress", "please adjust")).not.toThrow();
  });

  it("working transitions (start/ready) are participant/admin only", () => {
    expect(() => assertTransitionAllowed(participant, "requested", "in_progress")).not.toThrow();
    expect(() => assertTransitionAllowed(admin, "in_progress", "ready")).not.toThrow();
    expect(() => assertTransitionAllowed(owner, "in_progress", "ready")).toThrow(/contributing office/);
    expect(() => assertTransitionAllowed(outsider, "requested", "in_progress")).toThrow(/contributing office/);
  });
});

describe("F4.1 — content edit rules", () => {
  it("participant/admin may edit in requested/in_progress; approved edit denied for everyone", () => {
    expect(() => assertContentEditable(participant, "requested")).not.toThrow();
    expect(() => assertContentEditable(participant, "in_progress")).not.toThrow();
    expect(() => assertContentEditable(admin, "in_progress")).not.toThrow();
    expect(() => assertContentEditable(participant, "ready")).toThrow(/locked in status ready/);
    expect(() => assertContentEditable(participant, "approved")).toThrow(/locked/);
    expect(() => assertContentEditable(admin, "approved")).toThrow(/locked/);
    expect(() => assertContentEditable(owner, "in_progress")).toThrow(/contributing office/);
    expect(() => assertContentEditable(outsider, "requested")).toThrow(/contributing office/);
  });
});

describe("F4.1 — days shape (≡ 0059 REV4 CHECK)", () => {
  it("array allowed; object and scalar denied", () => {
    expect(() => assertDaysIsArray([])).not.toThrow();
    expect(() => assertDaysIsArray([{ title: "D1" }])).not.toThrow();
    expect(() => assertDaysIsArray({ a: 1 })).toThrow(/must be a JSON array/);
    expect(() => assertDaysIsArray(5)).toThrow(/must be a JSON array/);
    expect(() => assertDaysIsArray("[]")).toThrow(/must be a JSON array/);
    expect(() => assertDaysIsArray(null)).toThrow(/must be a JSON array/);
  });
});

describe("F4.1 — money-key guard (≡ 0059 REV3 normalize + contains)", () => {
  it("normalizes exactly like the DB guard", () => {
    expect(normalizeJsonKey("Guide-Cash")).toBe("guidecash");
    expect(normalizeJsonKey("segment_sell")).toBe("segmentsell");
    expect(normalizeJsonKey("Unit Price!")).toBe("unitprice");
  });

  it("rejects every ordered forbidden key variant", () => {
    for (const k of ["unitPrice", "supplierCost", "total_amount", "Manual-Sell",
      "guideCash", "segmentSell", "currency", "rate", "subtotal",
      "price", "totalPrice", "manualCost", "fx", "tiers", "markup", "net", "gross"]) {
      expect(isMoneyLikeKey(k), k).toBe(true);
    }
  });

  it("keeps legitimate operational keys allowed", () => {
    for (const k of ["title", "items", "name", "dayNo", "dayDate", "summary",
      "hotel", "guide", "transport", "meals", "notes", "orSimilar", "officeId"]) {
      expect(isMoneyLikeKey(k), k).toBe(false);
    }
  });

  it("finds nested forbidden keys at any depth, including inside arrays", () => {
    expect(findMoneyKey([{ title: "D1", meta: { deep: { unitPrice: 5 } } }])).toBe("unitPrice");
    expect(findMoneyKey([{ items: [{ name: "x", "guide-cash": 1 }] }])).toBe("guide-cash");
    expect(findMoneyKey([{ title: "clean" }, { notes: "ok" }])).toBeNull();
  });

  it("scans KEYS only: free-text values containing 'price' are allowed under safe keys", () => {
    expect(findMoneyKey([{ notes: "ask about the entrance price at the museum" }])).toBeNull();
    expect(findMoneyKey([{ title: "Total experience day", summary: "net of rain, gross fun" }])).toBeNull(); // values, not keys
  });

  it("assertDaysContentAllowed combines shape + money guard", () => {
    expect(() => assertDaysContentAllowed([{ title: "D1", items: [{ name: "walk" }] }])).not.toThrow();
    expect(() => assertDaysContentAllowed({ a: 1 })).toThrow(/JSON array/);
    expect(() => assertDaysContentAllowed([{ supplierCost: 9 }])).toThrow(/money\/pricing keys.*supplierCost/);
  });

  it("term list stays ≡ the order/0059 set (22 terms incl. explicit 'tiers')", () => {
    expect(CONTRIBUTION_MONEY_TERMS.length).toBe(22);
    for (const t of ["price", "amount", "cost", "sell", "margin", "fx", "tier", "tiers", "markup",
      "invoice", "payment", "commission", "guidecash", "segmentsell", "suppliercost",
      "results", "net", "gross", "currency", "rate", "total", "subtotal"]) {
      expect(CONTRIBUTION_MONEY_TERMS).toContain(t);
    }
  });
});
