/**
 * F5.2 — PURE logic for the owner flow UI (no React, no Supabase, no env).
 * The interactive component receives the real F4.2 server actions through the
 * OwnerFlowActions interface (bound in OwnerContributionsFlow.connected.tsx);
 * tests inject mocks. Payloads are composed here so tests can pin that ONLY
 * safe fields ever leave the form (no tenant_id, no metadata, no money).
 */
import type { ContributionObjectType, ContributionStage, ContributionStatus } from "../../lib/itinerary/contributionTypes";
import { assertObjectType, assertStage } from "../../lib/itinerary/contributionGuards";
import type { RequestContributionInput } from "../../lib/itinerary/contributionActionsCore";

/** The exact action surface of the owner flow. F5.5 added approve (owner/admin
 *  only — the participant UI has NO approve surface and never gains one). */
export interface OwnerFlowActions {
  requestContribution(input: RequestContributionInput): Promise<void>;
  returnContribution(contributionId: string, reason: string, expectedUpdatedAt: string): Promise<void>;
  deleteContributionRequest(contributionId: string): Promise<void>;
  approveContribution(contributionId: string, expectedUpdatedAt: string): Promise<void>;
}

export interface OwnerRequestForm {
  objectType: ContributionObjectType;
  objectId: string;
  stage: ContributionStage;
  officeId: string;
  /** Optional free-text day hint ("days 3-5") — folded into the note. */
  dayHint?: string;
  note?: string;
}

/** Composes the SAFE request payload: object/stage/office/note only.
 *  tenant_id and all system metadata stay server-side (F4.2 core forces it). */
export function buildRequestInput(form: OwnerRequestForm): RequestContributionInput {
  assertObjectType(form.objectType);
  assertStage(form.stage);
  if (!form.officeId) throw new Error("Choose the contributing office.");
  if (!form.objectId) throw new Error("Missing object id.");
  const parts = [
    form.dayHint?.trim() ? `Days: ${form.dayHint.trim()}` : null,
    form.note?.trim() || null,
  ].filter(Boolean);
  return {
    objectType: form.objectType,
    objectId: form.objectId,
    stage: form.stage,
    officeId: form.officeId,
    note: parts.length ? parts.join(" — ") : null,
  };
}

export async function submitRequest(actions: OwnerFlowActions, form: OwnerRequestForm): Promise<void> {
  await actions.requestContribution(buildRequestInput(form));
}

export function returnReasonValid(reason: string): boolean {
  return reason.trim().length > 0;
}

export async function submitReturn(
  actions: OwnerFlowActions, contributionId: string, reason: string, expectedUpdatedAt: string,
): Promise<void> {
  if (!returnReasonValid(reason)) throw new Error("A return requires a reason.");
  await actions.returnContribution(contributionId, reason.trim(), expectedUpdatedAt);
}

/** Delete is offered ONLY for untouched requests (DB enforces it too). */
export function canDeleteRow(status: ContributionStatus): boolean {
  return status === "requested";
}

export async function submitDelete(actions: OwnerFlowActions, contributionId: string): Promise<void> {
  await actions.deleteContributionRequest(contributionId);
}

/** F5.5 — approve a READY part (optimistic-locked; materialization runs
 *  server-side in the F4.3 action; failures surface as errors classified below). */
export async function submitApprove(
  actions: OwnerFlowActions, contributionId: string, expectedUpdatedAt: string,
): Promise<void> {
  if (!expectedUpdatedAt) throw new Error("Missing optimistic-lock token (expectedUpdatedAt).");
  await actions.approveContribution(contributionId, expectedUpdatedAt);
}

export type ApproveErrorKind = "conflict" | "stuck" | "other";

/** Classifies F4.3 approve errors for the UI:
 *  - "conflict": materialization day-conflict → approve was rolled back;
 *  - "stuck": compensation failed → the part is stuck approved, manual return needed. */
export function classifyApproveError(message: string): ApproveErrorKind {
  if (message.includes("return it manually")) return "stuck";
  if (message.includes("rolled back")) return "conflict";
  return "other";
}

export const STUCK_APPROVED_HINT =
  "The part is stuck in Approved — use “Return with reason” below to unlock it manually.";

/** Whitelisted day fields for the read-only review renderer (never money). */
export const REVIEW_DAY_FIELDS: ReadonlyArray<readonly [key: string, label: string]> = [
  ["dayDate", "Date"], ["summary", "Summary"], ["hotel", "Hotel"], ["guide", "Guide"],
  ["transport", "Transport"], ["meals", "Meals"], ["notes", "Notes"],
];

export interface ReviewDay { dayNo: number | null; title: string; fields: Array<[string, string]>; items: string[] }

/** Normalizes unknown contribution days into a SAFE review model: only
 *  whitelisted keys survive; anything else (incl. unexpected keys) is dropped. */
export function toReviewDays(days: unknown): ReviewDay[] {
  if (!Array.isArray(days)) return [];
  return days.map((raw, idx) => {
    const d = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const no = Number(d.dayNo ?? d.day_no ?? idx + 1);
    const fields: Array<[string, string]> = [];
    for (const [key, label] of REVIEW_DAY_FIELDS) {
      const v = d[key] ?? d[key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)];
      if (typeof v === "string" && v.trim()) fields.push([label, v]);
    }
    const items = Array.isArray(d.items)
      ? d.items.filter((i): i is Record<string, unknown> => !!i && typeof i === "object")
          .map((i) => (typeof i.name === "string" ? i.name : "")).filter(Boolean)
      : [];
    return {
      dayNo: Number.isInteger(no) && no > 0 ? no : null,
      title: typeof d.title === "string" ? d.title : "",
      fields, items,
    };
  });
}
