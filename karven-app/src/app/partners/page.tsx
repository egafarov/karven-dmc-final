import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PartnersClient from "./PartnersClient";
import type { CityRequestRow } from "./CityRequestsPanel";

export const dynamic = "force-dynamic";

export default async function PartnersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: rows }, { data: prof }, { data: pending }] = await Promise.all([
    supabase.from("partner")
      .select("id,code,name,country_code,tier,status,currency,default_commission_pct,active")
      .order("name"),
    supabase.from("profile").select("role").eq("id", user.id).single(),
    // RLS already scopes visibility (requester-own or office-visible); the approve/reject
    // RPCs re-enforce Admin-global / Master-tree server-side regardless of what renders.
    supabase.from("city_request")
      .select("id, country_code, requested_name, created_at, office_id, requested_by")
      .eq("status", "pending").order("created_at"),
  ]);

  const role = (prof?.role as string) ?? "regular";
  const canReviewCities = role === "admin" || role === "master";
  let cityRequests: CityRequestRow[] = [];
  if (canReviewCities && (pending?.length ?? 0) > 0) {
    const officeIds = [...new Set((pending ?? []).map((r) => r.office_id as string))];
    const userIds = [...new Set((pending ?? []).map((r) => r.requested_by as string))];
    const [{ data: offices }, { data: profiles }] = await Promise.all([
      supabase.from("office").select("id, name").in("id", officeIds),
      supabase.from("profile").select("id, full_name").in("id", userIds),
    ]);
    const officeName = new Map((offices ?? []).map((o) => [o.id as string, (o.name as string) ?? ""]));
    const userName = new Map((profiles ?? []).map((p) => [p.id as string, (p.full_name as string | null) ?? ""]));
    cityRequests = (pending ?? []).map((r) => ({
      id: r.id as string,
      countryCode: r.country_code as string,
      requestedName: r.requested_name as string,
      officeName: officeName.get(r.office_id as string) ?? "—",
      requestedByName: userName.get(r.requested_by as string) || "—",
      createdAt: (r.created_at as string) ?? "",
    }));
  }

  return <PartnersClient rows={rows ?? []} cityRequests={cityRequests} canReviewCities={canReviewCities} />;
}
