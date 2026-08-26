import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import HotelsManager from "./HotelsManager";
import { operationalToday } from "@/lib/time/operationalDay";
import { canEditHotelCatalogue } from "@/lib/hotel/editAccess";

export const dynamic = "force-dynamic";

export default async function HotelsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  // suppliers (incl. hotels) are office-scoped: RLS allows own-office writes + admin/master cross-office.
  // S3e-4 — the Baku operational day, computed ONCE here for this request and handed to the
  // client tree. Hotels used to compute its own UTC day inside "use client" components, which
  // is both the wrong day (contract/rate badges turned over at 04:00 Baku, four hours after
  // every other screen) and the two-clock hydration hazard fixed on the reservation screens:
  // a client component renders on the server and again in the browser, so an own clock is two
  // clocks. Only WHICH day string is fed in changes here — no status rule is touched.
  const today = operationalToday();
  // HOTEL-ROLES-01 — the edit right is a NAMED predicate now, not a role list that happened to
  // contain every role. Nothing about LOADING this screen changes: the six reads below still run
  // for every authenticated role and the page still renders in full. What narrows is the WRITE
  // right, here and again inside all ten server actions, so a hidden button is the courtesy and
  // the action guard is the door.
  const canEdit = canEditHotelCatalogue(prof?.role);

  // All scoped by RLS to the signed-in user's tenant/office.
  const [{ data: hotels }, { data: rates }, { data: stops }, { data: allotments }, { data: movements }, { data: contacts }] =
    await Promise.all([
      supabase.from("supplier").select("*").eq("category", "hotel").order("name"),
      supabase.from("hotel_rate").select("*"),
      supabase.from("stop_sale").select("*"),
      supabase.from("allotment").select("*"),
      supabase.from("allotment_movement").select("*"),
      supabase.from("supplier_contact").select("*").order("created_at"),
    ]);

  return (
    <HotelsManager
      hotels={hotels ?? []}
      rates={rates ?? []}
      stops={stops ?? []}
      contacts={contacts ?? []}
      allotments={allotments ?? []}
      movements={movements ?? []}
      canEdit={canEdit}
      today={today}
    />
  );
}
