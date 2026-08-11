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
import {
  type DraftCostScope, hotelCostAmount, hotelCostCurrency, hotelCostDescription, hotelCostDate,
  HOTEL_DRAFT_NOTE, withoutFilledCategories, draftDecisionKind,
} from "@/lib/reservation/draftCostRows";
import { refuse, asRefusal, safeDatabaseMessage, DB_REFUSAL_TEXT } from "@/lib/ui/saveOutcome";

/** `actionContext` refuses deterministically ("Not signed in.", "…no office assigned…") and writes
 *  nothing, so those sentences must reach the screen MARKED — unmarked they would arrive as amber
 *  "may have completed", which is false and hides a cause the operator can act on. Marked HERE and
 *  not at its definition: every other screen in the app also calls actionContext and prints
 *  `e.message` raw, so the marker must not leak into all of them. Same reasoning, same shape as
 *  serviceLineActions.saveContext. */
const saveContext = () => actionContext().catch((e) => { throw asRefusal(e); });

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
 *  safeDatabaseMessage redacts. Only our authored sentences survive the round trip. */
const AUTHORED_DB_CODES: ReadonlySet<string> = new Set(["P0001", "23514"]);

const authoredOrNeutral = (err: { message?: string | null; code?: string | null } | null | undefined): string =>
  AUTHORED_DB_CODES.has(String(err?.code ?? "")) ? safeDatabaseMessage(err?.message) : DB_REFUSAL_TEXT;

/** The sentence on the UNMARKED (lost-answer) branch. It is deliberately NOT `DB_REFUSAL_TEXT`,
 *  which opens with "Nothing was written." — the exact promise this whole module exists to stop
 *  making, and the one claim that is false precisely here. The browser substitutes its own amber
 *  sentence and never prints this, so nobody reads it today; the Error OBJECT must still not carry
 *  a false claim, because the next thing to read it (a log line, an error boundary, a future
 *  caller that forgets to substitute) would reproduce the original duplicate-row bug verbatim. */
const LOST_ANSWER_TEXT =
  "KARVEN did not get an answer from the database. This change may or may not have been saved — reload the page and check before trying again.";

function dbFailure(err: { message?: string | null; code?: string | null } | null | undefined): Error {
  const code = String(err?.code ?? "");
  return code ? new Error(refuse(authoredOrNeutral(err))) : new Error(LOST_ANSWER_TEXT);
}

/** A read that runs BEFORE any write on the same path. Its failure means the write was never
 *  attempted, so "nothing was written" is unconditionally true and it is ALWAYS a refusal — code or
 *  no code. Routing these through dbFailure told the operator a delete "may already be gone" when
 *  the DELETE had never been issued, and an insert "may already be on the reservation" when nothing
 *  had been inserted. On a money screen a false maybe is not a harmless one. */
const preCheckFailure = (err: { message?: string | null; code?: string | null } | null | undefined): Error =>
  new Error(refuse(authoredOrNeutral(err)));

const COST_CATS = ["hotel", "transport", "restaurant", "guide", "entrance", "penalty", "other"] as const;
const COST_STATUS = ["pending", "confirmed", "cancelled"] as const;
const COMM_SOURCES = ["restaurant", "shop", "guide", "transport", "partner_penalty", "other"] as const;
const COMM_STATUS = ["expected", "received", "cancelled"] as const;

type Night = { stayIndex: number; cur: string; single: number; suppl: number };
type Stay = { hotelId: string; hotelName: string; nights: number };
type SLine = { name: string; cat: string; scope: string; units: number; price: number; cur: string };

const CAT: Record<string, string> = { meal: "restaurant", museum: "entrance", entrance: "entrance", guide: "guide", transport: "transport", water: "other", exp: "other", other: "other" };
const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/** Decision: cost / selling-price lines are editable by ANY staff BEFORE the tour starts,
 *  but only by Master/Admin AFTER it starts. Rule logic lives in lib/reservation/phase.ts. */
async function assertCanEditMoney(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"], role: string, reservationId: string,
): Promise<{ status: string; started: boolean; direct: boolean }> {
  const { data: r } = await supabase.from("reservation").select("start_date, status, quotation_id").eq("id", reservationId).single();
  // MARKED: both of these are decisions taken before any write. The rule itself is unchanged.
  if (!r) throw new Error(refuse("Not found or not permitted."));
  // PACK-D: "has the tour started?" is a business-DAY question, and the day is Baku's. This
  // asked UTC, so for four hours each night this file answered it differently from the invoice
  // screen (moved in PACK-A) and from every reservation screen - the same reservation could be
  // editable in one place and locked in another. The RULE is untouched: same canEditMoney, same
  // tourStarted, same arguments, same order. Only the day handed to them moved.
  const today = operationalToday();
  if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))
    // Names the SAME three roles the on-screen lock banner names, and says what to do. The banner
    // used to list only Master and Admin while phase.PRIVILEGED has included finance all along —
    // a Supervisor read it and escalated abroad instead of asking the Finance colleague next door.
    throw new Error(refuse("The tour has started — only Finance, Master or Admin can change prices and costs now. Ask one of them to make this change."));
  return { status: r.status as string, started: tourStarted(r.status as string, r.start_date as string | null, today), direct: isDirectReservation(r) };
}

