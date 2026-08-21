"use server";

// CC-26 — COST-LINE SAVE FEEDBACK. This is a money screen, and until now every failure on it
// looked the same: red, with whatever text came back — including raw Postgres/PostgREST sentences.
// Two things are wrong with that. A refusal and a lost answer are not the same event, and an
// operator who reads "the save failed" on a lost answer presses the button again, which is how a
// second cost line lands on a reservation.
//
// So each authored refusal below is MARKED with `refuse` (see lib/ui/saveOutcome.ts). The marker
// proves two things at once: the request reached the server, AND the server decided not to write.
// Anything WITHOUT it is shown as amber "may have completed, go and look" rather than a confident
// red failure. `unconfirmed` is the default on purpose: misreading a refusal as unconfirmed costs
// one refresh, misreading a lost answer as a refusal costs a duplicate money row.
//
// A DATABASE error is NOT automatically a refusal, and this is the subtlety that makes the whole
// mechanism worth having — see dbFailure() below. supabase-js returns transport failures in the
// same `error` field as constraint violations, so "we got an error object" says nothing about
// whether the write landed. The Postgres/PostgREST CODE is what separates a decision from a lost
// answer, and only our own `raise` sentences are ever shown to an operator.
//
// `revalidatePath` is gone from the cost-line and commission mutations, following the pattern
// serviceLineActions.ts adopted in W3-004-A. It does NOT fix the 503s (heavy `force-dynamic`
// renders are the likely cause and lightening them is a later slice) — what it removes is the
// COUPLING that put one of those fragile renders between a committed write and its "ok". The
// client already calls `router.refresh()` in a `finally`, so the screen still updates.
//
// setOptionReleaseDate is DELIBERATELY UNTOUCHED by CC-26. It is the reservation-level twin of the
// per-hold deadline, not a cost line: it belongs to the hold slice, its refusal text and its two
// revalidatePath calls are pinned by s3e2StructuralGuard, and nothing in this ticket proves a
// change to it is safe. Business rules are untouched everywhere: canEditMoney, the correction- and
// adjustment-reason requirements, the linked-service-line delete prohibition and the archive/phase
// guards all still refuse exactly what they refused before — only the WORDS and the TONE changed.

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { canEditMoney, tourStarted } from "@/lib/reservation/phase";
import { operationalToday } from "@/lib/time/operationalDay";
import { isDirectReservation } from "@/lib/reservation/direct";
import { nonNeg, cap, oneOf } from "@/lib/validate";
import { assertHoldAction, parseHoldDate } from "@/lib/reservation/holdGuards";
import { type DraftCostLinesResult } from "@/lib/reservation/draftCostLinesResult";
// PFR-AC2 — the pure rules a drafted cost line is built from. They live outside this "use server"
// module so the arithmetic on a money screen is EXECUTED in tests instead of matched as a string.
// PFR-AC2 ADDENDUM (Revisor MINOR-1) — the LOOP followed the arithmetic out. What is left here is
// only what a server action can do: read the reservation, probe for existing lines, insert, and
// classify the driver's answer. Which rows exist for a given snapshot and scope is now a pure
// function that tests CALL.
import {
  type DraftCostScope, type DraftSnapshot, buildCostCandidates,
  withoutFilledCategories, draftDecisionKind, skippedCandidateCount,
} from "@/lib/reservation/draftCostRows";
import { refuse, asRefusal } from "@/lib/ui/saveOutcome";
// A-008 MONEY-01 — the refusal vocabulary and the code/no-code discriminator moved to a PURE
// module so the tests CALL the rule instead of matching it as a string, and so a decided refusal
// can be RETURNED. See lib/reservation/costWriteOutcome.ts for why both halves matter.
import { type SaveResult, saved } from "@/lib/ui/saveResult";
import {
  type CostRefusal, type DriverError, deny,
  classifyWriteError, classifyPreCheckError, contextRefusalText,
  COST_NOT_FOUND, TOUR_STARTED_MONEY, ARCHIVED_ADJUSTMENT, CORRECTION_REASON_REQUIRED,
  LINKED_SERVICE_LINE, COST_LOST_ANSWER,
} from "@/lib/reservation/costWriteOutcome";

