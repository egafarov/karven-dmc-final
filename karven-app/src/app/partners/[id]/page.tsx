import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parseTenantConfig } from "@/lib/settings/config";
import { canAccessOffice, type OfficeNode } from "@/lib/auth/officeScope";
import PartnerDetailClient from "./PartnerDetailClient";

export const dynamic = "force-dynamic";

export default async function PartnerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: partner } = await supabase.from("partner").select("*").eq("id", id).single();
  if (!partner) notFound();

  const [{ data: contacts }, { data: quotations }, { data: reservations }, { data: brands }, { data: prof }, { data: offices }, { data: ts }] = await Promise.all([
    supabase.from("partner_contact").select("*").eq("partner_id", id).order("created_at"),
    supabase.from("quotation").select("id,title,market,start_date,end_date,status,created_at").eq("partner_id", id).order("created_at", { ascending: false }),
    supabase.from("reservation").select("id,code,title,status,start_date,end_date,created_at").eq("partner_id", id).order("created_at", { ascending: false }),
    supabase.from("brand").select("id, name").order("is_default", { ascending: false }).order("name"),
    supabase.from("profile").select("role, office_id, tenant_id").eq("id", user.id).single(), // S3/LEG-010
    supabase.from("office").select("id, tenant_id, parent_office_id"),                        // F1 office graph
    supabase.from("tenant_settings").select("config").maybeSingle(),                          // global default ladder
  ]);

  // S3 / LEG-010: partner default tiers are managed by Admin (global) or Master over the
  // partner's office TREE — computed server-side with the F1 capability layer (never client role).
  const role = (prof?.role as string) ?? "regular";
  const officeNodes: OfficeNode[] = (offices ?? []).map((o) => ({
    id: o.id as string, tenantId: o.tenant_id as string, parentOfficeId: (o.parent_office_id as string | null) ?? null,
  }));
  const canManagePaxTiers = role === "admin"
    || (role === "master" && canAccessOffice(
          { role, tenantId: (prof?.tenant_id as string) ?? "", officeId: (prof?.office_id as string | null) ?? null },
          officeNodes, partner.office_id as string));
  const globalTiers = parseTenantConfig(ts?.config).quoteDefaults.tiers;

  return (
    <PartnerDetailClient
      partner={partner}
      contacts={contacts ?? []}
      quotations={quotations ?? []}
      reservations={reservations ?? []}
      brands={brands ?? []}
      role={role}
      canManagePaxTiers={canManagePaxTiers}
      globalTiers={globalTiers}
    />
  );
}
