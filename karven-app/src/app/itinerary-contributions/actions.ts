"use server";

/**
 * F4.2 — server actions for multi-office itinerary contributions.
 * Thin wrappers over lib/itinerary/contributionActionsCore (testable core):
 * actionContext() session (user RLS — NEVER service role) + narrow write port.
 *
 * IMPLEMENTED (F4.2): request / saveDraft / markReady / return / deleteRequest.
 * IMPLEMENTED (F4.3): approveContribution + on-approve materialization (sales:
 * merge into snapshot.program; final: itinerary_day upserts) with compensating
 * return on failure — all under the approver's (owner/admin) RLS session.
 * IMPLEMENTED (F4.4): getItineraryReadview via the SECURITY DEFINER RPC
 * get_itinerary_readview ONLY (no direct object selects) + a local output
 * money-key safety guard. F4 app layer is code-complete; UI arrives in F5.
 *
 * NOT wired into any UI/route/navigation — unreachable from existing flows.
 * HARD DEPLOYMENT GUARD (F4.0 §10): production does NOT have migration 0059;
 * this code must not be pushed/deployed to production until the 0059 X-pack
 * is applied or the feature is safely gated.
 */

import { actionContext } from "@/lib/supabase/actionContext";
import {
  type ContributionWritePort,
  requestContributionCore, saveContributionDraftCore, markContributionReadyCore,
  returnContributionCore, deleteContributionRequestCore,
  type RequestContributionInput,
} from "@/lib/itinerary/contributionActionsCore";
import { getItineraryReadviewCore, type ReadviewPort } from "@/lib/itinerary/contributionReadviewCore";
import {
  approveContributionCore, type ApprovePort, type ApproveContributionRow,
} from "@/lib/itinerary/contributionApproveCore";
import type { ContributionContent, ContributionObjectType } from "@/lib/itinerary/contributionTypes";

const TABLE = "itinerary_contribution";

/** Write port over the CALLER's RLS session (0059 policies + guard trigger stay
 *  the final authority). `.select("id")` after write returns the affected rows
 *  so the optimistic lock can detect 0-row conflicts. */
function makePort(supabase: Awaited<ReturnType<typeof actionContext>>["supabase"]): ContributionWritePort {
  return {
    async insert(row) {
      const { error } = await supabase.from(TABLE).insert(row);
      return { error: error ? { code: error.code, message: error.message } : null };
    },
    async updateWithLock(id, expectedUpdatedAt, patch) {
      const { data, error } = await supabase.from(TABLE)
        .update(patch).eq("id", id).eq("updated_at", expectedUpdatedAt).select("id");
      return { rows: data?.length ?? 0, error: error ? { code: error.code, message: error.message } : null };
    },
    async deleteById(id) {
      const { data, error } = await supabase.from(TABLE).delete().eq("id", id).select("id");
      return { rows: data?.length ?? 0, error: error ? { code: error.code, message: error.message } : null };
    },
  };
}

/** Owner/admin requests a part from an office (status starts as 'requested';
 *  tenant_id from the server context only; system metadata is DB-forced). */
export async function requestContribution(input: RequestContributionInput): Promise<void> {
  const { supabase, tenantId } = await actionContext();
  await requestContributionCore(makePort(supabase), tenantId, input);
}

/** Participant/admin saves draft content (days/note ONLY; optimistic-locked;
 *  money-key + array-shape guards run BEFORE the DB write). */
export async function saveContributionDraft(
  contributionId: string, content: ContributionContent, expectedUpdatedAt: string,
): Promise<void> {
  const { supabase } = await actionContext();
  await saveContributionDraftCore(makePort(supabase), contributionId, content, expectedUpdatedAt);
}

/** Participant/admin marks the part ready (ready_by/at are DB-set, never client). */
export async function markContributionReady(
  contributionId: string, expectedUpdatedAt: string,
): Promise<void> {
  const { supabase } = await actionContext();
  await markContributionReadyCore(makePort(supabase), contributionId, expectedUpdatedAt);
}

/** Owner/admin returns a part to in_progress with a mandatory reason. */
export async function returnContribution(
  contributionId: string, reason: string, expectedUpdatedAt: string,
): Promise<void> {
  const { supabase } = await actionContext();
  await returnContributionCore(makePort(supabase), contributionId, reason, expectedUpdatedAt);
}

