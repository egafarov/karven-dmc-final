/**
 * F4.3 — unit tests for the approve core. MOCKS ONLY (in-memory ApprovePort);
 * no live Supabase, no staging/production. Static pins keep read-view deferred.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { approveContributionCore, type ApprovePort, type ApproveContributionRow } from "./contributionApproveCore";
import { CONFLICT_MSG, READVIEW_DEFERRED_MSG } from "./contributionActionsCore";

const GE = "office-ge";

interface Call { op: string; args: unknown[] }

function makeRow(over: Partial<ApproveContributionRow> = {}): ApproveContributionRow {
  return {
    objectType: "reservation", objectId: "res-1", stage: "final", officeId: GE,
    status: "ready", days: [{ dayNo: 4, title: "Tbilisi" }], ...over,
  };
}

function mockPort(opts: {
  row?: ApproveContributionRow | null;
  approveRows?: number;
  snapshot?: unknown;
  finalDays?: Array<{ id: string; day_no: number; office_id: string | null }>;
  snapshotUpdateRows?: number;
  compensateRows?: number;
  compensateError?: { message: string } | null;
  insertError?: { message: string } | null;
} = {}): { port: ApprovePort; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    port: {
      async getContribution(id) { calls.push({ op: "get", args: [id] }); return { row: opts.row === undefined ? makeRow() : opts.row, error: null }; },
      async updateWithLock(id, exp, patch) { calls.push({ op: "approve", args: [id, exp, patch] }); return { rows: opts.approveRows ?? 1, error: null }; },
      async updateById(id, patch) { calls.push({ op: "compensate", args: [id, patch] }); return { rows: opts.compensateRows ?? 1, error: opts.compensateError ?? null }; },
      async getObjectSnapshot(t, id) { calls.push({ op: "getSnap", args: [t, id] }); return { snapshot: opts.snapshot ?? {}, found: true, error: null }; },
      async updateObjectSnapshot(t, id, snapshot) { calls.push({ op: "putSnap", args: [t, id, snapshot] }); return { rows: opts.snapshotUpdateRows ?? 1, error: null }; },
      async getFinalDays(rid) { calls.push({ op: "getDays", args: [rid] }); return { days: opts.finalDays ?? [], error: null }; },
      async insertFinalDays(rid, rows) { calls.push({ op: "insertDays", args: [rid, rows] }); return { error: opts.insertError ?? null }; },
      async updateFinalDay(id, patch) { calls.push({ op: "updateDay", args: [id, patch] }); return { rows: 1, error: null }; },
    },
  };
}

describe("F4.3 — approve preconditions", () => {
  it("requires the optimistic-lock token before ANY port call", async () => {
    const { port, calls } = mockPort();
    await expect(approveContributionCore(port, "c1", "")).rejects.toThrow(/optimistic-lock token/);
    await expect(approveContributionCore(port, "", "T")).rejects.toThrow(/Missing contribution id/);
    expect(calls.length).toBe(0);
  });

  it("only ready parts can be approved; final stage requires a reservation", async () => {
    const notReady = mockPort({ row: makeRow({ status: "in_progress" }) });
    await expect(approveContributionCore(notReady.port, "c1", "T")).rejects.toThrow(/Only ready parts/);
    const wrongObj = mockPort({ row: makeRow({ objectType: "quotation", stage: "final" }) });
    await expect(approveContributionCore(wrongObj.port, "c1", "T")).rejects.toThrow(/reservations only/);
    // no approve/materialization attempted in either case
    expect(notReady.calls.map((c) => c.op)).toEqual(["get"]);
    expect(wrongObj.calls.map((c) => c.op)).toEqual(["get"]);
  });

  it("stale updated_at (0 rows) stops BEFORE materialization", async () => {
    const { port, calls } = mockPort({ approveRows: 0 });
    await expect(approveContributionCore(port, "c1", "stale")).rejects.toThrow(CONFLICT_MSG);
    expect(calls.map((c) => c.op)).toEqual(["get", "approve"]); // nothing materialized, nothing compensated
  });

  it("approve uses the optimistic lock with status:'approved' only", async () => {
    const { port, calls } = mockPort({ finalDays: [] });
    await approveContributionCore(port, "c1", "TOK");
    const appr = calls.find((c) => c.op === "approve")!;
    expect(appr.args[1]).toBe("TOK");
    expect(appr.args[2]).toEqual({ status: "approved" });
  });
});

describe("F4.3 — sales materialization", () => {
  const salesRow = makeRow({ stage: "sales", objectType: "quotation", objectId: "q1",
    days: [{ dayNo: 2, title: "GE day", items: [{ name: "walk" }] }] });

  it("patches ONLY the program key; results/tiers/fx pass through untouched", async () => {
    const snapshot = { program: [{ title: "Day 1", items: [] }], results: { total: 999 }, tiers: [1, 2], fx: { USD: 1.7 } };
    const { port, calls } = mockPort({ row: salesRow, snapshot });
    await approveContributionCore(port, "c1", "T");
    const put = calls.find((c) => c.op === "putSnap")!;
    const written = put.args[2] as Record<string, unknown>;
    expect(written.results).toBe(snapshot.results); // same reference — untouched
    expect(written.tiers).toBe(snapshot.tiers);
    expect(written.fx).toBe(snapshot.fx);
    expect((written.program as unknown[]).length).toBe(2);
    expect((written.program as Array<Record<string, unknown>>)[1].officeId).toBe(GE);
  });

  it("day conflict → STOP → compensating return with the reason", async () => {
    const snapshot = { program: [{ title: "Owner day 1", items: [] }] };
    const conflictRow = makeRow({ stage: "sales", objectType: "quotation", objectId: "q1",
      days: [{ dayNo: 1, title: "steal" }] });
    const { port, calls } = mockPort({ row: conflictRow, snapshot });
    await expect(approveContributionCore(port, "c1", "T")).rejects.toThrow(/Approve was rolled back: .*Day conflict/);
    const comp = calls.find((c) => c.op === "compensate")!;
    expect((comp.args[1] as Record<string, unknown>).status).toBe("in_progress");
    expect(String((comp.args[1] as Record<string, unknown>).returned_reason)).toMatch(/^materialization failed: /);
    expect(calls.some((c) => c.op === "putSnap")).toBe(false); // nothing written
  });
});

describe("F4.3 — final materialization", () => {
  it("upserts only the contribution's day rows; office_id = contribution office", async () => {
    const { port, calls } = mockPort({
      row: makeRow({ days: [{ dayNo: 3, title: "upd" }, { dayNo: 4, title: "new", meals: "BLD" }] }),
      finalDays: [{ id: "d3", day_no: 3, office_id: GE }],
    });
    await approveContributionCore(port, "c1", "T");
    const upd = calls.find((c) => c.op === "updateDay")!;
    expect(upd.args).toEqual(["d3", { title: "upd", office_id: GE }]);
    const ins = calls.find((c) => c.op === "insertDays")!;
    expect(ins.args[0]).toBe("res-1");
    expect(ins.args[1]).toEqual([{ day_no: 4, title: "new", meals: "BLD", office_id: GE }]);
  });

  it("conflict with another office's day → compensating return", async () => {
    const { port, calls } = mockPort({
      row: makeRow({ days: [{ dayNo: 1, title: "steal" }] }),
      finalDays: [{ id: "d1", day_no: 1, office_id: "office-az" }],
    });
    await expect(approveContributionCore(port, "c1", "T")).rejects.toThrow(/rolled back/);
    expect(calls.some((c) => c.op === "insertDays" || c.op === "updateDay")).toBe(false);
    expect(calls.some((c) => c.op === "compensate")).toBe(true);
  });

  it("materialization DB failure triggers compensating return with the mapped reason", async () => {
    const { port, calls } = mockPort({
      row: makeRow({ days: [{ dayNo: 9, title: "new" }] }),
      insertError: { message: "insert blew up" },
    });
    await expect(approveContributionCore(port, "c1", "T")).rejects.toThrow(/rolled back: insert blew up/);
    expect(calls.some((c) => c.op === "compensate")).toBe(true);
  });

  it("compensating-return failure is reported clearly (stuck-approved warning)", async () => {
    const { port } = mockPort({
      row: makeRow({ days: [{ dayNo: 9, title: "new" }] }),
      insertError: { message: "insert blew up" },
      compensateRows: 0,
    });
    await expect(approveContributionCore(port, "c1", "T"))
      .rejects.toThrow(/automatic return also failed.*return it manually/);
  });
});

/* ── static pins ──────────────────────────────────────────────────────────── */
const HERE = dirname(fileURLToPath(import.meta.url));
const ACTIONS = readFileSync(resolve(HERE, "../../app/itinerary-contributions/actions.ts"), "utf8");

describe("F4.3 — read-view stays deferred; no segment/money writes", () => {
  it("getItineraryReadview still throws the F4.4 deferred message", () => {
    expect(READVIEW_DEFERRED_MSG).toBe("F4.4 only — read-view integration not implemented");
    const fn = ACTIONS.slice(ACTIONS.indexOf("export async function getItineraryReadview"));
    expect(fn.slice(0, fn.indexOf("\n}"))).toContain("READVIEW_DEFERRED_MSG");
    expect(fn).not.toContain("rpc(");
  });

  it("actions never touch reservation_segment or money tables", () => {
    for (const t of ["reservation_segment", "payment", "invoice", "reservation_cost",
      "reservation_commission", "guide_cash"]) {
      expect(ACTIONS).not.toContain(`"${t}"`);
    }
  });
});
