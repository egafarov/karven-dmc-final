"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { assertMoneyPrivileged, assertPaymentInsertAllowed } from "@/lib/reservation/moneyGuards";
import { operationalToday } from "@/lib/time/operationalDay";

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
  // PACK-D: the phase gate asks a business-DAY question; it now asks it about Baku, matching the
  // client-payment path moved in PACK-A. The guard, its arguments and their order are unchanged.
  assertPaymentInsertAllowed(role, r.status as string, r.start_date as string | null, operationalToday());
  const { error: ei } = await supabase.from("payment").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    kind: "supplier", supplier_id: input.supplierId || null,
    amount: Number(input.amount), currency: input.currency || "USD",
    // PACK-D: `paid_on` is the payment's business date. The operator's own value always wins;
    // this only decides what an unsupplied date means, and it now means the Baku day - so a
    // supplier payment entered at 01:00 Baku is no longer filed under yesterday. Same column,
    // same shape, same amount: nothing about the money moved.
    paid_on: input.paidOn || operationalToday(),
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