/** Owner/admin deletes an untouched request (requested-only; RLS/guard enforced). */
export async function deleteContributionRequest(contributionId: string): Promise<void> {
  const { supabase } = await actionContext();
  await deleteContributionRequestCore(makePort(supabase), contributionId);
}

/** Approve port over the APPROVER's RLS session: object writes require the
 *  owner-office/admin rights the RLS already grants (participants can never
 *  reach this — the 0059 guard rejects their approve before materialization). */
function makeApprovePort(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"],
  tenantId: string, userId: string,
): ApprovePort {
  const err = (e: { code?: string; message: string } | null) =>
    e ? { code: e.code, message: e.message } : null;
  return {
    async getContribution(id) {
      const { data, error } = await supabase.from(TABLE)
        .select("object_type, object_id, stage, office_id, status, days").eq("id", id).maybeSingle();
      if (error) return { row: null, error: err(error) };
      if (!data) return { row: null, error: null };
      const row: ApproveContributionRow = {
        objectType: data.object_type, objectId: data.object_id, stage: data.stage,
        officeId: data.office_id, status: data.status, days: data.days,
      };
      return { row, error: null };
    },
    async updateWithLock(id, expectedUpdatedAt, patch) {
      const { data, error } = await supabase.from(TABLE)
        .update(patch).eq("id", id).eq("updated_at", expectedUpdatedAt).select("id");
      return { rows: data?.length ?? 0, error: err(error) };
    },
    async updateById(id, patch) {
      const { data, error } = await supabase.from(TABLE).update(patch).eq("id", id).select("id");
      return { rows: data?.length ?? 0, error: err(error) };
    },
    async getObjectSnapshot(objectType, objectId) {
      const { data, error } = await supabase.from(objectType).select("snapshot").eq("id", objectId).maybeSingle();
      return { snapshot: data?.snapshot ?? null, found: !!data, error: err(error) };
    },
    async updateObjectSnapshot(objectType, objectId, snapshot) {
      const { data, error } = await supabase.from(objectType)
        .update({ snapshot }).eq("id", objectId).select("id");
      return { rows: data?.length ?? 0, error: err(error) };
    },
    async getFinalDays(reservationId) {
      const { data, error } = await supabase.from("itinerary_day")
        .select("id, day_no, office_id").eq("reservation_id", reservationId);
      return { days: data ?? [], error: err(error) };
    },
    async insertFinalDays(reservationId, rows) {
      const { error } = await supabase.from("itinerary_day").insert(
        rows.map((r) => ({ ...r, tenant_id: tenantId, reservation_id: reservationId, created_by: userId })),
      );
      return { error: err(error) };
    },
    async updateFinalDay(id, patch) {
      const { data, error } = await supabase.from("itinerary_day").update(patch).eq("id", id).select("id");
      return { rows: data?.length ?? 0, error: err(error) };
    },
  };
}

/** F4.3 — owner/admin approves a ready part and materializes it (sales: merge
 *  into snapshot.program; final: itinerary_day upserts). On materialization
 *  failure the part is auto-returned to in_progress with the failure reason. */
export async function approveContribution(
  contributionId: string, expectedUpdatedAt: string,
): Promise<void> {
  const { supabase, tenantId, userId } = await actionContext();
  await approveContributionCore(makeApprovePort(supabase, tenantId, userId), contributionId, expectedUpdatedAt);
}

/** F4.4 — whole-itinerary view via the SECURITY DEFINER RPC ONLY (tenant
 *  isolation and access rules live inside the RPC; tenant_id is never taken
 *  from the client). Returns null when access is denied; throws a safety
 *  error (payload withheld) if a forbidden money-like key ever appears. */
export async function getItineraryReadview(
  objectType: ContributionObjectType, objectId: string,
): Promise<unknown | null> {
  const { supabase } = await actionContext();
  const port: ReadviewPort = {
    async callReadview(t, id) {
      const { data, error } = await supabase.rpc("get_itinerary_readview", {
        p_object_type: t, p_object_id: id,
      });
      return { data: data ?? null, error: error ? { code: error.code, message: error.message } : null };
    },
  };
  return getItineraryReadviewCore(port, objectType, objectId);
}
