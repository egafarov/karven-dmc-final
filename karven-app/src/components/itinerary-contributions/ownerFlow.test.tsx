/**
 * F5.2 — tests for the owner flow. MOCKS ONLY (OwnerFlowActions injected);
 * no live Supabase, no jsdom (renderToStaticMarkup for structure). Static
 * pins keep approve deferred and the flow unwired from pages/routes.
 */
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildRequestInput, submitRequest, submitReturn, submitDelete, submitApprove,
  canDeleteRow, returnReasonValid, toReviewDays, classifyApproveError, STUCK_APPROVED_HINT,
  type OwnerFlowActions,
} from "./ownerFlowLogic";
import { OwnerContributionsFlow, type OwnerFlowItem } from "./OwnerContributionsFlow";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");

function mockActions(): { actions: OwnerFlowActions; calls: Array<{ op: string; args: unknown[] }> } {
  const calls: Array<{ op: string; args: unknown[] }> = [];
  return {
    calls,
    actions: {
      async requestContribution(input) { calls.push({ op: "request", args: [input] }); },
      async returnContribution(id, reason, exp) { calls.push({ op: "return", args: [id, reason, exp] }); },
      async deleteContributionRequest(id) { calls.push({ op: "delete", args: [id] }); },
      async approveContribution(id, exp) { calls.push({ op: "approve", args: [id, exp] }); },
    },
  };
}

const rows: OwnerFlowItem[] = [
  { id: "c1", officeLabel: "Georgia — Tbilisi", stage: "sales", status: "ready", updatedAt: "T1",
    days: [{ dayNo: 3, title: "Tbilisi", items: [{ name: "Old town" }] }], readyAt: "05 Jul" },
  { id: "c2", officeLabel: "Armenia (virtual)", stage: "final", status: "requested", updatedAt: "T2" },
  { id: "c3", officeLabel: "Georgia — Tbilisi", stage: "final", status: "approved", updatedAt: "T3",
    returnedReason: null, approvedAt: "05 Jul" },
];

const baseProps = {
  objectType: "reservation" as const, objectId: "res-1",
  offices: [{ id: "o-ge", label: "Georgia — Tbilisi" }, { id: "o-am", label: "Armenia (virtual)" }],
  allowedStages: ["sales", "final"] as Array<"sales" | "final">,
  contributions: rows,
};

describe("F5.2 — request payload safety", () => {
  it("builds ONLY safe fields; day hint folds into the note; no tenant/metadata/money keys", () => {
    const input = buildRequestInput({
      objectType: "reservation", objectId: "res-1", stage: "final", officeId: "o-ge",
      dayHint: "3-5", note: "please fill Georgian days",
    });
    expect(Object.keys(input).sort()).toEqual(["note", "objectId", "objectType", "officeId", "stage"]);
    expect(input.note).toBe("Days: 3-5 — please fill Georgian days");
    const bare = buildRequestInput({ objectType: "quotation", objectId: "q1", stage: "sales", officeId: "o-am" });
    expect(bare.note).toBeNull();
  });

  it("submitRequest calls the action with the composed safe payload", async () => {
    const { actions, calls } = mockActions();
    await submitRequest(actions, { objectType: "reservation", objectId: "res-1", stage: "sales", officeId: "o-ge", note: "n" });
    expect(calls).toEqual([{ op: "request", args: [{ objectType: "reservation", objectId: "res-1", stage: "sales", officeId: "o-ge", note: "n" }] }]);
  });

  it("missing office / invalid stage fail before any action call", async () => {
    const { actions, calls } = mockActions();
    await expect(submitRequest(actions, { objectType: "reservation", objectId: "r", stage: "sales", officeId: "" }))
      .rejects.toThrow(/Choose the contributing office/);
    expect(() => buildRequestInput({ objectType: "reservation", objectId: "r", stage: "draft" as never, officeId: "o" }))
      .toThrow(/Invalid contribution stage/);
    expect(calls.length).toBe(0);
  });
});

describe("F5.2 — return with reason", () => {
  it("reason required; trimmed reason + expectedUpdatedAt reach the action", async () => {
    const { actions, calls } = mockActions();
    await expect(submitReturn(actions, "c1", "   ", "T1")).rejects.toThrow(/requires a reason/);
    expect(calls.length).toBe(0);
    await submitReturn(actions, "c1", " fix day 2 ", "T1");
    expect(calls).toEqual([{ op: "return", args: ["c1", "fix day 2", "T1"] }]);
    expect(returnReasonValid("")).toBe(false);
    expect(returnReasonValid("ok")).toBe(true);
  });
});

describe("F5.2 — delete requested only", () => {
  it("canDeleteRow is true ONLY for requested; submitDelete calls the action", async () => {
    expect(canDeleteRow("requested")).toBe(true);
    for (const s of ["in_progress", "ready", "approved"] as const) expect(canDeleteRow(s)).toBe(false);
    const { actions, calls } = mockActions();
    await submitDelete(actions, "c2");
    expect(calls).toEqual([{ op: "delete", args: ["c2"] }]);
  });
});

