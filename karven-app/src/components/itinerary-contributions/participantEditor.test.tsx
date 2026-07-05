/**
 * F5.3 — tests for the participant editor. MOCKS ONLY; no live Supabase,
 * no jsdom (renderToStaticMarkup). Static pins keep the forbidden actions out
 * and the editor unwired from pages/routes.
 */
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  daysToDrafts, draftsToDays, submitSaveDraft, submitMarkReady,
  isEditorActive, isConflictError, CONFLICT_UI_MSG, READY_LOCK_MSG, APPROVED_LOCK_MSG,
  type ParticipantEditorActions, type FinalDayDraft,
} from "./participantEditorLogic";
import { ParticipantContributionEditor } from "./ParticipantContributionEditor";
import { CONFLICT_MSG } from "../../lib/itinerary/contributionActionsCore";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");

function mockActions(): { actions: ParticipantEditorActions; calls: Array<{ op: string; args: unknown[] }> } {
  const calls: Array<{ op: string; args: unknown[] }> = [];
  return {
    calls,
    actions: {
      async saveContributionDraft(id, content, exp) { calls.push({ op: "save", args: [id, content, exp] }); },
      async markContributionReady(id, exp) { calls.push({ op: "ready", args: [id, exp] }); },
    },
  };
}

const baseProps = {
  contributionId: "c1", objectLabel: "RES-00012 · Baku group", updatedAt: "TOK-1",
};

describe("F5.3 — drafts ⇄ safe days payload", () => {
  it("final drafts build whitelisted snake-free camel payload with required dayNo", () => {
    const drafts: FinalDayDraft[] = [{
      dayNo: "2", dayDate: "2026-08-02", title: "Tbilisi", summary: "", hotel: "H",
      guide: "", transport: "bus", meals: "BLD", notes: "meet at 9",
    }];
    expect(draftsToDays("final", drafts)).toEqual([
      { dayNo: 2, dayDate: "2026-08-02", title: "Tbilisi", hotel: "H", transport: "bus", meals: "BLD", notes: "meet at 9" },
    ]);
  });

  it("sales drafts split items text into {name} objects", () => {
    expect(draftsToDays("sales", [{ dayNo: "3", title: "GE day", itemsText: "Old town, Museum , " }])).toEqual([
      { dayNo: 3, title: "GE day", items: [{ name: "Old town" }, { name: "Museum" }] },
    ]);
  });

  it("invalid day number throws before any action", () => {
    expect(() => draftsToDays("sales", [{ dayNo: "0", title: "", itemsText: "" }])).toThrow(/positive integer/);
    expect(() => draftsToDays("final", [{ ...({} as FinalDayDraft), dayNo: "x", dayDate: "", title: "", summary: "", hotel: "", guide: "", transport: "", meals: "", notes: "" }])).toThrow(/positive integer/);
  });

  it("stored days parse through the whitelist (unknown/money keys dropped)", () => {
    const drafts = daysToDrafts("final", [{ day_no: 4, hotel: "H", smuggled: 1, unitPrice: 9 }]);
    expect(drafts[0]).toEqual({
      dayNo: "4", dayDate: "", title: "", summary: "", hotel: "H", guide: "", transport: "", meals: "", notes: "",
    });
    expect(JSON.stringify(drafts)).not.toContain("unitPrice");
  });

  it("money keys cannot be submitted: payload keys are a fixed whitelist", () => {
    const days = draftsToDays("final", daysToDrafts("final", [{ dayNo: 1, cost: 5, guideCash: 1, title: "T" }]));
    const keys = Object.keys(days[0] as object);
    expect(keys.sort()).toEqual(["dayNo", "title"]);
  });

  it("safe free-text values with money words are allowed", () => {
    const days = draftsToDays("final", [{
      dayNo: "1", dayDate: "", title: "Total experience", summary: "", hotel: "", guide: "",
      transport: "", meals: "", notes: "entrance price included, net of rain",
    }]);
    expect((days[0] as Record<string, unknown>).notes).toContain("price included");
  });
});

describe("F5.3 — submit helpers", () => {
  it("save passes safe content + expectedUpdatedAt", async () => {
    const { actions, calls } = mockActions();
    await submitSaveDraft(actions, "c1", "sales", [{ dayNo: "1", title: "D1", itemsText: "walk" }], " note ", "TOK");
    expect(calls).toEqual([{ op: "save", args: ["c1", { days: [{ dayNo: 1, title: "D1", items: [{ name: "walk" }] }], note: "note" }, "TOK"] }]);
  });

  it("mark ready passes expectedUpdatedAt", async () => {
    const { actions, calls } = mockActions();
    await submitMarkReady(actions, "c1", "TOK-2");
    expect(calls).toEqual([{ op: "ready", args: ["c1", "TOK-2"] }]);
  });

  it("conflict detection matches the F4.2 CONFLICT_MSG", () => {
    expect(isConflictError(CONFLICT_MSG)).toBe(true);
    expect(isConflictError("random failure")).toBe(false);
    expect(CONFLICT_UI_MSG).toContain("reload and try again");
  });
});

