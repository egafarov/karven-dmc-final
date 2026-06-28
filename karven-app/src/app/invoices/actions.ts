"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { type InvoiceLine, buildDefaultInvoiceLines, makeInvoiceNumber } from "@/lib/invoice/lines";

/** Create the invoice for a reservation (idempotent — returns the existing one if present).
 *  Office & tenant inherited from the reservation, not the actor. */
export async function createInvoiceForReservation(reservationId: string): Promise<string> {
  const { supabase, userId } = await actionContext();
  const { data: r, error: er } = await supabase
    .from("reservation").select("id, tenant_id, office_id, partner_name, title, snapshot").eq("id", reservationId).single();
  if (er) throw new Error(er.message);

  const { data: existing } = await supabase.from("invoice").select("id").eq("reservation_id", reservationId).maybeSingle();
  if (existing) return existing.id as string;

  const lines = buildDefaultInvoiceLines(r.snapshot, r.title ?? "Tour package");
  const { data, error } = await supabase.from("invoice").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: r.id,
    number: makeInvoiceNumber(), partner_name: r.partner_name, lines, created_by: userId,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") {
      const { data: again } = await supabase.from("invoice").select("id").eq("reservation_id", reservationId).single();
      if (again) return again.id as string;
    }
    throw new Error(error.message);
  }
  revalidatePath("/reservations");
  return data.id as string;
}

export interface UpdateInvoiceInput {
  lines?: InvoiceLine[];
  notes?: string | null;
  dueDate?: string | null;
  partnerName?: string | null;
  currency?: string;
}
export async function updateInvoice(id: string, input: UpdateInvoiceInput): Promise<void> {
  const { supabase } = await actionContext();
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.lines !== undefined) {
    patch.lines = input.lines
      .filter((l) => l && (l.description?.trim() || l.qty || l.unitPrice))
      .map((l) => ({ description: String(l.description ?? "").slice(0, 300), qty: Number(l.qty) || 0, unitPrice: Number(l.unitPrice) || 0 }));
  }
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.dueDate !== undefined) patch.due_date = input.dueDate;
  if (input.partnerName !== undefined) patch.partner_name = input.partnerName;
  if (input.currency !== undefined) patch.currency = input.currency;
  const { data, error } = await supabase.from("invoice").update(patch).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/invoices/${id}`);
}

const NEXT: Record<string, string[]> = { draft: ["sent", "cancelled"], sent: ["paid", "cancelled"], paid: [], cancelled: [] };
export async function setInvoiceStatus(id: string, to: string): Promise<void> {
  const { supabase } = await actionContext();
  const { data: cur, error: e1 } = await supabase.from("invoice").select("status").eq("id", id).single();
  if (e1) throw new Error(e1.message);
  const from = cur.status as string;
  if (from === to) return;
  if (!NEXT[from]?.includes(to)) throw new Error(`Invalid invoice transition ${from} → ${to}`);
  const { data, error } = await supabase.from("invoice").update({ status: to, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/invoices/${id}`);
}
