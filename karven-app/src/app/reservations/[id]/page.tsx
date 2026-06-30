import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { quotedRevenueUSD, costLineUSD } from "@/lib/reservation/pl";
import { canEditMoney } from "@/lib/reservation/phase";
import { canSeeProfit } from "@/lib/finance/visibility";
import { blackoutsForRange, type Blackout } from "@/lib/blackout";
import ReservationDetailClient from "./ReservationDetailClient";

export const dynamic = "force-dynamic";

export default async function ReservationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: r } = await supabase
    .from("reservation").select("id, code, title, partner_name, market, status, start_date, end_date, option_release_date, brand_id, office_id, snapshot").eq("id", id).single();
  if (!r) notFound();
  const { data: brands } = await supabase.from("brand").select("id, name").order("is_default", { ascending: false }).order("name");
  const { data: offices } = await supabase.from("office").select("id, code, name").order("code");
  const { data: segments } = await supabase.from("reservation_segment").select("*").eq("reservation_id", id).order("created_at");

  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const role = (prof?.role as string) ?? "regular";
  const today = new Date().toISOString().slice(0, 10);
  const moneyEditable = canEditMoney((prof?.role as string) ?? "regular", r.status as string, r.start_date as string | null, today);
  const showProfit = canSeeProfit((prof?.role as string) ?? "regular");

  const [{ data: inv }, { data: costs }, { data: supplierPayments }, { data: travelers }] = await Promise.all([
    supabase.from("invoice").select("lines, status, number, currency").eq("reservation_id", id).maybeSingle(),
    supabase.from("reservation_cost").select("*").eq("reservation_id", id).order("created_at"),
    supabase.from("payment").select("id, supplier_id, office_id, amount, currency, paid_on, method, reference, voided").eq("reservation_id", id).eq("kind", "supplier").order("paid_on"),
    supabase.from("traveler").select("id, full_name, kind, room_no, room_type, nationality").eq("reservation_id", id).order("room_no").order("created_at"),
  ]);
  const { data: commissions } = await supabase.from("reservation_commission").select("*").eq("reservation_id", id).order("created_at");
  const { data: days } = await supabase.from("itinerary_day").select("*").eq("reservation_id", id).order("day_no");
  const { data: holds } = await supabase.from("reservation_hold").select("*").eq("reservation_id", id).order("release_date");
  const { data: optionals } = await supabase.from("optional_tour").select("*").eq("reservation_id", id).order("created_at");
  const { data: guideCash } = await supabase.from("guide_cash").select("*").eq("reservation_id", id).order("created_at");
  const { data: allBlackouts } = await supabase.from("blackout").select("country, city, name, kind, from_date, to_date, note");
  const blackouts = blackoutsForRange((allBlackouts ?? []) as Blackout[], r.start_date, r.end_date);

  // names for any supplier referenced by a cost line or a supplier payment
  const supIds = [...new Set([...(costs ?? []).map((c) => c.supplier_id), ...(supplierPayments ?? []).map((p) => p.supplier_id)].filter(Boolean))] as string[];
  const { data: sups } = supIds.length ? await supabase.from("supplier").select("id, name").in("id", supIds) : { data: [] as { id: string; name: string }[] };
  const supplierNames = Object.fromEntries((sups ?? []).map((s) => [s.id, s.name]));

  // ---- Notes + Activity (visibility-scoped notes; audit trail for managers) ----
  const { data: noteRows } = await supabase
    .from("reservation_note").select("id, body, visibility, created_at, created_by, office_id")
    .eq("reservation_id", id).order("created_at", { ascending: false });

  const canSeeAudit = ["admin", "master", "finance"].includes(role);
  const relatedIds = [
    id,
    ...(costs ?? []).map((c) => c.id as string),
    ...(commissions ?? []).map((c) => c.id as string),
    ...(supplierPayments ?? []).map((p) => p.id as string),
    ...(segments ?? []).map((sg) => sg.id as string),
  ];
  const { data: auditRows } = canSeeAudit
    ? await supabase.from("audit_log").select("id, action, table_name, row_id, reason, actor, created_at")
        .in("row_id", relatedIds).order("created_at", { ascending: false }).limit(100)
    : { data: [] as { id: number; action: string; table_name: string; row_id: string; reason: string | null; actor: string | null; created_at: string }[] };

  // resolve people names (note authors + audit actors)
  const personIds = [...new Set([
    ...(noteRows ?? []).map((n) => n.created_by as string | null),
    ...(auditRows ?? []).map((a) => a.actor as string | null),
  ].filter(Boolean))] as string[];
  const { data: people } = personIds.length ? await supabase.from("profile").select("id, full_name").in("id", personIds) : { data: [] as { id: string; full_name: string | null }[] };
  const nameById = new Map((people ?? []).map((p) => [p.id as string, (p.full_name as string | null) || "User"]));
  const officeCodeById = new Map((offices ?? []).map((o) => [o.id as string, o.code as string]));

  const notes = (noteRows ?? []).map((n) => ({
    id: n.id as string, body: n.body as string, visibility: n.visibility as string, created_at: n.created_at as string,
    author_name: nameById.get(n.created_by as string) ?? "User", office_code: officeCodeById.get(n.office_id as string) ?? null,
    own: (n.created_by as string) === user.id,
  }));
  const audit = (auditRows ?? []).map((a) => ({
    id: String(a.id), action: a.action as string, table_name: a.table_name as string, created_at: a.created_at as string,
    actor_name: a.actor ? (nameById.get(a.actor as string) ?? "User") : "system", reason: (a.reason as string | null) ?? null,
  }));
  const canDeleteAny = ["admin", "master"].includes(role);

  const snap = r.snapshot as Record<string, unknown> | null;
  const fx = (snap?.fx as Record<string, number>) ?? { USD: 1 };
  const cancelled = r.status === "cancelled";
  const revenueUSD = cancelled ? 0
    : inv ? costLineUSD({ amount: invoiceTotal((inv.lines as InvoiceLine[]) ?? []), currency: String(inv.currency ?? "USD") }, fx)
    : quotedRevenueUSD(snap);
  const revenueSource = cancelled ? "cancelled — retained charges only" : inv ? `invoice ${inv.number}` : "quotation";

  return (
    <ReservationDetailClient
      reservation={r}
      costs={costs ?? []}
      supplierPayments={supplierPayments ?? []}
      supplierNames={supplierNames}
      travelers={travelers ?? []}
      commissions={commissions ?? []}
      days={days ?? []}
      fx={fx}
      revenueUSD={revenueUSD}
      revenueSource={revenueSource}
      moneyEditable={moneyEditable}
      holds={holds ?? []}
      optionals={optionals ?? []}
      guideCash={guideCash ?? []}
      brands={brands ?? []}
      blackouts={blackouts}
      offices={offices ?? []}
      segments={segments ?? []}
      showProfit={showProfit}
      notes={notes}
      audit={audit}
      canSeeAudit={canSeeAudit}
      canDeleteAny={canDeleteAny}
    />
  );
}