/** `actionContext` refuses deterministically ("Not signed in.", "…no office assigned…") and writes
 *  nothing, so those sentences must reach the screen MARKED — unmarked they would arrive as amber
 *  "may have completed", which is false and hides a cause the operator can act on. Marked HERE and
 *  not at its definition: every other screen in the app also calls actionContext and prints
 *  `e.message` raw, so the marker must not leak into all of them. Same reasoning, same shape as
 *  serviceLineActions.saveContext. */
const saveContext = () => actionContext().catch((e) => { throw asRefusal(e); });

/* ── A-008 MONEY-01: THE ANSWERING SHAPE ──────────────────────────────────────────────────────
 * Every helper below returns a refusal instead of throwing one, and every converted action
 * propagates it. The pattern is uniform on purpose: `const x = await guard(); if (!x.ok) return x;`
 * reads the same at all six call sites, so a missing propagation is visible by eye.
 *
 * `saveContext` above is UNCHANGED and still throws, because `createDefaultCostLines` and
 * `setOptionReleaseDate` still use it. The converted six use `moneyContext` instead. */

type Ctx = Awaited<ReturnType<typeof actionContext>>;

/** Who is asking, or the authored reason we cannot say. Read on the SERVER, where the throw from
 *  `actionContext` crosses no boundary and its words are still intact. */
async function moneyContext(): Promise<{ ok: true; ctx: Ctx } | CostRefusal> {
  try { return { ok: true, ctx: await actionContext() }; }
  catch (e) { return deny("NOT_PERMITTED", contextRefusalText(e)); }
}

/** The lost answer: thrown, unmarked, on purpose. See costWriteOutcome for the full reasoning —
 *  in one line, "we do not know" is not a decision and must never be reported as one. */
const lostAnswer = (): Error => new Error(COST_LOST_ANSWER);

/** Turn a driver error into the right OUTCOME. This is the load-bearing distinction of CC-26 and
 *  it is NOT "did we get an error object".
 *
 *  supabase-js does not throw on transport failure — `shouldThrowOnError` is false by default, so
 *  postgrest-js RETURNS a dropped socket, an aborted request or a non-JSON 5xx from the gateway in
 *  the very same `error` field a constraint violation arrives in. Writes are never auto-retried, so
 *  the write MAY ALREADY HAVE COMMITTED when one of those appears. Marking every `error` as a
 *  refusal would therefore promise "nothing was written" on exactly the failure the amber tone was
 *  built for, and the operator, told to try again, would add a second cost line.
 *
 *  The discriminator is the CODE. A real Postgres/PostgREST decision always carries one (23505,
 *  42501, P0001, PGRST116…); the transport paths above carry none. So:
 *    code present → a decision → MARKED, red, "nothing was written" is true.
 *    code absent  → we never got an answer → UNMARKED, amber, "go and look before retrying".
 *
 *  And the TEXT is deny-by-default: a message list can only ever name the leaks somebody already
 *  thought of — `numeric field overflow` and `canceling statement due to statement timeout` are
 *  both reachable from this screen and neither is in DB_INTERNAL_SIGNS. So only the codes under
 *  which KARVEN raises its OWN operator sentences are allowed through the sanitiser.
 *
 *  Those codes were READ OUT OF THE MIGRATIONS, not assumed — and there are two, not one:
 *    P0001  a bare `raise exception` — 0039's correction-reason and not-found sentences;
 *    23514  `raise … using errcode = 'check_violation'` — which is how 0037's ARCHIVED FINANCIAL
 *           LOCK and 0073's service-line guards chose to raise.
 *  Allowing only P0001 (the first version of this) silenced 0037 entirely: Finance correcting a
 *  cost on an archived reservation was told "check the values and try again" — a loop no value
 *  change can leave — instead of "add an adjustment/correction entry instead of editing", which is
 *  the one instruction that works. Trust the migrations, not the shape they were expected to have.
 *
 *  Allow-listing 23514 does NOT open the door the sign list already closes: a genuine CHECK
 *  violation still carries 'violates check constraint' / 'relation "', both of which
 *  safeDatabaseMessage redacts. Only our authored sentences survive the round trip.
 *
 *  A-008 MONEY-01 — ALL OF THE ABOVE now lives in lib/reservation/costWriteOutcome, where a test
 *  can CALL it instead of matching it as a string. The two wrappers below are what remains here:
 *  the THROWING forms that `createDefaultCostLines` still needs, because that action keeps its own
 *  `DraftCostLinesResult` contract and has a second caller outside this screen (quote/actions.ts),
 *  which makes converting it a separate slice. They DELEGATE — there is exactly one copy of the
 *  code/no-code discriminator in the repo, and a second copy of a money rule is how the wrong one
 *  gets edited six months from now. */

