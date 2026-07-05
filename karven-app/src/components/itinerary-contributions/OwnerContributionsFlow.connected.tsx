"use client";

/**
 * F5.2 — the ONLY binding point between the owner flow UI and the real F4.2
 * server actions. This wrapper is NOT imported by any page/route/navigation
 * (deployment guard F4.0 §10); page wiring is a future F5.x/feature-gate
 * decision. The approve action is deliberately NOT bound here (F5.5).
 */
import {
  requestContribution, returnContribution, deleteContributionRequest,
} from "../../app/itinerary-contributions/actions";
import { OwnerContributionsFlow, type OwnerContributionsFlowProps } from "./OwnerContributionsFlow";
import type { OwnerFlowActions } from "./ownerFlowLogic";

const boundActions: OwnerFlowActions = {
  requestContribution,
  returnContribution,
  deleteContributionRequest,
};

export function ConnectedOwnerContributionsFlow(props: Omit<OwnerContributionsFlowProps, "actions">) {
  return <OwnerContributionsFlow {...props} actions={boundActions} />;
}
