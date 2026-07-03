"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { assertMoneyPrivileged, assertPaymentInsertAllowed } from "@/lib/reservation/moneyGuards";

export interface SupplierPaymentInput {
  supplierId?: string | null;
  amount: number;
  currency?: string;
  paidOn?: string;
  method?: string;
  reference?: string;
  note?: string;
}

export async function addSupplierPayment(reservationId: string, input: SupplierPaymentInput): Promise<void> {
  const { supabase, userId, role } = await actionContext();
  if (!(Number(input.amount) > 0)) throw new Error("Payment amount must be greater than 0.");
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id, status, start_date").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  // B2.3.4.2 (D1) — authorization only, runs BEFORE the write; amounts untouched.
  assertPaymentInsertAllowed(role, r.status as string, r.start_date as string | null, new Date().toISOString().slice(0, 10));
  const { error: ei } = await supabase.from("payment").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    kind: "supplier", supplier_id: input.supplierId || null,
    amount: Number(input.amount), currency: input.currency || "USD",
    paid_on: input.paidOn || new Date().toISOString().slice(0, 10),
    method: input.method || null, reference: input.reference || null, note: input.note || null, created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function voidReservationPayment(paymentId: string, reservationId: string): Promise<void> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "void payments"); // B2.3.4.2 (D4) — before the write; void stays an UPDATE
  const { data, error } = await supabase.from("payment").update({ voided: true }).eq("id", paymentId).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
