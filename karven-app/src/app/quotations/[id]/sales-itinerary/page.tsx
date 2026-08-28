import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { addDaysStr } from "@/lib/quote/build";
import PrintButton from "@/components/PrintButton";
import { loadBrandForQuotation } from "@/lib/settings/brand";
import { blackoutsForRange, blackoutPlace, type Blackout } from "@/lib/blackout";
import { cleanProgram, programHasContent } from "@/lib/quote/program";
import { optionNames, printsOrSimilar, anyOrSimilar, type HotelAlt } from "@/lib/quote/hotelOptions";
import { headerMetaFromSnapshot, metaRowsForDocument } from "@/lib/quote/headerMeta";
import { parseTenantConfig } from "@/lib/settings/config";
import { quoteNumberFromSnapshot } from "@/lib/settings/numbering";
import { salesTourDurationLabel } from "./tourDuration";
import { priceBlocksForDocument } from "@/lib/quote/saleRanges";
import { hasStartDate, START_DATE_REQUIRED_DOCUMENT } from "@/lib/quote/startDate";
// QUOTESALESDOC01 — the SAME rule PR #201 gates Send, Convert and save-as-Sent with. Imported, not
// restated: a document that disagreed with the write gates about which night is unpriced would be
// the worst of both, refusing offers the app lets you send and printing ones it does not.
import { snapshotHasUnpricedNights } from "@/lib/quote/unpricedNightsGate";
import {
  SALES_ITINERARY_UNPRICED_TITLE, SALES_ITINERARY_UNPRICED_BODY,
  SALES_ITINERARY_LIST_HREF, salesItineraryEditHref,
} from "@/lib/quote/salesItineraryDoc";

export const dynamic = "force-dynamic";
const BOARD: Record<string, string> = { RO: "Room only", BB: "Bed & breakfast", HB: "Half board", FB: "Full board", any: "Bed & breakfast" };
const CAT_LABEL: Record<string, string> = { meal: "Meals", museum: "Sightseeing & entrances", entrance: "Sightseeing & entrances", guide: "Professional guiding", transport: "Transport", water: "Water on board", exp: "Operational services", other: "Other services" };

const fmtDate = (s?: string | null) =>
  s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
const money = (x: number, ccy: string) => ccy + " " + Math.round(x).toLocaleString("en-US");

type Stay = { hotelName: string; nights: number; board?: string; alts?: HotelAlt[]; orSimilar?: boolean };
type Line = { name: string; cat: string; scope: string };
type Result = { pax: number; sell: number; sellLocal?: number; note?: string };
type Snap = { startDate?: string; market?: string; stays?: Stay[]; checkIns?: string[]; lines?: Line[]; results?: Result[]; saleCurrency?: string; program?: unknown };

