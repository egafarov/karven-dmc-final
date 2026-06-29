import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { signout } from "../login/actions";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { sumPayments, balance } from "@/lib/payment/balance";
import { optionReleaseStatus } from "@/lib/reservation/option";
import { QUOTATION_LABEL, type QuotationStatus, RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";

export const dynamic = "force-dynamic";

const usd = (x: number) => "USD " + Math.round(x).toLocaleString("en-US");

export default async function Dashboard() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profile").select("role, full_name").eq("id", user.id).single();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: quotations }, { data: reservations }, { data: invoices }, { data: payments }] = await Promise.all([
    supabase.from("quotation").select("id, status"),
    supabase.from("reservation").select("id, code, title, status, option_release_date"),
    supabase.from("invoice").select("id, number, status, lines, partner_name"),
    supabase.from("payment").select("invoice_id, amount, voided").eq("kind", "client"),
  ]);

  const q = quotations ?? [];
  const res = reservations ?? [];
  const inv = invoices ?? [];
  const pays = payments ?? [];

  // quotation KPIs
  const openQ = q.filter((x) => !["won", "lost", "expired"].includes(x.status)).length;
  const followUps = q.filter((x) => ["sent", "follow_up"].includes(x.status)).length;
  const wonQ = q.filter((x) => x.status === "won").length;

  // reservation KPIs + option alerts
  const activeRes = res.filter((x) => ["option", "confirmed", "in_operation"].includes(x.status)).length;
  const optionAlerts = res
    .map((x) => ({ ...x, opt: optionReleaseStatus(x.status, x.option_release_date as string | null, today) }))
    .filter((x) => x.opt.state === "overdue" || x.opt.state === "due_soon")
    .sort((a, b) => (a.opt.daysLeft ?? 0) - (b.opt.daysLeft ?? 0));

  // invoice balances (AR)
  const paidByInvoice = new Map<string, number>();
  for (const p of pays) {
    if (!p.invoice_id) continue;
    const arr = paidByInvoice.get(p.invoice_id) ?? 0;
    paidByInvoice.set(p.invoice_id, arr + (p.voided ? 0 : Number(p.amount) || 0));
  }
  const invWithBal = inv
    .filter((i) => i.status !== "cancelled")
    .map((i) => {
      const total = invoiceTotal((i.lines as InvoiceLine[]) ?? []);
      const paid = sumPayments([{ amount: paidByInvoice.get(i.id) ?? 0 }]);
      return { id: i.id, number: i.number, partner: i.partner_name as string | null, status: i.status, total, due: balance(total, paid) };
    });
  const arOutstanding = invWithBal.reduce((s, i) => s + Math.max(0, i.due), 0);
  const unpai