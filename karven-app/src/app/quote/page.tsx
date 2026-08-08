import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parseTenantConfig } from "@/lib/settings/config";
import { constructorSeedFromDraft } from "@/lib/quote/constructorImport";
import { parseQuoteSearchParams } from "@/lib/quote/quoteSearchParams";
import { canUsePartnerCatalogue } from "@/lib/partner/catalogueAccess";
import QuoteClient from "./QuoteClient";
import { operationalToday } from "@/lib/time/operationalDay";
import { type Blackout } from "@/lib/blackout";

export const dynamic = "force-dynamic";

export default async function QuotePage({ searchParams }: { searchParams: Promise<{ from?: string; template?: string; constructorId?: string; recalc?: string }> }) {
  // CORE-2B B4 fix — parse via a pure, prototype-safe reader. Destructuring `constructor` directly
  // read Object.prototype.constructor and 404'd EVERY /quote request (from > template > constructorId
  // > new stay mutually exclusive). The parser reads own props only and returns a deterministic
  // invalid result for ambiguous / malformed / legacy `?constructor=` URLs, which we answer 404.
  const parsed = parseQuoteSearchParams(await searchParams);
  if (!parsed.ok) notFound();
  const { from, template, constructorId, recalc } = parsed;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // PCL-01 — the role is resolved BEFORE the catalogue query is composed, so a Supervisor or
  // Regular building a quote never causes the partner directory to be fetched at all. The row
  // this query selects carries `default_commission_pct` and `default_pax_tiers`; loading it and
  // then hiding the <select> would leave both in the RSC payload of a page they can read.
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const role = (prof?.role as string) ?? "regular";
  const catalogue = canUsePartnerCatalogue(role);

  const [{ data: hotels }, { data: rates }, { data: stops }, { data: partners }, { data: landmarks }, { data: restaurants }, { data: mealDefaults }, { data: ts }, { data: blackouts }] = await Promise.all([
    supabase.from("supplier").select("id,name,city,country,currency,stars").eq("category", "hotel").order("name"),
    supabase.from("hotel_rate").select("*"),
    supabase.from("stop_sale").select("*"),
    // S3: default_pax_tiers feeds the Global → Partner → Quotation tier resolution (LEG-009).
    // PCL-01: skipped entirely for non-catalogue roles — they neither pick a partner nor inherit
    // a partner tier ladder, and the global default they fall back to is the same ladder the
    // resolver already used whenever no partner was chosen.
    catalogue
      ? supabase.from("partner").select("id,name,default_commission_pct,default_pax_tiers").eq("status", "active").order("name")
      : Promise.resolve({ data: [] as { id: string; name: string; default_commission_pct: number | null; default_pax_tiers: unknown }[] }),
    supabase.from("landmark").select("id,name,city,description").eq("active", true).order("city"),
    supabase.from("restaurant").select("id,name,city").eq("active", true).order("city"),
    // Spec Pack S1 (D5=A): typical meal price defaults seed a NEW quote's meal lines (immutability-safe)
    supabase.from("meal_price_default").select("country,office_id,meal_kind,label,price_pp,currency,valid_from,valid_to,active").eq("active", true),
    supabase.from("tenant_settings").select("config").maybeSingle(), // P1-A1: FX defaults for NEW quotes
    // S3/LEG-010's profile read moved ABOVE this block (PCL-01) — the role now decides whether
    // the partner query is issued at all, so it can no longer be fetched alongside it.
    // S3B-FU1: availability blackouts echoed in the builder preview (warning only — NEVER splits price ranges)
    supabase.from("blackout").select("country, city, name, kind, from_date, to_date, note"),
  ]);
  const tenantConfig = parseTenantConfig(ts?.config);
  const fxDefaults = tenantConfig.fxDefaults;
  const validityDaysDefault = tenantConfig.quoteDefaults.validityDays; // P1-A2/S1
  const commercialDefaults = { leaders: tenantConfig.quoteDefaults.leaders, tiers: tenantConfig.quoteDefaults.tiers }; // P1-A2/S2

  // catalogue for the day-by-day programme editor (descriptive; landmarks bring their description)
  const programCatalog = {
    land: (landmarks ?? []).map((l) => ({ name: l.name as string, desc: (l.description as string | null) ?? "", city: (l.city as string | null) ?? "" })),
    meal: (restaurants ?? []).map((r) => ({ name: r.name as string, city: (r.city as string | null) ?? "" })),
  };

  let loaded = null;
  if (from) {
    const { data: q } = await supabase
      .from("quotation")
      .select("id,parent_quotation_id,version,title,status,partner_id,partner_name,market,start_date,end_date,snapshot,countries,halal_friendly,template_id")
      .eq("id", from).single();
    if (q) loaded = { ...q, kind: "version" as const };
  } else if (template) {
    const { data: t } = await supabase
      .from("program_template").select("id,name,market,snapshot,countries,halal_friendly").eq("id", template).single();
    if (t) loaded = {
      id: t.id, parent_quotation_id: null, version: 0, title: t.name, status: undefined,
      partner_id: null, partner_name: null, market: t.market, start_date: null, snapshot: t.snapshot,
      countries: t.countries, halal_friendly: t.halal_friendly, template_id: t.id, kind: "template" as const,
    };
  } else if (constructorId) {
    // CORE-2B B2 — DATE-FREE import of a reusable Constructor draft, loaded through the authenticated
    // RLS client (a cross-tenant/office or missing draft returns nothing -> notFound). The pure mapper
    // builds ONLY the programme + title + countries + halal; no dates, no hotels, no pricing and no
    // tourDuration are imported. Refresh reconstructs the same seed deterministically.
    const [{ data: plan }, { data: planItems }] = await Promise.all([
      supabase.from("itinerary_plan").select("id, name, nights, countries, halal").eq("id", constructorId).maybeSingle(),
      supabase.from("itinerary_plan_item").select("day_no, title, type, source_kind, note, start_min")
        .eq("plan_id", constructorId).order("day_no").order("start_min"),
    ]);
    if (!plan) notFound();
    const seed = constructorSeedFromDraft(plan, planItems ?? []);
    loaded = {
      id: plan.id, parent_quotation_id: null, version: 0, title: seed.title, status: undefined,
      partner_id: null, partner_name: null, market: "group", start_date: null,
      snapshot: { program: seed.program }, countries: seed.countries, halal_friendly: seed.halalFriendly,
      template_id: null, kind: "constructor" as const,
    };
  }

  // The Baku operational day, computed ONCE here and handed to the builder. QuoteClient is a
  // "use client" component and must not run a clock of its own: the past-start-date warning is
  // derived from this value, and two clocks disagreeing across Baku midnight is a React #418
  // hydration mismatch (the seam PR #92 and #93 closed on the reservation screens).
  const today = operationalToday();

  return (
    <QuoteClient
      key={loaded?.id ?? "new"}
      hotels={hotels ?? []} rates={rates ?? []} stops={stops ?? []} partners={partners ?? []} loaded={loaded}
      canPickPartner={catalogue}
      templateRecalc={Boolean(template && recalc)} programCatalog={programCatalog} fxDefaults={fxDefaults} validityDaysDefault={validityDaysDefault} commercialDefaults={commercialDefaults}
      role={role}
      mealDefaults={mealDefaults ?? []}
      blackouts={(blackouts ?? []) as Blackout[]}
      today={today}
    />
  );
}
