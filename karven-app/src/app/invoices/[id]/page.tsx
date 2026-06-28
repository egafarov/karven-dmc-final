import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import InvoiceClient from "./InvoiceClient";

export const dynamic = "force-dynamic";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: inv } = await supabase.from("invoice").select("*").eq("id", id).single();
  if (!inv) notFound();
  const { data: res } = await supabase.from("reservation").select("code, start_date, end_date").eq("id", inv.reservation_id).single();

  return <InvoiceClient invoice={inv} reservation={res ?? null} />;
}
