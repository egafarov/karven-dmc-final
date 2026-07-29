import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReservationsClient, { type CockpitRow } from "./ReservationsClient";
import { invoiceTotal, type InvoiceLine } from "@/lib/invoice/lines";
import { cockpitPax } from "@/lib/reservation/cockpit";
import { deriveOptionRelease, type Hold } from "@/lib/reservation/holds";
import { holdDeadlineActionable } from "@/lib/reservation/holdAlerts";
import { operationalToday } from "@/lib/time/operationalDay";

export const dynamic = "force-dynamic";

type Snap = { countries?: string[] };

export default async function ReservationsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const role = (profile?.role as string) ?? "regular";
  const canSeeFinance = ["admin", "master", "finance"].includes(role);

  // S1 / LEG-001: Source market is REMOVED from active behavior — the cockpit no longer
  // reads partner source markets (the column itself is dropped in migration 0069).
  const [{ data: rows }, { data: invoices }, { data: payments }] = await Promise.all([
    supabase.from("reservation")
      .select("id,code,title,partner_name,partner_id,market,start_date,end_date,status,option_release_date,created_at,snapshot,actual_pax,actual_foc,expected_pax,expected_foc,selected_tier_label")
      .order("created_at", { ascending: false }),
    supabase.from("invoice").select("id, reservation_id, status, lines"),
    supabase.from("payment").select("invoice_id, amount, voided").eq("kind", "client"),
  ]);

  // S3e-4 — the minimal classifier diet for the deadline-truth flags: which holds BIND and
  // their dates, fetched ONLY for reservations whose deadline is still ACTIONABLE. That is the
  // very predicate the cockpit classifier gates on (live status — option / confirmed /
  // in_operation, widened by S3e-4b — AND the tour has not started), so the fetch can never
  // drift from what is able to flag, and the row count stays far below the PostgREST cap.
  // The Baku operational day is recomputed client-side by ReservationsClient; a later `today`
  // can only make MORE tours count as started, so a row this scope drops is a row the client
  // also silences — the narrowing can never hide a flag that would otherwise have been shown.
  // If this read fails — or suspiciously fills a whole 1000-row page and may be truncated —
  // every row degrades to the LEGACY stored-date clock (derived_release: undefined) instead
  // of inventing "unbacked"/"mismatch" chips out of rows it never saw: no truth claims from
  // an unread table. RLS scopes the rows to what this user may see, same as the reservations.
  const today = operationalToday();
  const liveIds = (rows ?? []).filter((r) => holdDeadlineActionable(r.status as string, r.start_date as string | null, today)).map((r) => r.id as string);
  const { data: holdRows, error: holdErr } = liveIds.length
    ? await supabase.from("reservation_hold").select("reservation_id, status, confirmed, release_date, rooms, rooms_released").in("reservation_id", liveIds)
    : { data: [], error: null };
  const holdsReliable = !holdErr && (holdRows ?? []).length < 1000;

  // S3e-4 — binding-hold minimum per reservation, so the cockpit can tell a backed deadline
  // from an unbacked or diverged one instead of trusting the stored date blindly.
  const holdsByRes = new Map<string, Hold[]>();
  for (const h of holdRows ?? []) {
    const rid = (h.reservation_id as string | null) ?? null;
    if (!rid) continue;
    const arr = holdsByRes.get(rid) ?? [];
    arr.push({
      confirmed: h.confirmed === true,
      release_date: (h.release_date as string | null) ?? null,
      rooms: Number(h.rooms) || 0,
      status: (h.status as string | null) ?? null,
      rooms_released: (h.rooms_released as number | null) ?? null,
    });
    holdsByRes.set(rid, arr);
  }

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
  const cockpitRows: CockpitRow[] = (rows ?? []).map((r) => {
    const snap = (r.snapshot ?? {}) as Snap;
    // P2-CORE-1 (B3-FIX): PAX from reservation truth (actual → expected → selected tier → "—"),
    // NEVER from the quotation snapshot's tiers (AQA-019 — no silent first/max tier).
    const px = cockpitPax({
      actual_pax: (r.actual_pax as number | null) ?? null,
      actual_foc: (r.actual_foc as number | null) ?? null,
      expected_pax: (r.expected_pax as number | null) ?? null,
      expected_foc: (r.expected_foc as number | null) ?? null,
      selected_tier_label: (r.selected_tier_label as string | null) ?? null,
    });
    const inv = invByRes.get(r.id as string) ?? { total: 0, paid: 0, has: false };
    return {
      id: r.id as string, code: r.code as string, title: r.title as string,
      partner_name: (r.partner_name as string | null) ?? null,
      market: r.market as string,
      countries: (snap.countries as string[] | undefined) ?? [],
      start_date: (r.start_date as string | null) ?? null,
      end_date: (r.end_date as string | null) ?? null,
      status: r.status as CockpitRow["status"],
      option_release_date: (r.option_release_date as string | null) ?? null,
      // Degraded read → classify with derived = stored, exactly as the dashboard does. Passing
      // `undefined` instead would drop this row into the cockpit's LEGACY option-only branch, and a
      // confirmed booking would then be flagged on the dashboard and silent here — the one thing the
      // shared status list exists to prevent. Equal dates still carry no issue, so the fallback is
      // the plain stored-date clock, never an invented "unbacked"/"mismatch" chip.
      derived_release: holdsReliable ? deriveOptionRelease(holdsByRes.get(r.id as string) ?? []) : (r.option_release_date as string | null),
      paxLabel: px.label, paxKnown: px.known,
      invoiceTotal: inv.total, paid: inv.paid, hasInvoice: inv.has,
    };
  });

  return <ReservationsClient rows={cockpitRows} canSeeFinance={canSeeFinance} />;
}
