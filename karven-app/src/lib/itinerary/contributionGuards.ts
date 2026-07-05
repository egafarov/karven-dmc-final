/**
 * F4.1 — PURE guard helpers for itinerary contributions (authorization/shape only).
 * Mirrors the DB state machine of migration 0059 (private.itinerary_contribution_guard)
 * and its money-key guard (private.jsonb_has_money_key, REV3 normalize + contains).
 *
 * PURE ONLY: no Supabase, no DB, no service role, no env access, no calculation.
 * The DB remains the source of truth (RLS + BEFORE trigger); these helpers give
 * early, user-friendly failures in server actions BEFORE any write is attempted.
 * Pattern mirrors lib/reservation/moneyGuards.ts (B2.3.4.2 throw-before-write).
 */
import {
  CONTRIBUTION_OBJECT_TYPES, CONTRIBUTION_STAGES, CONTRIBUTION_STATUSES,
  type ContributionObjectType, type ContributionStage, type ContributionStatus,
  type ContributionActor,
} from "./contributionTypes";

/* ── basic enums ─────────────────────────────────────────────────────────── */

export function isContributionObjectType(v: unknown): v is ContributionObjectType {
  return (CONTRIBUTION_OBJECT_TYPES as readonly unknown[]).includes(v);
}
export function isContributionStage(v: unknown): v is ContributionStage {
  return (CONTRIBUTION_STAGES as readonly unknown[]).includes(v);
}
export function isContributionStatus(v: unknown): v is ContributionStatus {
  return (CONTRIBUTION_STATUSES as readonly unknown[]).includes(v);
}

export function assertObjectType(v: unknown): asserts v is ContributionObjectType {
  if (!isContributionObjectType(v)) throw new Error(`Invalid contribution object type: ${String(v)}`);
}
export function assertStage(v: unknown): asserts v is ContributionStage {
  if (!isContributionStage(v)) throw new Error(`Invalid contribution stage: ${String(v)}`);
}
export function assertStatus(v: unknown): asserts v is ContributionStatus {
  if (!isContributionStatus(v)) throw new Error(`Invalid contribution status: ${String(v)}`);
}

/* ── state machine (must stay ≡ 0059 guard trigger) ──────────────────────── */

/** Allowed transitions per 0059: requested→in_progress, in_progress→ready,
 *  ready→approved, ready→in_progress (return), approved→in_progress (return). */
export function isValidContributionTransition(from: ContributionStatus, to: ContributionStatus): boolean {
  if (from === "requested") return to === "in_progress";
  if (from === "in_progress") return to === "ready";
  if (from === "ready") return to === "approved" || to === "in_progress";
  if (from === "approved") return to === "in_progress";
  return false;
}

/** Full transition guard: WHO may perform WHICH transition (≡ 0059 trigger).
 *  Returns are the only moment a user supplies returned_reason. */
export function assertTransitionAllowed(
  actor: ContributionActor,
  from: ContributionStatus,
  to: ContributionStatus,
  returnReason?: string | null,
): void {
  if (!isValidContributionTransition(from, to)) {
    throw new Error(`Transition ${from} → ${to} is not allowed.`);
  }
  const isReturn = (from === "ready" || from === "approved") && to === "in_progress";
  if (isReturn) {
    if (!(actor.isOwner || actor.isAdmin)) {
      throw new Error("Only the object owner office or admin can return a part.");
    }
    if (!returnReason || returnReason.trim() === "") {
      throw new Error("A return requires a reason.");
    }
    return;
  }
  if (to === "approved") {
    // participants can never approve — owner office or admin only
    if (!(actor.isOwner || actor.isAdmin)) {
      throw new Error("Only the object owner office or admin can approve.");
    }
    return;
  }
  // requested→in_progress and in_progress→ready: participant office or admin
  if (!(actor.isParticipant || actor.isAdmin)) {
    throw new Error("Only the contributing office can work on this part.");
  }
}

/* ── content edit rules ──────────────────────────────────────────────────── */

/** Content (days/note) is editable only by participant/admin while requested/in_progress.
 *  Approved rows are fully locked (owner must return them first) — ≡ 0059. */
export function assertContentEditable(actor: ContributionActor, status: ContributionStatus): void {
  if (!(actor.isParticipant || actor.isAdmin)) {
    throw new Error("Only the contributing office can edit the content.");
  }
  if (status === "approved") {
    throw new Error("Approved contributions are locked (owner must return it first).");
  }
  if (status !== "requested" && status !== "in_progress") {
    throw new Error(`Content is locked in status ${status}.`);
  }
}

/* ── days shape + money-key guard (≡ 0059 REV3/REV4) ─────────────────────── */

/** days must be a JSON ARRAY (matches the 0059 table CHECK). */
export function assertDaysIsArray(days: unknown): asserts days is unknown[] {
  if (!Array.isArray(days)) throw new Error("days must be a JSON array.");
}

/** Money terms — MUST stay ≡ the 0059 guard list (order F4.1 adds 'tiers' which
 *  is already covered by contains('tier'); kept verbatim for spec parity). */
export const CONTRIBUTION_MONEY_TERMS = [
  "price", "amount", "cost", "sell", "margin", "fx", "tier", "tiers", "markup",
  "invoice", "payment", "commission", "guidecash", "segmentsell",
  "suppliercost", "results", "net", "gross", "currency", "rate",
  "total", "subtotal",
] as const;

/** Normalize a key exactly like the DB guard: lower-case, strip non-alphanumerics. */
export function normalizeJsonKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** True when a NORMALIZED key equals OR CONTAINS a money term. */
export function isMoneyLikeKey(key: string): boolean {
  const norm = normalizeJsonKey(key);
  return CONTRIBUTION_MONEY_TERMS.some((t) => norm === t || norm.includes(t));
}

/** Recursive scan of OBJECT KEYS at any depth (arrays traversed; free-text
 *  VALUES are never scanned — ≡ private.jsonb_has_money_key). Returns the
 *  first offending key or null. */
export function findMoneyKey(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findMoneyKey(item);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isMoneyLikeKey(k)) return k;
      const hit = findMoneyKey(v);
      if (hit) return hit;
    }
  }
  return null; // scalars (incl. strings) are values, never keys — not scanned
}

/** Combined content guard used before any draft save: array shape + no money keys. */
export function assertDaysContentAllowed(days: unknown): void {
  assertDaysIsArray(days);
  const hit = findMoneyKey(days);
  if (hit) throw new Error(`days must not contain money/pricing keys (found: "${hit}").`);
}
