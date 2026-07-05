/**
 * F5.6 — consolidated UI SECURITY SWEEP for the whole F5 stage. TESTS ONLY.
 * Complements the per-slice tests with stage-wide audits:
 *   §1 wiring · §2 action boundaries · §3 negative money render sweep
 *   (WHOLE-WORD matching — substrings like "collaborate"⊃"rate" are not money
 *   labels; key-level contains-matching is already pinned in F4/F5.4 tests)
 *   · §4 freeze boundaries · §5 UX safety.
 * No live Supabase, no jsdom, no product-code changes.
 */
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OfficeContributionsPanel } from "./OfficeContributionsPanel";
import { MyContributionsList } from "./MyContributionsList";
import { OwnerContributionsFlow } from "./OwnerContributionsFlow";
import { ParticipantContributionEditor } from "./ParticipantContributionEditor";
import { ItineraryReadviewPanel } from "./ItineraryReadviewPanel";
import { ContributionReadinessWidget } from "./ContributionReadinessWidget";
import { ContributionWarnBanner } from "./ContributionWarnBanner";
import type { OwnerFlowActions } from "./ownerFlowLogic";
import type { ParticipantEditorActions } from "./participantEditorLogic";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
const UI_DIR = resolve(SRC, "components/itinerary-contributions");

/** Every F5 source file (tests excluded). */
const F5_FILES = readdirSync(UI_DIR)
  .filter((n) => /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n))
  .map((n) => [n, readFileSync(join(UI_DIR, n), "utf8")] as const);

const noopOwner: OwnerFlowActions = {
  async requestContribution() {}, async returnContribution() {},
  async deleteContributionRequest() {}, async approveContribution() {},
};
const noopParticipant: ParticipantEditorActions = {
  async saveContributionDraft() {}, async markContributionReady() {},
};

/* ═══ §1 — wiring audit ═════════════════════════════════════════════════════ */

describe("F5.6 §1 — wiring audit", () => {
  it("ONLY the F6.1 QA harness (outside the UI folder) imports F5 components", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name)) continue;
        const norm = p.replace(/\\/g, "/");
        if (norm.includes("components/itinerary-contributions/")) continue;
        if (norm.includes("app/qa/itinerary-collab/")) continue; // F6.1 sanctioned harness
        if (/(from\s+["']|import\s*\(\s*["'])[^"']*components\/itinerary-contributions\//.test(readFileSync(p, "utf8"))) {
          offenders.push(p);
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });

  it("no page/route/layout exists for contributions; app folder holds actions.ts only", () => {
    expect(readdirSync(resolve(SRC, "app/itinerary-contributions"))).toEqual(["actions.ts"]);
    for (const f of ["page.tsx", "route.ts", "layout.tsx", "loading.tsx", "template.tsx"]) {
      expect(existsSync(resolve(SRC, "app/itinerary-contributions", f))).toBe(false);
    }
  });

  it("no navigation/link in the app references the contribution UI (no reachable path)", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name)) continue;
        const norm = p.replace(/\\/g, "/");
        if (norm.includes("itinerary-contributions/")) continue;
        if (norm.includes("app/qa/itinerary-collab/")) continue; // F6.1 harness (direct-URL only)
        const text = readFileSync(p, "utf8");
        if (text.includes("href=\"/itinerary-contributions") || text.includes("itinerary-contributions/")) {
          offenders.push(p);
        }
      }
    };
    walk(resolve(SRC, "app"));
    walk(resolve(SRC, "components"));
    expect(offenders).toEqual([]);
  });

  it("connected wrappers are the ONLY action-import points inside the UI folder", () => {
    for (const [name, text] of F5_FILES) {
      const importsActions = /(from\s+["']|import\s*\(\s*["'])[^"']*itinerary-contributions\/actions/.test(text);
      if (name.endsWith(".connected.tsx")) expect(importsActions, `${name} must bind actions`).toBe(true);
      else expect(importsActions, `${name} must NOT import actions`).toBe(false);
    }
  });
});

/* ═══ §2 — action boundary audit ════════════════════════════════════════════ */

const actionImportsOf = (text: string): string[] => {
  const m = text.match(/import\s*\{([^}]+)\}\s*from\s*["'][^"']*itinerary-contributions\/actions["']/);
  return m ? m[1].split(",").map((s) => s.trim()).filter(Boolean).sort() : [];
};

