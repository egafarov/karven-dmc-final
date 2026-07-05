/**
 * F5.4 — PURE parsing for the read-view panel (no React, no Supabase, no env).
 * The RPC output is already whitelisted (0059) and guarded again by the F4.4
 * action output-scan; this parser adds the LAST line of defense in the UI:
 * (a) it re-runs the forbidden-key scan and returns "blocked" instead of a
 * model, and (b) it copies ONLY whitelisted fields into the view model — an
 * unexpected key physically cannot reach JSX.
 */
import { findForbiddenReadviewKey } from "../../lib/itinerary/contributionReadviewCore";
import type { ContributionStage, ContributionStatus } from "../../lib/itinerary/contributionTypes";
import { isContributionStage, isContributionStatus } from "../../lib/itinerary/contributionGuards";

export interface ReadviewStay { hotelName: string; nights: string; orSimilar: boolean }
export interface ReadviewProgramDay { title: string; items: string[] }
export interface ReadviewDay {
  dayNo: string; dayDate: string; title: string; summary: string; hotel: string;
  guide: string; transport: string; meals: string; notes: string; officeId: string;
}
export interface ReadviewContribution {
  officeId: string; stage: ContributionStage | null; status: ContributionStatus | null;
  note: string; returnedReason: string; requestedAt: string; readyAt: string; approvedAt: string;
}
export interface ReadviewModel {
  objectType: string; code: string; title: string; status: string;
  startDate: string; endDate: string;
  stays: ReadviewStay[]; program: ReadviewProgramDay[]; days: ReadviewDay[];
  contributions: ReadviewContribution[];
}

export type ParsedReadview =
  | { kind: "none" }                     // null payload — no access / not found
  | { kind: "blocked" }                  // forbidden money-like key detected
  | { kind: "ok"; model: ReadviewModel };

const s = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function parseReadview(payload: unknown): ParsedReadview {
  if (payload === null || payload === undefined) return { kind: "none" };
  if (findForbiddenReadviewKey(payload)) return { kind: "blocked" }; // UI-side re-check
  const p = obj(payload);
  const model: ReadviewModel = {
    objectType: s(p.objectType), code: s(p.code), title: s(p.title), status: s(p.status),
    startDate: s(p.startDate), endDate: s(p.endDate),
    stays: arr(p.stays).map((raw) => {
      const d = obj(raw);
      return { hotelName: s(d.hotelName), nights: s(d.nights), orSimilar: d.orSimilar === true };
    }),
    program: arr(p.program).map((raw) => {
      const d = obj(raw);
      return {
        title: s(d.title),
        items: arr(d.items).map((i) => s(obj(i).name)).filter(Boolean),
      };
    }),
    days: arr(p.days).map((raw) => {
      const d = obj(raw);
      return {
        dayNo: s(d.dayNo), dayDate: s(d.dayDate), title: s(d.title), summary: s(d.summary),
        hotel: s(d.hotel), guide: s(d.guide), transport: s(d.transport),
        meals: s(d.meals), notes: s(d.notes), officeId: s(d.officeId),
      };
    }),
    contributions: arr(p.contributions).map((raw) => {
      const d = obj(raw);
      return {
        officeId: s(d.officeId),
        stage: isContributionStage(d.stage) ? d.stage : null,
        status: isContributionStatus(d.status) ? d.status : null,
        note: s(d.note), returnedReason: s(d.returnedReason),
        requestedAt: s(d.requestedAt), readyAt: s(d.readyAt), approvedAt: s(d.approvedAt),
      };
    }),
  };
  return { kind: "ok", model };
}

export const NO_ACCESS_MSG = "No access to this itinerary.";
export const BLOCKED_MSG = "Itinerary response was blocked by safety guard.";
