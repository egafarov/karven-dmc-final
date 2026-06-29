"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { canEditMoney } from "@/lib/reservation/phase";

type Night = { stayIndex: number; cur: string; single: number; suppl: number };
type Stay = { hotelId: string; hotelName: string; nights: number };
type SLine = { name: string; cat: string; scope: string; units: number; price: number; cur: string };

const CAT: Record<string, string> = { meal: "restaurant", museum: "entrance", entrance: "entrance", guide: "guide", transport: "transport", water: "other", exp: "other", other: "other" };
const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/** Decision: cost / selling-price lines are editable by ANY staff BEFORE the tour starts,
 *  but only by Master/Admin AFTER it starts. Rule logic lives in lib/reservation/phase.ts. */
async function assertCanEditMoney(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"], role: string, reservationId: string,
): Promise<void> {
  const { data: r } = await supabase.from("reservation").select("start_date, status").eq("id", reservationId).single();
  if (!r) throw new Error("Not found or not permitted.");
  const today = new Date().toISOString().slice(0, 10);
  if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))
    throw new Error("Tour has started — only Master or Admin can edit prices/costs.");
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
  await assertCanEditMoney(supabase, role, reservationId);
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { error: ei } = await supabase.from("reservation_cost").insert({
    tenant_id: r.tenant_id, office_id: input.officeId || r.office_id, reservation_id: reservationId,
    supplier_id: input.supplierId || null, category: input.category || "other",
    description: input.description?.trim() || "Cost", amount: Number(input.amount) || 0, expected_amount: Number(input.amount) || 0,
    currency: input.currency || "USD", status: input.status || "pending", cost_date: input.costDate || null, note: input.note || null,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function updateCostLine(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase, role } = await actionContext();
  await assertCanEditMoney(supabase, role, reservationId);
  const allowed = ["supplier_id", "office_id", "category", "description", "amount", "expected_amount", "currency", "cost_date", "status", "note", "variance_reason"];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  const { data, error } = await supabase.from("reservation_cost").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteCostLine(id: string, reservationId: string): Promise<void> {
  const { supabase, role } = await actionContext();
  await assertCanEditMoney(supabase, role, reservationId);
  const { data, error } = await supabase.from("reservation_cost").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

/* ---- commissions (operational income) ---- */
export interface CommissionInput { source?: string; description: string; amount: number; currency?: string; status?: string; note?: string }
export async function addCommission(reservationId: string, input: CommissionInput): Promise<void> {
  const { supabase, userId, role } = await actionContext();
  await assertCanEditMoney(supabase, role, reservationId);
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { error: ei } = await supabase.from("reservation_commission").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    source: input.source || "other", description: input.description?.trim() || "Commission",
    amount: Number(input.amount) || 0, currency: input.currency || "USD", status: input.status || "expected", note: input.note || null,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}
export async function updateCommission(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase, role } = await actionContext();
  await assertCanEditMoney(supabase, role, reservationId);
  const allowed = ["source", "description", "amount", "currency", "status", "note"];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  const { data, error } = await supabase.from("reservation_commission").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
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

/** Set (or clear) the option / waiting-confirmation release deadline. */
export async function setOptionReleaseDate(reservationId: string, date: string | null): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("reservation")
    .update({ option_release_date: date || null, updated_at: new Date().toISOString() }).eq("id", reservationId).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
  revalidatePath("/reservations");
}
