/**
 * F4.5 — app-layer SECURITY/SPEC-LINKAGE sweep for itinerary contributions.
 * Tests only: no product behavior changes, no live Supabase (mocks + static
 * source scans), no staging/production. Links the F4.1–F4.4 app layer to the
 * live-proven F3.1C matrix (78/78 PASS) and the F4.0 design:
 *   §1 spec linkage · §2 negative money sweep · §3 wiring/deployment guards ·
 *   §4 calculation/report freeze pins.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertTransitionAllowed, assertContentEditable } from "./contributionGuards";
import { saveContributionDraftCore, returnContributionCore, type ContributionWritePort } from "./contributionActionsCore";
import { getItineraryReadviewCore, type ReadviewPort } from "./contributionReadviewCore";
import type { ContributionActor } from "./contributionTypes";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");

/** All F4 contribution SOURCE files (tests excluded — they may quote anything). */
const F4_FILES = [
  "lib/itinerary/contributionTypes.ts",
  "lib/itinerary/contributionGuards.ts",
  "lib/itinerary/contributionActionsCore.ts",
  "lib/itinerary/contributionApproveCore.ts",
  "lib/itinerary/contributionReadviewCore.ts",
  "lib/itinerary/materialize.ts",
  "app/itinerary-contributions/actions.ts",
] as const;
const src = (rel: string) => readFileSync(resolve(SRC, rel), "utf8");
const ALL_SOURCES = F4_FILES.map((f) => [f, src(f)] as const);

const participant: ContributionActor = { isOwner: false, isParticipant: true, isAdmin: false };
const owner: ContributionActor = { isOwner: true, isParticipant: false, isAdmin: false };

function silentPort(): { port: ContributionWritePort; calls: number } {
  const state = { calls: 0 };
  return {
    get calls() { return state.calls; },
    port: {
      async insert() { state.calls++; return { error: null }; },
      async updateWithLock() { state.calls++; return { rows: 1, error: null }; },
      async deleteById() { state.calls++; return { rows: 1, error: null }; },
    },
  } as { port: ContributionWritePort; calls: number };
}

/* ═══ §1 — spec linkage (app layer ≡ F3.1C live matrix semantics) ═══════════ */

describe("F4.5 §1 — spec linkage to F3.1C/F4.0", () => {
  it("participant cannot approve (≡ F3.1C L10); owner/admin can", () => {
    expect(() => assertTransitionAllowed(participant, "ready", "approved")).toThrow(/owner office or admin/);
    expect(() => assertTransitionAllowed(owner, "ready", "approved")).not.toThrow();
  });

  it("the 'approved' status write exists ONLY in the approve core (single approval path)", () => {
    const approveCore = src("lib/itinerary/contributionApproveCore.ts");
    expect(approveCore).toContain('{ status: "approved" }');
    // no other F4 source may set status approved
    for (const [name, text] of ALL_SOURCES) {
      if (name === "lib/itinerary/contributionApproveCore.ts") continue;
      expect(text.includes('status: "approved"'), name).toBe(false);
    }
  });

  it("return requires a reason at BOTH layers (guard + action core, ≡ F3.1C L18/L15)", async () => {
    expect(() => assertTransitionAllowed(owner, "approved", "in_progress", "")).toThrow(/requires a reason/);
    const { port } = silentPort();
    await expect(returnContributionCore(port, "c1", "  ", "T")).rejects.toThrow(/requires a reason/);
  });

  it("approved content edit is denied by the guard (≡ F3.1C L15/L16)", () => {
    expect(() => assertContentEditable(participant, "approved")).toThrow(/locked/);
    expect(() => assertContentEditable({ ...participant, isAdmin: true }, "approved")).toThrow(/locked/);
  });

  it("days object/scalar are denied before any DB call (≡ F3.1C M6/M7)", async () => {
    const p1 = silentPort();
    await expect(saveContributionDraftCore(p1.port, "c1", { days: { a: 1 } }, "T")).rejects.toThrow(/JSON array/);
    await expect(saveContributionDraftCore(p1.port, "c1", { days: 5 }, "T")).rejects.toThrow(/JSON array/);
    expect(p1.calls).toBe(0);
  });

  it("read-view is RPC-only: the port has exactly one method and the action never selects objects", () => {
    const portShape: ReadviewPort = { async callReadview() { return { data: null, error: null }; } };
    expect(Object.keys(portShape)).toEqual(["callReadview"]);
    const actions = src("app/itinerary-contributions/actions.ts");
    const fn = actions.slice(actions.indexOf("export async function getItineraryReadview"));
    expect(fn.slice(0, fn.indexOf("\n}"))).not.toContain(".from(");
    expect(actions).toContain('rpc("get_itinerary_readview"');
  });
});

/* ═══ §2 — negative money sweep (full ordered term list) ════════════════════ */

const SWEEP_KEYS = [
  "price", "amount", "cost", "sell", "margin", "fx", "tier", "tiers", "markup",
  "invoice", "payment", "commission", "guideCash", "guide_cash",
  "segmentSell", "segment_sell", "supplierCost", "supplier_cost",
  "results", "net", "gross", "currency", "rate", "total", "subtotal",
] as const;

