// Direct Reservations PR-2 — create page (server shell).
// A DIRECT reservation = a real reservation with NO quotation (quotation_id NULL, PR-1/0073).
// The quote→reservation conversion flow is untouched — this page is an ADDITIVE entry point.
// Finance parity with quotation authoring: finance is read-only for reservation authoring,
// so it gets a friendly notice instead of the form (the server action enforces it anyway).
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import NewDirectReservationForm from "./NewDirectReservationForm";
import { canUsePartnerCatalogue } from "@/lib/partner/catalogueAccess";
import { operationalToday } from "@/lib/time/operationalDay";

export const dynamic = "force-dynamic";

export default async function NewDirectReservationPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: prof } = await supabase.from("profile").select("role, office_id").eq("id", user.id).single();
  const role = (prof?.role as string) ?? "regular";
  const officeId = (prof?.office_id as string | null) ?? null;

  if (role === "finance") {
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-[#1b2c46]">New reservation</h1>
          <p className="mt-2 text-sm text-slate-600">Finance is read-only for reservation authoring. Ask an operations colleague to create the reservation — you can edit its money lines afterwards.</p>
          <Link href="/reservations" className="mt-4 inline-block rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Back to reservations</Link>
        </div>
      </main>
    );
  }

  // Partner is REQUIRED and must belong to the creator's office (same rule as quotation
  // authoring — the server action re-enforces it). The picker therefore offers exactly
  // the partners the action will accept.
  //
  // PCL-01 — for a role without catalogue access the query is not issued at all, and the form
  // shows a free-text company field instead of a picker. Fetching the directory and then
  // rendering a different control would still have put every partner name of the office into
  // this page's RSC payload, which is the leak the whole slice exists to close.
  const canPick = canUsePartnerCatalogue(role);
  const [{ data: partners }, { data: office }] = await Promise.all([
    canPick
      ? supabase.from("partner").select("id, name, office_id").order("name")
      : Promise.resolve({ data: [] as { id: string; name: string; office_id: string }[] }),
    officeId
      ? supabase.from("office").select("id, code, name").eq("id", officeId).maybeSingle()
      : Promise.resolve({ data: null } as { data: { id: string; code: string; name: string } | null }),
  ]);
  const ownPartners = (partners ?? []).filter((p) => p.office_id === officeId)
    .map((p) => ({ id: p.id as string, name: p.name as string }));

  return (
    <NewDirectReservationForm
      partners={ownPartners}
      canPickPartner={canPick}
      officeLabel={office ? `${office.code} — ${office.name}` : "—"}
      today={operationalToday()}
    />
  );
}
