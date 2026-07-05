"use client";

/**
 * F5.3 — the ONLY binding point between the participant editor and the real
 * F4.2 actions. ONLY saveContributionDraft + markContributionReady are bound;
 * approve / read-view / request / return / delete are NOT part of this surface.
 * NOT imported by any page/route/navigation (deployment guard F4.0 §10).
 */
import { saveContributionDraft, markContributionReady } from "../../app/itinerary-contributions/actions";
import { ParticipantContributionEditor, type ParticipantContributionEditorProps } from "./ParticipantContributionEditor";
import type { ParticipantEditorActions } from "./participantEditorLogic";

const boundActions: ParticipantEditorActions = {
  saveContributionDraft,
  markContributionReady,
};

export function ConnectedParticipantContributionEditor(props: Omit<ParticipantContributionEditorProps, "actions">) {
  return <ParticipantContributionEditor {...props} actions={boundActions} />;
}
