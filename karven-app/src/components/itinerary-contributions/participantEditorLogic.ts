/**
 * F5.3 — PURE logic for the participant editor (no React, no Supabase, no env).
 * The editor receives the two allowed F4.2 actions via ParticipantEditorActions
 * (bound in ParticipantContributionEditor.connected.tsx; mocked in tests).
 * Draft models carry ONLY safe operational fields — money keys are untypeable,
 * and the payload builder whitelists keys again (defense in depth; the F4 core
 * and the 0059 DB guard remain the authorities).
 */
import type { ContributionContent, ContributionStage, ContributionStatus } from "../../lib/itinerary/contributionTypes";

/** The ONLY actions the participant editor may call (approve/read-view/request/
 *  return/delete are owner- or later-slice surfaces and are NOT part of this type). */
export interface ParticipantEditorActions {
  saveContributionDraft(contributionId: string, content: ContributionContent, expectedUpdatedAt: string): Promise<void>;
  markContributionReady(contributionId: string, expectedUpdatedAt: string): Promise<void>;
}

/** SALES draft row: day position, title, items as comma-separated names. */
export interface SalesDayDraft { dayNo: string; title: string; itemsText: string }
/** FINAL draft row: operational itinerary_day fields only. */
export interface FinalDayDraft {
  dayNo: string; dayDate: string; title: string; summary: string;
  hotel: string; guide: string; transport: string; meals: string; notes: string;
}
export type DayDraft = SalesDayDraft | FinalDayDraft;

export const emptySalesDay = (no: number): SalesDayDraft => ({ dayNo: String(no), title: "", itemsText: "" });
export const emptyFinalDay = (no: number): FinalDayDraft => ({
  dayNo: String(no), dayDate: "", title: "", summary: "", hotel: "", guide: "", transport: "", meals: "", notes: "",
});

const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Parses stored contribution days (unknown) into editable drafts — only
 *  whitelisted keys survive; anything unexpected is dropped. */
export function daysToDrafts(stage: ContributionStage, days: unknown): DayDraft[] {
  if (!Array.isArray(days) || days.length === 0) {
    return [stage === "sales" ? emptySalesDay(1) : emptyFinalDay(1)];
  }
  return days.map((raw, idx) => {
    const d = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const no = str(d.dayNo ?? d.day_no) || String(idx + 1);
    if (stage === "sales") {
      const items = Array.isArray(d.items)
        ? d.items.filter((i): i is Record<string, unknown> => !!i && typeof i === "object")
            .map((i) => str(i.name)).filter(Boolean).join(", ")
        : "";
      return { dayNo: no, title: str(d.title), itemsText: items };
    }
    return {
      dayNo: no, dayDate: str(d.dayDate ?? d.day_date), title: str(d.title), summary: str(d.summary),
      hotel: str(d.hotel), guide: str(d.guide), transport: str(d.transport),
      meals: str(d.meals), notes: str(d.notes),
    };
  });
}

/** Builds the SAFE days payload from drafts (whitelisted keys only; empty
 *  optional fields are omitted; dayNo must be a positive integer). */
export function draftsToDays(stage: ContributionStage, drafts: DayDraft[]): unknown[] {
  return drafts.map((draft, idx) => {
    const no = Number(draft.dayNo);
    if (!Number.isInteger(no) || no < 1) {
      throw new Error(`Day ${idx + 1}: day number must be a positive integer.`);
    }
    if (stage === "sales") {
      const d = draft as SalesDayDraft;
      const items = d.itemsText.split(",").map((s) => s.trim()).filter(Boolean).map((name) => ({ name }));
      return { dayNo: no, title: d.title, ...(items.length ? { items } : {}) };
    }
    const d = draft as FinalDayDraft;
    const out: Record<string, unknown> = { dayNo: no };
    for (const key of ["dayDate", "title", "summary", "hotel", "guide", "transport", "meals", "notes"] as const) {
      const v = d[key].trim();
      if (v) out[key] = v;
    }
    return out;
  });
}

export async function submitSaveDraft(
  actions: ParticipantEditorActions, contributionId: string, stage: ContributionStage,
  drafts: DayDraft[], note: string, expectedUpdatedAt: string,
): Promise<void> {
  const days = draftsToDays(stage, drafts);
  await actions.saveContributionDraft(contributionId, { days, note: note.trim() || null }, expectedUpdatedAt);
}

export async function submitMarkReady(
  actions: ParticipantEditorActions, contributionId: string, expectedUpdatedAt: string,
): Promise<void> {
  await actions.markContributionReady(contributionId, expectedUpdatedAt);
}

/** Content is editable only while requested/in_progress (mirrors guard/DB). */
export function isEditorActive(status: ContributionStatus): boolean {
  return status === "requested" || status === "in_progress";
}

/** Matches the F4.2 optimistic-lock conflict message (CONFLICT_MSG). */
export function isConflictError(message: string): boolean {
  return message.includes("reload and try again");
}

export const CONFLICT_UI_MSG = "Contribution was updated by someone else — reload and try again.";
export const READY_LOCK_MSG = "Waiting for owner review";
export const APPROVED_LOCK_MSG = "Approved and locked";
