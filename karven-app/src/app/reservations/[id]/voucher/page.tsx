import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addDaysStr } from "@/lib/quote/build";
import PrintButton from "@/components/PrintButton";
import WordExportButton from "@/components/WordExportButton";
import { loadBrandForReservation, shouldRenderStamp } from "@/lib/settings/brand";
import { paxDisplay } from "@/lib/reservation/truth";
import { isDirectReservation } from "@/lib/reservation/direct";
import { docServiceList, type DocServiceLine } from "@/lib/reservation/docServices";
// QUOTE-MANUAL-HOTEL-01 addendum (MINOR-1) — the same word the Sales Itinerary prints for a stay
// whose hotel has no name yet. This document goes to the hotel; a blank cell is not an answer.
import { stayHotelLabel } from "@/lib/quote/hotelOptions";
import { operationalToday } from "@/lib/time/operationalDay";

export const dynamic = "force-dynamic";
const BOARD: Record<string, string> = { RO: "Room only", BB: "Bed & breakfast", HB: "Half board", FB: "Full board", any: "Bed & breakfast" };
const CAT_LABEL: Record<string, string> = { meal: "Meals", museum: "Sightseeing & entrances", entrance: "Sightseeing & entrances", guide: "Guiding", transport: "Transport", water: "Water on board", exp: "Operational services", other: "Other services" };

const fmtDate = (s?: string | null) =>
  s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

type Stay = { hotelName: string; nights: number; board?: string };
type Line = { name: string; cat: string };
type Snap = { stays?: Stay[]; checkIns?: string[]; lines?: Line[]; results?: { pax: number }[] };

