"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ItinerariesNav from "@/components/nav/ItinerariesNav";
import PageHeader from "@/components/nav/PageHeader";
import { filterTours, type TourRow, type TourFilters } from "@/lib/library/tours";
import { OPERATIONAL_TIME_ZONE } from "@/lib/time/operationalDay";

const COUNTRY_OPTS: [string, string][] = [["AZ", "Azerbaijan"], ["GE", "Georgia"], ["AM", "Armenia"], ["TR", "Türkiye"]];
const MEALS = ["BB", "HB", "FB"];
// The zone is EXPLICIT. This is a "use client" component, so every date below is formatted twice
// for a fresh load - once on the server into the HTML, once in the browser to hydrate. Without a
// `timeZone` option the formatter uses whatever zone the MACHINE is in: UTC on the server,
// Asia/Baku in the operator's browser. `t.updatedAt` is an instant, so anything saved between
// 20:00 and 24:00 UTC renders as two different DAYS and React reports a hydration mismatch
// (#418) - the same defect PR #94 measured and fixed on reservation-detail note timestamps.
// Asia/Baku, not UTC: the operator already reads these as Baku days.
const dt = (s: string) =>
  new Date(s).toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", timeZone: OPERATIONAL_TIME_ZONE,
  });
const money = (x: number | null) => (x != null ? `$${x.toLocaleString("en-US")}` : "—");
const statusLabel = (t: TourRow) => (t.sendCount === 0 ? "Template" : t.status);
const statusCls = (label: string) =>
  label === "Won" ? "bg-emerald-100 text-emerald-700"
    : label === "Sent" ? "bg-sky-100 text-sky-700"
      : label === "Lost" ? "bg-red-100 text-red-700"
        : "bg-slate-100 text-slate-600";

type Route = { kind: "template" | "quote"; id: string };