/** Post-start (and non-archived) financial corrections require a reason, which is recorded in
 *  audit_log.reason via the correction RPC. Returns true when the RPC path was used. */
function needsCorrectionReason(started: boolean, status: string): boolean {
  return started && status !== "archived";
}

/** A non-empty correction reason is required when adding adjustment entries to an archived
 *  reservation (the only financial change archived bookings allow — see migration 0037). */
function assertAdjustmentReason(status: string, reason: string | null | undefined): void {
  if (status === "archived" && !(reason && reason.trim()))
    // The sentence must not name a control that does not exist. Neither Add form on this screen
    // carries a note field, so "fill the note" sent the operator hunting for a box that is not
    // there and then pressing Add again. Name the state and the person who can act instead.
    // Fires for EVERY role, because no Add form on this screen sends a note — so it must not tell
    // one of those roles to ask itself. Two short sentences, no subordinate clauses: this is the
    // hardest sentence on the screen for a second-language reader.
    throw new Error(refuse("This reservation is archived. Money can only be changed here with a written reason, and this form cannot record one — ask your Master or Admin to enter the adjustment."));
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

  const s = (r.snapshot ?? {}) as { stays?: Stay[]; nights?: Night[]; lines?: SLine[]; checkIns?: unknown };
  const stays = s.stays ?? [];
  const nights = s.nights ?? [];
  const lines = s.lines ?? [];
  const candidates: Record<string, unknown>[] = [];

  // HOTEL LINES. The amount, the currency, the wording and the service date are the pure rules in
  // draftCostRows — executed in tests rather than pinned as strings, because this is money.
  stays.forEach((st, i) => {
    const amount = hotelCostAmount(nights, i);
    candidates.push({
      tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
      supplier_id: isUuid(st.hotelId) ? st.hotelId : null, category: "hotel",
      description: hotelCostDescription(st.hotelName, st.nights),
      amount, expected_amount: amount,
      currency: hotelCostCurrency(nights, i),
      cost_date: hotelCostDate(s.checkIns, i),
      status: "pending", note: HOTEL_DRAFT_NOTE, created_by: userId,
    });
  });
  // SERVICE LINES. Built only for the manual button (scope "all"). PFR-AC2 deliberately does NOT
  // auto-create these on conversion: per-person amounts land in a total column, museum combos
  // double-count their member lines, and transport is not in the snapshot at all — see PFR-AC1.
  if (scope === "all") {
    for (const l of lines) {
      const amt = Math.round(((Number(l.units) || 0) * (Number(l.price) || 0)) * 100) / 100;
      candidates.push({
        tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
        supplier_id: null, category: CAT[l.cat] ?? "other",
        description: l.scope === "pp" ? `${l.name} (per pax — set total)` : l.name,
        amount: amt, expected_amount: amt, currency: l.cur || "USD", created_by: userId,
      });
    }
  }

  const rows = withoutFilledCategories(candidates as { category: string }[], filled) as Record<string, unknown>[];
  // The two no-write exits sit BEFORE the insert, which is what keeps `seeded` incapable of
  // carrying a zero: every path that reaches the return below has inserted at least one row. The
  // two of them are still genuinely different answers — nothing to build, versus already built.
  const decided = draftDecisionKind(candidates.length, rows.length);
  if (decided === "no_cost_lines_to_draft") return { kind: "no_cost_lines_to_draft" };
  if (decided === "already_has_cost_lines") return { kind: "already_has_cost_lines" };
  const { error: ei } = await supabase.from("reservation_cost").insert(rows);
  if (ei) throw dbFailure(ei);
  return { kind: "seeded", count: rows.length };
}

