/**
 * F6.1 — hidden QA harness INDEX (staging/local ONLY; direct URL only — no
 * navigation anywhere links here). Protection layers before ANY data access:
 * hard production-ref block + server-side QA_HARNESS=on flag → notFound().
 * Normal user-session auth/RLS (no service role, no bypass, no RLS changes).
 */
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { qaHarnessAllowed } from "./harnessGuard";

export const dynamic = "force-dynamic";

export default async function QaItineraryCollabIndex() {
  if (!qaHarnessAllowed({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    qaFlag: process.env.QA_HARNESS,
  })) notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: quotations }, { data: reservations }] = await Promise.all([
    supabase.from("quotation").select("id, title, status").order("created_at", { ascending: false }).limit(20),
    supabase.from("reservation").select("id, code, title, status").order("created_at", { ascending: false }).limit(20),
  ]);

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <p className="rounded border-2 border-red-500 bg-red-50 px-4 py-2 text-sm font-bold text-red-700">
        STAGING QA ONLY — multi-office itinerary collaboration harness
      </p>
      <section>
        <h2 className="mb-1 text-sm font-semibold text-slate-800">Quotations</h2>
        <ul className="space-y-0.5">
          {(quotations ?? []).map((q) => (
            <li key={q.id}>
              <a className="text-xs text-blue-700 underline" href={`/qa/itinerary-collab/quotation/${q.id}`}>
                {q.title || q.id} · {q.status}
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-1 text-sm font-semibold text-slate-800">Reservations</h2>
        <ul className="space-y-0.5">
          {(reservations ?? []).map((r) => (
            <li key={r.id}>
              <a className="text-xs text-blue-700 underline" href={`/qa/itinerary-collab/reservation/${r.id}`}>
                {r.code ? `${r.code} · ` : ""}{r.title || r.id} · {r.status}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
