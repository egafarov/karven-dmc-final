/**
 * F4.2 — unit tests for the contribution action CORE. MOCKS ONLY: the write
 * port is an in-memory recorder; NO live Supabase, NO staging/production.
 * Static source checks pin that approve (F4.3) / read-view (F4.4) stay
 * deferred throws and that the actions file is not wired into UI/routes.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildRequestRow, requestContributionCore, saveContributionDraftCore,
  markContributionReadyCore, returnContributionCore, deleteContributionRequestCore,
  mapContributionDbError, CONFLICT_MSG,
  type ContributionWritePort, type PortError,
} from "./contributionActionsCore";

/* ── mock port ────────────────────────────────────────────────────────────── */
interface Call { op: string; args: unknown[] }
function mockPort(opts: { rows?: number; error?: PortError | null } = {}): { port: ContributionWritePort; calls: Call[] } {
  const calls: Call[] = [];
  const rows = opts.rows ?? 1;
  const error = opts.error ?? null;
  return {
    calls,
    port: {
      async insert(row) { calls.push({ op: "insert", args: [row] }); return { error }; },
      async updateWithLock(id, exp, patch) { calls.push({ op: "update", args: [id, exp, patch] }); return { rows, error }; },
      async deleteById(id) { calls.push({ op: "delete", args: [id] }); return { rows, error }; },
    },
  };
}

const TENANT = "00000000-0000-0000-0000-000000000001";

describe("F4.2 — requestContribution sends ONLY safe fields", () => {
  it("row contains exactly the whitelisted columns; system metadata absent", () => {
    const row = buildRequestRow(TENANT, {
      objectType: "reservation", objectId: "obj-1", stage: "sales", officeId: "office-ge", note: "GE part",
      // attempts to sneak forced fields must be ignored by the builder:
      ...( { requested_by: "spoof", status: "approved", approved_at: "now", days: [{ price: 1 }] } as object),
    });
    expect(Object.keys(row).sort()).toEqual(["note", "object_id", "object_type", "office_id", "stage", "tenant_id"]);
    expect(row.tenant_id).toBe(TENANT); // server context, never client
  });

  it("invalid object type / stage / missing ids throw before any DB call", async () => {
    const { port, calls } = mockPort();
    await expect(requestContributionCore(port, TENANT, { objectType: "invoice" as never, objectId: "x", stage: "sales", officeId: "o" }))
      .rejects.toThrow(/Invalid contribution object type/);
    await expect(requestContributionCore(port, TENANT, { objectType: "quotation", objectId: "", stage: "final", officeId: "o" }))
      .rejects.toThrow(/Missing object id/);
    expect(calls.length).toBe(0);
  });

  it("maps duplicate and RLS errors to clear messages", async () => {
    const dup = mockPort({ error: { code: "23505", message: "duplicate key value violates unique constraint" } });
    await expect(requestContributionCore(dup.port, TENANT, { objectType: "quotation", objectId: "q1", stage: "sales", officeId: "o" }))
      .rejects.toThrow(/already has a contribution/);
    const rls = mockPort({ error: { code: "42501", message: "new row violates row-level security policy" } });
    await expect(requestContributionCore(rls.port, TENANT, { objectType: "quotation", objectId: "q1", stage: "sales", officeId: "o" }))
      .rejects.toThrow(/permission/);
  });
});

describe("F4.2 — saveContributionDraft", () => {
  it("rejects money keys BEFORE any DB call (port never invoked)", async () => {
    const { port, calls } = mockPort();
    await expect(saveContributionDraftCore(port, "c1", { days: [{ title: "D1", unitPrice: 5 }] }, "T1"))
      .rejects.toThrow(/money\/pricing keys/);
    await expect(saveContributionDraftCore(port, "c1", { days: { a: 1 } }, "T1"))
      .rejects.toThrow(/JSON array/);
    expect(calls.length).toBe(0);
  });

  it("uses the optimistic lock and patches days/note ONLY", async () => {
    const { port, calls } = mockPort({ rows: 1 });
    await saveContributionDraftCore(port, "c1", { days: [{ title: "D1" }], note: "n" }, "2026-07-05T10:00:00Z");
    expect(calls[0].op).toBe("update");
    expect(calls[0].args[0]).toBe("c1");
    expect(calls[0].args[1]).toBe("2026-07-05T10:00:00Z"); // expectedUpdatedAt in WHERE
    expect(Object.keys(calls[0].args[2] as object).sort()).toEqual(["days", "note"]); // never status/metadata
  });

  it("stale updated_at (0 rows) → conflict error", async () => {
    const { port } = mockPort({ rows: 0 });
    await expect(saveContributionDraftCore(port, "c1", { days: [] }, "stale-token"))
      .rejects.toThrow(CONFLICT_MSG);
  });

  it("missing lock token throws before DB", async () => {
    const { port, calls } = mockPort();
    await expect(saveContributionDraftCore(port, "c1", { days: [] }, "")).rejects.toThrow(/optimistic-lock token/);
    expect(calls.length).toBe(0);
  });
});