export default async function VoucherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const BRAND = await loadBrandForReservation(supabase, id);

  const { data: r } = await supabase
    .from("reservation").select("code,title,market,start_date,end_date,status,snapshot,actual_pax,actual_foc,expected_pax,expected_foc,selected_tier_label,quotation_id").eq("id", id).single();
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

  const s = (r.snapshot ?? {}) as Snap;
  const stays = Array.isArray(s.stays) ? s.stays : [];
  const checkIns = Array.isArray(s.checkIns) ? s.checkIns : [];
  const lines = Array.isArray(s.lines) ? s.lines : [];
  // P2-CORE-1: truth fallback (actual → expected → selected tier → placeholder) —
  // documents never guess pax from the largest quote tier anymore (AQA-019).
  const paxInfo = paxDisplay({
    actualPax: r.actual_pax as number | null, actualFoc: r.actual_foc as number | null,
    expectedPax: r.expected_pax as number | null, expectedFoc: r.expected_foc as number | null,
    selectedTierLabel: r.selected_tier_label as string | null,
  });
  const voucherNo = `VCH-${String(r.code).replace(/^R-/, "")}`;

  // Direct reservations (PR-3): show WHAT is booked from the service lines — names, category
  // labels and dates ONLY (the query has no sale/cost/supplier columns, so nothing commercial
  // can leak). Quote-based vouchers issue ZERO extra queries and render exactly as before.
  const direct = isDirectReservation(r);
  const { data: svcRows } = direct
    ? await supabase.from("reservation_service_line").select("name, category, service_date, status")
        .eq("reservation_id", id).order("service_date").order("created_at")
    : { data: null };
  const directServices = docServiceList((svcRows ?? []) as DocServiceLine[]);

  const byCat = new Map<string, Set<string>>();
  for (const l of lines) {
    const key = CAT_LABEL[l.cat] ?? "Other services";
    if (!byCat.has(key)) byCat.set(key, new Set());
    byCat.get(key)!.add(l.name);
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 print:bg-white print:p-0">
      <style>{`@media print { .no-print{display:none!important} @page{margin:14mm} body{background:#fff} }`}</style>

      <div className="mx-auto mb-3 flex max-w-3xl items-center justify-between no-print">
        <Link href="/reservations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Reservations</Link>
        <div className="flex gap-2"><WordExportButton targetId="voucherdoc" filename={`Voucher-${r.code}`} /><PrintButton /></div>
      </div>

      <article id="voucherdoc" className="mx-auto max-w-3xl rounded-xl bg-white p-10 text-[13px] leading-relaxed text-slate-800 shadow-sm print:rounded-none print:shadow-none">
        <header className="mb-6 flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            {BRAND.logo && <img src={BRAND.logo} alt="" className="mb-1 h-12 object-contain" />}
            <div className="text-2xl font-extrabold tracking-tight text-[#1b2c46]">{BRAND.name}</div>
            <div className="text-xs text-slate-500">{BRAND.tagline}</div>
            <div className="mt-1 text-xs text-slate-500">{BRAND.contact}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold uppercase tracking-widest text-[#0c6f84]">Service Voucher</div>
            <div className="font-mono text-xs text-slate-600">{voucherNo}</div>
            <div className="text-xs text-slate-500">Booking {r.code}</div>
          </div>
        </header>

        <section className="mb-5 grid grid-cols-2 gap-y-1 text-sm">
          {/* ALPHA-001 (owner decision 2026-07-22): the Service Voucher is supplier/service-provider-facing,
              so it must NOT expose the upstream partner/agent/agency name (prevents disintermediation).
              Show the group/booking ref instead — mirrors the hotel-facing Rooming List. The partner name
              is not even fetched in the query above. */}
          <div><span className="text-slate-500">Group ref:</span> <span className="font-mono">{r.code}</span></div>
          <div className="text-right"><span className="text-slate-500">Travel dates:</span> {fmtDate(r.start_date)} → {fmtDate(r.end_date)}</div>
          <div><span className="text-slate-500">Programme:</span> <b>{r.title}</b></div>
          <div className="text-right"><span className="text-slate-500">Group size:</span> {paxInfo.source === "none" ? "—" : paxInfo.label}</div>
          <div><span className="text-slate-500">Type:</span> {r.market === "individual" ? "Individual / FIT" : "Group"}</div>
        </section>

        <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          Please provide the services listed below to the above group. All services are confirmed and payable by <b>{BRAND.name}</b> as per our contract. Kindly contact our operations desk for any discrepancy before providing the service.
        </p>

        {/* direct reservations have no snapshot stays — hotel services live in the table below */}
        {!direct && (
        <section className="mb-5">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Accommodation</h2>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
              <th className="py-1.5">Hotel</th><th>Check-in</th><th>Check-out</th><th>Nights</th><th>Basis</th></tr></thead>
            <tbody>
              {stays.map((st, i) => {
                const cin = checkIns[i] ?? "";
                const cout = cin ? addDaysStr(cin, Number(st.nights) || 0) : "";
                return (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-1.5 pr-2 font-medium text-[#1b2c46]">{stayHotelLabel(st.hotelName)}</td>
                    <td className="pr-2 text-slate-600">{fmtDate(cin)}</td>
                    <td className="pr-2 text-slate-600">{fmtDate(cout)}</td>
                    <td className="pr-2">{st.nights}</td>
                    <td className="text-slate-600">{BOARD[st.board ?? "any"] ?? "Bed & breakfast"}</td>
                  </tr>
                );
              })}
              {stays.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-slate-400">No accommodation.</td></tr>}
            </tbody>
          </table>
        </section>
        )}

        <section className="mb-5">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Included services</h2>
          {/* Direct reservations: the booked service lines (client-safe: name/date/category only). */}
          {directServices.length > 0 ? (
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
          ) : direct ? <p className="text-sm text-slate-400">No services entered yet.</p> : byCat.size === 0 ? <p className="text-sm text-slate-400">As per programme.</p> : (
            <ul className="list-disc space-y-0.5 pl-5 text-sm">
              {[...byCat.entries()].map(([cat, names]) => <li key={cat}>{cat}: {[...names].join(", ")}</li>)}
            </ul>
          )}
        </section>

        <section className="mb-5 rounded-lg border border-slate-200 px-3 py-2 text-sm">
          <span className="font-semibold text-[#1b2c46]">Emergency / operations contact:</span> {BRAND.emergency}
        </section>

        <section className="mt-8 grid grid-cols-2 gap-8 text-sm">
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-500">Issued by</div>
            <div className="mt-1 font-semibold text-[#1b2c46]">{BRAND.name}</div>
            <div className="mt-10 border-t border-slate-300 pt-1 text-xs text-slate-500">Authorised signature &amp; stamp</div>
          </div>
          <div className="text-right">
            <div className="text-xs uppercase tracking-wide text-slate-500">Date of issue</div>
            {/* SWEEP C - the issue date is the Baku operational day, not the UTC one. A voucher
                printed at 02:00 Baku used to be dated YESTERDAY, and this document is handed to a
                hotel or a guide. Server component, so there was never a hydration seam; only the
                day SOURCE moved. fmtDate is deliberately unchanged and still pins timeZone: "UTC"
                - it formats a bare YYYY-MM-DD as UTC midnight, which is how every other date on
                this document is rendered, so the issue date now goes through the identical path
                as the travel dates above instead of a parallel one. */}
            <div className="mt-1 text-slate-700">{fmtDate(operationalToday())}</div>
            {/* P1-A4.2 — per-brand stamp (owner Q7/Q9): image only when the RESOLVED brand has
                showStamp + a valid URL (shouldRenderStamp is fail-safe — enabled+empty/invalid
                prints the placeholder, never a broken image). Same image later used on the Invoice. */}
            {shouldRenderStamp(BRAND)
              ? <img src={BRAND.stamp} alt="Company stamp" className="ml-auto mt-6 block max-h-[110px] object-contain" />
              : <div className="mt-10 inline-block rounded-lg border-2 border-dashed border-slate-300 px-6 py-4 text-[11px] uppercase tracking-widest text-slate-400">Company stamp</div>}
          </div>
        </section>

        <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-xs text-slate-400">
          {BRAND.name} · {BRAND.tagline} — one general voucher for the whole tour
        </footer>
      </article>
    </main>
  );
}
