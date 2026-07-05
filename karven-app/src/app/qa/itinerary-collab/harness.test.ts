/**
 * F6.1 — tests for the hidden QA harness. Pure guard tests + static source
 * pins (the page files import next/headers via the server client and cannot
 * be executed in vitest — their protections are pinned statically).
 * No live Supabase, no env mutation.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { qaHarnessAllowed, qaHarnessDecision, PRODUCTION_REF } from "./harnessGuard";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
const INDEX = readFileSync(resolve(HERE, "page.tsx"), "utf8");
const DETAIL = readFileSync(resolve(HERE, "[objectType]/[objectId]/page.tsx"), "utf8");
const GUARD = readFileSync(resolve(HERE, "harnessGuard.ts"), "utf8");

const STAGING_URL = "https://gkdevhytpemrziqxzyeq.supabase.co";
const PROD_URL = `https://${PRODUCTION_REF}.supabase.co`;

describe("F6.1 — guard decisions", () => {
  it("PRODUCTION ref blocks the harness even with the flag on", () => {
    expect(qaHarnessAllowed({ supabaseUrl: PROD_URL, qaFlag: "on" })).toBe(false);
    expect(qaHarnessDecision({ supabaseUrl: PROD_URL, qaFlag: "on" }))
      .toEqual({ allowed: false, reason: "production_ref" });
  });

  it("missing/off QA_HARNESS flag blocks the harness on staging/local", () => {
    for (const qaFlag of [undefined, "", "off", "true", "ON"]) {
      expect(qaHarnessAllowed({ supabaseUrl: STAGING_URL, qaFlag }), String(qaFlag)).toBe(false);
    }
    expect(qaHarnessDecision({ supabaseUrl: STAGING_URL, qaFlag: undefined }))
      .toEqual({ allowed: false, reason: "flag_missing" });
  });

  it("QA_HARNESS=on allows the harness in a NON-production env only", () => {
    expect(qaHarnessAllowed({ supabaseUrl: STAGING_URL, qaFlag: "on" })).toBe(true);
    expect(qaHarnessAllowed({ supabaseUrl: "http://127.0.0.1:54321", qaFlag: "on" })).toBe(true);
    expect(qaHarnessAllowed({ supabaseUrl: undefined, qaFlag: "on" })).toBe(false); // no URL = blocked
  });
});

describe("F6.1 — page protections (static pins)", () => {
  it("both pages call the guard BEFORE any data access and notFound() on failure", () => {
    for (const [name, text] of [["index", INDEX], ["detail", DETAIL]] as const) {
      const guardPos = text.indexOf("qaHarnessAllowed(");
      const clientPos = text.indexOf("createClient()");
      expect(guardPos, `${name}: guard present`).toBeGreaterThan(-1);
      expect(clientPos, `${name}: uses user-session client`).toBeGreaterThan(-1);
      expect(guardPos, `${name}: guard runs before data`).toBeLessThan(clientPos);
      expect(text.includes("notFound()"), `${name}: notFound`).toBe(true);
      expect(text.includes("process.env.QA_HARNESS"), `${name}: server-side flag`).toBe(true);
      expect(text.includes("NEXT_PUBLIC_QA_HARNESS"), `${name}: no public flag`).toBe(false);
    }
  });

  it("visible STAGING QA ONLY banner on both pages; auth redirect kept", () => {
    for (const text of [INDEX, DETAIL]) {
      expect(text).toContain("STAGING QA ONLY");
      expect(text).toContain('redirect("/login")');
    }
  });

  it("no service role / no RLS bypass / no money columns selected", () => {
    for (const [name, text] of [["index", INDEX], ["detail", DETAIL], ["guard", GUARD]] as const) {
      expect(/service[-_]?role/i.test(text), `${name}: service role`).toBe(false);
      expect(text.includes("SUPABASE_SERVICE"), `${name}: service env`).toBe(false);
    }
    // the detail page selects ONLY operational contribution columns
    const sel = DETAIL.match(/itinerary_contribution"\)\s*\n?\s*\.select\("([^"]+)"/);
    expect(sel).not.toBeNull();
    for (const col of sel![1].split(",").map((s) => s.trim())) {
      expect(["id", "object_type", "object_id", "stage", "office_id", "status", "days", "note",
        "returned_reason", "requested_at", "ready_at", "approved_at", "updated_at"]).toContain(col);
    }
    for (const bad of ["price", "amount", "cost", "sell", "margin", "invoice", "payment",
      "commission", "guide_cash", "segment_sell", "supplier_cost", "snapshot"]) {
      expect(DETAIL.includes(`"${bad}"`), `detail selects ${bad}`).toBe(false);
    }
  });

  it("harness imports only F5 components + guard + server client (no pricing/report modules)", () => {
    for (const text of [INDEX, DETAIL]) {
      for (const p of ["lib/pricing", "lib/rates", "lib/invoice", "lib/payment", "lib/reports", "exportCsv"]) {
        expect(text.includes(p), `imports ${p}`).toBe(false);
      }
    }
  });
});

describe("F6.1 — no navigation links to the harness (direct URL only)", () => {
  it("nothing outside app/qa/itinerary-collab references /qa/itinerary-collab", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name)) continue;
        const norm = p.replace(/\\/g, "/");
        if (norm.includes("app/qa/itinerary-collab/")) continue;
        if (readFileSync(p, "utf8").includes("/qa/itinerary-collab")) offenders.push(p);
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });
});
