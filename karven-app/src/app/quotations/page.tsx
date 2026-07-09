import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { coerceAlts, staysHaveAlts, type StayOptionsLite } from "@/lib/quote/hotelOptions";
import { quoteNumberFromSnapshot } from "@/lib/settings/numbering";
import { tierOptionsFromSnapshot } from "@/lib/reservation/truth";
import QuotationsClient from "./QuotationsClient";

export const dynamic = "force-dynamic";

export default async function QuotationsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: raw }, { data: reservations }] = await Promise.all([
    supabase.from("quotation")
      .select("id,title,partner_name,market,start_date,end_date,status,version,created_at,snapshot,valid_until,follow_up_date,sent_at")
      .order("created_at", { ascending: false }),
    supabase.from("reservation").select("quotation_id,code"),
  ]);

  const resByQuote = new Map((reservations ?? []).filter((r) => r.quotation_id).map((r) => [r.quotation_id as string, r.code as string]));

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
      reservation_code: resByQuote.get(r.id as string) ?? null, stay_options: stayOptions,
      quote_number: quoteNumberFromSnapshot(r.snapshot) || null, // P1-A3 (old quotes → null)
      // P2-CORE-1: commercial pax tiers for the OPTIONAL convert-time picker
      // (index/pax/label only — never the snapshot itself). Never auto-selected.
      tier_options: tierOptionsFromSnapshot(r.snapshot),
    };
  });

  const today = new Date().toISOString().slice(0, 10);
  return <QuotationsClient rows={rows} today={today} />;
}