/** Coded → a decision, marked. Codeless → a lost answer, unmarked and amber. */
function dbFailure(err: DriverError | null | undefined): Error {
  const decided = classifyWriteError(err);
  return decided ? new Error(refuse(decided.message)) : lostAnswer();
}

/** A read that runs BEFORE any write on the same path. Its failure means the write was never
 *  attempted, so "nothing was written" is unconditionally true and it is ALWAYS a refusal — code or
 *  no code. Routing these through dbFailure told the operator a delete "may already be gone" when
 *  the DELETE had never been issued, and an insert "may already be on the reservation" when nothing
 *  had been inserted. On a money screen a false maybe is not a harmless one. */
const preCheckFailure = (err: DriverError | null | undefined): Error =>
  new Error(refuse(classifyPreCheckError(err).message));

const COST_CATS = ["hotel", "transport", "restaurant", "guide", "entrance", "penalty", "other"] as const;
const COST_STATUS = ["pending", "confirmed", "cancelled"] as const;
const COMM_SOURCES = ["restaurant", "shop", "guide", "transport", "partner_penalty", "other"] as const;
const COMM_STATUS = ["expected", "received", "cancelled"] as const;

/** Decision: cost / selling-price lines are editable by ANY staff BEFORE the tour starts, but
 *  only by Finance/Master/Admin AFTER it starts. Rule logic lives in lib/reservation/phase.ts.
 *
 *  A-008 MONEY-01 — this was `assertCanEditMoney`, which THREW both refusals. All six of its
 *  callers now need them RETURNED, and it had no caller left that wanted a throw, so it became
 *  this: same reservation read, same `operationalToday()`, same `canEditMoney` with the same
 *  arguments, same order, same two sentences. Only the transport moved. The throwing twin was
 *  not kept beside it — two copies of a money rule is how the wrong one gets edited.
 *
 *  Both refusals are decisions taken BEFORE any write, so "nothing was written" is unconditionally
 *  true for both, which is exactly what a returned refusal is allowed to promise.
 *
 *  PACK-D, unchanged: "has the tour started?" is a business-DAY question and the day is Baku's.
 *  This once asked UTC, so for four hours each night it answered differently from the invoice
 *  screen — the same reservation editable in one place and locked in another. */
async function checkCanEditMoney(
  supabase: Ctx["supabase"], role: string, reservationId: string,
): Promise<{ ok: true; status: string; started: boolean; direct: boolean } | CostRefusal> {
  const { data: r } = await supabase.from("reservation").select("start_date, status, quotation_id").eq("id", reservationId).single();
  if (!r) return deny("NOT_PERMITTED", COST_NOT_FOUND);
  const today = operationalToday();
  if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))
    return deny("NOT_PERMITTED", TOUR_STARTED_MONEY);
  return {
    ok: true,
    status: r.status as string,
    started: tourStarted(r.status as string, r.start_date as string | null, today),
    direct: isDirectReservation(r),
  };
}

