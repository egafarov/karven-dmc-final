import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parseTenantConfig } from "@/lib/settings/config";
import { canAccessOffice, type OfficeNode } from "@/lib/auth/officeScope";
import PartnerDetailClient from "./PartnerDetailClient";
import { canSeePartnerPaymentTerms } from "@/lib/partner/payment";

export const dynamic = "force-dynamic";

export default async function PartnerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: partner } = await supabase.from("partner").select("*").eq("id", id).single();
  if (!partner) notFound();

  const [{ data: contacts }, { data: quotations }, { data: reservations }, { data: brands }, { data: prof }, { data: offices }, { data: ts }, { data: langRows }, { data: cities }, { data: pendingReqs }, { data: reviewRows }] = await Promise.all([
    supabase.from("partner_contact").select("*").eq("partner_id", id).order("created_at"),
    supabase.from("quotation").select("id,title,market,start_date,end_date,status,created_at").eq("partner_id", id).order("created_at", { ascending: false }),
    supabase.from("reservation").select("id,code,title,status,start_date,end_date,created_at").eq("partner_id", id).order("created_at", { ascending: false }),
    supabase.from("brand").select("id, name").order("is_default", { ascending: false }).order("name"),
    supabase.from("profile").select("role, office_id, tenant_id").eq("id", user.id).single(), // S3/LEG-010
    supabase.from("office").select("id, tenant_id, parent_office_id"),                        // F1 office graph
    supabase.from("tenant_settings").select("config").maybeSingle(),                          // global default ladder
    supabase.from("partner_language").select("language_code").eq("partner_id", id).order("language_code"), // S1
    supabase.from("city").select("id, country_code, name").order("name"),                     // S1 approved catalogue
    supabase.from("city_request").select("id, country_code, requested_name").eq("partner_id", id).eq("status", "pending").order("created_at"), // S1
    supabase.from("partner_migration_review").select("field, legacy_value, classification").eq("partner_id", id), // S1 evidence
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

  // S1 / LEG-001: a review warning stays visible while the legacy value is unmapped AND the
  // controlled field is still empty (ambiguous/unmapped rows only; 'mapped'/'preserved' are evidence).
  const reviewNotes = (reviewRows ?? [])
    .filter((r) => r.classification === "ambiguous" || r.classification === "unmapped")
    .filter((r) => (r.field === "country" ? partner.country_code == null
      : r.field === "payment_terms" ? partner.payment_term_code == null : true))
    .map((r) => ({ field: r.field as string, legacyValue: r.legacy_value as string }));

  // Owner decision (2026-07-22): partner-side payment terms are visible ONLY to Admin/Master/Finance.
  // For Supervisor/Regular, strip the four payment fields server-side (never sent to the client) and
  // filter their migration-review notes; the Payment card is also gated below. Supplier-side operational
  // finance is unaffected — this is a partner-side gate only.
  // Owner decision (2026-07-24): credit_limit is a commercial figure gated EXACTLY like payment terms —
  // strip it too for Supervisor/Regular so it is never sent to their client (Admin/Master/Finance keep it).
  const canSeePayment = canSeePartnerPaymentTerms(role);
  const partnerForClient = canSeePayment ? partner : {
    ...partner, payment_term_code: null, payment_method: null,
    prepayment_days_before_arrival: null, credit_days: null, credit_limit: null,
  };
  const reviewNotesForClient = canSeePayment ? reviewNotes : reviewNotes.filter((n) => n.field !== "payment_terms");

  return (
    <PartnerDetailClient
      partner={partnerForClient}
      canSeePayment={canSeePayment}
      contacts={contacts ?? []}
      quotations={quotations ?? []}
      reservations={reservations ?? []}
      brands={brands ?? []}
      role={role}
      canManagePaxTiers={canManagePaxTiers}
      globalTiers={globalTiers}
      languageCodes={(langRows ?? []).map((r) => r.language_code as string)}
      cities={(cities ?? []).map((c) => ({ id: c.id as string, countryCode: c.country_code as string, name: c.name as string }))}
      pendingCityRequests={(pendingReqs ?? []).map((r) => ({ id: r.id as string, countryCode: r.country_code as string, requestedName: r.requested_name as string }))}
      reviewNotes={reviewNotesForClient}
    />
  );
}