export default function LibraryClient({ rows, routeMap }: { rows: TourRow[]; routeMap: Record<string, Route> }) {
  const [open, setOpen] = useState<TourRow | null>(null);

  const [q, setQ] = useState("");
  const [countries, setCountries] = useState<string[]>([]);
  const [exact, setExact] = useState(false);
  const [nMin, setNMin] = useState("");
  const [nMax, setNMax] = useState("");
  const [halal, setHalal] = useState(false);
  const [freshness, setFreshness] = useState<"" | "cur" | "old">("");
  const [partner, setPartner] = useState("");
  const [status, setStatus] = useState("");
  const [opt, setOpt] = useState<"" | "1" | "0">("");
  const [meal, setMeal] = useState("");

  // S1 / LEG-001: source market removed from active behavior — no market filter/display.
  const filters: TourFilters = {
    q, countries, exact,
    nightsMin: nMin === "" ? null : Number(nMin), nightsMax: nMax === "" ? null : Number(nMax),
    halal, freshness, partner, status, opt, meal,
  };
  const filtered = useMemo(() => filterTours(rows, filters), [rows, q, countries, exact, nMin, nMax, halal, freshness, partner, status, opt, meal]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleCountry = (c: string) => setCountries((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const reset = () => { setQ(""); setCountries([]); setExact(false); setNMin(""); setNMax(""); setHalal(false); setFreshness(""); setPartner(""); setStatus(""); setOpt(""); setMeal(""); };

  if (open) {
    const r = routeMap[open.key];
    const useHref = r?.kind === "template" ? `/quote?template=${r.id}` : `/quote?from=${r?.id}`;
    const recalcHref = r?.kind === "template" ? `/quote?template=${r.id}&recalc=1` : `/quote?from=${r?.id}`;
    const sLabel = statusLabel(open);
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-4xl space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => setOpen(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Library</button>
            <h1 className="text-2xl font-bold text-[#1b2c46]">{open.name}</h1>
            {open.countries.map((c) => <span key={c} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{c}</span>)}
            <div className="flex-1" />
            <Link href={recalcHref} className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-sm font-semibold text-violet-700 hover:border-violet-400">↻ Recalculate</Link>
            <Link href={useHref} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">Reuse for a new partner →</Link>
          </div>

          <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-4">
            <Field label="Nights / Days" value={`${open.nights} nights / ${open.nights + 1} days`} />
            <Field label="Halal" value={open.halal ? <span className="font-semibold text-emerald-700">✓ halal-friendly</span> : "—"} />
            <Field label="Meal plan" value={open.meal || "—"} />
            <Field label="From (pp)" value={money(open.fromPp)} />
            <Field label="Prices" value={open.freshness === "cur" ? <span className="font-semibold text-emerald-700">current</span> : <span className="font-semibold text-amber-700">needs recalc</span>} />
            <Field label="Versions" value={String(open.versionCount)} />
            <Field label="Tags" value={open.tags.length ? open.tags.map((t) => <span key={t} className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{t}</span>) : "—"} />
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Send history</h2>
            <p className="mb-3 text-xs text-slate-500">Every partner this tour was prepared/sent to — for CRM follow-up. Reusing it for a new partner is recorded as a new offer.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="py-2" scope="col">Date</th><th scope="col">Partner</th><th className="text-right" scope="col">Version</th><th scope="col">Status</th></tr></thead>
                <tbody>
                  {open.sends.map((s, i) => (
                    <tr key={i} className="border-t border-slate-100 text-slate-800">
                      <td className="py-2">{dt(s.date)}</td>
                      <td>{s.partner ?? <span className="text-slate-400">— free text / none —</span>}</td>
                      <td className="text-right tabular-nums">v{s.version}</td>
                      <td><span className={`rounded px-2 py-0.5 text-[11px] font-bold ${statusCls(s.status === "won" ? "Won" : s.status === "lost" ? "Lost" : s.status === "draft" ? "Draft" : "Sent")}`}>{s.status}</span></td>
                    </tr>
                  ))}
                  {open.sends.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-slate-400">Not sent to a partner yet — this is a saved template. Reuse it to create the first offer.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-slate-400">Overall status: <b className={`rounded px-1.5 py-0.5 ${statusCls(sLabel)}`}>{sLabel}</b></p>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Itineraries" }, { label: "Library" }]}
          title="Tour Library"
          description={<>Every tour you&rsquo;ve ever calculated — filter, reuse, recalculate, send to a new partner.</>}
          actions={
            <>
              <Link href="/quote" className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New tour</Link>
              <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
            </>
          }
          sectionNav={<ItinerariesNav />}
        />

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Search tours…" className="w-56 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]" />
            <div className="flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1">
              <span className="text-xs font-semibold text-slate-500">Countries</span>
              {COUNTRY_OPTS.map(([code, label]) => (
                <button key={code} title={label} onClick={() => toggleCountry(code)} className={`rounded px-1.5 py-0.5 text-xs font-semibold ${countries.includes(code) ? "bg-[#e7f6f9] text-[#0c6f84]" : "text-slate-500 hover:bg-slate-100"}`}>{code}</button>
              ))}
              <label className="ml-1 flex items-center gap-1 text-[11px] text-slate-500" title="Show only tours whose country set is exactly the ticked ones"><input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} className="h-3 w-3 accent-[#16a9c7]" />exact</label>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-500">Nights
              <input value={nMin} onChange={(e) => setNMin(e.target.value)} placeholder="from" inputMode="numeric" className="w-12 border-b border-slate-200 text-center text-slate-800 focus:border-[#16a9c7] focus:outline-none" />–
              <input value={nMax} onChange={(e) => setNMax(e.target.value)} placeholder="to" inputMode="numeric" className="w-12 border-b border-slate-200 text-center text-slate-800 focus:border-[#16a9c7] focus:outline-none" /></div>
            <label className="flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-600"><input type="checkbox" checked={halal} onChange={(e) => setHalal(e.target.checked)} className="h-3.5 w-3.5 accent-[#16a9c7]" />Halal-friendly</label>
            <Drop value={freshness} onChange={(v) => setFreshness(v as "" | "cur" | "old")} opts={[["", "Prices: any"], ["cur", "Current rates"], ["old", "Needs recalc"]]} />
            <input value={partner} onChange={(e) => setPartner(e.target.value)} placeholder="Partner…" className="w-36 rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-[#16a9c7] focus:outline-none" />
            <Drop value={status} onChange={setStatus} opts={[["", "Status: any"], ["Won", "Won"], ["Sent", "Sent"], ["Lost", "Lost"], ["Draft", "Template/Draft"]]} />
            <Drop value={opt} onChange={(v) => setOpt(v as "" | "1" | "0")} opts={[["", "Optionals: any"], ["1", "With optionals"], ["0", "Without"]]} />
            <Drop value={meal} onChange={setMeal} opts={[["", "Meal: any"], ...MEALS.map((m) => [m, m] as [string, string])]} />
            <button onClick={reset} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-semibold text-slate-500 hover:border-[#16a9c7]">Reset</button>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">{filtered.length} of {rows.length} tours</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="px-4 py-2" scope="col">Tour</th><th scope="col">Countries</th><th className="text-right" scope="col">Nights</th><th scope="col">Halal</th><th scope="col">Meal</th><th className="text-right" scope="col">From pp</th><th className="text-right" scope="col">Sent</th><th scope="col">Prices</th><th scope="col">Status</th><th scope="col">Updated</th></tr></thead>
              <tbody>
                {filtered.map((t) => {
                  const sLabel = statusLabel(t);
                  return (
                    <tr key={t.key} onClick={() => setOpen(t)} className="cursor-pointer border-t border-slate-100 text-slate-800 hover:bg-slate-50">
                      <td className="px-4 py-2.5"><div className="font-semibold text-[#1b2c46]">{t.name}</div>{t.tags.length > 0 && <div className="mt-0.5">{t.tags.map((x) => <span key={x} className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">{x}</span>)}</div>}</td>
                      <td>{t.countries.map((c) => <span key={c} className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{c}</span>)}{t.countries.length === 0 && <span className="text-slate-400">—</span>}</td>
                      <td className="text-right tabular-nums">{t.nights}</td>
                      <td>{t.halal ? <span className="font-semibold text-emerald-700">✓</span> : <span className="text-slate-300">—</span>}</td>
                      <td>{t.meal ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{t.meal}</span> : "—"}{t.hasOpt && <span className="ml-1 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-700">opt</span>}</td>
                      <td className="text-right tabular-nums">{money(t.fromPp)}</td>
                      <td className="text-right tabular-nums">{t.sendCount} <span className="text-[10px] text-slate-400">({t.partnerCount}p)</span></td>
                      <td>{t.freshness === "cur" ? <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">current</span> : <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700">needs recalc</span>}</td>
                      <td><span className={`rounded px-2 py-0.5 text-[11px] font-bold ${statusCls(sLabel)}`}>{sLabel}</span></td>
                      <td className="text-xs text-slate-400">{dt(t.updatedAt)}</td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && <tr><td colSpan={10} className="py-10 text-center text-slate-400">No tours match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <p className="pb-6 text-center text-xs text-slate-400">Pick a tour → reuse for a new partner (with or without changes). &ldquo;Needs recalc&rdquo; = rates older than 30 days → Recalculate creates a new version, old kept.</p>
      </div>
    </main>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return <div><div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div><div className="text-sm text-slate-800">{value}</div></div>;
}
function Drop({ value, onChange, opts }: { value: string; onChange: (v: string) => void; opts: [string, string][] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none">
      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