/** A non-empty reason is required when adding adjustment entries to an ARCHIVED reservation — the
 *  only financial change archived bookings allow (migration 0037). `null` means no objection.
 *
 *  A-008 MONEY-01 — was `assertAdjustmentReason`, which threw. Same condition, same sentence,
 *  returned instead; and like the phase gate above, the throwing twin was not kept.
 *
 *  The sentence itself lives in costWriteOutcome and must not name a control that does not exist:
 *  neither Add form on this screen carries a note field, so "fill the note" sent the operator
 *  hunting for a box that is not there and then pressing Add again. It fires for EVERY role, so
 *  it must not tell one of those roles to ask itself. */
function checkAdjustmentReason(status: string, reason: string | null | undefined): CostRefusal | null {
  return status === "archived" && !(reason && reason.trim())
    ? deny("INVALID_INPUT", ARCHIVED_ADJUSTMENT)
    : null;
}

/** Post-start (and non-archived) financial corrections require a reason, which is recorded in
 *  audit_log.reason via the correction RPC. Returns true when the RPC path was used. */
function needsCorrectionReason(started: boolean, status: string): boolean {
  return started && status !== "archived";
}

/** Auto-draft cost lines from the reservation's frozen snapshot (idempotent — only if none yet).
 *
 *  PFR-E1-D: answers WHICH decision it reached. It used to return a bare count, and returned 0 both
 *  when the idempotency guard fired and when the snapshot built no rows — so the screen printed
 *  "Cost lines already exist" at an operator whose cost sheet was empty. Only this function knows
 *  which branch ran, so only this function can say. The three answers, their wording and the proof
 *  that the mapping is total live in lib/reservation/draftCostLinesResult.ts. */
export async function createDefaultCostLines(reservationId: string, scope: DraftCostScope = "all"): Promise<DraftCostLinesResult> {
  const { supabase, userId } = await saveContext();
  const { data: r, error } = await supabase
    .from("reservation").select("tenant_id, office_id, snapshot").eq("id", reservationId).single();
  if (error) throw preCheckFailure(error);

  // FAIL CLOSED on the idempotency probe. A null/undefined read result must NEVER be read as "no
  // cost lines yet" — a transient error there used to seed the WHOLE default sheet a second time,
  // doubling every drafted amount. holdActions.createDefaultHolds fails closed for this exact
  // reason; this is the cost-sheet twin of that rule, and it is unchanged by PFR-AC2.
  //
  // PFR-AC2 changed WHAT the probe reads, not how it fails. It used to be a bare count, because
  // "any line at all" meant "refuse". Conversion now pre-fills the HOTEL rows, so a bare count
  // would refuse the very button that drafts the rest and leave the operator typing every meal by
  // hand. The probe therefore reads the CATEGORIES already present, and the pure top-up rule in
  // lib/reservation/draftCostRows drops the candidates those categories already cover.
  const { data: have, error: ec } = await supabase.from("reservation_cost").select("category").eq("reservation_id", reservationId);
  if (ec) throw preCheckFailure(ec);
  const filled = (have ?? []).map((x) => String((x as { category?: unknown }).category ?? ""));

  // WHICH ROWS EXIST FOR THIS SNAPSHOT AND THIS SCOPE is a pure question, so it is answered by a
  // pure function that tests can CALL — hotel rows always, service rows only for the manual
  // button's full scope. The ids come from the RESERVATION row read above, never from the
  // signed-in user, so a drafted line cannot land on another office's books.
  const candidates = buildCostCandidates(
    (r.snapshot ?? {}) as DraftSnapshot,
    { tenantId: r.tenant_id, officeId: r.office_id, reservationId, userId },
    scope,
  );

  const rows = withoutFilledCategories(candidates, filled);
  // The two no-write exits sit BEFORE the insert, which is what keeps `seeded` incapable of
  // carrying a zero: every path that reaches the return below has inserted at least one row. The
  // two of them are still genuinely different answers — nothing to build, versus already built.
  const decided = draftDecisionKind(candidates.length, rows.length);
  if (decided === "no_cost_lines_to_draft") return { kind: "no_cost_lines_to_draft" };
  if (decided === "already_has_cost_lines") return { kind: "already_has_cost_lines" };
  const { error: ei } = await supabase.from("reservation_cost").insert(rows);
  if (ei) throw dbFailure(ei);
  // Revisor MINOR-3 — the answer carries what was DROPPED as well as what was written. A top-up
  // run that silently skipped four restaurant lines used to be indistinguishable from one that had
  // four fewer to draft, and on a cost sheet the operator's next move differs completely between
  // the two: check the rows you already have, or go and add the missing service by hand.
  return { kind: "seeded", count: rows.length, skipped: skippedCandidateCount(candidates.length, rows.length) };
}

