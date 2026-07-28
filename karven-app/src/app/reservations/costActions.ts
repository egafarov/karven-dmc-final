"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { canEditMoney, tourStarted } from "@/lib/reservation/phase";
import { isDirectReservation } from "@/lib/reservation/direct";
import { nonNeg, cap, oneOf } from "@/lib/validate";
import { assertHoldAction, parseHoldDate } from "@/lib/reservation/holdGuards";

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
  if (!r) throw new Error("Not found or not permitted.");
  const today = new Date().toISOString().slice(0, 10);
  if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))
    throw new Error("Tour has started — only Finance, Master or Admin can edit prices/costs.");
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
    throw new Error("This reservation is archived — an adjustment entry requires a reason (fill the note).");
}

/** Auto-draft cost lines from the reservation's frozen snapshot (idempotent — only if none yet). */
export async function createDefaultCostLines(reservationId: string): Promise<number> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase
    .from("reservation").select("tenant_id, office_id, snapshot").eq("id", reservationId).single();
  if (error) throw new Error(error.message);

  const { count } = await supabase.from("reservation_cost").select("id", { count: "exact", head: true }).eq("reservation_id", reservationId);
  if ((count ?? 0) > 0) return 0;

  const s = (r.snapshot ?? {}) as { stays?: Stay[]; nights?: Night[]; lines?: SLine[] };
  const stays = s.stays ?? [];
  const nights = s.nights ?? [];
  const lines = s.lines ?? [];
  const rows: Record<string, unknown>[] = [];

  stays.forEach((st, i) => {
    const ns = nights.filter((n) => n.stayIndex === i);
    const dblRoom = ns.reduce((sum, n) => sum + ((Number(n.single) || 0) + (Number(n.suppl) || 0)), 0);
    const cur = ns[0]?.cur || "USD";
    rows.push({
      tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
      supplier_id: isUuid(st.hotelId) ? st.hotelId : null, category: "hotel",
      description: `Accommodation — ${st.hotelName} (${st.nights} nts, 1 DBL room — set rooms)`,
      amount: Math.round(dblRoom * 100) / 100, expected_amount: Math.round(dblRoom * 100) / 100, currency: cur, created_by: userId,
    });
  });
  for (const l of lines) {
    const amt = (Number(l.units) || 0) * (Number(l.price) || 0);
    rows.push({
      tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
      supplier_id: null, category: CAT[l.cat] ?? "other",
      description: l.scope === "pp" ? `${l.name} (per pax — set total)` : l.name,
      amount: Math.round(amt * 100) / 100, expected_amount: Math.round(amt * 100) / 100, currency: l.cur || "USD", created_by: userId,
    });
  }
  if (rows.length === 0) return 0;
  const { error: ei } = await supabase.from("reservation_cost").insert(rows);
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
  return rows.length;
}

export interface CostLineInput { supplierId?: string | null; officeId?: string | null; category?: string; description: string; amount: number; currency?: string; status?: string; costDate?: string | null; note?: string }
export async function addCostLine(reservationId: string, input: CostLineInput): Promise<void> {
  const { supabase, userId, role } = await actionContext();
  const { status } = await assertCanEditMoney(supabase, role, reservationId);
  assertAdjustmentReason(status, input.note);
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { error: ei } = await supabase.from("reservation_cost").insert({
    tenant_id: r.tenant_id, office_id: input.officeId || r.office_id, reservation_id: reservationId,
    supplier_id: input.supplierId || null, category: oneOf(input.category, COST_CATS, "other"),
    description: cap(input.description, 300) || "Cost", amount: nonNeg(input.amount), expected_amount: nonNeg(input.amount),
    currency: cap(input.currency, 8) || "USD", status: oneOf(input.status, COST_STATUS, "pending"), cost_date: input.costDate || null, note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function updateCostLine(id: string, reservationId: string, patch: Record<string, unknown>, reason?: string): Promise<void> {
  const { supabase, role } = await actionContext();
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
    if (!reason || !reason.trim()) throw new Error("The tour has started — a correction reason is required (it is recorded in the audit log).");
    const { error } = await supabase.rpc("correct_reservation_cost", { p_id: id, p_patch: clean, p_reason: reason.trim().slice(0, 500) });
    if (error) throw new Error(error.message);
  } else {
    const { data, error } = await supabase.from("reservation_cost").update(clean).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Not found or not permitted.");
  }
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteCostLine(id: string, reservationId: string): Promise<void> {
  const { supabase, role } = await actionContext();
  const { direct } = await assertCanEditMoney(supabase, role, reservationId);
  // Direct-reservation service lines OWN their linked cost row (0073): it must be cancelled
  // through the service line, never hard-deleted underneath it (sell/cost would desync).
  // The DB also enforces this via cost_line_id ON DELETE RESTRICT — this check just gives a
  // clear message instead of a raw FK error. Guarded by isDirectReservation so QUOTE-based
  // deletions issue ZERO extra queries and never depend on the 0073 table existing.
  if (direct) {
    const { data: linked, error: el } = await supabase
      .from("reservation_service_line").select("id").eq("cost_line_id", id).limit(1);
    if (el) throw new Error(el.message);
    if (linked?.length) throw new Error("This cost line belongs to a service line — cancel the service line instead.");
  }
  const { data, error } = await supabase.from("reservation_cost").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

/* ---- commissions (operational income) ---- */
export interface CommissionInput { source?: string; description: string; amount: number; currency?: string; status?: string; note?: string }
export async function addCommission(reservationId: string, input: CommissionInput): Promise<void> {
  const { supabase, userId, role } = await actionContext();
  const { status } = await assertCanEditMoney(supabase, role, reservationId);
  assertAdjustmentReason(status, input.note);
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { error: ei } = await supabase.from("reservation_commission").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    source: oneOf(input.source, COMM_SOURCES, "other"), description: cap(input.description, 300) || "Commission",
    amount: nonNeg(input.amount), currency: cap(input.currency, 8) || "USD", status: oneOf(input.status, COMM_STATUS, "expected"), note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}
export async function updateCommission(id: string, reservationId: string, patch: Record<string, unknown>, reason?: string): Promise<void> {
  const { supabase, role } = await actionContext();
  const { status, started } = await assertCanEditMoney(supabase, role, reservationId);
  const clean: Record<string, unknown> = {};
  if ("source" in patch) clean.source = oneOf(patch.source, COMM_SOURCES, "other");
  if ("description" in patch) clean.description = cap(patch.description, 300) || "Commission";
  if ("amount" in patch) clean.amount = nonNeg(patch.amount);
  if ("currency" in patch) clean.currency = cap(patch.currency, 8) || "USD";
  if ("status" in patch) clean.status = oneOf(patch.status, COMM_STATUS, "expected");
  if ("note" in patch) clean.note = cap(patch.note, 1000) || null;
  if (needsCorrectionReason(started, status)) {
    if (!reason || !reason.trim()) throw new Error("The tour has started — a correction reason is required (it is recorded in the audit log).");
    const { error } = await supabase.rpc("correct_reservation_commission", { p_id: id, p_patch: clean, p_reason: reason.trim().slice(0, 500) });
    if (error) throw new Error(error.message);
  } else {
    const { data, error } = await supabase.from("reservation_commission").update(clean).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Not found or not permitted.");
  }
  revalidatePath(`/reservations/${reservationId}`);
}
export async function deleteCommission(id: string, reservationId: string): Promise<void> {
  const { supabase, role } = await actionContext();
  await assertCanEditMoney(supabase, role, reservationId);
  const { data, error } = await supabase.from("reservation_commission").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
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
