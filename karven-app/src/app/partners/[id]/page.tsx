import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PartnerDetailClient from "./PartnerDetailClient";

export const dynamic = "force-dynamic";

export default async function PartnerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: partner } = await supabase.from("partner").select("*").eq("id", id).single();
  if (!partner) notFound();

  const [{ data: contacts }, { data: quotations }, { data: reservations }, { data: brands }] = await Promise.all([
    supabase.from("partner_contact").select("*").eq("partner_id", id).order("created_at"),
    supabase.from("quotation").select("id,title,market,start_date,end_date,status,created_at").eq("partner_id", id).order("created_at", { ascending: false }),
    supabase.from("reservation").select("id,code,title,status,start_date,end_date,created_at").eq("partner_id", id).order("created_at", { ascending: false }),
    supabase.from("brand").select("id, name").order("is_default", { ascending: false }).order("name"),
  ]);

  return (
    <PartnerDetailClient
      partner={partner}
      contacts={contacts ?? []}
      quotations={quotations ?? []}
      reservations={reservations ?? []}
      brands={brands ?? []}
    />
  );
}