export interface CostLineInput { supplierId?: string | null; officeId?: string | null; category?: string; description: string; amount: number; currency?: string; status?: string; costDate?: string | null; note?: string }
export async function addCostLine(reservationId: string, input: CostLineInput): Promise<SaveResult> {
  const gate = await moneyContext();
  if (!gate.ok) return gate;
  const { supabase, userId, role } = gate.ctx;
  const money = await checkCanEditMoney(supabase, role, reservationId);
  if (!money.ok) return money;
  const adjustment = checkAdjustmentReason(money.status, input.note);
  if (adjustment) return adjustment;
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) return classifyPreCheckError(error);
  const { error: ei } = await supabase.from("reservation_cost").insert({
    tenant_id: r.tenant_id, office_id: input.officeId || r.office_id, reservation_id: reservationId,
    supplier_id: input.supplierId || null, category: oneOf(input.category, COST_CATS, "other"),
    description: cap(input.description, 300) || "Cost", amount: nonNeg(input.amount), expected_amount: nonNeg(input.amount),
    currency: cap(input.currency, 8) || "USD", status: oneOf(input.status, COST_STATUS, "pending"), cost_date: input.costDate || null, note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  // The write itself: a coded answer is a decision we may return, a codeless one is a lost answer
  // we must throw. The same two lines close every converted action below.
  if (ei) { const decided = classifyWriteError(ei); if (decided) return decided; throw lostAnswer(); }
  return saved(undefined);
}

export async function updateCostLine(id: string, reservationId: string, patch: Record<string, unknown>, reason?: string): Promise<SaveResult> {
  const gate = await moneyContext();
  if (!gate.ok) return gate;
  const { supabase, role } = gate.ctx;
  const money = await checkCanEditMoney(supabase, role, reservationId);
  if (!money.ok) return money;
  const { status, started } = money;
  const clean: Record<string, unknown> = {};
  if ("supplier_id" in patch) clean.supplier_id = patch.supplier_id;
  if ("office_id" in patch) clean.office_id = patch.office_id;
  if ("category" in patch) clean.category = oneOf(patch.category, COST_CATS, "other");
  if ("description" in patch) clean.description = cap(patch.description, 300) || "Cost";
  if ("amount" in patch) clean.amount = nonNeg(patch.amount);
  if ("expected_amount" in patch) clean.expected_amount = nonNeg(patch.expected_amount);
  if ("currency" in patch) clean.currency = cap(patch.currency, 8) || "USD";
  if ("cost_date" in patch) clean.cost_date = patch.cost_date || null;
  if ("status" in patch) clean.status = oneOf(patch.status, COST_STATUS, "pending");
  if ("note" in patch) clean.note = cap(patch.note, 1000) || null;
  if ("variance_reason" in patch) clean.variance_reason = cap(patch.variance_reason, 40) || null;
  if (needsCorrectionReason(started, status)) {
    if (!reason || !reason.trim()) return deny("INVALID_INPUT", CORRECTION_REASON_REQUIRED);
    const { error } = await supabase.rpc("correct_reservation_cost", { p_id: id, p_patch: clean, p_reason: reason.trim().slice(0, 500) });
    // A CODED RPC error means the transaction rolled back — nothing was written, so it is a
    // refusal and retrying after a correction is safe. A CODELESS one is a lost answer: the
    // correction and its audit_log row may already be in, and it goes to amber for exactly that
    // reason. Claiming a rollback here unconditionally would invite a second correction and a
    // second audit entry.
    if (error) { const decided = classifyWriteError(error); if (decided) return decided; throw lostAnswer(); }
  } else {
    const { data, error } = await supabase.from("reservation_cost").update(clean).eq("id", id).select("id");
    if (error) { const decided = classifyWriteError(error); if (decided) return decided; throw lostAnswer(); }
    // Zero rows from a successful UPDATE = RLS filtered it out. A decision, not a lost answer.
    if (!data?.length) return deny("NOT_PERMITTED", COST_NOT_FOUND);
  }
  return saved(undefined);
}

export async function deleteCostLine(id: string, reservationId: string): Promise<SaveResult> {
  const gate = await moneyContext();
  if (!gate.ok) return gate;
  const { supabase, role } = gate.ctx;
  const money = await checkCanEditMoney(supabase, role, reservationId);
  if (!money.ok) return money;
  const { direct } = money;
  // Direct-reservation service lines OWN their linked cost row (0073): it must be cancelled
  // through the service line, never hard-deleted underneath it (sell/cost would desync).
  // The DB also enforces this via cost_line_id ON DELETE RESTRICT — this check just gives a
  // clear message instead of a raw FK error. Guarded by isDirectReservation so QUOTE-based
  // deletions issue ZERO extra queries and never depend on the 0073 table existing.
  if (direct) {
    const { data: linked, error: el } = await supabase
      .from("reservation_service_line").select("id").eq("cost_line_id", id).limit(1);
    // A failed PRE-CHECK read aborts before the delete, so nothing was written and retrying is
    // safe — which is exactly what `refused` promises. preCheckFailure, NOT dbFailure: a codeless
    // failure here would otherwise have told the operator the line "may already be gone" when the
    // DELETE below had never been issued at all.
    if (el) return classifyPreCheckError(el);
    // Same verb and same WHERE as the tooltip on the disabled ✕ (ReservationDetailClient) — two
    // wordings for one rule is how an operator concludes they are two different rules.
    if (linked?.length) return deny("NOT_PERMITTED", LINKED_SERVICE_LINE);
  }
  const { data, error } = await supabase.from("reservation_cost").delete().eq("id", id).select("id");
  if (error) { const decided = classifyWriteError(error); if (decided) return decided; throw lostAnswer(); }
  if (!data?.length) return deny("NOT_PERMITTED", COST_NOT_FOUND);
  return saved(undefined);
}

/* ---- commissions (operational income) ---- */
export interface CommissionInput { source?: string; description: string; amount: number; currency?: string; status?: string; note?: string }
export async function addCommission(reservationId: string, input: CommissionInput): Promise<SaveResult> {
  const gate = await moneyContext();
  if (!gate.ok) return gate;
  const { supabase, userId, role } = gate.ctx;
  const money = await checkCanEditMoney(supabase, role, reservationId);
  if (!money.ok) return money;
  const adjustment = checkAdjustmentReason(money.status, input.note);
  if (adjustment) return adjustment;
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) return classifyPreCheckError(error);
  const { error: ei } = await supabase.from("reservation_commission").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    source: oneOf(input.source, COMM_SOURCES, "other"), description: cap(input.description, 300) || "Commission",
    amount: nonNeg(input.amount), currency: cap(input.currency, 8) || "USD", status: oneOf(input.status, COMM_STATUS, "expected"), note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  if (ei) { const decided = classifyWriteError(ei); if (decided) return decided; throw lostAnswer(); }
  return saved(undefined);
}
export async function updateCommission(id: string, reservationId: string, patch: Record<string, unknown>, reason?: string): Promise<SaveResult> {
  const gate = await moneyContext();
  if (!gate.ok) return gate;
  const { supabase, role } = gate.ctx;
  const money = await checkCanEditMoney(supabase, role, reservationId);
  if (!money.ok) return money;
  const { status, started } = money;
  const clean: Record<string, unknown> = {};
  if ("source" in patch) clean.source = oneOf(patch.source, COMM_SOURCES, "other");
  if ("description" in patch) clean.description = cap(patch.description, 300) || "Commission";
  if ("amount" in patch) clean.amount = nonNeg(patch.amount);
  if ("currency" in patch) clean.currency = cap(patch.currency, 8) || "USD";
  if ("status" in patch) clean.status = oneOf(patch.status, COMM_STATUS, "expected");
  if ("note" in patch) clean.note = cap(patch.note, 1000) || null;
  if (needsCorrectionReason(started, status)) {
    if (!reason || !reason.trim()) return deny("INVALID_INPUT", CORRECTION_REASON_REQUIRED);
    const { error } = await supabase.rpc("correct_reservation_commission", { p_id: id, p_patch: clean, p_reason: reason.trim().slice(0, 500) });
    if (error) { const decided = classifyWriteError(error); if (decided) return decided; throw lostAnswer(); }
  } else {
    const { data, error } = await supabase.from("reservation_commission").update(clean).eq("id", id).select("id");
    if (error) { const decided = classifyWriteError(error); if (decided) return decided; throw lostAnswer(); }
    if (!data?.length) return deny("NOT_PERMITTED", COST_NOT_FOUND);
  }
  return saved(undefined);
}
export async function deleteCommission(id: string, reservationId: string): Promise<SaveResult> {
  const gate = await moneyContext();
  if (!gate.ok) return gate;
  const { supabase, role } = gate.ctx;
  const money = await checkCanEditMoney(supabase, role, reservationId);
  if (!money.ok) return money;
  const { data, error } = await supabase.from("reservation_commission").delete().eq("id", id).select("id");
  if (error) { const decided = classifyWriteError(error); if (decided) return decided; throw lostAnswer(); }
  if (!data?.length) return deny("NOT_PERMITTED", COST_NOT_FOUND);
  return saved(undefined);
}