describe("F4.5 §2 — negative money sweep", () => {
  it.each(SWEEP_KEYS)("saveContributionDraft rejects days key '%s' before DB", async (key) => {
    const { port } = silentPort();
    await expect(
      saveContributionDraftCore(port, "c1", { days: [{ title: "D1", [key]: 1 }] }, "T"),
    ).rejects.toThrow(/money\/pricing keys/);
  });

  it.each(SWEEP_KEYS)("getItineraryReadview refuses output key '%s'", async (key) => {
    const port: ReadviewPort = {
      async callReadview() { return { data: { objectType: "reservation", nested: [{ [key]: 1 }] }, error: null }; },
    };
    await expect(getItineraryReadviewCore(port, "reservation", "r1")).rejects.toThrow(/Safety guard/);
  });

  it("free-text VALUES with money words pass when keys are safe (both paths)", async () => {
    const note = "total price includes museum entrance; net of currency fluctuations";
    const w = silentPort();
    await expect(saveContributionDraftCore(w.port, "c1", { days: [{ title: "D1", notes: note }] }, "T"))
      .resolves.toBeUndefined();
    const r: ReadviewPort = {
      async callReadview() { return { data: { objectType: "reservation", days: [{ notes: note }] }, error: null }; },
    };
    await expect(getItineraryReadviewCore(r, "reservation", "r1")).resolves.not.toBeNull();
  });
});

/* ═══ §3 — wiring / deployment guards (static) ══════════════════════════════ */

describe("F4.5 §3 — wiring and deployment guards", () => {
  it("actions are imported ONLY by the sanctioned F5.2 connected wrapper", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name)) continue;
        const norm = p.replace(/\\/g, "/");
        if (norm.includes("app/itinerary-contributions/")) continue;
        if (norm.includes("components/itinerary-contributions/") && norm.endsWith(".connected.tsx")) continue; // F5.2/F5.3 binding points
        if (/(from\s+["']|import\s*\(\s*["'])[^"']*itinerary-contributions\/actions/.test(readFileSync(p, "utf8"))) {
          offenders.push(p);
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });

  it("no route/page/navigation exists for contributions (folder holds actions.ts only)", () => {
    const dir = resolve(SRC, "app/itinerary-contributions");
    expect(readdirSync(dir)).toEqual(["actions.ts"]);
    for (const routeFile of ["page.tsx", "route.ts", "layout.tsx"]) {
      expect(existsSync(join(dir, routeFile))).toBe(false);
    }
  });

  it("no F4 source uses process.env, service role, hardcoded URLs or raw fetch", () => {
    for (const [name, text] of ALL_SOURCES) {
      expect(text.includes("process.env"), `${name}: process.env`).toBe(false);
      expect(/service[-_]?role/i.test(text.replace(/no service role/g, "")), `${name}: service role`).toBe(false);
      expect(text.includes("https://"), `${name}: hardcoded URL`).toBe(false);
      expect(/\bfetch\s*\(/.test(text), `${name}: raw fetch`).toBe(false);
    }
  });

  it("only the actions file talks to Supabase (cores/guards/materialize are pure)", () => {
    for (const [name, text] of ALL_SOURCES) {
      if (name === "app/itinerary-contributions/actions.ts") continue;
      // import/call checks (doc comments may mention the word "Supabase")
      expect(text.includes("@/lib/supabase"), `${name}: supabase import`).toBe(false);
      expect(text.includes("createClient"), `${name}: createClient`).toBe(false);
      expect(text.includes(".rpc("), `${name}: rpc call`).toBe(false);
      expect(text.includes("actionContext("), `${name}: actionContext call`).toBe(false);
    }
  });
});

/* ═══ §4 — calculation / report freeze pins (static) ════════════════════════ */

describe("F4.5 §4 — calculation/report freeze", () => {
  it("F4 sources import nothing from pricing/reports/invoice/payment modules", () => {
    for (const [name, text] of ALL_SOURCES) {
      for (const path of ["lib/pricing", "lib/reports", "lib/invoice", "lib/payment", "lib/rates", "exportCsv"]) {
        expect(text.includes(path), `${name} imports ${path}`).toBe(false);
      }
    }
  });

  it("the only tables written via .from() literals are itinerary_contribution and itinerary_day", () => {
    const literals = new Set<string>();
    for (const [, text] of ALL_SOURCES) {
      for (const m of text.matchAll(/\.from\(\s*"([^"]+)"\s*\)/g)) literals.add(m[1]);
      for (const m of text.matchAll(/=\s*"(itinerary_contribution)"/g)) literals.add(m[1]); // TABLE const
    }
    const allowed = new Set(["itinerary_contribution", "itinerary_day"]);
    for (const t of literals) expect(allowed.has(t), `unexpected table literal: ${t}`).toBe(true);
    // and the money/report/segment tables never appear as .from() targets
    for (const [name, text] of ALL_SOURCES) {
      for (const t of ["payment", "invoice", "reservation_cost", "reservation_commission",
        "guide_cash", "reservation_segment"]) {
        expect(text.includes(`.from("${t}")`), `${name} writes ${t}`).toBe(false);
      }
    }
  });

  it("no segment_sell / usageCount / numbering references anywhere in F4 sources", () => {
    for (const [name, text] of ALL_SOURCES) {
      // a WRITE/column usage would look like `segment_sell:` — doc comments may list the term
      expect(/\bsegment_sell["']?\s*:/.test(text), `${name}: segment_sell write path`).toBe(false);
      // CODE usage only (the freeze doc-comment "usageCount is NOT recalculated" is fine)
      expect(/usageCount\s*[:=(]/.test(text), `${name}: usageCount recalculation`).toBe(false);
      expect(text.includes("invoice_counter") || text.includes("next_invoice_number"), `${name}: numbering`).toBe(false);
    }
  });

  it("materialize replaces ONLY the program key of the snapshot (narrow write pin)", () => {
    const core = src("lib/itinerary/contributionApproveCore.ts");
    expect(core).toContain("snapObj.program = mergeSalesProgram");
    for (const key of ["snapObj.results", "snapObj.tiers", "snapObj.fx", "snapObj.markup", "snapObj.stays"]) {
      expect(core.includes(key), `approve core writes ${key}`).toBe(false);
    }
  });
});
