import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { quotedRevenueUSD } from "@/lib/reservation/pl";
import ReservationDetailClient from "./ReservationDetailClient";

export const dynamic = "force-dynamic";

export default async function ReservationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: r } = await supabase
    .from("reservation").select("id, code, title, partner_name, market, status, start_date, end_date, snapshot").eq("id", id).single();
  if (!r) notFound();

  const [{ data: inv }, { data: costs }] = await Promise.all([
    supabase.from("invoice").select("lines, status, number").eq("reservation_id", id).maybeSingle(),
    supabase.from("reservation_cost").select("*").eq("reservation_id", id).order("created_at"),
  ]);

  const snap = r.snapshot as Record<string, unknown> | null;
  const fx = (snap?.fx as Record<string, number>) ?? { USD: 1 };
  const revenueUSD = inv ? invoiceTotal((inv.lines as InvoiceLine[]) ?? []) : quotedRevenueUSD(snap);
  const revenueSource = inv ? `invoice ${inv.number}` : "quotation";

  return (
    <ReservationDetailClient
      reservation={r}
      costs={costs ?? []}
      fx={fx}
      revenueUSD={revenueUSD}
      revenueSource={revenueSource}
    />
  );
}
