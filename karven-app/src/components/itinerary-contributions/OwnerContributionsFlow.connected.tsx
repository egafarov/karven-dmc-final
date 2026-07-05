"use client";

/**
 * F5.2/F5.5 — the ONLY binding point between the owner flow UI and the real
 * F4 server actions (request/return/delete + approve). This wrapper is NOT
 * imported by any page/route/navigation (deployment guard F4.0 §10); page
 * wiring is a future F5.x/feature-gate decision.
 */
import {
  requestContribution, returnContribution, deleteContributionRequest, approveContribution,
} from "../../app/itinerary-contributions/actions";
import { OwnerContributionsFlow, type OwnerContributionsFlowProps } from "./OwnerContributionsFlow";
import type { OwnerFlowActions } from "./ownerFlowLogic";

const boundActions: OwnerFlowActions = {
  requestContribution,
  returnContribution,
  deleteContributionRequest,
  approveContribution,
};

export function ConnectedOwnerContributionsFlow(props: Omit<OwnerContributionsFlowProps, "actions">) {
  return <OwnerContributionsFlow {...props} actions={boundActions} />;
}
