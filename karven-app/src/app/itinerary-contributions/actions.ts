"use server";

/**
 * F4.2 — server actions for multi-office itinerary contributions.
 * Thin wrappers over lib/itinerary/contributionActionsCore (testable core):
 * actionContext() session (user RLS — NEVER service role) + narrow write port.
 *
 * IMPLEMENTED (F4.2): request / saveDraft / markReady / return / deleteRequest.
 * STILL DEFERRED: approveContribution + materialization (F4.3) and
 * getItineraryReadview integration (F4.4) — they only throw below.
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
  APPROVE_DEFERRED_MSG, READVIEW_DEFERRED_MSG,
  type RequestContributionInput,
} from "@/lib/itinerary/contributionActionsCore";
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

/** F4.3 — approve + materialization (sales: merge into quotation.snapshot.program;
 *  final: upsert itinerary_day) — DELIBERATELY NOT IMPLEMENTED YET. */
export async function approveContribution(
  contributionId: string, expectedUpdatedAt: string,
): Promise<never> {
  void contributionId; void expectedUpdatedAt;
  throw new Error(APPROVE_DEFERRED_MSG);
}

/** F4.4 — whole-itinerary view via the get_itinerary_readview RPC ONLY —
 *  DELIBERATELY NOT IMPLEMENTED YET. */
export async function getItineraryReadview(
  objectType: ContributionObjectType, objectId: string,
): Promise<never> {
  void objectType; void objectId;
  throw new Error(READVIEW_DEFERRED_MSG);
}
