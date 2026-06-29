"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { combineQuote, type Segment } from "@/lib/pricing/multi";
import { saveQuotation } from "../actions";

type Row = { pax: string; sell: string };
type Seg = { id: number; label: string; costCurrency: string; ss: string; tiers: Row[] };

const inp = "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";
let _id = 1;
const newSeg = (label = "", cur = ""): Seg => ({ id: _id++, label, costCurrency: cur, ss: "", tiers: [{ pax: "30", sell: "" }, { pax: "20", sell: "" }, { pax: "10", sell: "" }] });

export default function MultiQuoteClient() {
  const router = useRouter();
  const [saleCurrency, setSaleCurrency] = useState("USD");
  const [segs, setSegs] = useState<Seg[]>([newSeg("Azerbaijan", "AZN"), newSeg("Georgia", "GEL"), newSeg("Armenia", "AMD")]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const patch = (id: number, f: Partial<Seg>) => setSegs((p) => p.map((s) => (s.id === id ? { ...s, ...f } : s)));
  const patchRow = (id: number, i: number, f: Partial<Row>) =>
    setSegs((p) => p.map((s) => (s.id === id ? { ...s, tiers: s.tiers.map((t, k) => (k === i ? { ...t, ...f } : t)) } : s)));
  const addRow = (id: number) => setSegs((p) => p.map((s) => (s.id === id ? { ...s, tiers: [...s.tiers, { pax: "", sell: "" }] } : s)));
  const delRow = (id: number, i: number) => setSegs((p) => p.map((s) => (s.id === id ? { ...s, tiers: s.tiers.filter((_, k) => k !== i) } : s)));

  // build engine segments (only rows with a pax + sell)
  const segments: Segment[] = segs.map((s) => ({
    label: s.label.trim() || "Segment",
    costCurrency: s.costCurrency.trim() || "—",
    singleSupp: parseFloat(s.ss) || 0,
    singleSuppLocal: parseFloat(s.ss) || 0,
    tiers: s.tiers
      .filter((t) => t.pax !== "" && t.sell !== "")
      .map((t) => ({ pax: parseInt(t.pax) || 0, sell: parseFloat(t.sell) || 0, sellLocal: parseFloat(t.sell) || 0 })),
  }));
  const combined = combineQuote(segments, saleCurrency);
  const money = (x: number) => `${saleCurrency} ${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  async function onSave() {
    setBusy(true); setMsg(null);
    try {
      const snapshot = {
        multi: true, saleCurrency, segments, savedAt: new Date().toISOString(),
        // map the combined tiers into the standard `results` shape so /quotations + the Sales
        // Itinerary render the combined per-pax price (sale-currency aware).
        results: combined.tiers.map((t) => ({ pax: t.pax, note: `${t.pax}+1`, sell: t.totalUSD, sellLocal: t.totalLocal })),
        singleSupp: combined.singleSuppLocal,
      };
      const id = await saveQuotation({ title: title || "Multi-country quote", market: "group", snapshot });
      setMsg("Saved ✓");
      router.push(`/quotations/${id}/sales-itinerary`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Error"); } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <img src="/karven-logo.png" alt="KARVEN" className="mb-1 h-8 object-contain" />
            <h1 className="text-2xl font-bold text-[#1b2c46]">Multi-country quote</h1>
            <p className="text-sm text-slate-600">Each country/office is a segment in its own cost currency with its own markup; the combined per-pax price is summed in the sale currency.</p>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm text-slate-700"><span className="mr-2 text-xs font-semibold uppercase text-slate-500">Sale currency</span>
              <select value={saleCurrency} onChange={(e) => setSaleCurrency(e.target.value)} className={inp + " w-24"}>{["USD", "EUR"].map((c) => <option key={c}>{c}</option>)}</select></label>
            <Link href="/quote" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Single quote</Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Quotation title (e.g. WG LMKIG11N 3-country)" className={inp + " min-w-64 flex-1"} />
          <button onClick={onSave} disabled={busy || combined.tiers.length === 0} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Save quotation"}</button>
          {msg && <span className="text-sm text-slate-600">{msg}</span>}
        </div>
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">The sale currency is set by the office that creates the booking and is the same for the whole quote. Segments keep their own local cost currency only. Enter each segment&apos;s per-pax selling price (already incl. that office&apos;s markup) in the sale currency.</p>

        {/* SEGMENTS */}
        <div className="grid gap-4 lg:grid-cols-3">
          {segs.map((s) => (
            <section key={s.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between gap-2">
                <input value={s.label} onChange={(e) => patch(s.id, { label: e.target.value })} placeholder="Country / office" className={inp + " w-full font-semibold"} />
                {segs.length > 1 && <button onClick={() => setSegs((p) => p.filter((x) => x.id !== s.id))} className="text-xs text-slate-400 hover:text-red-600">✕</button>}
              </div>
              <div className="mb-2 flex items-center gap-2">
                <label className="text-xs text-slate-600">Cost ccy <input value={s.costCurrency} onChange={(e) => patch(s.id, { costCurrency: e.target.value })} placeholder="AZN" className={inp + " w-20"} /></label>
                <label className="text-xs text-slate-600">Single supp ({saleCurrency}) <input type="number" step="any" value={s.ss} onChange={(e) => patch(s.id, { ss: e.target.value })} className={inp + " w-24 text-right"} /></label>
              </div>
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-1">Pax</th><th className="text-right">Sell /pp ({saleCurrency})</th><th></th></tr></thead>
                <tbody>
                  {s.tiers.map((t, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="py-1"><input type="number" value={t.pax} onChange={(e) => patchRow(s.id, i, { pax: e.target.value })} className={inp + " w-16"} /></td>
                      <td className="text-right"><input type="number" step="any" value={t.sell} onChange={(e) => patchRow(s.id, i, { sell: e.target.value })} className={inp + " w-24 text-right"} /></td>
                      <td className="text-right"><button onClick={() => delRow(s.id, i)} className="text-xs text-slate-400 hover:text-red-600">✕</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button onClick={() => addRow(s.id)} className="mt-2 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ pax tier</button>
            </section>
          ))}
        </div>
        <button onClick={() => setSegs((p) => [...p, newSeg()])} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">+ Add country / office</button>

        {/* COMBINED */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Combined quote — per person, {saleCurrency}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-2">Pax</th>{segments.map((s) => <th key={s.label} className="text-right">{s.label}</th>)}<th className="text-right">Total</th><th></th></tr></thead>
              <tbody>
                {combined.tiers.map((t) => (
                  <tr key={t.pax} className="border-t border-slate-100">
                    <td className="py-1.5 font-semibold text-[#1b2c46]">{t.pax}+1</td>
                    {segments.map((s) => {
                      const ps = t.perSegment.find((x) => x.label === s.label);
                      return <td key={s.label} className="text-right tabular-nums text-slate-600">{ps ? ps.sellLocal.toLocaleString("en-US") : <span className="text-red-500">—</span>}</td>;
                    })}
                    <td className="text-right font-bold tabular-nums text-[#1b2c46]">{money(t.totalLocal)}</td>
                    <td className="text-right">{t.complete ? <span className="text-xs text-emerald-600">✓</span> : <span className="text-xs font-semibold text-amber-600" title={`Missing: ${t.missing.join(", ")}`}>⚠</span>}</td>
                  </tr>
                ))}
                {combined.tiers.length === 0 && <tr><td colSpan={segments.length + 3} className="py-3 text-center text-slate-400">Enter pax tiers and per-segment prices above.</td></tr>}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-semibold text-[#1b2c46]">
                  <td className="py-2">Single supplement</td>
                  {segments.map((s) => <td key={s.label} className="text-right tabular-nums text-slate-500">{(s.singleSupp || 0).toLocaleString("en-US")}</td>)}
                  <td className="text-right tabular-nums">{money(combined.singleSuppLocal)}</td><td></td>
                </tr>
              </tfoot>
            </table>
          </div>
          {combined.tiers.some((t) => !t.complete) && (
            <p className="mt-2 text-xs text-amber-700">⚠ Some pax tiers are missing a segment (shown as —). Those totals exclude the missing country — add the matching pax tier to every segment for a complete price.</p>
          )}
          <p className="mt-2 text-xs text-slate-400">Totals are summed across segments and rounded up to the cent in the sale currency. Single supplement here is the sum of each segment&apos;s SS (each office&apos;s own convention).</p>
        </section>
      </div>
    </main>
  );
}
