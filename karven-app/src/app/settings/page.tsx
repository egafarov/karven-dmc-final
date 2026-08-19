import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SettingsClient from "./SettingsClient";
import { type BrandRow } from "./BrandsManager";
import { type BlackoutRow } from "./BlackoutManager";
import { parseTenantConfig } from "@/lib/settings/config";
import { operationalToday } from "@/lib/time/operationalDay";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const { data: settings } = await supabase.from("tenant_settings").select("*").maybeSingle();
  const { data: brands } = await supabase.from("brand").select("*").order("is_default", { ascending: false }).order("name");
  const { data: blackouts } = await supabase.from("blackout").select("*").order("from_date");
  const canEdit = ["admin", "master"].includes(profile?.role ?? "");
  const canEditBlackout = ["admin", "master", "supervisor"].includes(profile?.role ?? "");

  const config = parseTenantConfig(settings?.config); // P1-A1/A2
  // SET-HYDR-01 — the numbering preview needs a day that is identical on the server and in
  // the browser, so it is computed ONCE here and handed down, exactly as the quote builder,
  // the hotels screen and the quotations list do. operationalToday() rather than the UTC day:
  // a bare server day-clock is banned app-wide (appDateDeterminismGuard, Sweep C) and the
  // operator's day is the Baku one.
  const today = operationalToday();
  return <SettingsClient settings={settings ?? null} canEdit={canEdit} brands={(brands ?? []) as BrandRow[]} blackouts={(blackouts ?? []) as BlackoutRow[]} canEditBlackout={canEditBlackout} fxDefaults={config.fxDefaults} config={config} today={today} />;
}
