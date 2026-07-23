import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadBrandForReservation } from "@/lib/settings/brand";
import { blackoutsForRange, blackoutPlace, type Blackout } from "@/lib/blackout";
import { museumChecks, type ClosedMap, type ProgramDayLite } from "@/lib/reservation/museumcheck";
import { cleanProgram } from "@/lib/quote/program";
import { finalMenus, MENU_TBA } from "@/lib/reservation/finalMenus";
import { coverageSummary } from "@/lib/reservation/finalCoverage";
import PrintButton from "@/components/PrintButton";
import WordExportButton from "@/components/WordExportButton";
import { isDirectReservation } from "@/lib/reservation/direct";
import { docServiceList, type DocServiceLine } from "@/lib/reservation/docServices";

export const dynamic = "force-dynamic";

const fmtDate = (s?: string | null) =>
  s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

export default async function FinalItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const BRAND = await loadBrandForReservation(supabase, id);

  const { data: r } = await supabase.from("reservation").select("code,title,partner_name,market,status,start_date,end_date,snapshot,quotation_id").eq("id", id).single();
  if (!r) notFound();

  // Direct DRAFT gate (0074): an unfinalized draft is not a fully created reservation —
  // it must never produce a client/partner-facing document (server twin of the hidden links).
  if (isDirectReservation(r) && r.status === "draft") {
    return (
      <main className="min-h-screen bg-slate-100 p-6">
        <div className="mx-auto mt-10 max-w-xl rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 p-6 text-center">
          <div className="text-sm font-bold uppercase tracking-wide text-amber-800">Draft setup — not finalized</div>
          <p className="mt-2 text-sm text-amber-800">Reservation <span className="font-mono font-semibold">{r.code}</span> is still a draft. Finalize it before generating documents.</p>
          <Link href={`/reservations/${id}`} className="mt-4 inline-block rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Back to reservation</Link>
        </div>
      </main>
    );
  }
  const { data: days } = await supabase.from("itinerary_day").select("*").eq("reservation_id", id).order("day_no");
  const { data: allBlackouts } = await supabase.from("blackout").select("country, city, name, kind, from_date, to_date, note");
  const blackouts = blackoutsForRange((allBlackouts ?? []) as Blackout[], r.start_date, r.end_date);

  // a "final" doc is operational once confirmed — before that it is a working draft
  const isDraft = !["confirmed", "in_operation", "completed", "archived"].includes(r.status as string);

  // museum open-day check: cross the structured programme (snapshot) with catalogue closed days
  const program = cleanProgram((r.snapshot as { program?: unknown } | null)?.program) as ProgramDayLite[];
  const { data: landmarkRows } = await supabase.from("landmark").select("name, closed_days");
  const closedByName: ClosedMap = {};
  for (const l of landmarkRows ?? []) closedByName[String(l.name).trim().toLowerCase()] = (l.closed_days as number[]) ?? [];
  const museumWarnings = museumChecks(program, closedByName, r.start_date as string | null);

  // S4 (LEG-013) — MENUS section: client-safe dish content for CONFIRMED restaurant assignments only.
  // Loads NO cost/currency and never the internal menu name (AQA-030/031 + LEG-013).
  const { data: rsaRows } = await supabase
    .from("reservation_supplier_assignment")
    .select("category, status, restaurant_id, restaurant_menu_id")
    .eq("reservation_id", id).eq("category", "restaurant");
  const confRest = (rsaRows ?? []).filter((a) => a.status === "confirmed" && a.restaurant_id);
  const restIds = [...new Set(confRest.map((a) => a.restaurant_id))] as string[];
  const menuIds = [...new Set(confRest.map((a) => a.restaurant_menu_id).filter(Boolean))] as string[];
  const { data: restRows } = restIds.length
    ? await supabase.from("restaurant").select("id, name").in("id", restIds)
    : { data: [] as { id: string; name: string | null }[] };
  const { data: menuRows } = menuIds.length
    ? await supabase.from("restaurant_menu").select("id, content").in("id", menuIds)
    : { data: [] as { id: string; content: string | null }[] };
  const menus = finalMenus(rsaRows ?? [], restRows ?? [], menuRows ?? []);

  // S4c (LEG-014/025) — flat, reservation-level SERVICE COVERAGE. Loads category + status ONLY from the two
  // operational tables (0064) — never a supplier id/name or any cost — so no commercial data can surface.
  // Alpha assignments are per-reservation, so this is intentionally flat (no per-day coverage is fabricated).
  const { data: covRows } = await supabase
    .from("reservation_supplier_assignment").select("category, status").eq("reservation_id", id);
  const { data: covStates } = await supabase
    .from("reservation_supplier_category").select("category, status").eq("reservation_id", id);
  const coverage = coverageSummary(covStates ?? [], covRows ?? []);

  // Direct reservations (PR-3): booked service lines for the client copy — names, category
  // labels and dates ONLY (no sale/cost/supplier columns in the query). Quote-based pages
  // issue ZERO extra queries and render exactly as before.
  const direct = isDirectReservation(r);
  const { data: svcRows } = direct
    ? await supabase.from("reservation_service_line").select("name, category, service_date, status")
        .eq("reservation_id", id).order("service_date").order("created_at")
    : { data: null };
  const directServices = docServiceList((svcRows ?? []) as DocServiceLine[]);

  const confirmed = !isDraft;
  const tbc = (v: string | null | undefined) => (v && v.trim() ? v : confirmed ? "[TBC]" : "");

  return (
    <main className="min-h-screen bg-slate-100 p-6 print:bg-white print:p-0">
      <style>{`@media print { .no-print{display:none!important} @page{margin:14mm} body{background:#fff} }`}</style>
      <div className="mx-auto mb-3 flex max-w-3xl items-center justify-between no-print">
        <Link href={`/reservations/${id}`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Reservation</Link>
        <div className="flex gap-2"><WordExportButton targetId="finaldoc" filename={`Final-Itinerary-${r.code}`} /><PrintButton /></div>
      </div>

      {/* S4c (LEG-014/025) — Service readiness: flat, status + counts ONLY, NEVER supplier/cost. Rendered
          OUTSIDE #finaldoc (and no-print) so it is excluded from BOTH the browser print AND the Word export
          (which serializes #finaldoc) — a screen-only internal ops pre-check that can never reach the client copy. */}
      <section className="mx-auto mb-3 max-w-3xl rounded-lg border border-slate-300 bg-slate-50 p-3 text-xs no-print">
        <div className="font-bold uppercase tracking-wide text-slate-600">Service readiness — internal</div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {coverage.map((c) => {
            const tone =
              c.status === "confirmed" ? "border-emerald-300 bg-emerald-50 text-emerald-800"
              : c.status === "partial" ? "border-amber-300 bg-amber-50 text-amber-800"
              : c.status === "pending" ? "border-red-300 bg-red-50 text-red-800"
              : "border-slate-200 bg-white text-slate-500";
            return (
              <div key={c.category} className={`rounded border px-2 py-1 ${tone}`}>
                <div className="font-semibold">{c.label}</div>
                <div>{c.statusLabel}{c.total > 0 ? ` · ${c.confirmed}/${c.total}` : ""}</div>
              </div>
            );
          })}
        </div>
        <p className="mt-1 text-[10px] text-slate-500">Confirmation status only — no supplier or cost data. Internal pre-check; excluded from the client print and Word export.</p>
      </section>

      <article id="finaldoc" className="mx-auto max-w-3xl rounded-xl bg-white p-10 text-[13px] leading-relaxed text-slate-800 shadow-sm print:rounded-none print:shadow-none">
        {isDraft && (
          <div className="mb-4 rounded-lg border-2 border-dashed border-amber-400 bg-amber-50 px-4 py-2 text-center text-sm font-bold uppercase tracking-widest text-amber-800">
            Draft — not yet confirmed · for internal review only
          </div>
        )}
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

        {museumWarnings.length > 0 && (
          <section className="mb-5 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 no-print">
            <div className="font-bold uppercase tracking-wide">Operational checks — museum open days</div>
            <ul className="mt-1 space-y-0.5">
              {museumWarnings.map((w, i) => (
                <li key={i}>
                  ⛔ <b>{w.name}</b> is closed on <b>{w.weekday}</b> (Day {w.dayIndex + 1}, {fmtDate(w.date)})
                  {w.suggestDate ? <> — consider moving to <b>Day {(w.suggestDayIndex ?? 0) + 1}</b> ({fmtDate(w.suggestDate)})</> : <> — no open day within this tour; choose an alternative</>}.
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[10px] text-red-700">This check is for the operations team and is not printed on the client copy.</p>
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
                {(d.hotel || confirmed) && <span>🏨 {tbc(d.hotel)}</span>}
                {(d.meals || confirmed) && <span>🍽 {tbc(d.meals)}</span>}
                {(d.guide || confirmed) && <span>🧑‍🏫 {tbc(d.guide)}</span>}
                {(d.transport || confirmed) && <span>🚐 {tbc(d.transport)}</span>}
              </div>
              {d.notes && <p className="mt-1 text-xs italic text-slate-500">{d.notes}</p>}
            </div>
          ))}
          {(days ?? []).length === 0 && <p className="py-6 text-center text-slate-400">{direct ? "Programme as per the booked services below." : "No day plan entered yet. Build it on the reservation page."}</p>}
        </section>

        {/* Direct reservations (PR-3): booked services — client-safe (name/date/category only). */}
        {direct && (
          <section className="mt-6">
            <h2 className="mb-2 border-b border-slate-200 pb-1 text-sm font-bold uppercase tracking-widest text-[#0c6f84]">Booked services</h2>
            {directServices.length === 0 ? <p className="text-sm text-slate-400">No services entered yet.</p> : (
            <table className="w-full border-collapse text-sm">
              <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
                <th className="py-1.5">Service</th><th>Date</th><th>Category</th></tr></thead>
              <tbody>
                {directServices.map((sv, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-1.5 pr-2 font-medium text-[#1b2c46]">{sv.name}</td>
                    <td className="pr-2 text-slate-600">{fmtDate(sv.date)}</td>
                    <td className="text-slate-600">{sv.category}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </section>
        )}

        {/* S4 (LEG-013) — MENUS: client-safe dish content for confirmed restaurants; internal menu name never shown. */}
        {menus.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-2 border-b border-slate-200 pb-1 text-sm font-bold uppercase tracking-widest text-[#0c6f84]">Menus</h2>
            <div className="space-y-2">
              {menus.map((m, i) => (
                <div key={i} className="rounded-lg border border-slate-200 p-3">
                  <div className="text-sm font-bold text-[#1b2c46]">{m.restaurantName}</div>
                  {m.content
                    ? <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-700">{m.content}</p>
                    : <p className="mt-0.5 text-sm italic text-slate-500">{MENU_TBA}</p>}
                </div>
              ))}
            </div>
          </section>
        )}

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
