import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { coerceAlts, staysHaveAlts, type StayOptionsLite } from "@/lib/quote/hotelOptions";
import { quoteNumberFromSnapshot } from "@/lib/settings/numbering";
import { tierOptionsFromSnapshot } from "@/lib/reservation/truth";
// QUOTEMULTIRES-UI-01 — grouping and ordering are a pure module, so they are executed by tests
// instead of being read out of a server component no test can import.
import { groupLinkedReservations, linkedReservationsFor } from "@/lib/quote/linkedReservations";
import QuotationsClient from "./QuotationsClient";
import { operationalToday } from "@/lib/time/operationalDay";

export const dynamic = "force-dynamic";

export default async function QuotationsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: raw }, { data: reservations }] = await Promise.all([
    supabase.from("quotation")
      .select("id,title,partner_name,market,start_date,end_date,status,version,created_at,snapshot,valid_until,follow_up_date,sent_at")
      .order("created_at", { ascending: false }),
    // QUOTEMULTIRES-UI-01 — the row order is ASKED FOR, never inherited from PostgREST, and it
    // is the same total order the pure module applies: newest first, then code, then id.
    supabase.from("reservation")
      .select("id,quotation_id,code,status,created_at")
      .order("created_at", { ascending: false })
      .order("code", { ascending: true })
      .order("id", { ascending: true }),
  ]);

  // QUOTEMULTIRES-UI-01 — a LIST per quotation. The old `new Map([id, code])` kept one value per
  // key, so a second reservation on one quotation silently replaced the first.
  const resByQuote = groupLinkedReservations(reservations);

  // Compute the headline "from /pp" + deal value server-side; never ship the full snapshot
  // (it contains private cost & margin) to the browser.
  const rows = (raw ?? []).map((r) => {
    const results = (r.snapshot as { results?: { sell?: number; pax?: number }[] } | null)?.results;
    const fromPp = results?.length ? Math.min(...results.map((x) => Number(x.sell))) : null;
    const value = results?.length ? Math.max(...results.map((x) => (Number(x.pax) || 0) * (Number(x.sell) || 0))) : null;
    // P0-1: convert-modal choices — HOTEL NAMES ONLY (never the snapshot itself,
    // which contains private cost & margin). Null when no stay has alternates.
    const snapStays = (r.snapshot as { stays?: StayOptionsLite[] } | null)?.stays;
    const stayOptions = staysHaveAlts(snapStays)
      ? (snapStays ?? []).map((s) => ({ lead: String(s?.hotelName ?? "Hotel"), alts: coerceAlts(s?.alts).map((a) => a.hotelName) }))
      : null;
    const { snapshot: _omit, ...rest } = r;
    return {
      ...rest, from_pp: fromPp, value: value && value > 0 ? value : null,
      linked_reservations: linkedReservationsFor(resByQuote, r.id as string), stay_options: stayOptions,
      quote_number: quoteNumberFromSnapshot(r.snapshot) || null, // P1-A3 (old quotes → null)
      // P2-CORE-1: commercial pax tiers for the OPTIONAL convert-time picker
      // (index/pax/label only — never the snapshot itself). Never auto-selected.
      tier_options: tierOptionsFromSnapshot(r.snapshot),
    };
  });

  // SWEEP C - the Baku operational day, not the UTC one. This was already the right SHAPE
  // (a server component computes the day once and hands it to the "use client" list, so there
  // was never a hydration seam here) but the wrong CLOCK. Between 00:00 and 04:00 Baku the
  // whole screen ran a day behind: an expired quotation still read as live, an overdue
  // follow-up still read as on-time, and the KPI counts, win-rate and overdue badge were all
  // computed against yesterday. Only WHICH day string is fed in changes - no status rule,
  // no filter and no money value is touched.
  const today = operationalToday();
  return <QuotationsClient rows={rows} today={today} />;
}
