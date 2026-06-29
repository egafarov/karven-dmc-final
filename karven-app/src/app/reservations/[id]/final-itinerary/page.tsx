import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadBrandForReservation } from "@/lib/settings/brand";
import { blackoutsForRange, blackoutPlace, type Blackout } from "@/lib/blackout";
import PrintButton from "@/components/PrintButton";

export const dynamic = "force-dynamic";

const fmtDate = (s?: string | null) =>
  s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

export default async function FinalItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const BRAND = await loadBrandForReservation(supabase, id);

  const { data: r } = await supabase.from("reservation").select("code,title,partner_name,market,start_date,end_date").eq("id", id).single();
  if (!r) notFound();
  const { data: days } = await supabase.from("itinerary_day").select("*").eq("reservation_id", id).order("day_no");
  const { data: allBlackouts } = await supabase.from("blackout").select("country, city, name, kind, from_date, to_date, note");
  const blackouts = blackoutsForRange((allBlackouts ?? []) as Blackout[], r.start_date, r.end_date);

  return (
    <main className="min-h-screen bg-slate-100 p-6 print:bg-white print:p-0">
      <style>{`@media print { .no-print{display:none!important} @page{margin:14mm} body{background:#fff} }`}</style>
      <div className="mx-auto mb-3 flex max-w-3xl items-center justify-between no-print">
        <Link href={`/reservations/${id}`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Reservation</Link>
        <PrintButton />
      </div>

      <article className="mx-auto max-w-3xl rounded-xl bg-white p-10 text-[13px] leading-relaxed text-slate-800 shadow-sm print:rounded-none print:shadow-none">
        <header className="mb-6 flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            {BRAND.logo && <img src={BRAND.logo} alt="" className="mb-1 h-12 object-contain" />}
            <div className="text-2xl font-extrabold tracking-tight text-[#1b2c46]">{BRAND.name}</div>
            <div className="text-xs text-slate-500">{BRAND.tagline}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold uppercase tracking-widest text-[#0c6f84]">Final Itinerary</div>
            <div className="font-mono text-xs text-slate-600">{r.code}</div>
          </div>
        </header>

        <section className="mb-5 grid grid-cols-2 gap-y-1 text-sm">
          <div><span className="text-slate-500">Programme:</span> <b>{r.title}</b></div>
          <div className="text-right"><span className="text-slate-500">Dates:</span> {fmtDate(r.start_date)} → {fmtDate(r.end_date)}</div>
          <div><span className="text-slate-500">Agent:</span> {r.partner_name ?? "—"}</div>
          <div className="text-right"><span className="text-slate-500">Type:</span> {r.market === "individual" ? "Individual / FIT" : "Group"}</div>
        </section>

        {blackouts.length > 0 && (
          <section className="mb-5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <div className="font-bold uppercase tracking-wide">Operational notes — blackout dates</div>
            <ul className="mt-1 space-y-0.5">
              {blackouts.map((b, i) => (
                <li key={i}>{b.kind === "hard" ? "⛔" : "•"} <b>{b.name}</b> — {blackoutPlace(b)} · {fmtDate(b.from_date)} → {fmtDate(b.to_date)}{b.note ? ` (${b.note})` : ""}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="space-y-3">
          {(days ?? []).map((d) => (
            <div key={d.id} className="rounded-lg border border-slate-200 p-3">
              <div className="mb-1 flex items-baseline gap-2">
                <span className="rounded bg-[#1b2c46] px-2 py-0.5 text-xs font-bold text-white">Day {d.day_no}</span>
                <span className="text-sm font-bold text-[#1b2c46]">{d.title ?? ""}</span>
                <span className="ml-auto text-xs text-slate-500">{fmtDate(d.day_date)}</span>
              </div>
              {d.summary && <p className="whitespace-pre-wrap text-sm text-slate-700">{d.summary}</p>}
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-600">
                {d.hotel && <span>🏨 {d.hotel}</span>}
                {d.meals && <span>🍽 {d.meals}</span>}
                {d.guide && <span>🧑‍🏫 {d.guide}</span>}
                {d.transport && <span>🚐 {d.transport}</span>}
              </div>
              {d.notes && <p className="mt-1 text-xs italic text-slate-500">{d.notes}</p>}
            </div>
          ))}
          {(days ?? []).length === 0 && <p className="py-6 text-center text-slate-400">No day plan entered yet. Build it on the reservation page.</p>}
        </section>

        <section className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm">
          <span className="font-bold text-red-800">Emergency / 24-7:</span> {BRAND.emergency}
        </section>

        <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-xs text-slate-400">
          {BRAND.name} · {BRAND.tagline} — confirmed operational itinerary
        </footer>
      </article>
    </main>
  );
}
