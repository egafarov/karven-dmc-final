/**
 * F4.2 — testable CORE of the contribution server actions (no Supabase import).
 * The "use server" file (app/itinerary-contributions/actions.ts) implements the
 * narrow write-port below with the caller's RLS session and delegates here.
 *
 * Authorization truth stays in the DB (0059 RLS + guard trigger); this core
 * adds: early pure-guard failures (F4.1), optimistic locking (F4.0 §6), safe
 * field whitelisting (system metadata is NEVER client-supplied) and friendly
 * error mapping. NO money fields, NO calculation, NO approve/materialization
 * (F4.3) and NO read-view integration (F4.4).
 */
import {
  assertObjectType, assertStage, assertDaysContentAllowed,
} from "./contributionGuards";
import type { ContributionObjectType, ContributionStage, ContributionContent } from "./contributionTypes";

/* ── skeleton messages (F4.3/F4.4 stay deferred; pinned by tests) ─────────── */
export const APPROVE_DEFERRED_MSG = "F4.3 only — materialization not implemented";
export const READVIEW_DEFERRED_MSG = "F4.4 only — read-view integration not implemented";

/* ── narrow write port (implemented with the user's RLS session in actions.ts,
 *    mocked in tests — no live Supabase in unit tests ever) ─────────────────── */
export interface PortError { code?: string; message: string }
export interface ContributionWritePort {
  insert(row: Record<string, unknown>): Promise<{ error: PortError | null }>;
  /** UPDATE … WHERE id = $1 AND updated_at = $2 — returns affected row count. */
  updateWithLock(
    id: string, expectedUpdatedAt: string, patch: Record<string, unknown>,
  ): Promise<{ rows: number; error: PortError | null }>;
  /** DELETE … WHERE id = $1 — returns affected row count. */
  deleteById(id: string): Promise<{ rows: number; error: PortError | null }>;
}

/* ── friendly error mapping (DB guard/RLS/constraint → human message) ─────── */
export const CONFLICT_MSG =
  "This part was updated by a colleague (or is not accessible) — reload and try again.";

export function mapContributionDbError(err: PortError): Error {
  const m = err.message || "";
  if (err.code === "23505" || m.includes("duplicate key")) {
    return new Error("This office already has a contribution for this object and stage.");
  }
  if (err.code === "42501" || m.includes("row-level security")) {
    return new Error("You don't have permission for this action.");
  }
  const guard = m.indexOf("itinerary_contribution:");
  if (guard >= 0) {
    // DB guard messages are already human-readable — strip the prefix only.
    return new Error(m.slice(guard + "itinerary_contribution:".length).trim());
  }
  return new Error(m || "The operation failed.");
}

/* ── request (INSERT) ─────────────────────────────────────────────────────── */

export interface RequestContributionInput {
  objectType: ContributionObjectType;
  objectId: string;
  stage: ContributionStage;
  officeId: string;
  note?: string | null;
}

/** Builds the INSERT row with ONLY safe fields. tenant_id comes from the
 *  server-side context (never the client); status defaults to 'requested' in
 *  the DB; requested_by/at, ready_*, approved_*, returned_reason are FORCED by
 *  the DB guard and deliberately absent here. */
export function buildRequestRow(tenantId: string, input: RequestContributionInput): Record<string, unknown> {
  assertObjectType(input.objectType);
  assertStage(input.stage);
  if (!input.objectId) throw new Error("Missing object id.");
  if (!input.officeId) throw new Error("Missing contributing office.");
  return {
    tenant_id: tenantId,
    object_type: input.objectType,
    object_id: input.objectId,
    stage: input.stage,
    office_id: input.officeId,
    note: input.note ?? null,
  };
}

export async function requestContributionCore(
  port: ContributionWritePort, tenantId: string, input: RequestContributionInput,
): Promise<void> {
  const row = buildRequestRow(tenantId, input);
  const { error } = await port.insert(row);
  if (error) throw mapContributionDbError(error);
}

/* ── draft save (UPDATE days/note only, optimistic-locked) ────────────────── */

export async function saveContributionDraftCore(
  port: ContributionWritePort, contributionId: string,
  content: ContributionContent, expectedUpdatedAt: string,
): Promise<void> {
  if (!contributionId) throw new Error("Missing contribution id.");
  if (!expectedUpdatedAt) throw new Error("Missing optimistic-lock token (expectedUpdatedAt).");
  assertDaysContentAllowed(content.days); // shape + money-key guard BEFORE any DB call
  const patch = { days: content.days, note: content.note ?? null }; // NEVER status/metadata
  const { rows, error } = await port.updateWithLock(contributionId, expectedUpdatedAt, patch);
  if (error) throw mapContributionDbError(error);
  if (rows === 0) throw new Error(CONFLICT_MSG);
}

/* ── mark ready (status only; ready_by/at are DB-forced) ──────────────────── */

export async function markContributionReadyCore(
  port: ContributionWritePort, contributionId: string, expectedUpdatedAt: string,
): Promise<void> {
  if (!contributionId) throw new Error("Missing contribution id.");
  if (!expectedUpdatedAt) throw new Error("Missing optimistic-lock token (expectedUpdatedAt).");
  const patch = { status: "ready" }; // no manual ready_by/ready_at — DB sets them
  const { rows, error } = await port.updateWithLock(contributionId, expectedUpdatedAt, patch);
  if (error) throw mapContributionDbError(error);
  if (rows === 0) throw new Error(CONFLICT_MSG);
}

/* ── return with reason (owner/admin; enforced by DB, pre-checked here) ───── */

export async function returnContributionCore(
  port: ContributionWritePort, contributionId: string, reason: string, expectedUpdatedAt: string,
): Promise<void> {
  if (!contributionId) throw new Error("Missing contribution id.");
  if (!expectedUpdatedAt) throw new Error("Missing optimistic-lock token (expectedUpdatedAt).");
  if (!reason || reason.trim() === "") throw new Error("A return requires a reason.");
  const patch = { status: "in_progress", returned_reason: reason.trim() }; // no approved/ready metadata
  const { rows, error } = await port.updateWithLock(contributionId, expectedUpdatedAt, patch);
  if (error) throw mapContributionDbError(error);
  if (rows === 0) throw new Error(CONFLICT_MSG);
}

/* ── delete untouched request (requested-only; RLS/guard are the authority) ── */

export async function deleteContributionRequestCore(
  port: ContributionWritePort, contributionId: string,
): Promise<void> {
  if (!contributionId) throw new Error("Missing contribution id.");
  const { rows, error } = await port.deleteById(contributionId);
  if (error) throw mapContributionDbError(error);
  if (rows === 0) {
    throw new Error("The request was not found, or it can no longer be deleted (only untouched requests can be).");
  }
}
