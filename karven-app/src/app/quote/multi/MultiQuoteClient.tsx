"use client";

import { useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { combineQuote, type Segment } from "@/lib/pricing/multi";
import { sell as engineSell, type PricingInput } from "@/lib/pricing/engine";
import { classifySaveError, refusalMessage, asRefusal, UNCONFIRMED_QUOTATION_SAVE } from "@/lib/ui/saveOutcome";
// A-008 QUOTE-01 — see the note in onSave: the action answers, this screen re-throws locally.
import { isSaveResult } from "@/lib/ui/saveResult";
import { saveQuotation } from "../actions";
import { inp } from "@/components/ui";

type Row = { pax: string; sell: string; transport: string };
type Mode = "manual" | "engine";
type Seg = {
  id: number; label: string; mode: Mode; costCurrency: string; ss: string;
  fx: string; markup: string; accom: string; pp: string; grp: string; // engine-mode cost inputs (local currency)
  tiers: Row[];
};

let _id = 1;
const row = (pax: string): Row => ({ pax, sell: "", transport: "" });
const newSeg = (label = "", cur = ""): Seg => ({
  id: _id++, label, mode: "manual", costCurrency: cur, ss: "",
  fx: "", markup: "10", accom: "", pp: "", grp: "",
  tiers: [row("30"), row("20"), row("10")],
});

// Per-tier price computed by OUR engine from the segment's local-currency costs.
// Computed in USD (input.saleCurrency = "USD"); see note: engine mode assumes a USD sale.
function tierSell(s: Seg, pax: number, transport: number): number {
  const cur = s.costCurrency.trim() || "LOC";
  const rate = parseFloat(s.fx) || 1;
  const input: PricingInput = {
    saleCurrency: "USD",
    fx: { USD: 1, [cur]: rate },
    hotels: [{ name: "Accommodation", cur, nts: 1, single: parseFloat(s.accom) || 0, suppl: 0, exb: 0 }],
    lines: [
      { name: "Per-pax services", cat: "other", scope: "pp", units: 1, price: parseFloat(s.pp) || 0, cur, foc: false },
      { name: "Group (guide+expenses)", cat: "other", scope: "grp", units: 1, price: parseFloat(s.grp) || 0, cur, foc: false },
    ],
    combos: [], veh: { cur, sedan: 0, sprinter: 0, midi: 0, bus: transport },
    leaders: [], tiers: [{ pax, veh: "bus", pct: parseFloat(s.markup) || 0, pp: 0 }],
  };
  return engineSell(0, input);
}

export default function MultiQuoteClient() {
  const router = useRouter();
  const [saleCurrency, setSaleCurrency] = useState("USD");
  const [segs, setSegs] = useState<Seg[]>([newSeg("Azerbaijan", "AZN"), newSeg("Georgia", "GEL"), newSeg("Armenia", "AMD")]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // W3-002-A — a refusal reads red, a save with no answer reads amber. Without this the box
  // showed the raw thrown text, marker and all.
  const [msgErr, setMsgErr] = useState(false);

  const patch = (id: number, f: Partial<Seg>) => setSegs((p) => p.map((s) => (s.id === id ? { ...s, ...f } : s)));
  const patchRow = (id: number, i: number, f: Partial<Row>) =>
    setSegs((p) => p.map((s) => (s.id === id ? { ...s, tiers: s.tiers.map((t, k) => (k === i ? { ...t, ...f } : t)) } : s)));
  const addRow = (id: number) => setSegs((p) => p.map((s) => (s.id === id ? { ...s, tiers: [...s.tiers, row("")] } : s)));
  const delRow = (id: number, i: number) => setSegs((p) => p.map((s) => (s.id === id ? { ...s, tiers: s.tiers.filter((_, k) => k !== i) } : s)));

  const segSell = (s: Seg, t: Row): number =>
    s.mode === "engine" ? tierSell(s, parseInt(t.pax) || 0, parseFloat(t.transport) || 0) : (parseFloat(t.sell) || 0);

  const segments: Segment[] = segs.map((s) => ({
    label: s.label.trim() || "Segment",
    costCurrency: s.costCurrency.trim() || "—",
    singleSupp: parseFloat(s.ss) || 0,
    singleSuppLocal: parseFloat(s.ss) || 0,
    tiers: s.tiers
      .filter((t) => t.pax !== "" && (s.mode === "engine" ? true : t.sell !== ""))
      .map((t) => { const v = segSell(s, t); return { pax: parseInt(t.pax) || 0, sell: v, sellLocal: v }; }),
  }));
  const combined = combineQuote(segments, saleCurrency);
  const money = (x: number) => `${saleCurrency} ${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const num = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });

  async function onSave() {
    setBusy(true); setMsg(null);
    try {
      const snapshot = {
        multi: true, saleCurrency, segments, savedAt: new Date().toISOString(),
        results: combined.tiers.map((t) => ({ pax: t.pax, note: `${t.pax}+1`, sell: t.totalUSD, sellLocal: t.totalLocal })),
        singleSupp: combined.singleSuppLocal,
      };
      // A-008 QUOTE-01 — `saveQuotation` ANSWERS now. The refusal is re-thrown HERE, in the browser,
      // where it crosses no boundary and the marker survives, so the catch below is unchanged. The
      // total guard matters more on this screen than on the builder: an unrecognised answer read as
      // success would navigate to a sales itinerary for a quotation that may not exist.
      const res = await saveQuotation({ title: title || "Multi-country quote", market: "group", snapshot });
      if (!isSaveResult(res)) throw new Error(UNCONFIRMED_QUOTATION_SAVE);
      if (!res.ok) throw asRefusal(res.message);
      const id = res.data;
      setMsg("Saved ✓");
      router.push(`/quotations/${id}/sales-itinerary`);
    } catch (e) {
      // W3-002-A — this screen is the SECOND caller of `saveQuotation`, so it sees the same
      // marked refusals the builder does. Printing `e.message` raw would show an operator the
      // internal marker, and would call a save whose answer never came back a hard failure.
      const refused = classifySaveError(e) === "refused";
      setMsg(refused ? refusalMessage(e) : UNCONFIRMED_QUOTATION_SAVE);
      setMsgErr(refused);
    } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Multi-country Quote" }]}
          title="Multi-country quote"
          description="Each country/office is a segment in its own cost currency with its own markup; the combined per-pax price is summed in the sale currency."
          actions={
            <>
              <label className="text-sm text-slate-700"><span className="mr-2 text-xs font-semibold uppercase text-slate-500">Sale currency</span>
                <select value={saleCurrency} onChange={(e) => setSaleCurrency(e.target.value)} className={inp + " w-24"}>{["USD", "EUR"].map((c) => <option key={c}>{c}</option>)}</select></label>
              <Link href="/quote" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Single quote</Link>
            </>
          }
        />

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Quotation title (e.g. WG LMKIG11N 3-country)" className={inp + " min-w-64 flex-1"} />
          <button onClick={onSave} disabled={busy || combined.tiers.length === 0} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Save quotation"}</button>
          {msg && (
            <span role="alert" className={`rounded-lg border px-3 py-2 text-sm ${msgErr ? "border-red-300 bg-red-50 text-red-800" : msg === "Saved ✓" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-amber-300 bg-amber-50 text-amber-800"}`}>
              {msgErr ? "⛔ " : msg === "Saved ✓" ? "" : "⚠️ "}{msg}
            </span>
          )}
        </div>
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">Sale currency is set by the office that creates the booking and is the same for the whole quote. <b>Manual</b> = enter each segment&apos;s per-pax sell (incl. its markup) in the sale currency. <b>From costs</b> = enter the segment&apos;s local-currency costs and our engine computes the per-pax price (assumes a USD sale).</p>

        {/* SEGMENTS */}
        <div className="grid gap-4 lg:grid-cols-3">
          {segs.map((s) => (
            <section key={s.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between gap-2">
                <input value={s.label} onChange={(e) => patch(s.id, { label: e.target.value })} placeholder="Country / office" className={inp + " w-full font-semibold"} />
                {segs.length > 1 && <button onClick={() => setSegs((p) => p.filter((x) => x.id !== s.id))} className="text-xs text-slate-500 hover:text-red-600" aria-label="Remove">✕</button>}
              </div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 text-xs">
                  {(["manual", "engine"] as Mode[]).map((m) => (
                    <button key={m} onClick={() => patch(s.id, { mode: m })} className={`px-2 py-1 font-semibold ${s.mode === m ? "bg-[#16a9c7] text-white" : "bg-white text-slate-600"}`}>{m === "manual" ? "Manual" : "From costs"}</button>
                  ))}
                </div>
                <label className="text-xs text-slate-600">Cost ccy <input value={s.costCurrency} onChange={(e) => patch(s.id, { costCurrency: e.target.value })} placeholder="AZN" className={inp + " w-16"} /></label>
                <label className="text-xs text-slate-600">SS ({saleCurrency}) <input type="number" step="any" value={s.ss} onChange={(e) => patch(s.id, { ss: e.target.value })} className={inp + " w-20 text-right"} /></label>
              </div>

              {s.mode === "engine" && (
                <div className="mb-2 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2">
                  <label className="text-xs text-slate-600">FX (per USD)<input type="number" step="any" value={s.fx} onChange={(e) => patch(s.id, { fx: e.target.value })} placeholder="385" className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">Markup %<input type="number" step="any" value={s.markup} onChange={(e) => patch(s.id, { markup: e.target.value })} className={inp + " w-full text-right"} /></label>
                  <label className="text-xs text-slate-600">Acc / dbl room (local)<input type="number" step="any" value={s.accom} onChange={(e) => patch(s.id, { accom: e.target.value })} className={inp + " w-full text-right"} /></label>
                  <label className="text-xs text-slate-600">Per-pax services (local)<input type="number" step="any" value={s.pp} onChange={(e) => patch(s.id, { pp: e.target.value })} className={inp + " w-full text-right"} /></label>
                  <label className="col-span-2 text-xs text-slate-600">Group cost guide+expenses (local)<input type="number" step="any" value={s.grp} onChange={(e) => patch(s.id, { grp: e.target.value })} className={inp + " w-full text-right"} /></label>
                </div>
              )}

              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="py-1">Pax</th>{s.mode === "engine" ? <th className="text-right">Transport (local)</th> : null}<th className="text-right">{s.mode === "engine" ? "Sell (USD)" : `Sell /pp (${saleCurrency})`}</th><th></th></tr></thead>
                <tbody>
                  {s.tiers.map((t, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="py-1"><input type="number" value={t.pax} onChange={(e) => patchRow(s.id, i, { pax: e.target.value })} className={inp + " w-14"} /></td>
                      {s.mode === "engine" && <td className="text-right"><input type="number" step="any" value={t.transport} onChange={(e) => patchRow(s.id, i, { transport: e.target.value })} className={inp + " w-24 text-right"} /></td>}
                      <td className="text-right">
                        {s.mode === "engine"
                          ? <span className="tabular-nums font-semibold text-[#1b2c46]">{t.pax ? num(segSell(s, t)) : "—"}</span>
                          : <input type="number" step="any" value={t.sell} onChange={(e) => patchRow(s.id, i, { sell: e.target.value })} className={inp + " w-24 text-right"} />}
                      </td>
                      <td className="text-right"><button onClick={() => delRow(s.id, i)} className="text-xs text-slate-500 hover:text-red-600" aria-label="Remove">✕</button></td>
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
                      return <td key={s.label} className="text-right tabular-nums text-slate-600">{ps ? num(ps.sellLocal) : <span className="text-red-500">—</span>}</td>;
                    })}
                    <td className="text-right font-bold tabular-nums text-[#1b2c46]">{money(t.totalLocal)}</td>
                    <td className="text-right">{t.complete ? <span className="text-xs text-emerald-600" title="All segments included">✓<span className="sr-only">complete</span></span> : <span className="text-xs font-semibold text-amber-600" title={`Missing: ${t.missing.join(", ")}`}>⚠<span className="sr-only">incomplete — missing {t.missing.join(", ")}</span></span>}</td>
                  </tr>
                ))}
                {combined.tiers.length === 0 && <tr><td colSpan={segments.length + 3} className="py-3 text-center text-slate-500">Enter pax tiers and per-segment prices above.</td></tr>}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-semibold text-[#1b2c46]">
                  <td className="py-2">Single supplement</td>
                  {segments.map((s) => <td key={s.label} className="text-right tabular-nums text-slate-500">{num(s.singleSupp || 0)}</td>)}
                  <td className="text-right tabular-nums">{money(combined.singleSuppLocal)}</td><td></td>
                </tr>
              </tfoot>
            </table>
          </div>
          {combined.tiers.some((t) => !t.complete) && (
            <p className="mt-2 text-xs text-amber-700">⚠ Some pax tiers are missing a segment (shown as —). Those totals exclude the missing country — add the matching pax tier to every segment for a complete price.</p>
          )}
          <p className="mt-2 text-xs text-slate-500">Totals are summed across segments and rounded up to the cent in the sale currency. Single supplement is the sum of each segment&apos;s SS (each office&apos;s own convention).</p>
        </section>
      </div>
    </main>
  );
}
