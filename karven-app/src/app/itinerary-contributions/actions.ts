"use server";

/**
 * F4.1 — SKELETON server actions for multi-office itinerary contributions.
 *
 * DELIBERATELY NOT IMPLEMENTED: every action only throws. Real DB work arrives
 * in F4.2 (request/save/ready/return/delete) and F4.3 (approve + materialization)
 * per the approved F4.0 design. NOT imported by any UI/route/component — this
 * file is unreachable from existing flows.
 *
 * HARD DEPLOYMENT GUARD (F4.0 §10): production does NOT have migration 0059;
 * code depending on itinerary_contribution / get_itinerary_readview must not be
 * pushed/deployed to production until the 0059 X-pack is applied or the feature
 * is safely gated. This skeleton performs NO DB access at all.
 */

import type {
  ContributionObjectType, ContributionStage, ContributionContent,
} from "@/lib/itinerary/contributionTypes";

const DEFERRED = "F4.1 skeleton only — implementation deferred to F4.2/F4.3";

/** F4.2 — owner/admin creates a contribution request for an office (status=requested). */
export async function requestContribution(
  objectType: ContributionObjectType, objectId: string, stage: ContributionStage,
  officeId: string, note?: string | null,
): Promise<never> {
  void objectType; void objectId; void stage; void officeId; void note;
  throw new Error(DEFERRED);
}

/** F4.2 — participant/admin saves draft content (optimistic-locked by expectedUpdatedAt). */
export async function saveContributionDraft(
  contributionId: string, content: ContributionContent, expectedUpdatedAt: string,
): Promise<never> {
  void contributionId; void content; void expectedUpdatedAt;
  throw new Error(DEFERRED);
}

/** F4.2 — participant/admin marks their part ready (in_progress → ready). */
export async function markContributionReady(
  contributionId: string, expectedUpdatedAt: string,
): Promise<never> {
  void contributionId; void expectedUpdatedAt;
  throw new Error(DEFERRED);
}

/** F4.2 — owner/admin returns a part to in_progress with a mandatory reason. */
export async function returnContribution(
  contributionId: string, reason: string, expectedUpdatedAt: string,
): Promise<never> {
  void contributionId; void reason; void expectedUpdatedAt;
  throw new Error(DEFERRED);
}

/** F4.3 — owner/admin approves (ready → approved) + materializes (sales: merge into
 *  quotation.snapshot.program; final: upsert itinerary_day) under the OWNER's session. */
export async function approveContribution(
  contributionId: string, expectedUpdatedAt: string,
): Promise<never> {
  void contributionId; void expectedUpdatedAt;
  throw new Error(DEFERRED);
}

/** F4.4 — whole-itinerary view for participants via the SECURITY DEFINER RPC
 *  get_itinerary_readview ONLY (never a direct quotation/reservation select). */
export async function getItineraryReadview(
  objectType: ContributionObjectType, objectId: string,
): Promise<never> {
  void objectType; void objectId;
  throw new Error(DEFERRED);
}

/** F4.2 — owner/admin deletes an untouched request (status=requested only). */
export async function deleteContributionRequest(contributionId: string): Promise<never> {
  void contributionId;
  throw new Error(DEFERRED);
}
