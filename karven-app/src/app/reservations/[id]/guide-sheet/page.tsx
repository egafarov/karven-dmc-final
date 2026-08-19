import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addDaysStr } from "@/lib/quote/build";
import { roomingList } from "@/lib/reservation/rooming";
import { cleanProgram } from "@/lib/quote/program";
import { restaurantsInProgramme, guideSheetPax, type RestaurantInfo, type ProgramLite } from "@/lib/reservation/guidesheet";
import PrintButton from "@/components/PrintButton";
import WordExportButton from "@/components/WordExportButton";
import { loadBrandForReservation } from "@/lib/settings/brand";
import { isDirectReservation } from "@/lib/reservation/direct";
import { docServiceList, type DocServiceLine } from "@/lib/reservation/docServices";
// QUOTE-MANUAL-HOTEL-01 addendum (MINOR-1) — the same word the Sales Itinerary and the voucher
// print for a stay whose hotel has no name yet. A guide reading a blank cell has to go and ask.
import { stayHotelLabel } from "@/lib/quote/hotelOptions";

export const dynamic = "force-dynamic";
const BOARD: Record<string, string> = { RO: "Room only", BB: "Bed & breakfast", HB: "Half board", FB: "Full board", any: "Bed & breakfast" };
const CAT_LABEL: Record<string, string> = { meal: "Meals", museum: "Sightseeing & entrances", entrance: "Sightseeing & entrances", guide: "Guiding", transport: "Transport", water: "Water on board", exp: "Operational services", other: "Other services" };
const fmtDate = (s?: string | null) =>
  s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" }) : "—";

type Stay = { hotelName: string; nights: number; board?: string };
type Line = { name: string; cat: string };
type Snap = { stays?: Stay[]; checkIns?: string[]; lines?: Line[]; results?: { pax: number }[] };

