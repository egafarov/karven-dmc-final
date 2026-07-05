/**
 * F4.3 — testable CORE of approveContribution + materialization (no Supabase
 * import; the "use server" file implements ApprovePort with the caller's RLS
 * session — the approver is the object OWNER office or admin, so all object
 * writes run under owner rights per F4.0 §5; participants never gain direct
 * write access to quotation/reservation).
 *
 * Two-phase flow (F4.0 §5): (1) approve via optimistic lock → (2) materialize →
 * on materialization failure: COMPENSATING RETURN to in_progress with reason
 * "materialization failed: <reason>" (a transition the 0059 DB guard always
 * allows to the owner/admin), then a clear user-facing error.
 */
import { mapContributionDbError, CONFLICT_MSG, type PortError } from "./contributionActionsCore";
import { mergeSalesProgram, buildFinalDayOps } from "./materialize";
import type { ContributionObjectType, ContributionStage } from "./contributionTypes";

export interface ApproveContributionRow {
  objectType: ContributionObjectType;
  objectId: string;
  stage: ContributionStage;
  officeId: string;
  status: string;
  days: unknown;
}

export interface ApprovePort {
  getContribution(id: string): Promise<{ row: ApproveContributionRow | null; error: PortError | null }>;
  /** UPDATE … WHERE id = $1 AND updated_at = $2 (same lock as F4.2). */
  updateWithLock(id: string, expectedUpdatedAt: string, patch: Record<string, unknown>): Promise<{ rows: number; error: PortError | null }>;
  /** Lock-free update — used ONLY for the compensating return. */
  updateById(id: string, patch: Record<string, unknown>): Promise<{ rows: number; error: PortError | null }>;
  getObjectSnapshot(objectType: ContributionObjectType, objectId: string): Promise<{ snapshot: unknown; found: boolean; error: PortError | null }>;
  /** Narrow write: the snapshot object with ONLY the program key replaced. */
  updateObjectSnapshot(objectType: ContributionObjectType, objectId: string, snapshot: Record<string, unknown>): Promise<{ rows: number; error: PortError | null }>;
  getFinalDays(reservationId: string): Promise<{ days: Array<{ id: string; day_no: number; office_id: string | null }>; error: PortError | null }>;
  /** Caller completes rows with tenant/reservation/created_by (server-side only). */
  insertFinalDays(reservationId: string, rows: Array<Record<string, unknown>>): Promise<{ error: PortError | null }>;
  updateFinalDay(id: string, patch: Record<string, unknown>): Promise<{ rows: number; error: PortError | null }>;
}

async function materialize(port: ApprovePort, row: ApproveContributionRow): Promise<void> {
  if (row.stage === "sales") {
    const snap = await port.getObjectSnapshot(row.objectType, row.objectId);
    if (snap.error) throw mapContributionDbError(snap.error);
    if (!snap.found) throw new Error("The target object is not accessible for materialization.");
    const snapObj: Record<string, unknown> =
      snap.snapshot && typeof snap.snapshot === "object" && !Array.isArray(snap.snapshot)
        ? { ...(snap.snapshot as Record<string, unknown>) }
        : {};
    // ONLY the program key is replaced; results/tiers/fx/markup and every other
    // snapshot key pass through untouched (pinned by tests).
    snapObj.program = mergeSalesProgram(snapObj.program, row.days, row.officeId);
    const upd = await port.updateObjectSnapshot(row.objectType, row.objectId, snapObj);
    if (upd.error) throw mapContributionDbError(upd.error);
    if (upd.rows === 0) throw new Error("No write access to the target object.");
    return;
  }
  // final → itinerary_day upserts (reservations only)
  const got = await port.getFinalDays(row.objectId);
  if (got.error) throw mapContributionDbError(got.error);
  const ops = buildFinalDayOps(row.days, row.officeId, got.days);
  for (const u of ops.updates) {
    const r = await port.updateFinalDay(u.id, u.patch);
    if (r.error) throw mapContributionDbError(r.error);
    if (r.rows === 0) throw new Error(`No write access to day row ${u.id}.`);
  }
  if (ops.inserts.length > 0) {
    const r = await port.insertFinalDays(row.objectId, ops.inserts);
    if (r.error) throw mapContributionDbError(r.error);
  }
}

export async function approveContributionCore(
  port: ApprovePort, contributionId: string, expectedUpdatedAt: string,
): Promise<void> {
  if (!contributionId) throw new Error("Missing contribution id.");
  if (!expectedUpdatedAt) throw new Error("Missing optimistic-lock token (expectedUpdatedAt).");

  const got = await port.getContribution(contributionId);
  if (got.error) throw mapContributionDbError(got.error);
  if (!got.row) throw new Error("Contribution not found or not accessible.");
  const row = got.row;

  // early friendly checks (the DB guard enforces all of this anyway)
  if (row.status !== "ready") throw new Error(`Only ready parts can be approved (current status: ${row.status}).`);
  if (row.stage === "final" && row.objectType !== "reservation") {
    throw new Error("Final-stage parts apply to reservations only.");
  }

  // phase 1: approve under the optimistic lock — stale token = nothing happened
  const appr = await port.updateWithLock(contributionId, expectedUpdatedAt, { status: "approved" });
  if (appr.error) throw mapContributionDbError(appr.error);
  if (appr.rows === 0) throw new Error(CONFLICT_MSG);

  // phase 2: materialize; on failure → compensating return + clear error
  try {
    await materialize(port, row);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    const comp = await port.updateById(contributionId, {
      status: "in_progress",
      returned_reason: `materialization failed: ${reason}`.slice(0, 500),
    });
    if (comp.error || comp.rows === 0) {
      throw new Error(
        `Approve failed during materialization (${reason}) AND the automatic return also failed` +
        ` (${comp.error?.message ?? "no rows updated"}) — the part is stuck in 'approved'; please return it manually.`,
      );
    }
    throw new Error(`Approve was rolled back: ${reason}`);
  }
}
