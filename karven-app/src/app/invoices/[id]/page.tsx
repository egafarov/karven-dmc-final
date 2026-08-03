import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadBrandForReservation } from "@/lib/settings/brand";
import { canEditMoney } from "@/lib/reservation/phase";
import InvoiceClient from "./InvoiceClient";
import { operationalToday } from "@/lib/time/operationalDay";

export const dynamic = "force-dynamic";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: inv } = await supabase.from("invoice").select("*").eq("id", id).single();
  if (!inv) notFound();
  const [{ data: res }, { data: payments }, { data: prof }] = await Promise.all([
    supabase.from("reservation").select("code, status, start_date, end_date").eq("id", inv.reservation_id).single(),
    supabase.from("payment").select("id, amount, currency, paid_on, method, reference, note, voided").eq("invoice_id", id).order("paid_on"),
    supabase.from("profile").select("role").eq("id", user.id).single(),
  ]);

  // B2.3.4.2 — authorization flags only (mirror the server-action guards; no calculation)
  const role = (prof?.role as string) ?? "regular";
  const amf = ["admin", "master", "finance"].includes(role);
  // PACK-A: the Baku operational day, computed ONCE on the server and used for BOTH the phase
  // gate below and the payment form's date seed. One day per request, so the screen cannot
  // disagree with itself — and the same day every other screen is already using.
  const today = operationalToday();
  const canRecordPayment = canEditMoney(role, (res?.status as string) ?? null, (res?.start_date as string | null) ?? null, today);

  const brand = await loadBrandForReservation(supabase, inv.reservation_id);
  return <InvoiceClient invoice={inv} reservation={res ?? null} payments={payments ?? []} brand={brand} amf={amf} canRecordPayment={canRecordPayment} today={today} />;
}