/** Set (or clear) the option / waiting-confirmation release deadline.
 *  S3e-2: MOVING A DEADLINE IS SUPERVISOR+. holdGuards classifies `release_date` under the
 *  `extend` action, and this field is the reservation-level twin of the per-hold release date —
 *  it must carry the same authority. (S3e-2 also widened WHEN this editor is offered, from
 *  "no holds at all" to "no hold binds a date", so leaving it ungated would have handed Regular
 *  and Finance a deadline write in states where the per-hold field is disabled for them.) */
export async function setOptionReleaseDate(reservationId: string, date: string | null): Promise<void> {
  const { supabase, role } = await actionContext();
  assertHoldAction(role, "extend");
  // block_archived_edit — the same rule holdActions.ts enforces on every hold write, applied to
  // the reservation-level twin of that field. Without it the deadline on a cancelled/archived
  // reservation stays writable through this action while every hold beneath it is frozen, which
  // is precisely the inconsistency 0078's deferral note asked S3e-2 to close. Mirrors the
  // wording and the test used by updateReservationTruth (truthActions.ts).
  const { data: res, error: er } = await supabase.from("reservation")
    .select("status").eq("id", reservationId).single();
  if (er || !res) throw new Error("Not found or not permitted.");
  if (res.status === "cancelled" || res.status === "archived")
    throw new Error("This reservation is read-only (cancelled/archived).");
  // Validated exactly like the per-hold deadline: blank → null (clearing stays deliberate and
  // possible), a real calendar date → itself, anything else → a readable message instead of a raw
  // Postgres "invalid input syntax for type date" surfacing in the UI.
  const clean = parseHoldDate(date, "Release date");
  const { data, error } = await supabase.from("reservation")
    .update({ option_release_date: clean, updated_at: new Date().toISOString() }).eq("id", reservationId).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
  revalidatePath("/reservations");
}
