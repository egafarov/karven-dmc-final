"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { nonNeg, clampPct, cap, oneOf } from "@/lib/validate";

// ── OPERATOR-SAFE FAILURE TEXT ────────────────────────────────────────────────────────────────
//
// Every failure in this file used to be `throw new Error(error.message)` — raw Postgres, PostgREST
// and Supabase text, verbatim, inside the Error. Today the screen does not print it: all three
// actions go through `wrapMoney`, which substitutes its own amber sentence. So this is not a live
// leak, and this slice does not claim to fix one. What it fixes is the loaded gun behind it: the
// raw text is still IN the Error, so the moment anyone re-wires one of these calls to the plain
// `wrap` (which prints `e.message`), or logs it to a surface an operator can see, a database
// message with table and column names is on screen. The sanitising belongs where the text is
// created, not in whichever wrapper happens to be reading it today.
//
// DENY BY DEFAULT, and here that is exact rather than a judgement call: migrations 0027 and 0047
// define optional_tour and the optional catalogues, and NEITHER CONTAINS A SINGLE `raise`. There
// are no authored database sentences for optionals to preserve — so anything arriving in a
// Supabase `error` is, without exception, machine text an operator cannot act on. It is replaced
// wholesale. No allow-list, no message sniffing, nothing to keep.
//
// DELIBERATELY NOT MARKED AS A REFUSAL. `d1aOptionalsLandmarks.test.ts` asserts twice that this
// file carries no refusal marker, recording the 2026-07-30 owner addendum: the production smoke
// could not get a thrown-Error marker through to a browser, so this block is amber BY CONSTRUCTION
// and cannot go red. That is the safe state and this slice keeps it. Marking these would promise a
// red "nothing was written" the app has never been observed to deliver.
// (Those two guards are plain source scans, so the marker's spelling is kept out of this comment
// on purpose — writing it here, even to explain the rule, is enough to trip them. The first draft
// of this comment did exactly that.)
//
// DELIBERATELY NOT the shared neutral database sentence from lib/ui/saveOutcome.ts either, for the
// same reason: that one opens "Nothing was written." Nothing in this file may promise that. A lost
// answer is exactly the case where it may be false, and an amber banner sitting over an Error that
// claims certainty is the false confidence this whole vocabulary exists to prevent.
// "could not CONFIRM", never "could not complete". Review changed this word and the distinction is
// the whole point of the sentence: "complete" tells the operator the change did not happen, which
// this path cannot know. Every failure here is amber precisely because the write may already have
// landed — so the wording has to leave that open and send them to look, not report a failure.
const OPTIONAL_SAVE_FAILED =
  "KARVEN could not confirm this change to the optional. Reload the page and check the Optional tours list before trying again.";

/** A Supabase/PostgREST error. The object is dropped entirely — see the note above. */
const dbFailure = (): Error => new Error(OPTIONAL_SAVE_FAILED);

/** Our OWN sentence for a write that matched no row: either the optional is gone, or this role
 *  may not touch it. Authored, short, actionable, and it names no table or column. It is
 *  constructed here and never passes through any database text. */
// "edit or remove", not "change": this sentence is thrown by BOTH updateOptional and
// deleteOptional, and "change it" reads as editing only — an operator who pressed ✕ would not
// recognise their own action in it.
const NOT_FOUND_OR_NOT_PERMITTED =
  "This optional could not be found, or your role may not edit or remove it. Reload the page to see the current list.";

const CHANNELS = ["on_site", "operator_sold"] as const;
export interface OptionalInput {
  name: string; channel?: string; price_pp?: number; cost_pp?: number; currency?: string;
  min_pax?: number; pax?: number; guide_pct?: number; tl_pct?: number; note?: string;
}

export async function addOptional(reservationId: string, input: OptionalInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw dbFailure();
  const { error: ei } = await supabase.from("optional_tour").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    name: cap(input.name, 200) || "Optional", channel: oneOf(input.channel, CHANNELS, "on_site"),
    price_pp: nonNeg(input.price_pp), cost_pp: nonNeg(input.cost_pp), currency: cap(input.currency, 8) || "USD",
    min_pax: nonNeg(input.min_pax), pax: nonNeg(input.pax),
    guide_pct: clampPct(input.guide_pct), tl_pct: clampPct(input.tl_pct), note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  if (ei) throw dbFailure();
  revalidatePath(`/reservations/${reservationId}`);
}

// sanitize a patch so an update can't write negatives / bad enums / unbounded text
function cleanOptional(patch: Record<string, unknown>): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  if ("name" in patch) c.name = cap(patch.name, 200) || "Optional";
  if ("channel" in patch) c.channel = oneOf(patch.channel, CHANNELS, "on_site");
  if ("price_pp" in patch) c.price_pp = nonNeg(patch.price_pp);
  if ("cost_pp" in patch) c.cost_pp = nonNeg(patch.cost_pp);
  if ("currency" in patch) c.currency = cap(patch.currency, 8) || "USD";
  if ("min_pax" in patch) c.min_pax = nonNeg(patch.min_pax);
  if ("pax" in patch) c.pax = nonNeg(patch.pax);
  if ("guide_pct" in patch) c.guide_pct = clampPct(patch.guide_pct);
  if ("tl_pct" in patch) c.tl_pct = clampPct(patch.tl_pct);
  if ("note" in patch) c.note = cap(patch.note, 1000) || null;
  return c;
}

export async function updateOptional(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const clean = cleanOptional(patch);
  const { data, error } = await supabase.from("optional_tour").update(clean).eq("id", id).select("id");
  if (error) throw dbFailure();
  if (!data?.length) throw new Error(NOT_FOUND_OR_NOT_PERMITTED);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteOptional(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("optional_tour").delete().eq("id", id).select("id");
  if (error) throw dbFailure();
  if (!data?.length) throw new Error(NOT_FOUND_OR_NOT_PERMITTED);
  revalidatePath(`/reservations/${reservationId}`);
}