describe("F5.6 §2 — action boundaries per connected wrapper", () => {
  const file = (n: string) => F5_FILES.find(([name]) => name === n)![1];

  it("owner wrapper: exactly request/return/delete/approve", () => {
    expect(actionImportsOf(file("OwnerContributionsFlow.connected.tsx"))).toEqual(
      ["approveContribution", "deleteContributionRequest", "requestContribution", "returnContribution"],
    );
  });

  it("participant wrapper: exactly saveDraft + markReady (never approve)", () => {
    expect(actionImportsOf(file("ParticipantContributionEditor.connected.tsx"))).toEqual(
      ["markContributionReady", "saveContributionDraft"],
    );
  });

  it("read-view wrapper: exactly getItineraryReadview", () => {
    expect(actionImportsOf(file("ItineraryReadviewPanel.connected.tsx"))).toEqual(["getItineraryReadview"]);
  });

  it("approve appears ONLY in owner flow files; participant/read-view files are approve-free", () => {
    for (const [name, text] of F5_FILES) {
      const isOwnerFile = name.startsWith("OwnerContributionsFlow") || name === "ownerFlowLogic.ts";
      if (!isOwnerFile) expect(text.includes("approveContribution"), `${name} references approve`).toBe(false);
    }
  });

  it("no Supabase client / env / service-role / raw fetch in ANY F5 file", () => {
    for (const [name, text] of F5_FILES) {
      expect(text.includes("@/lib/supabase") || text.includes("createClient"), `${name}: supabase client`).toBe(false);
      expect(text.includes("process.env"), `${name}: env`).toBe(false);
      expect(/service[-_]?role/i.test(text), `${name}: service role`).toBe(false);
      expect(/\bfetch\s*\(/.test(text), `${name}: raw fetch`).toBe(false);
    }
  });
});

/* ═══ §3 — negative money render sweep (whole-word) ═════════════════════════ */

const MONEY_WORDS = [
  "price", "amount", "cost", "sell", "margin", "fx", "tier", "tiers", "markup",
  "invoice", "payment", "commission", "guide_cash", "segment_sell", "supplier_cost",
  "report", "export", "net", "gross", "currency", "rate", "total", "subtotal",
] as const;

function renderAllF5(): string {
  const owner = [
    { id: "c1", officeLabel: "Georgia — Tbilisi", stage: "sales" as const, status: "ready" as const,
      updatedAt: "T1", days: [{ dayNo: 3, title: "Tbilisi", items: [{ name: "Old town" }] }], readyAt: "05 Jul" },
    { id: "c2", officeLabel: "Armenia (virtual)", stage: "final" as const, status: "requested" as const, updatedAt: "T2" },
    { id: "c3", officeLabel: "Georgia — Tbilisi", stage: "final" as const, status: "approved" as const, updatedAt: "T3" },
  ];
  return [
    renderToStaticMarkup(<OfficeContributionsPanel contributions={owner} />),
    renderToStaticMarkup(<MyContributionsList items={[
      { id: "m1", objectLabel: "RES-00012", stage: "final", status: "in_progress", returnedReason: "fix day 2", updatedAt: "t" },
    ]} />),
    renderToStaticMarkup(<OwnerContributionsFlow objectType="reservation" objectId="r1"
      offices={[{ id: "o1", label: "Georgia — Tbilisi" }]} allowedStages={["sales", "final"]}
      contributions={owner} actions={noopOwner} />),
    renderToStaticMarkup(<ParticipantContributionEditor contributionId="c1" objectLabel="RES-00012"
      stage="final" status="in_progress" updatedAt="T" actions={noopParticipant}
      days={[{ dayNo: 1, title: "Arrival", hotel: "Hotel A" }]} returnedReason="fix day 2" />),
    renderToStaticMarkup(<ItineraryReadviewPanel data={{
      objectType: "reservation", code: "RES-00012", title: "Baku group", status: "confirmed",
      stays: [{ hotelName: "Hotel A", nights: 3, orSimilar: true }],
      program: [{ title: "Old city", items: [{ name: "Palace" }] }],
      days: [{ dayNo: 1, title: "Arrival", officeId: "o-az", notes: "meet at airport" }],
      contributions: [{ officeId: "o-ge", stage: "sales", status: "ready" }],
    }} officeLabels={{ "o-az": "AZ office", "o-ge": "GE office" }} />),
    renderToStaticMarkup(<ContributionReadinessWidget items={[
      { officeLabel: "GE", status: "ready" }, { officeLabel: "AM", status: "in_progress" },
    ]} />),
    renderToStaticMarkup(<ContributionWarnBanner stage="sales" statuses={["in_progress"]} officeSummary="GE: In progress" />),
  ].join("\n");
}

describe("F5.6 §3 — negative money render sweep", () => {
  it("no money WORD appears in any rendered F5 output (whole-word match)", () => {
    const text = renderAllF5().toLowerCase();
    for (const w of MONEY_WORDS) {
      expect(new RegExp(`\\b${w}\\b`).test(text), `rendered UI contains word "${w}"`).toBe(false);
    }
  });

  it("free-text values with money words pass ONLY through safe keys (notes example)", () => {
    const html = renderToStaticMarkup(<ItineraryReadviewPanel data={{
      objectType: "reservation", title: "T",
      days: [{ dayNo: 1, notes: "entrance price included; total fun" }],
    }} />);
    expect(html).toContain("entrance price included"); // value, safe key
  });
});

/* ═══ §4 — freeze boundary audit ════════════════════════════════════════════ */

describe("F5.6 §4 — freeze boundaries", () => {
  it("F5 files import/reference nothing from the frozen calculation/report world", () => {
    for (const [name, text] of F5_FILES) {
      for (const path of ["lib/pricing", "lib/rates", "lib/invoice", "lib/payment",
        "lib/reports", "exportCsv", "lib/reservation/pl", "costsheet"]) {
        expect(text.includes(path), `${name} imports ${path}`).toBe(false);
      }
      expect(text.includes("reservation_segment"), `${name}: reservation_segment`).toBe(false);
      expect(/\bsegment_sell\b/.test(text), `${name}: segment_sell`).toBe(false);
      expect(/usageCount\s*[:=(]/.test(text), `${name}: usageCount code use`).toBe(false);
      expect(text.includes("invoice_counter") || text.includes("next_invoice_number"), `${name}: numbering`).toBe(false);
      expect(text.includes(".from("), `${name}: direct table access`).toBe(false);
    }
  });
});

/* ═══ §5 — UX safety re-assertions (stage-wide) ═════════════════════════════ */

describe("F5.6 §5 — UX safety", () => {
  it("WARN banner is non-blocking (no button/link/form) and amber, never red", () => {
    const html = renderToStaticMarkup(<ContributionWarnBanner stage="final" statuses={["requested"]} />);
    for (const tag of ["<button", "<a ", "<form", "<input"]) expect(html.includes(tag)).toBe(false);
    expect(html).toContain("border-amber-300");
    expect(html).not.toContain("border-red");
  });

  it("exactly ONE live Approve exists (owner flow, ready row); the F5.1 shell keeps its disabled placeholder", () => {
    const html = renderAllF5();
    const approveButtons = html.match(/<button[^>]*>Approve<\/button>/g) ?? [];
    const live = approveButtons.filter((b) => !/\sdisabled=""/.test(b));
    const placeholders = approveButtons.filter((b) => /\sdisabled=""/.test(b));
    expect(live.length).toBe(1);          // OwnerContributionsFlow, ready row only
    expect(placeholders.length).toBe(1);  // OfficeContributionsPanel read-only shell
  });

  it("Return with reason stays available for ready AND approved rows", () => {
    const html = renderAllF5();
    expect((html.match(/Return with reason/g) ?? []).length).toBe(2);
  });

  it("participant editor is fully disabled in ready/approved with clear messages", () => {
    for (const [status, msg] of [["ready", "Waiting for owner review"], ["approved", "Approved and locked"]] as const) {
      const html = renderToStaticMarkup(<ParticipantContributionEditor contributionId="c1" objectLabel="X"
        stage="sales" status={status} updatedAt="T" actions={noopParticipant} days={[]} />);
      expect(html).toContain(msg);
      expect(html).toMatch(/<input[^>]*\sdisabled=""/);
    }
  });

  it("returned_reason shows as an amber warning in list, editor and read-view", () => {
    const html = renderAllF5();
    expect((html.match(/Returned by the owner: fix day 2/g) ?? []).length).toBe(2); // list + editor
    const rv = renderToStaticMarkup(<ItineraryReadviewPanel data={{
      objectType: "reservation", title: "T",
      contributions: [{ officeId: "o", stage: "sales", status: "in_progress", returnedReason: "redo day 1" }],
    }} />);
    expect(rv).toContain("Returned: redo day 1");
  });

  it("read-view blocked state shows the safety message and nothing else from the payload", () => {
    const html = renderToStaticMarkup(<ItineraryReadviewPanel data={{ title: "SECRETISH", results: { x: 1 } }} />);
    expect(html).toContain("Itinerary response was blocked by safety guard.");
    expect(html).not.toContain("SECRETISH");
  });
});
