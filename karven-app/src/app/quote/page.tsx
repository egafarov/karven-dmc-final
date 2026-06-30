import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import QuoteClient from "./QuoteClient";

export const dynamic = "force-dynamic";

export default async function QuotePage({ searchParams }: { searchParams: Promise<{ from?: string; template?: string; recalc?: string }> }) {
  const { from, template, recalc } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: hotels }, { data: rates }, { data: stops }, { data: partners }] = await Promise.all([
    supabase.from("supplier").select("id,name,city,country,currency,stars").eq("category", "hotel").order("name"),
    supabase.from("hotel_rate").select("*"),
    supabase.from("stop_sale").select("*"),
    supabase.from("partner").select("id,name,default_commission_pct").eq("status", "active").order("name"),
  ]);

  let loaded = null;
  if (from) {
    const { data: q } = await supabase
      .from("quotation")
      .select("id,parent_quotation_id,version,title,status,partner_id,partner_name,market,start_date,snapshot,countries,halal_friendly,template_id")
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
  }

  return (
    <QuoteClient
      key={loaded?.id ?? "new"}
      hotels={hotels ?? []} rates={rates ?? []} stops={stops ?? []} partners={partners ?? []} loaded={loaded}
      templateRecalc={Boolean(template && recalc)}
    />
  );
}
