import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ConstructorClient, { type LibItem } from "./ConstructorClient";

export const dynamic = "force-dynamic";

export default async function ConstructorPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan: planId } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: plans }, { data: landmarks }, { data: restaurants }] = await Promise.all([
    supabase.from("itinerary_plan").select("id, name, nights, countries, halal, start_date, end_date, updated_at").order("updated_at", { ascending: false }),
    supabase.from("landmark").select("id, name, type, duration_min, fee, currency, city, closed_days, active").eq("active", true).order("city"),
    supabase.from("restaurant").select("id, name, city, active").eq("active", true).order("city"),
  ]);

  // build the catalogue library for the constructor
  const lib: LibItem[] = [
    ...(landmarks ?? []).map((l) => ({
      sourceKind: "landmark" as const, sourceId: l.id as string, title: l.name as string,
      type: (l.type === "Museum" ? "museum" : "activity") as LibItem["type"],
      durationMin: Number(l.duration_min) || 60, fee: Number(l.fee) || 0, currency: (l.currency as string) || "USD",
      city: (l.city as string) ?? "", closedDays: (l.closed_days as number[]) ?? [],
    })),
    ...(restaurants ?? []).map((r) => ({
      sourceKind: "restaurant" as const, sourceId: r.id as string, title: r.name as string, type: "meal" as const,
      durationMin: 90, fee: 0, currency: "USD", city: (r.city as string) ?? "", closedDays: [] as number[],
    })),
  ];

  let plan = null, items = null;
  if (planId) {
    const [{ data: p }, { data: its }] = await Promise.all([
      supabase.from("itinerary_plan").select("*").eq("id", planId).maybeSingle(),
      supabase.from("itinerary_plan_item").select("*").eq("plan_id", planId).order("day_no").order("start_min"),
    ]);
    plan = p; items = its;
  }

  return <ConstructorClient plans={plans ?? []} lib={lib} plan={plan} items={items ?? []} />;
}
