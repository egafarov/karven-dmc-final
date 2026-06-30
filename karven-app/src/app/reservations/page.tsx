import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReservationsClient, { type CockpitRow } from "./ReservationsClient";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";

export const dynamic = "force-dynamic";

type Snap = { countries?: string[]; tiers?: { pax?: number }[]; leaders?: unknown[] };

export default async function ReservationsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const role = (profile?.role as string) ?? "regular";
  const canSeeFinance = ["admin", "master", "finance"].includes(role);

  const [{ data: rows }, { data: invoices }, { data: payments }, { data: partners }] = await Promise.all([
    supabase.from("reservation")
      .select("id,code,title,partner_name,partner_id,market,start_date,end_date,status,option_release_date,created_at,snapshot")
      .order("created_at", { ascending: false }),
    supabase.from("invoice").select("id, reservation_id, status, lines"),
    supabase.from("payment").select("invoice_id, amount, voided").eq("kind", "client"),
    supabase.from("partner").select("id, source_markets"),
  ]);

  // paid-by-invoice
  const paidByInvoice = new Map<string, number>();
  for (const p of payments ?? []) {
    if (!p.invoice_id) continue;
    paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + (p.voided ? 0 : Number(p.amount) || 0));
  }
  // invoice totals + paid grouped by reservation (cancelled invoices excluded from totals)
  const invByRes = new Map<string, { total: number; paid: number; has: boolean }>();
  for (const inv of invoices ?? []) {
    if (!inv.reservation_id) continue;
    const agg = invByRes.get(inv.reservation_id) ?? { total: 0, paid: 0, has: false };
    agg.has = true;
    if (inv.status !== "cancelled") {
      agg.total += invoiceTotal((inv.lines as InvoiceLine[]) ?? []);
      agg.paid += paidByInvoice.get(inv.id as string) ?? 0;
    }
    invByRes.set(inv.reservation_id, agg);
  }
  const marketByPartner = new Map((partners ?? []).map((p) => [p.id as string, (p.source_markets as string | null) ?? null]));

  const cockpitRows: CockpitRow[] = (rows ?? []).map((r) => {
    const snap = (r.snapshot ?? {}) as Snap;
    const tiers = Array.isArray(snap.tiers) ? snap.tiers : [];
    const pax = tiers.length ? Math.max(...tiers.map((t) => Number(t.pax) || 0)) : 0;
    const foc = Array.isArray(snap.leaders) ? snap.leaders.length : 0;
    const inv = invByRes.get(r.id as string) ?? { total: 0, paid: 0, has: false };
    return {
      id: r.id as string, code: r.code as string, title: r.title as string,
      partner_name: (r.partner_name as string | null) ?? null,
      source_market: r.partner_id ? marketByPartner.get(r.partner_id as string) ?? null : null,
      market: r.market as string,
      countries: (snap.countries as string[] | undefined) ?? [],
      start_date: (r.start_date as string | null) ?? null,
      end_date: (r.end_date as string | null) ?? null,
      status: r.status as CockpitRow["status"],
      option_release_date: (r.option_release_date as string | null) ?? null,
      pax, foc,
      invoiceTotal: inv.total, paid: inv.paid, hasInvoice: inv.has,
    };
  });

  return <ReservationsClient rows={cockpitRows} canSeeFinance={canSeeFinance} />;
}