describe("F4.2 — markContributionReady", () => {
  it("optimistic-locked; patch is status:'ready' only (no ready_by/at from client)", async () => {
    const { port, calls } = mockPort({ rows: 1 });
    await markContributionReadyCore(port, "c1", "T2");
    expect(calls[0].args[1]).toBe("T2");
    expect(calls[0].args[2]).toEqual({ status: "ready" });
  });

  it("0 rows → conflict", async () => {
    const { port } = mockPort({ rows: 0 });
    await expect(markContributionReadyCore(port, "c1", "T2")).rejects.toThrow(CONFLICT_MSG);
  });
});

describe("F4.2 — returnContribution", () => {
  it("requires a non-empty reason (no DB call without it)", async () => {
    const { port, calls } = mockPort();
    await expect(returnContributionCore(port, "c1", "", "T3")).rejects.toThrow(/requires a reason/);
    await expect(returnContributionCore(port, "c1", "   ", "T3")).rejects.toThrow(/requires a reason/);
    expect(calls.length).toBe(0);
  });

  it("patches status + returned_reason ONLY, optimistic-locked", async () => {
    const { port, calls } = mockPort({ rows: 1 });
    await returnContributionCore(port, "c1", " fix day 2 ", "T3");
    expect(calls[0].args[2]).toEqual({ status: "in_progress", returned_reason: "fix day 2" });
  });

  it("guard-trigger errors surface as clear messages (approved lock example)", async () => {
    const { port } = mockPort({ error: { message: "ERROR: itinerary_contribution: approved contributions are locked (owner must return it first)" } });
    await expect(returnContributionCore(port, "c1", "reason", "T3"))
      .rejects.toThrow(/approved contributions are locked/);
  });
});

describe("F4.2 — deleteContributionRequest", () => {
  it("no-row / RLS-deny maps to a clear message", async () => {
    const { port } = mockPort({ rows: 0 });
    await expect(deleteContributionRequestCore(port, "c1"))
      .rejects.toThrow(/not found, or it can no longer be deleted/);
  });

  it("happy path deletes by id", async () => {
    const { port, calls } = mockPort({ rows: 1 });
    await deleteContributionRequestCore(port, "c1");
    expect(calls[0]).toEqual({ op: "delete", args: ["c1"] });
  });
});

describe("F4.2 — error mapper", () => {
  it("strips the DB guard prefix and keeps the human text", () => {
    expect(mapContributionDbError({ message: "itinerary_contribution: a return requires a reason" }).message)
      .toBe("a return requires a reason");
    expect(mapContributionDbError({ message: "something odd" }).message).toBe("something odd");
  });
});

/* ── static source pins: deferred skeletons + not wired into UI/routes ────── */
const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
const ACTIONS = readFileSync(resolve(SRC, "app/itinerary-contributions/actions.ts"), "utf8");

describe("F4.2 — approve/read-view stay deferred; actions not wired", () => {
  it("approveContribution is implemented via the testable approve core (F4.3)", () => {
    const fn = ACTIONS.slice(ACTIONS.indexOf("export async function approveContribution"));
    const body = fn.slice(0, fn.indexOf("\n}"));
    expect(body).toContain("approveContributionCore");
    expect(body).toContain("actionContext()");
  });

  it("getItineraryReadview is implemented via the RPC core (F4.4) — no direct object selects", () => {
    const fn = ACTIONS.slice(ACTIONS.indexOf("export async function getItineraryReadview"));
    const body = fn.slice(0, fn.indexOf("\n}"));
    expect(body).toContain('rpc("get_itinerary_readview"');
    expect(body).toContain("getItineraryReadviewCore");
    expect(body).not.toContain(".from("); // never a direct quotation/reservation select
  });

  it("only the sanctioned F5.2 connected wrapper imports the contribution actions", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        const st = statSync(p);
        if (st.isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name)) continue;
        const norm = p.replace(/\\/g, "/");
        if (norm.endsWith("app/itinerary-contributions/actions.ts")) continue;
        // F5.2/F5.3: sanctioned importers are ONLY the *.connected.tsx binding
        // wrappers (themselves unreachable from pages/routes — pinned by UI tests)
        if (norm.includes("components/itinerary-contributions/") && norm.endsWith(".connected.tsx")) continue;
        // real IMPORT statements only (doc comments mentioning the path are fine)
        if (/(from\s+["']|import\s*\(\s*["'])[^"']*itinerary-contributions\/actions/.test(readFileSync(p, "utf8"))) offenders.push(p);
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });

  it("actions file uses the user session pattern (actionContext), never service role", () => {
    expect(ACTIONS).toContain("actionContext()");
    expect(ACTIONS).not.toMatch(/service[-_]?role/i);
    expect(ACTIONS).not.toContain("process.env");
  });
});