describe("F5.2 — review renderer whitelist", () => {
  it("keeps only whitelisted day fields and item names; unknown keys are dropped", () => {
    const out = toReviewDays([
      { dayNo: 3, title: "Tbilisi", hotel: "H", meals: "BLD", smuggled: "x",
        items: [{ name: "Old town", extra: 1 }, { noName: true }] },
    ]);
    expect(out[0].dayNo).toBe(3);
    expect(out[0].items).toEqual(["Old town"]);
    expect(out[0].fields).toEqual([["Hotel", "H"], ["Meals", "BLD"]]);
    expect(JSON.stringify(out)).not.toContain("smuggled");
    expect(toReviewDays({ not: "array" })).toEqual([]);
  });
});

describe("F5.2 — rendered flow structure", () => {
  const html = renderToStaticMarkup(
    <OwnerContributionsFlow {...baseProps} actions={mockActions().actions} />,
  );

  it("request form renders safe fields only (office/stage/day-hint/note)", () => {
    for (const label of ["Office", "Stage", "Days (hint)", "Note", "Request part"]) expect(html).toContain(label);
    for (const bad of ["tenant", "price", "cost", "amount", "commission", "invoice", "payment", "currency"]) {
      expect(html.toLowerCase().includes(bad), `form contains "${bad}"`).toBe(false);
    }
  });

  it("delete appears ONLY for the requested row; return form for ready/approved", () => {
    expect((html.match(/Delete request/g) ?? []).length).toBe(1);
    expect((html.match(/Return with reason/g) ?? []).length).toBe(2); // ready + approved rows
    const returnButtons = html.match(/<button[^>]*>Return<\/button>/g) ?? [];
    expect(returnButtons.length).toBe(2);
    for (const b of returnButtons) expect(b).toContain("disabled"); // empty reason ⇒ disabled initially
  });

  it("Approve is a LIVE button for the ready row ONLY (F5.5); review shows whitelisted day data", () => {
    const approve = html.match(/<button[^>]*>Approve<\/button>/g) ?? [];
    expect(approve.length).toBe(1); // only the ready row
    expect(/\sdisabled=""/.test(approve[0])).toBe(false); // enabled (busy=false)
    expect(html).not.toContain("Approve comes in F5.5");
    expect(html).toContain("Day 3 — Tbilisi");
    expect(html).toContain("Old town");
  });

  it("submitApprove passes expectedUpdatedAt and requires the lock token", async () => {
    const { actions, calls } = mockActions();
    await submitApprove(actions, "c1", "T1");
    expect(calls).toEqual([{ op: "approve", args: ["c1", "T1"] }]);
    await expect(submitApprove(actions, "c1", "")).rejects.toThrow(/optimistic-lock token/);
  });

  it("approve errors are classified: conflict / stuck / other", () => {
    expect(classifyApproveError("Approve was rolled back: Day conflict — materialization stopped: day 3 belongs to office X. Resolve manually, then approve again."))
      .toBe("conflict");
    expect(classifyApproveError("Approve failed during materialization (x) AND the automatic return also failed (no rows updated) — the part is stuck in 'approved'; please return it manually."))
      .toBe("stuck");
    expect(classifyApproveError("permission denied")).toBe("other");
    expect(STUCK_APPROVED_HINT).toContain("Return with reason");
  });
});

/* ── static pins ──────────────────────────────────────────────────────────── */
const FLOW = readFileSync(resolve(SRC, "components/itinerary-contributions/OwnerContributionsFlow.tsx"), "utf8");
const LOGIC = readFileSync(resolve(SRC, "components/itinerary-contributions/ownerFlowLogic.ts"), "utf8");
const CONNECTED = readFileSync(resolve(SRC, "components/itinerary-contributions/OwnerContributionsFlow.connected.tsx"), "utf8");

describe("F5.2 — static safety pins", () => {
  it("flow/logic import no server actions; only the connected wrapper binds them", () => {
    for (const [name, text] of [["flow", FLOW], ["logic", LOGIC]] as const) {
      expect(text.includes("itinerary-contributions/actions"), `${name} imports actions`).toBe(false);
    }
    expect(CONNECTED).toContain("itinerary-contributions/actions");
  });

  it("approve is bound in the OWNER connected wrapper only (participant files stay approve-free)", () => {
    expect(CONNECTED).toContain("approveContribution"); // F5.5: sanctioned owner binding
    for (const rel of ["components/itinerary-contributions/ParticipantContributionEditor.tsx",
      "components/itinerary-contributions/participantEditorLogic.ts",
      "components/itinerary-contributions/ParticipantContributionEditor.connected.tsx"]) {
      expect(readFileSync(resolve(SRC, rel), "utf8").includes("approveContribution"), `${rel} references approve`).toBe(false);
    }
  });

  it("no Supabase/env/service-role/fetch in the owner flow files", () => {
    for (const text of [FLOW, LOGIC, CONNECTED]) {
      expect(text.includes("@/lib/supabase") || text.includes("createClient")).toBe(false);
      expect(text.includes("process.env")).toBe(false);
      expect(/service[-_]?role/i.test(text)).toBe(false);
      expect(/\bfetch\s*\(/.test(text)).toBe(false);
    }
  });

  it("owner flow (incl. connected wrapper) is NOT imported by any page/route/navigation", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        if (p.replace(/\\/g, "/").includes("components/itinerary-contributions/")) continue;
        if (p.replace(/\\/g, "/").includes("app/qa/itinerary-collab/")) continue; // F6.1 sanctioned harness
        if (/(from\s+["']|import\s*\(\s*["'])[^"']*itinerary-contributions\/(OwnerContributionsFlow|ownerFlowLogic)/.test(readFileSync(p, "utf8"))) {
          offenders.push(p);
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });
});
