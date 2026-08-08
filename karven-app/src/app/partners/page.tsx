import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PartnersClient from "./PartnersClient";
import CatalogueDenied from "./CatalogueDenied";
import { canUsePartnerCatalogue } from "@/lib/partner/catalogueAccess";
import type { CityRequestRow } from "./CityRequestsPanel";

export const dynamic = "force-dynamic";

export default async function PartnersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // PCL-01 — the role is read FIRST and ALONE. The partner query used to sit in the same
  // Promise.all as this one, which meant a Finance user typing /partners into the address bar
  // still caused the whole directory to be fetched before anything could decide not to show it.
  // A guard that runs after the rows are already in memory is a rendering choice, not access
  // control; this one runs before the catalogue is touched, so a refused request never reads a
  // partner row at all. RLS (0079) is the second, authoritative layer behind it.
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const role = (prof?.role as string) ?? "regular";
  if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />;

  const [{ data: rows }, { data: pending }] = await Promise.all([
    supabase.from("partner")
      .select("id,code,name,country_code,tier,status,currency,default_commission_pct,active")
      .order("name"),
    // RLS already scopes visibility (requester-own or office-visible); the approve/reject
    // RPCs re-enforce Admin-global / Master-tree server-side regardless of what renders.
    supabase.from("city_request")
      .select("id, country_code, requested_name, created_at, office_id, requested_by")
      .eq("status", "pending").order("created_at"),
  ]);

  // Reaching this line already means admin or master, so city review is open to this reader.
  // The flag stays a separate value because CityRequestsPanel is also the approve/reject UI and
  // its own server RPCs make the final decision.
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