describe("F5.3 — rendered editor states", () => {
  const { actions } = mockActions();
  // the REAL attribute renders as `disabled=""` in static markup (the word
  // "disabled" alone also appears inside Tailwind disabled: variant classes)
  const isDisabled = (html: string, label: string): boolean => {
    const m = html.match(new RegExp(`<button[^>]*>${label}`, "g")) ?? [];
    expect(m.length).toBe(1);
    return /\sdisabled=""/.test(m[0]);
  };

  it("editable for in_progress/requested (inputs enabled, buttons enabled)", () => {
    for (const status of ["requested", "in_progress"] as const) {
      const html = renderToStaticMarkup(
        <ParticipantContributionEditor {...baseProps} stage="final" status={status} actions={actions}
          days={[{ dayNo: 1, title: "Arrival" }]} />,
      );
      expect(isEditorActive(status)).toBe(true);
      expect(html).toContain("+ Add day");
      expect(isDisabled(html, "Save draft")).toBe(false);
      expect(isDisabled(html, "Mark my part as ready")).toBe(false);
      expect(html).not.toMatch(/<input[^>]*\sdisabled=""/);
    }
  });

  it("ready: fields disabled + waiting message; approved: disabled + locked message", () => {
    const ready = renderToStaticMarkup(
      <ParticipantContributionEditor {...baseProps} stage="sales" status="ready" actions={actions} days={[]} />,
    );
    expect(ready).toContain(READY_LOCK_MSG);
    expect(ready).toMatch(/<input[^>]*\sdisabled=""/);
    expect(isDisabled(ready, "Save draft")).toBe(true);
    const approved = renderToStaticMarkup(
      <ParticipantContributionEditor {...baseProps} stage="sales" status="approved" actions={actions} days={[]} />,
    );
    expect(approved).toContain(APPROVED_LOCK_MSG);
    expect(isDisabled(approved, "Mark my part as ready")).toBe(true);
  });

  it("returned_reason renders as an amber warning while the editor stays active (in_progress)", () => {
    const html = renderToStaticMarkup(
      <ParticipantContributionEditor {...baseProps} stage="final" status="in_progress" actions={actions}
        returnedReason="please adjust day 2" days={[{ dayNo: 2, title: "Day 2" }]} />,
    );
    expect(html).toMatch(/border-amber-300[^>]*>Returned by the owner: please adjust day 2/);
    expect(isDisabled(html, "Save draft")).toBe(false); // still editable
  });

  it("no money labels or approve/owner controls are rendered", () => {
    const html = renderToStaticMarkup(
      <ParticipantContributionEditor {...baseProps} stage="final" status="in_progress" actions={actions} days={[]} />,
    );
    for (const bad of ["price", "cost", "amount", "margin", "invoice", "payment", "commission",
      "currency", "approve", "return with reason", "delete request"]) {
      expect(html.toLowerCase().includes(bad), `editor renders "${bad}"`).toBe(false);
    }
  });
});

/* ── static pins ──────────────────────────────────────────────────────────── */
const EDITOR = readFileSync(resolve(SRC, "components/itinerary-contributions/ParticipantContributionEditor.tsx"), "utf8");
const LOGIC = readFileSync(resolve(SRC, "components/itinerary-contributions/participantEditorLogic.ts"), "utf8");
const CONNECTED = readFileSync(resolve(SRC, "components/itinerary-contributions/ParticipantContributionEditor.connected.tsx"), "utf8");

describe("F5.3 — static safety pins", () => {
  it("connected wrapper binds ONLY save + markReady; forbidden actions absent everywhere", () => {
    expect(CONNECTED).toContain("saveContributionDraft");
    expect(CONNECTED).toContain("markContributionReady");
    for (const forbidden of ["approveContribution", "getItineraryReadview", "requestContribution",
      "returnContribution", "deleteContributionRequest"]) {
      for (const text of [EDITOR, LOGIC, CONNECTED]) {
        expect(text.includes(forbidden), `found ${forbidden}`).toBe(false);
      }
    }
  });

  it("editor/logic import no server actions; no Supabase/env/fetch anywhere", () => {
    for (const text of [EDITOR, LOGIC]) expect(text.includes("itinerary-contributions/actions")).toBe(false);
    for (const text of [EDITOR, LOGIC, CONNECTED]) {
      expect(text.includes("@/lib/supabase") || text.includes("createClient")).toBe(false);
      expect(text.includes("process.env")).toBe(false);
      expect(/service[-_]?role/i.test(text)).toBe(false);
      expect(/\bfetch\s*\(/.test(text)).toBe(false);
    }
  });

  it("participant editor is NOT imported by any page/route/navigation", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|tsx)$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        if (p.replace(/\\/g, "/").includes("components/itinerary-contributions/")) continue;
        if (p.replace(/\\/g, "/").includes("app/qa/itinerary-collab/")) continue; // F6.1 sanctioned harness
        if (/(from\s+["']|import\s*\(\s*["'])[^"']*itinerary-contributions\/(ParticipantContributionEditor|participantEditorLogic)/.test(readFileSync(p, "utf8"))) {
          offenders.push(p);
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
  });
});
