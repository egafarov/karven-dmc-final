// PFR-DD1 — THE TWO WRAPPERS AN ANSWERING SERVER ACTION NEEDS, IN ONE PLACE.
//
// An action that RETURNS its outcome (PR #137..#143) has two ways to throw anyway, and both of
// them land the operator right back on the framework's generic page text plus a `digest` — the
// exact defect the returned outcome exists to remove:
//
//   1. `actionContext()` throws for a signed-out or misconfigured session, BEFORE the action can
//      decide anything. Nothing has been written at that point, so the honest answer is a
//      deterministic refusal — not an exception.
//   2. `revalidatePath()` throws AFTER the write has committed. A cache hint that fails is not a
//      failed write; letting it escape would turn a completed change into an error message.
//
// This module is NOT a "use server" file, so it may export ordinary (non-action) functions — which
// is why it can be the shared home a "use server" file cannot be. `app/quote/actions.ts` still
// carries its own private copies of both, written before this home existed; unifying them means
// touching the file PR #142 and PR #143 exist to protect and is NAMED DEBT for the next slice that
// has business in there, not a drive-by edit from this one.

import { revalidatePath } from "next/cache";
import { actionContext } from "../supabase/actionContext";

/** The signed-in context, or `null` when it cannot be established. `null` means "decide nothing,
 *  refuse deterministically" — never "carry on without a context". */
export async function safeActionContext(): Promise<Awaited<ReturnType<typeof actionContext>> | null> {
  try {
    return await actionContext();
  } catch {
    return null;
  }
}

/** Best-effort cache invalidation. Every path is attempted even if an earlier one throws: a stale
 *  list is a cosmetic problem, and a committed write reported as a failure is not. */
export function safeRevalidate(...paths: readonly string[]): void {
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {
      /* the write is committed — a stale list is not a failure */
    }
  }
}
