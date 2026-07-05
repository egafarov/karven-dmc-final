/**
 * F4.1 — Multi-office itinerary collaboration: local TYPES only.
 * Mirrors the DB model of migration 0059 (itinerary_contribution) and the
 * frozen F1/F2 specs. NO money fields anywhere — the contribution model is
 * operational content only (the DB enforces this with jsonb_has_money_key;
 * the app mirrors it in contributionGuards.ts).
 *
 * NOT wired into UI/routes; real DB actions arrive in F4.2/F4.3 only.
 */

export const CONTRIBUTION_OBJECT_TYPES = ["quotation", "reservation"] as const;
export type ContributionObjectType = (typeof CONTRIBUTION_OBJECT_TYPES)[number];

export const CONTRIBUTION_STAGES = ["sales", "final"] as const;
export type ContributionStage = (typeof CONTRIBUTION_STAGES)[number];

export const CONTRIBUTION_STATUSES = ["requested", "in_progress", "ready", "approved"] as const;
export type ContributionStatus = (typeof CONTRIBUTION_STATUSES)[number];

/** Who the caller is RELATIVE TO a contribution row (resolved server-side in
 *  F4.2 from actionContext + object office; never trusted from the client). */
export interface ContributionActor {
  /** Manages the office that OWNS the target quotation/reservation. */
  isOwner: boolean;
  /** Belongs to (subtree-sees) the contribution's participant office. */
  isParticipant: boolean;
  /** Tenant-wide admin role. */
  isAdmin: boolean;
}

/** SALES stage content: ProgramDay shape used by quotation.snapshot.program. */
export interface SalesProgramItem { name: string }
export interface SalesProgramDay {
  title?: string;
  items?: SalesProgramItem[];
  /** Optional explicit day position for merge ordering (F4.3). */
  dayNo?: number;
}

/** FINAL stage content: operational patch of an itinerary_day row.
 *  Deliberately NO money fields — the whitelist matches itinerary_day (0022). */
export interface FinalDayPatch {
  dayNo?: number;
  dayDate?: string | null;
  title?: string;
  summary?: string;
  hotel?: string;
  guide?: string;
  transport?: string;
  meals?: string;
  notes?: string;
}

/** A contribution's editable content. `days` is validated by the guards
 *  (must be a JSON array; keys must pass the money-key guard) before any save. */
export interface ContributionContent {
  days: unknown; // SalesProgramDay[] | FinalDayPatch[] — validated, never trusted
  note?: string | null;
}

/** Read model of an itinerary_contribution row (system metadata is DB-forced). */
export interface ContributionRow {
  id: string;
  objectType: ContributionObjectType;
  objectId: string;
  stage: ContributionStage;
  officeId: string;
  status: ContributionStatus;
  days: unknown;
  note: string | null;
  returnedReason: string | null;
  requestedAt: string;
  readyAt: string | null;
  approvedAt: string | null;
  /** Optimistic-lock token (F4.0 §6): value read with the row, echoed on save. */
  updatedAt: string;
}