export interface CostLineInput { supplierId?: string | null; officeId?: string | null; category?: string; description: string; amount: number; currency?: string; status?: string; costDate?: string | null; note?: string }
export async function addCostLine(reservationId: string, input: CostLineInput): Promise<void> {
  const { supabase, userId, role } = await saveContext();
  const { status } = await assertCanEditMoney(supabase, role, reservationId);
  assertAdjustmentReason(status, input.note);
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw preCheckFailure(error);
  const { error: ei } = await supabase.from("reservation_cost").insert({
    tenant_id: r.tenant_id, office_id: input.officeId || r.office_id, reservation_id: reservationId,
    supplier_id: input.supplierId || null, category: oneOf(input.category, COST_CATS, "other"),
    description: cap(input.description, 300) || "Cost", amount: nonNeg(input.amount), expected_amount: nonNeg(input.amount),
    currency: cap(input.currency, 8) || "USD", status: oneOf(input.status, COST_STATUS, "pending"), cost_date: input.costDate || null, note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  if (ei) throw dbFailure(ei);
}

export async function updateCostLine(id: string, reservationId: string, patch: Record<string, unknown>, reason?: string): Promise<void> {
  const { supabase, role } = await saveContext();
  const { status, started } = await assertCanEditMoney(supabase, role, reservationId);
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
    if (!reason || !reason.trim()) throw new Error(refuse("The tour has started — a correction reason is required (it is recorded in the audit log)."));
    const { error } = await supabase.rpc("correct_reservation_cost", { p_id: id, p_patch: clean, p_reason: reason.trim().slice(0, 500) });
    // A CODED RPC error means the transaction rolled back — nothing was written, so it is a
    // refusal and retrying after a correction is safe. A CODELESS one is a lost answer: the
    // correction and its audit_log row may already be in, and dbFailure sends it to amber for
    // exactly that reason. Claiming a rollback here unconditionally would invite a second
    // correction and a second audit entry.
    if (error) throw dbFailure(error);
  } else {
    const { data, error } = await supabase.from("reservation_cost").update(clean).eq("id", id).select("id");
    if (error) throw dbFailure(error);
    // Zero rows from a successful UPDATE = RLS filtered it out. A decision, not a lost answer.
    if (!data?.length) throw new Error(refuse("Not found or not permitted."));
  }
}

export async function deleteCostLine(id: string, reservationId: string): Promise<void> {
  const { supabase, role } = await saveContext();
  const { direct } = await assertCanEditMoney(supabase, role, reservationId);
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
    if (el) throw preCheckFailure(el);
    // Same verb and same WHERE as the tooltip on the disabled ✕ (ReservationDetailClient) — two
    // wordings for one rule is how an operator concludes they are two different rules.
    if (linked?.length) throw new Error(refuse("This cost line is owned by a service line — go to the Services panel above and cancel the service line instead."));
  }
  const { data, error } = await supabase.from("reservation_cost").delete().eq("id", id).select("id");
  if (error) throw dbFailure(error);
  if (!data?.length) throw new Error(refuse("Not found or not permitted."));
}

/* ---- commissions (operational income) ---- */
export interface CommissionInput { source?: string; description: string; amount: number; currency?: string; status?: string; note?: string }
export async function addCommission(reservationId: string, input: CommissionInput): Promise<void> {
  const { supabase, userId, role } = await saveContext();
  const { status } = await assertCanEditMoney(supabase, role, reservationId);
  assertAdjustmentReason(status, input.note);
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw preCheckFailure(error);
  const { error: ei } = await supabase.from("reservation_commission").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    source: oneOf(input.source, COMM_SOURCES, "other"), description: cap(input.description, 300) || "Commission",
    amount: nonNeg(input.amount), currency: cap(input.currency, 8) || "USD", status: oneOf(input.status, COMM_STATUS, "expected"), note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  if (ei) throw dbFailure(ei);
}
export async function updateCommission(id: string, reservationId: string, patch: Record<string, unknown>, reason?: string): Promise<void> {
  const { supabase, role } = await saveContext();
  const { status, started } = await assertCanEditMoney(supabase, role, reservationId);
  const clean: Record<string, unknown> = {};
  if ("source" in patch) clean.source = oneOf(patch.source, COMM_SOURCES, "other");
  if ("description" in patch) clean.description = cap(patch.description, 300) || "Commission";
  if ("amount" in patch) clean.amount = nonNeg(patch.amount);
  if ("currency" in patch) clean.currency = cap(patch.currency, 8) || "USD";
  if ("status" in patch) clean.status = oneOf(patch.status, COMM_STATUS, "expected");
  if ("note" in patch) clean.note = cap(patch.note, 1000) || null;
  if (needsCorrectionReason(started, status)) {
    if (!reason || !reason.trim()) throw new Error(refuse("The tour has started — a correction reason is required (it is recorded in the audit log)."));
    const { error } = await supabase.rpc("correct_reservation_commission", { p_id: id, p_patch: clean, p_reason: reason.trim().slice(0, 500) });
    if (error) throw dbFailure(error);
  } else {
    const { data, error } = await supabase.from("reservation_commission").update(clean).eq("id", id).select("id");
    if (error) throw dbFailure(error);
    if (!data?.length) throw new Error(refuse("Not found or not permitted."));
  }
}
export async function deleteCommission(id: string, reservationId: string): Promise<void> {
  const { supabase, role } = await saveContext();
  await assertCanEditMoney(supabase, role, reservationId);
  const { data, error } = await supabase.from("reservation_commission").delete().eq("id", id).select("id");
  if (error) throw dbFailure(error);
  if (!data?.length) throw new Error(refuse("Not found or not permitted."));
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
