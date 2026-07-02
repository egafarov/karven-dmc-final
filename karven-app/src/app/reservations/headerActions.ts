"use server";

// P0-2: save the operational-header fields (route, arrival/departure flights)
// into the reservation snapshot (JSONB). No schema change, no migration.
//
// Safety: the whole snapshot is NEVER accepted from the client — the latest
// snapshot is re-read server-side and only the three capped/trimmed string
// fields are merged into it (mergeHeaderIntoSnapshot, unit-tested to preserve
// all existing keys). RLS scopes which reservations the user may update; the
// update is additionally rejected for cancelled/archived reservations.

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { mergeHeaderIntoSnapshot, type HeaderFieldsPatch } from "@/lib/reservation/header";

export async function updateHeaderFields(reservationId: string, patch: HeaderFieldsPatch): Promise<void> {
  const { supabase } = await actionContext(); // authenticated client; RLS enforces tenant/office scope

  const { data: r, error } = await supabase
    .from("reservation").select("id, status, snapshot").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  if (!r) throw new Error("Not found or not permitted.");
  if (r.status === "cancelled" || r.status === "archived") {
    throw new Error("Header fields cannot be edited on a cancelled or archived reservation.");
  }

  // accept only the three known string fields — anything else in the patch is ignored
  const clean: HeaderFieldsPatch = {};
  if ("route" in patch) clean.route = patch.route;
  if ("flightsArrival" in patch) clean.flightsArrival = patch.flightsArrival;
  if ("flightsDeparture" in patch) clean.flightsDeparture = patch.flightsDeparture;

  const merged = mergeHeaderIntoSnapshot(r.snapshot, clean);
  const { data: upd, error: eu } = await supabase
    .from("reservation").update({ snapshot: merged }).eq("id", reservationId).select("id");
  if (eu) throw new Error(eu.message);
  if (!upd?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
