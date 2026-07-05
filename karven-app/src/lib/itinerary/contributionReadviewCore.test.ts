/**
 * F4.4 — unit tests for the read-view core. MOCKS ONLY (in-memory ReadviewPort);
 * no live Supabase, no staging/production. Static pins verify the action calls
 * the RPC (never direct object selects) and stays unwired from UI/routes.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  getItineraryReadviewCore, findForbiddenReadviewKey, isForbiddenReadviewKey,
  READVIEW_FORBIDDEN_TERMS, type ReadviewPort,
} from "./contributionReadviewCore";

const SAFE_PAYLOAD = {
  objectType: "reservation", code: "RES-1", title: "Baku group", status: "confirmed",
  startDate: "2026-08-01", endDate: "2026-08-05",
  stays: [{ hotelName: "Hotel A", nights: 3, orSimilar: true }],
  program: [{ title: "Day 1", items: [{ name: "Old city walk" }] }],
  days: [{ dayNo: 1, dayDate: "2026-08-01", title: "Arrival", summary: null, hotel: "Hotel A",
    guide: null, transport: "sedan", meals: "D", notes: "meet at airport", officeId: "office-az" }],
  contributions: [{ officeId: "office-ge", stage: "sales", status: "ready", note: null,
    returnedReason: null, requestedAt: "t1", readyAt: "t2", approvedAt: null }],
};

function mockPort(result: { data?: unknown; error?: { code?: string; message: string } | null }): { port: ReadviewPort; calls: unknown[][] } {
  const calls: unknown[][] = [];
  return {
    calls,
    port: {
      async callReadview(t, id) { calls.push([t, id]); return { data: result.data ?? null, error: result.error ?? null }; },
    },
  };
}

describe("F4.4 — read-view core", () => {
  it("calls the port with the validated objectType/objectId and returns the safe payload", async () => {
    const { port, calls } = mockPort({ data: SAFE_PAYLOAD });
    const out = await getItineraryReadviewCore(port, "reservation", "res-1");
    expect(calls).toEqual([["reservation", "res-1"]]);
    expect(out).toBe(SAFE_PAYLOAD); // whole whitelisted payload passes the scan
  });

  it("invalid object type / missing id fail BEFORE any port call", async () => {
    const { port, calls } = mockPort({ data: SAFE_PAYLOAD });
    await expect(getItineraryReadviewCore(port, "invoice" as never, "x")).rejects.toThrow(/Invalid contribution object type/);
    await expect(getItineraryReadviewCore(port, "quotation", "")).rejects.toThrow(/Missing object id/);
    expect(calls.length).toBe(0);
  });

  it("null RPC result (no access / not found) returns null cleanly", async () => {
    const { port } = mockPort({ data: null });
    expect(await getItineraryReadviewCore(port, "quotation", "q1")).toBeNull();
  });

  it("RPC errors are mapped to clear messages", async () => {
    const { port } = mockPort({ error: { code: "42501", message: "permission denied / row-level security" } });
    await expect(getItineraryReadviewCore(port, "reservation", "r1")).rejects.toThrow(/permission/);
  });

  it("rejects a payload with a forbidden top-level money key — payload withheld", async () => {
    const { port } = mockPort({ data: { ...SAFE_PAYLOAD, results: { total: 1 } } });
    await expect(getItineraryReadviewCore(port, "reservation", "r1"))
      .rejects.toThrow(/Safety guard.*forbidden key \("results"\).*NOT returned/);
  });

  it("rejects nested forbidden keys at any depth (incl. camelCase/underscore variants)", async () => {
    for (const bad of [
      { days: [{ dayNo: 1, meta: { unitPrice: 5 } }] },
      { contributions: [{ officeId: "x", extra: { guide_cash: 1 } }] },
      { program: [{ items: [{ name: "x", supplierCost: 2 }] }] },
      { stays: [{ hotelName: "H", segment_sell: 0 }] },
    ]) {
      const { port } = mockPort({ data: { ...SAFE_PAYLOAD, ...bad } });
      await expect(getItineraryReadviewCore(port, "reservation", "r1")).rejects.toThrow(/Safety guard/);
    }
  });

  it("free-text VALUES containing money words are fine when keys are safe", async () => {
    const { port } = mockPort({
      data: { ...SAFE_PAYLOAD, days: [{ dayNo: 1, notes: "entrance price included; total fun, net of rain" }] },
    });
    const out = await getItineraryReadviewCore(port, "reservation", "r1");
    expect(out).not.toBeNull();
  });
});

describe("F4.4 — key guard details", () => {
  it("normalizes and matches equal-or-contains", () => {
    for (const k of ["results", "Tiers", "fx", "unitPrice", "total_amount", "guide-cash",
      "segmentSell", "supplier_cost", "reportRow", "exportedAt", "currencyCode", "subTotal"]) {
      expect(isForbiddenReadviewKey(k), k).toBe(true);
    }
    for (const k of ["objectType", "startDate", "endDate", "returnedReason", "requestedAt",
      "hotelName", "orSimilar", "officeId", "dayNo", "dayDate", "notes", "contributions", "stage"]) {
      expect(isForbiddenReadviewKey(k), k).toBe(false);
    }
  });

  it("scan returns the first offending key and null for clean payloads", () => {
    expect(findForbiddenReadviewKey(SAFE_PAYLOAD)).toBeNull();
    expect(findForbiddenReadviewKey([{ a: [{ b: { markup: 1 } }] }])).toBe("markup");
  });

  it("the term list covers the ordered set (normalized; separator variants collapse; F4.5 added 'tier')", () => {
    expect(READVIEW_FORBIDDEN_TERMS.length).toBe(24);
    for (const t of ["results", "tier", "tiers", "fx", "markup", "sell", "price", "amount", "margin",
      "cost", "invoice", "payment", "commission", "guidecash", "segmentsell", "suppliercost",
      "report", "export", "net", "gross", "currency", "rate", "total", "subtotal"]) {
      expect(READVIEW_FORBIDDEN_TERMS).toContain(t);
    }
  });
});

/* ── static pins on the actions file ──────────────────────────────────────── */
const HERE = dirname(fileURLToPath(import.meta.url));
const ACTIONS = readFileSync(resolve(HERE, "../../app/itinerary-contributions/actions.ts"), "utf8");

describe("F4.4 — action wiring pins", () => {
  it("the action calls the RPC by its exact name with p_object_type/p_object_id", () => {
    expect(ACTIONS).toContain('rpc("get_itinerary_readview"');
    expect(ACTIONS).toContain("p_object_type");
    expect(ACTIONS).toContain("p_object_id");
  });

  it("the readview function body never selects quotation/reservation directly and never sends tenant_id", () => {
    const fn = ACTIONS.slice(ACTIONS.indexOf("export async function getItineraryReadview"));
    const body = fn.slice(0, fn.indexOf("\n}"));
    expect(body).not.toContain(".from(");
    expect(body).not.toContain("tenant_id");
    expect(body).toContain("getItineraryReadviewCore");
  });
});