export default async function GuideSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const BRAND = await loadBrandForReservation(supabase, id);

  const { data: r } = await supabase.from("reservation").select("code,title,partner_name,market,start_date,end_date,snapshot,actual_pax,expected_pax,selected_tier_pax,quotation_id,status").eq("id", id).single();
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
  const { data: travelers } = await supabase.from("traveler").select("full_name, kind, room_no, room_type, nationality").eq("reservation_id", id);
  const { data: dayRows } = await supabase.from("itinerary_day").select("*").eq("reservation_id", id).order("day_no");
  const { data: cashRows } = await supabase.from("guide_cash").select("guide_name, kind, amount, currency, note").eq("reservation_id", id).order("created_at");
  const { data: noteRows } = await supabase.from("reservation_note").select("body, visibility, created_at").eq("reservation_id", id).neq("visibility", "private").order("created_at", { ascending: false });

  // restaurant call-ahead: cross the programme meal items with the restaurant catalogue
  const program = cleanProgram((r.snapshot as { program?: unknown } | null)?.program) as ProgramLite;
  const { data: restRows } = await supabase.from("restaurant").select("id, name, city, phone").eq("active", true);
  const restIds = (restRows ?? []).map((x) => x.id as string);
  const [{ data: contacts }, { data: menus }] = restIds.length
    ? await Promise.all([
        supabase.from("restaurant_contact").select("restaurant_id, mobile, is_call_ahead").in("restaurant_id", restIds),
        supabase.from("restaurant_menu").select("restaurant_id, name").in("restaurant_id", restIds),
      ])
    : [{ data: [] as { restaurant_id: string; mobile: string | null; is_call_ahead: boolean }[] }, { data: [] as { restaurant_id: string; name: string }[] }];
  const byName: Record<string, RestaurantInfo> = {};
  for (const rest of restRows ?? []) {
    const ca = (contacts ?? []).filter((c) => c.restaurant_id === rest.id && c.is_call_ahead);
    const ms = (menus ?? []).filter((m) => m.restaurant_id === rest.id).map((m) => m.name as string);
    byName[String(rest.name).trim().toLowerCase()] = {
      name: rest.name as string, city: (rest.city as string | null) ?? null,
      phone: (rest.phone as string | null) ?? ca[0]?.mobile ?? null,
      callAhead: ca.length > 0, menus: ms,
    };
  }
  const callAheadRestaurants = restaurantsInProgramme(program, byName);

  // Direct reservations (PR-3): booked service lines for the guide — names, category labels
  // and dates ONLY (no sale/cost/supplier columns in the query; this internal sheet still
  // carries no commercial values). Quote-based sheets issue ZERO extra queries.
  const direct = isDirectReservation(r);
  const { data: svcRows } = direct
    ? await supabase.from("reservation_service_line").select("name, category, service_date, status")
        .eq("reservation_id", id).order("service_date").order("created_at")
    : { data: null };
  const directServices = docServiceList((svcRows ?? []) as DocServiceLine[]);

  const s = (r.snapshot ?? {}) as Snap;
  const stays = s.stays ?? [];
  const checkIns = s.checkIns ?? [];
  const lines = s.lines ?? [];
  const rooming = roomingList(travelers ?? []);
  // P2-CORE-1 (B3-FIX): entered names first, then truth fields (actual → expected → selected
  // tier). Documents never guess pax from the largest quote tier (AQA-019); when the size is
  // genuinely unknown, paxNum is null and the sheet prints "PAX TBD" — never "0 pax".
  const paxNum = guideSheetPax(rooming.totals.pax, {
    actual_pax: r.actual_pax as number | null,
    expected_pax: r.expected_pax as number | null,
    selected_tier_pax: r.selected_tier_pax as number | null,
  });

  const byCat = new Map<string, Set<string>>();
  for (const l of lines) {
    const key = CAT_LABEL[l.cat] ?? "Other services";
    if (!byCat.has(key)) byCat.set(key, new Set());
    byCat.get(key)!.add(l.name);
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 print:bg-white print:p-0">
      <style>{`@media print { .no-print{display:none!important} @page{margin:12mm} body{background:#fff} }`}</style>
      <div className="mx-auto mb-3 flex max-w-3xl items-center justify-between no-print">
        <Link href={`/reservations/${id}`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Reservation</Link>
        <div className="flex gap-2"><WordExportButton targetId="guidedoc" filename={`Guide-Sheet-${r.code}`} /><PrintButton /></div>
      </div>

      <article id="guidedoc" className="mx-auto max-w-3xl rounded-xl bg-white p-10 text-[13px] text-slate-800 shadow-sm print:rounded-none print:shadow-none">
        <header className="mb-5 flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            {BRAND.logo && <img src={BRAND.logo} alt="" className="mb-1 h-12 object-contain" />}
            <div className="text-2xl font-extrabold tracking-tight text-[#1b2c46]">{BRAND.name}</div>
            <div className="text-xs text-slate-500">{BRAND.tagline}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold uppercase tracking-widest text-[#0c6f84]">Guide Operation Sheet</div>
            <div className="font-mono text-xs text-slate-600">{r.code}</div>
          </div>
        </header>

        <section className="mb-4 grid grid-cols-2 gap-y-1 text-sm">
          <div><span className="text-slate-500">Programme:</span> <b>{r.title}</b></div>
          <div className="text-right"><span className="text-slate-500">Dates:</span> {fmtDate(r.start_date)} → {fmtDate(r.end_date)}</div>
          <div><span className="text-slate-500">Agent:</span> {r.partner_name ?? "—"}</div>
          <div className="text-right"><span className="text-slate-500">Group:</span> {paxNum != null ? `${paxNum} pax (${rooming.totals.adults} ad / ${rooming.totals.children} ch)` : "PAX TBD"}</div>
        </section>

        <section className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm">
          <span className="font-bold text-red-800">EMERGENCY / OPS:</span> {BRAND.emergency}
        </section>

        {/* direct reservations have no snapshot stays/lines — the Booked-services table below carries them */}
        {!direct && (
        <section className="mb-4">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Accommodation schedule</h2>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500"><th className="py-1.5">Check-in</th><th>Check-out</th><th>Hotel</th><th>Nts</th><th>Basis</th></tr></thead>
            <tbody>
              {stays.map((st, i) => {
                const cin = checkIns[i] ?? "";
                const cout = cin ? addDaysStr(cin, Number(st.nights) || 0) : "";
                return (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-1.5 pr-2 text-slate-600">{fmtDate(cin)}</td>
                    <td className="pr-2 text-slate-600">{fmtDate(cout)}</td>
                    <td className="pr-2 font-medium text-[#1b2c46]">{stayHotelLabel(st.hotelName)}</td>
                    <td className="pr-2">{st.nights}</td>
                    <td className="text-slate-600">{BOARD[st.board ?? "any"] ?? "Bed & breakfast"}</td>
                  </tr>
                );
              })}
              {stays.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-slate-400">—</td></tr>}
            </tbody>
          </table>
        </section>
        )}

        {!direct && (
        <section className="mb-4">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Included services</h2>
          {byCat.size === 0 ? <p className="text-sm text-slate-400">As per programme.</p> : (
            <ul className="list-disc space-y-0.5 pl-5 text-sm">
              {[...byCat.entries()].map(([cat, names]) => <li key={cat}>{cat}: {[...names].join(", ")}</li>)}
            </ul>
          )}
        </section>
        )}

        {/* Direct reservations (PR-3): booked services — name/date/category only, no commercial data. */}
        {direct && (
          <section className="mb-4">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Booked services</h2>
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

        {(dayRows ?? []).length > 0 && (
          <section className="mb-4">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Day-by-day programme</h2>
            <div className="space-y-2">
              {(dayRows ?? []).map((d) => (
                <div key={d.id} className="rounded border border-slate-200 p-2">
                  <div className="flex items-baseline gap-2">
                    <span className="rounded bg-[#1b2c46] px-1.5 py-0.5 text-[11px] font-bold text-white">Day {d.day_no}</span>
                    <span className="text-sm font-bold text-[#1b2c46]">{d.title ?? ""}</span>
                    <span className="ml-auto text-xs text-slate-500">{fmtDate(d.day_date)}</span>
                  </div>
                  {d.summary && <p className="mt-0.5 whitespace-pre-wrap text-xs text-slate-700">{d.summary}</p>}
                  <div className="mt-0.5 flex flex-wrap gap-x-4 text-xs text-slate-600">
                    {d.guide && <span>🧑‍🏫 {d.guide}</span>}
                    {d.transport && <span>🚐 {d.transport}</span>}
                    {d.meals && <span>🍽 {d.meals}</span>}
                  </div>
                  {d.notes && <p className="mt-0.5 text-xs italic text-slate-500">{d.notes}</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        {callAheadRestaurants.length > 0 && (
          <section className="mb-4">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Restaurants — call ahead</h2>
            <table className="w-full border-collapse text-sm">
              <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500"><th className="py-1.5">Restaurant</th><th>City</th><th>Phone</th><th>Menu</th></tr></thead>
              <tbody>
                {callAheadRestaurants.map((r2, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-1.5 font-medium text-[#1b2c46]">{r2.name}{r2.callAhead && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">call ahead</span>}</td>
                    <td className="text-slate-600">{r2.city ?? "—"}</td>
                    <td className="text-slate-600">{r2.phone ?? "—"}</td>
                    <td className="text-slate-600">{r2.menus.length ? r2.menus.join(", ") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {(cashRows ?? []).length > 0 && (
          <section className="mb-4">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Cash advances</h2>
            <table className="w-full border-collapse text-sm">
              <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500"><th className="py-1.5">Guide</th><th>Kind</th><th className="text-right">Amount</th><th>Note</th></tr></thead>
              <tbody>
                {(cashRows ?? []).map((c, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-1.5">{c.guide_name ?? "—"}</td>
                    <td className="capitalize text-slate-600">{c.kind ?? "—"}</td>
                    <td className="text-right tabular-nums font-medium">{c.currency} {Number(c.amount).toLocaleString("en-US")}</td>
                    <td className="text-slate-500">{c.note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {(noteRows ?? []).length > 0 && (
          <section className="mb-4">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Briefing notes</h2>
            <ul className="space-y-1 text-sm text-slate-700">
              {(noteRows ?? []).map((n, i) => <li key={i} className="rounded border border-slate-100 bg-slate-50 px-2 py-1 whitespace-pre-wrap">{n.body}</li>)}
            </ul>
          </section>
        )}

        <section className="mb-2">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Roll-call ({rooming.totals.pax} pax)</h2>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500"><th className="py-1 w-8">#</th><th>Name</th><th>Type</th><th>Room</th><th>Nationality</th><th className="w-16">Present</th></tr></thead>
            <tbody>
              {(travelers ?? []).map((t, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-1.5 text-slate-400">{i + 1}</td>
                  <td>{t.full_name || <span className="text-slate-400">(no name)</span>}</td>
                  <td>{t.kind === "child" ? "child" : "adult"}</td>
                  <td>{t.room_no ?? "—"}{t.room_type ? ` (${t.room_type})` : ""}</td>
                  <td>{t.nationality ?? "—"}</td>
                  <td className="text-slate-300">▢</td>
                </tr>
              ))}
              {(travelers ?? []).length === 0 && <tr><td colSpan={6} className="py-3 text-center text-slate-400">No traveler list entered.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="mt-4 text-sm">
          <div className="text-xs uppercase text-slate-500">Operational notes</div>
          <div className="mt-1 h-16 rounded border border-dashed border-slate-300"></div>
        </section>

        <footer className="mt-6 border-t border-slate-200 pt-3 text-center text-xs text-slate-400">{BRAND.name} · internal operational document — not for the client</footer>
      </article>
    </main>
  );
}