export default async function SalesItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const BRAND = await loadBrandForQuotation(supabase, id);

  const { data: q } = await supabase
    .from("quotation").select("title,partner_name,market,start_date,end_date,status,version,created_at,valid_until,snapshot")
    .eq("id", id).single();
  if (!q) notFound();
  // Q-SD - the builder now refuses to save a quotation with no start date, but rows written
  // before that rule exist, and this route is reachable by URL. A document whose date line reads
  // "— → —" looks like a finished offer and can be sent to a partner, so the page refuses to
  // render one at all. Not notFound(): the quotation DOES exist, and telling the operator it
  // does not would send them looking for the wrong problem.
  if (!hasStartDate(q.start_date)) {
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-2xl rounded-2xl border border-amber-300 bg-amber-50 p-6 shadow-sm">
          <h1 className="text-lg font-bold text-amber-900">This quotation has no start date</h1>
          <p className="mt-2 text-sm text-amber-900">{START_DATE_REQUIRED_DOCUMENT}</p>
          <div className="mt-4 flex gap-2">
            <Link href="/quotations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Quotations</Link>
            <Link href="/quote" className="rounded-lg border border-[#16a9c7] bg-white px-3 py-1.5 text-sm font-semibold text-[#0c6f84] hover:bg-[#e7f6f9]">Quotation builder</Link>
          </div>
        </div>
      </main>
    );
  }
  // QUOTESALESDOC01 — AND THE SECOND REASON THIS DOCUMENT MUST NOT BE PRODUCED.
  //
  // An unpriced night contributes ZERO to the frozen `results` printed below, so the page did not
  // merely look unfinished — it printed a real, lower, entirely plausible price under our own logo,
  // on a page with a Print button, for any status including Won. A warning beside the table would
  // not have helped: the part that leaves the building is the part with the price on it.
  //
  // SO NOTHING IS RENDERED. This returns before the branding, the price table, the totals and the
  // print control, on the SERVER — the document HTML is never produced at all, so there is nothing
  // to screenshot and nothing to flash on screen before hydration takes it away.
  //
  // It sits BELOW the start-date refusal on purpose: a quotation with no date cannot be priced per
  // night in the first place, so naming the missing date is the more useful of the two answers, and
  // an operator should be sent to fix one thing at a time. It sits BELOW `if (!q) notFound()` for a
  // different reason: somebody who may not read this quotation must not learn from us whether it
  // has unpriced nights.
  if (snapshotHasUnpricedNights(q.snapshot)) {
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-2xl rounded-2xl border border-amber-300 bg-amber-50 p-6 shadow-sm">
          <h1 className="text-lg font-bold text-amber-900">{SALES_ITINERARY_UNPRICED_TITLE}</h1>
          <p className="mt-2 text-sm text-amber-900">{SALES_ITINERARY_UNPRICED_BODY}</p>
          <div className="mt-4 flex gap-2">
            <Link href={salesItineraryEditHref(id)} className="rounded-lg border border-[#16a9c7] bg-white px-3 py-1.5 text-sm font-semibold text-[#0c6f84] hover:bg-[#e7f6f9]">Back to quotation</Link>
            <Link href={SALES_ITINERARY_LIST_HREF} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Back to Quotations</Link>
          </div>
        </div>
      </main>
    );
  }
  const { data: ts } = await supabase.from("tenant_settings").select("config").maybeSingle();
  const cfg = parseTenantConfig(ts?.config); // P1-A2/S1 — render-time doc defaults (Q8)

  const s = (q.snapshot ?? {}) as Snap;
  const stays = Array.isArray(s.stays) ? s.stays : [];
  const checkIns = Array.isArray(s.checkIns) ? s.checkIns : [];
  const results = (Array.isArray(s.results) ? s.results : []).slice().sort((a, b) => b.pax - a.pax);
  // S3c-1: when approved commercial date ranges are stored, print one price block per range (date
  // interval primary, optional label secondary); otherwise the single legacy price table (today).
  const priceBlocks = priceBlocksForDocument(q.snapshot, results);
  const lines = Array.isArray(s.lines) ? s.lines : [];
  const saleCcy = s.saleCurrency === "EUR" ? "EUR" : "USD"; // partner-facing sale currency (USD or EUR)
  const priceOf = (r: Result) => (saleCcy === "USD" ? r.sell : (r.sellLocal ?? r.sell));
  const { data: allBlackouts } = await supabase.from("blackout").select("country, city, name, kind, from_date, to_date, note");
  const blackouts = blackoutsForRange((allBlackouts ?? []) as Blackout[], q.start_date, q.end_date);
  const totalNights = stays.reduce((n, st) => n + (Number(st.nights) || 0), 0);
  const program = cleanProgram(s.program);
  const hasProgram = programHasContent(program);
  // P1-A2/S1: the quotation's own valid_until wins; else created_at + configured validityDays (fallback 30).
  const validUntil = q.valid_until
    ? fmtDate(q.valid_until)
    : q.created_at
      ? new Date(new Date(q.created_at).getTime() + cfg.quoteDefaults.validityDays * 864e5).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
      : null;

  // inclusions grouped by service category (names only — commercial doc, no prices/costs)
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
        <Link href="/quotations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Quotations</Link>
        <PrintButton />
      </div>

      <article className="mx-auto max-w-3xl rounded-xl bg-white p-10 text-[13px] leading-relaxed text-slate-800 shadow-sm print:rounded-none print:shadow-none">
        {/* header */}
        <header className="mb-6 flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            {BRAND.logo && <img src={BRAND.logo} alt="" className="mb-1 h-12 object-contain" />}
            <div className="text-2xl font-extrabold tracking-tight text-[#1b2c46]">{BRAND.name}</div>
            <div className="text-xs text-slate-500">{BRAND.tagline}</div>
            <div className="mt-1 text-xs text-slate-500">{BRAND.contact}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold uppercase tracking-widest text-[#0c6f84]">Sales Itinerary</div>
            {/* P1-A3 — quotation number (D5); old quotes without one keep today's line */}
            <div className="text-xs text-slate-500">
              Quotation{quoteNumberFromSnapshot(q.snapshot) ? <> <span className="font-mono">{quoteNumberFromSnapshot(q.snapshot)}</span></> : null} · v{q.version}
            </div>
            {validUntil && <div className="mt-1 text-xs text-slate-500">Valid until <b>{validUntil}</b></div>}
          </div>
        </header>

        {/* meta */}
        <section className="mb-6 grid grid-cols-2 gap-y-1 text-sm">
          <div><span className="text-slate-500">Prepared for:</span> <b>{q.partner_name ?? "—"}</b></div>
          <div className="text-right"><span className="text-slate-500">Date:</span> {fmtDate(q.start_date)} → {fmtDate(q.end_date)}</div>
          <div><span className="text-slate-500">Programme:</span> <b>{q.title}</b></div>
          <div className="text-right"><span className="text-slate-500">Duration:</span> {salesTourDurationLabel(q.snapshot, q.start_date, q.end_date)}</div>
          <div><span className="text-slate-500">Type:</span> {q.market === "individual" ? "Individual / FIT" : "Group"}</div>
          {/* P1-C — operational meta (rows render only when set; client-safe strings) */}
          {metaRowsForDocument(headerMetaFromSnapshot(q.snapshot)).map((r, i) => (
            <div key={r.label} className={i % 2 === 0 ? "text-right" : ""}><span className="text-slate-500">{r.label}:</span> <b>{r.value}</b></div>
          ))}
        </section>

        {/* itinerary */}
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Accommodation &amp; route</h2>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
              <th className="py-1.5">Nights</th><th>Dates</th><th>Hotel (or similar)</th><th>Basis</th></tr></thead>
            <tbody>
              {stays.map((st, i) => {
                const cin = checkIns[i] ?? "";
                const cout = cin ? addDaysStr(cin, Number(st.nights) || 0) : "";
                return (
                  <tr key={i} className="border-b border-slate-100 align-top">
                    <td className="py-1.5 pr-2">{st.nights}</td>
                    <td className="pr-2 text-slate-600">{fmtDate(cin)} → {fmtDate(cout)}</td>
                    <td className="pr-2 font-medium text-[#1b2c46]">{optionNames(st)}{printsOrSimilar(st) && <span className="text-xs font-normal text-slate-400"> or similar</span>}</td>
                    <td className="text-slate-600">{BOARD[st.board ?? "any"] ?? "Bed & breakfast"}</td>
                  </tr>
                );
              })}
              {stays.length === 0 && <tr><td colSpan={4} className="py-3 text-center text-slate-400">No accommodation in this quotation.</td></tr>}
            </tbody>
          </table>
        </section>

        {/* day-by-day programme */}
        {hasProgram && (
          <section className="mb-6">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Day-by-day programme</h2>
            <table className="w-full border-collapse text-sm">
              <tbody>
                {program.map((d, di) => (
                  <tr key={di} className="border-b border-slate-100 align-top">
                    <td className="w-28 py-2 pr-2 align-top font-bold text-[#0c6f84]">Day {di + 1}<div className="text-[11px] font-normal text-slate-500">{d.title}</div></td>
                    <td className="py-2">
                      {d.items.length === 0 ? <span className="text-slate-400">At leisure.</span> : (
                        <ul className="space-y-1">
                          {d.items.map((it, ii) => (
                            <li key={ii}>
                              {it.cat === "note"
                                ? <span className="italic text-slate-600">{it.name}</span>
                                : <span className="font-medium text-slate-800">{it.name}</span>}
                              {it.desc ? <span className="text-slate-600"> — {it.desc}</span> : null}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* pricing */}
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Price per person</h2>
          {/* S3c-1: one price block PER approved commercial date range (date interval PRIMARY, optional
              operator label SECONDARY); a legacy quote with no approved ranges renders exactly one
              block = today's single table (no date heading). Figures are the FROZEN per-range SELL
              prices — never recomputed from live hotel rates at print time. */}
          {priceBlocks.map((blk, bi) => (
            <div key={bi} className={bi ? "mt-5" : ""}>
              {blk.from && (
                <div className="mb-1 flex flex-wrap items-baseline gap-x-2">
                  <span className="text-sm font-bold text-[#0c6f84]">{fmtDate(blk.from)} → {fmtDate(blk.to)}</span>
                  {blk.label && <span className="text-xs font-medium text-slate-500">{blk.label}</span>}
                </div>
              )}
              <table className="w-full border-collapse text-sm">
                <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
                  <th className="py-1.5">Group size</th><th className="text-right">Per person (double/twin)</th></tr></thead>
                <tbody>
                  {blk.results.map((r, i) => {
                    const note = r.note?.trim() ?? "";
                    // RP-UX-1: the group size (paying pax) is ALWAYS the primary label; an optional operator
                    // label / vehicle (e.g. "Sprinter" / "Midi-bus") is a SECONDARY qualifier — never a bare
                    // vehicle row without pax. A note that already leads with a digit is the operator's own
                    // group-size label (e.g. "10+1 FOC Sprinter") → shown alone to avoid "From 10 … · 10+1 …".
                    const groupLabel = r.pax <= 0
                      ? (note || "On request")
                      : /^\d/.test(note)
                        ? note
                        : <>From {r.pax} paying pax{note ? <span className="text-slate-500"> · {note}</span> : null}</>;
                    return (
                      <tr key={i} className="border-b border-slate-100">
                        <td className="py-1.5">{groupLabel}</td>
                        <td className="text-right font-bold text-[#1b2c46]">{money(priceOf(r), saleCcy)}</td>
                      </tr>
                    );
                  })}
                  {blk.results.length === 0 && <tr><td colSpan={2} className="py-3 text-center text-slate-400">Pricing on request.</td></tr>}
                </tbody>
              </table>
            </div>
          ))}
          {/* RP-UX-2: partner-facing wording — "Price" (the sell / package rate the partner pays), NOT
              "Net" (internally "net" = supplier cost; must never sound like it on an external document).
              The figures are the same frozen SELL prices — unchanged. */}
          <p className="mt-1 text-xs text-slate-500">Price per person in {saleCcy}, based on double/twin sharing. Single supplement, triple and child rates available on request.{priceBlocks.length > 1 ? " Prices vary by travel dates as shown above." : ""}</p>
        </section>

        {/* inclusions / exclusions */}
        <section className="mb-6 grid gap-6 sm:grid-cols-2">
          <div>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Package includes</h2>
            <ul className="list-disc space-y-0.5 pl-5 text-sm">
              <li>{totalNights} nights accommodation as above</li>
              {[...byCat.entries()].map(([cat, names]) => (
                <li key={cat}>{cat}: {[...names].join(", ")}</li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Package excludes</h2>
            <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-700">
              {cfg.documentDefaults.packageExcludes.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          </div>
        </section>

        {/* child policy + remarks */}
        <section className="mb-2">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Child policy &amp; remarks</h2>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-700">
            {cfg.documentDefaults.childPolicy.map((line, i) => <li key={i}>{line}</li>)}
            {anyOrSimilar(stays) && <li>Hotels shown as &ldquo;or similar&rdquo;; final hotels confirmed in the operational itinerary upon booking.</li>}
            <li>This is a commercial quotation, not a confirmed reservation. Prices subject to availability at the time of booking.</li>
            {blackouts.map((b, i) => (
              <li key={i}>Please note: <b>{b.name}</b> ({blackoutPlace(b)}, {fmtDate(b.from_date)} → {fmtDate(b.to_date)}) falls within these dates{b.kind === "hard" ? " — availability and prices may be significantly affected" : ""}.</li>
            ))}
          </ul>
        </section>

        <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-xs text-slate-400">
          {BRAND.name} · {BRAND.tagline} — quotation generated on {fmtDate(q.created_at?.slice(0, 10))}
        </footer>
      </article>
    </main>
  );
}
