"use client";

import { useState, useMemo } from "react";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import { costPP, optionalPL, type CostLine, type CommKind } from "@/lib/optional/catalog";
import { saveOptional, setOptionalActive, deleteOptional, saveOptCost, deleteOptCost, type OptionalInput, type OptCostInput } from "./actions";

type O = { id: string; name: string; city: string | null; country: string | null; type: string; description: string | null; price_pp: number; currency: string; min_pax: number; validity_note: string | null; guide_kind: CommKind; guide_val: number; tl_kind: CommKind; tl_val: number; op_kind: CommKind; op_val: number; active: boolean };
type C = { id: string; optional_id: string; label: string | null; supplier: string | null; basis: "pp" | "group"; amount: number; currency: string };

const usd = (n: number) => "$" + (Math.round(n * 100) / 100).toFixed(2);

export default function OptionalsClient({ optionals, costs, canEdit, showProfit }: { optionals: O[]; costs: C[]; canEdit: boolean; showProfit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null); const [creating, setCreating] = useState(false);
  async function wrap(fn: () => Promise<unknown>) { setBusy(true); setMsg(null); try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } }

  const [q, setQ] = useState(""); const [fCity, setFCity] = useState(""); const [fType, setFType] = useState("");
  const cities = useMemo(() => [...new Set(optionals.map((o) => o.city).filter(Boolean))] as string[], [optionals]);
  const costsOf = (id: string): CostLine[] => costs.filter((c) => c.optional_id === id).map((c) => ({ amount: Number(c.amount), basis: c.basis, currency: c.currency }));
  const rows = optionals.filter((o) => {
    if (q && !`${o.name} ${o.city ?? ""} ${o.description ?? ""}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (fCity && o.city !== fCity) return false;
    if (fType && o.type !== fType) return false;
    return true;
  });
  const current = optionals.find((o) => o.id === sel) ?? null;

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Optionals" }]}
          title="Optionals Catalog"
          description="Reusable optional excursions & meals — sold on top of the base program, on-site (guide collects) or operator-sold. Price & min-pax are visible to all; cost / margin / commissions are Finance/Master/Admin only."
          actions={canEdit && !current && !creating && <button onClick={() => { setCreating(true); setSel(null); }} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New optional</button>}
        />
        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
        {!canEdit && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Read-only — only Admin / Master / Supervisor can edit the catalogue.</div>}

        {creating && <OptForm initial={{ name: "", city: "Baku", country: "AZ", type: "excursion", pricePp: 0, currency: "USD", minPax: 2, guideKind: "pct", guideVal: 5, tlKind: "pct", tlVal: 10, opKind: "pct", opVal: 10 }} title="New optional" showProfit={showProfit} busy={busy} onCancel={() => setCreating(false)} onSave={(f) => wrap(async () => { const id = await saveOptional(null, f); setCreating(false); setSel(id); })} />}

        {current && !creating && <Detail o={current} costs={costs.filter((c) => c.optional_id === current.id)} canEdit={canEdit} showProfit={showProfit} busy={busy} wrap={wrap} onBack={() => setSel(null)} />}

        {!current && !creating && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Search…" className={inp + " w-48"} />
              <select value={fCity} onChange={(e) => setFCity(e.target.value)} className={inp}><option value="">City: all</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>
              <select value={fType} onChange={(e) => setFType(e.target.value)} className={inp}><option value="">Type: all</option><option value="excursion">Excursion</option><option value="meal">Meal</option></select>
              <span className="ml-auto text-xs text-slate-500">{rows.length} of {optionals.length}</span>
            </div>
            {/* This card is the only one on the page with NO padding of its own (the filter bar and
                the footnote each carry their own px-3), so the table sat flush against the card
                border: the first column had px-3 but the LAST column had none, leaving the
                right-most value with ~0px of breathing room at EVERY width. That asymmetry — 12px
                of air on the left, none on the right — is what the alpha screenshot shows.
                The cure is the right EDGE only. Padding every cell instead (the first attempt at
                this addendum) would have raised the table's min-content by 24px PER COLUMN, which
                is a width increase this list never needed and which pushes narrow viewports into
                sideways scrolling. last-child:pr-3 adds 12px to exactly one column, so every other
                column keeps its base width and the wrapping behaviour at 430/375 stays as close to
                base as it can be. No min-width is used here on purpose: unlike the dense cost
                table, this is a name-led list that should WRAP rather than scroll. */}
            <div tabIndex={0} role="region" aria-label="Optionals catalogue" className="overflow-x-auto">
              <table className="w-full text-sm [&_th:last-child]:pr-3 [&_td:last-child]:pr-3">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Optional</th><th>City</th><th>Type</th><th className="text-right">Price pp</th><th className="text-right">Min</th>{showProfit && <><th className="text-right">Cost pp*</th><th className="text-right">Margin pp*</th></>}</tr></thead>
                <tbody>
                  {rows.map((o) => {
                    const cl = costsOf(o.id); const pl = optionalPL(o, cl, o.min_pax, "onsite");
                    return (
                      <tr key={o.id} onClick={() => setSel(o.id)} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${o.active ? "" : "opacity-50"}`}>
                        <td className="px-3 py-2 font-semibold text-[#1b2c46]">{o.name}{!o.active && <span className="ml-1 text-[10px] text-slate-400">(off)</span>}</td>
                        <td>{o.city ?? "—"} <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-500">{o.country ?? "—"}</span></td>
                        <td><span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{o.type}</span></td>
                        <td className="text-right font-semibold tabular-nums">{usd(Number(o.price_pp))}</td><td className="text-right tabular-nums">{o.min_pax}</td>
                        {/* MONEYCURR-04 — a margin is shown only when every cost line behind it was
                            valued. A margin computed against a partial cost looks decided and is not,
                            which is the same failure the catalogue pick warnings exist to prevent. */}
                        {showProfit && <><td className="text-right tabular-nums">{usd(pl.cost)}</td><td className={`text-right font-semibold tabular-nums ${pl.net === null ? "text-amber-700" : pl.net >= 0 ? "text-emerald-700" : "text-red-600"}`}>{pl.net === null ? "Not translated" : usd(pl.net)}</td></>}
                      </tr>
                    );
                  })}
                  {rows.length === 0 && <tr><td colSpan={showProfit ? 7 : 5} className="px-3 py-6 text-center text-slate-400">No optionals match.</td></tr>}
                </tbody>
              </table>
            </div>
            {showProfit && <div className="border-t border-slate-200 px-3 py-2 text-xs text-slate-400">*Cost &amp; margin at minimum pax, on-site channel.</div>}
          </div>
        )}
      </div>
    </main>
  );
}

function OptForm({ initial, title, showProfit, busy, onSave, onCancel }: { initial: OptionalInput; title: string; showProfit: boolean; busy: boolean; onSave: (f: OptionalInput) => void; onCancel: () => void }) {
  const [f, setF] = useState<OptionalInput>(initial);
  const set = (p: Partial<OptionalInput>) => setF((x) => ({ ...x, ...p }));
  return (
    <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{title}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="col-span-2 text-xs text-slate-600">Name<input value={f.name} onChange={(e) => set({ name: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">City<input value={f.city ?? ""} onChange={(e) => set({ city: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Country<input value={f.country ?? ""} onChange={(e) => set({ country: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Type<select value={f.type} onChange={(e) => set({ type: e.target.value })} className={inp + " w-full"}><option value="excursion">Excursion</option><option value="meal">Meal</option></select></label>
        <label className="text-xs text-slate-600">Tourist price pp<input type="number" step="any" value={f.pricePp ?? 0} onChange={(e) => set({ pricePp: parseFloat(e.target.value) || 0 })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Currency<input value={f.currency ?? ""} onChange={(e) => set({ currency: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Minimum pax<input type="number" value={f.minPax ?? 1} onChange={(e) => set({ minPax: parseInt(e.target.value) || 1 })} className={inp + " w-full"} /></label>
      </div>
      <label className="mt-3 block text-xs text-slate-600">Description (appears in the itinerary as &quot;Option of the day&quot;)<textarea value={f.description ?? ""} onChange={(e) => set({ description: e.target.value })} rows={2} className={inp + " w-full"} /></label>
      {showProfit && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
          <div className="text-xs font-semibold text-slate-600">Commissions (each % of price or fixed $/pp)</div>
          <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(["guide", "tl", "op"] as const).map((k) => (
              <div key={k} className="flex min-w-0 items-center gap-1"><span className="w-10 shrink-0 text-xs text-slate-500">{k === "tl" ? "TL" : k === "op" ? "Op" : "Guide"}</span>
                <select value={f[`${k}Kind` as keyof OptionalInput] as string} onChange={(e) => set({ [`${k}Kind`]: e.target.value } as Partial<OptionalInput>)} className={inp + " w-16 shrink-0"}><option value="pct">%</option><option value="fixed">$pp</option></select>
                <input type="number" step="any" value={(f[`${k}Val` as keyof OptionalInput] as number) ?? 0} onChange={(e) => set({ [`${k}Val`]: parseFloat(e.target.value) || 0 } as Partial<OptionalInput>)} className={inp + " min-w-0 flex-1"} />
              </div>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Operator commission applies only when operator-sold. Cost lines are added on the detail card.</p>
        </div>
      )}
      <div className="mt-3 flex gap-2"><button onClick={() => { if (!f.name?.trim()) return; onSave(f); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "…" : "Save"}</button><button onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button></div>
    </div>
  );
}

function Detail({ o, costs, canEdit, showProfit, busy, wrap, onBack }: { o: O; costs: C[]; canEdit: boolean; showProfit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void>; onBack: () => void }) {
  const [editTop, setEditTop] = useState(false);
  const [pax, setPax] = useState(o.min_pax); const [chan, setChan] = useState<"onsite" | "operator">("onsite"); const [ovr, setOvr] = useState(0);
  const cl: CostLine[] = costs.map((c) => ({ amount: Number(c.amount), basis: c.basis, currency: c.currency }));
  const pl = optionalPL(o, cl, pax, chan, ovr);
  const toInput = (x: O): OptionalInput => ({ name: x.name, city: x.city ?? "", country: x.country ?? "", type: x.type, description: x.description ?? "", pricePp: Number(x.price_pp), currency: x.currency, minPax: x.min_pax, validityNote: x.validity_note ?? "", guideKind: x.guide_kind, guideVal: Number(x.guide_val), tlKind: x.tl_kind, tlVal: Number(x.tl_val), opKind: x.op_kind, opVal: Number(x.op_val) });

  const [cEdit, setCEdit] = useState<string | null>(null);
  const [cf, setCf] = useState<OptCostInput>({ optionalId: o.id, basis: "pp", currency: "USD" });
  const cNew = () => { setCf({ optionalId: o.id, label: "", supplier: "", basis: "pp", amount: 0, currency: "USD" }); setCEdit(""); };
  const cOpen = (c: C) => { setCf({ optionalId: o.id, label: c.label ?? "", supplier: c.supplier ?? "", basis: c.basis, amount: Number(c.amount), currency: c.currency }); setCEdit(c.id); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700">← Catalog</button>
        <h2 className="text-lg font-bold text-[#1b2c46]">{o.name}</h2>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{o.type}</span>
        {canEdit && <div className="ml-auto flex gap-2"><button onClick={() => setEditTop((v) => !v)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">{editTop ? "Close" : "Edit"}</button><button onClick={() => wrap(() => setOptionalActive(o.id, !o.active))} disabled={busy} className="text-xs text-slate-500 hover:underline">{o.active ? "deactivate" : "activate"}</button><button onClick={() => { if (confirm("Delete optional?")) wrap(async () => { await deleteOptional(o.id); onBack(); }); }} className="text-xs text-red-600 hover:underline">delete</button></div>}
      </div>

      {editTop && canEdit
        ? <OptForm initial={toInput(o)} title="Edit optional" showProfit={showProfit} busy={busy} onCancel={() => setEditTop(false)} onSave={(f) => wrap(async () => { await saveOptional(o.id, f); setEditTop(false); })} />
        : <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
            <div className="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-4">
              <F k="City / Country" v={`${o.city ?? "—"} / ${o.country ?? "—"}`} /><F k="Tourist price pp" v={usd(Number(o.price_pp))} /><F k="Min pax" v={String(o.min_pax)} /><F k="Status" v={o.active ? "Active" : "Off"} />
            </div>
            {o.description && <p className="mt-2 text-xs text-slate-500">{o.description}</p>}
          </div>}

      {/* Itinerary block preview */}
      <div className="rounded-xl border border-slate-200 border-l-4 border-l-[#0f9d8f] bg-[#fbfdfd] p-4 text-sm">
        <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#0f9d8f]">◆ Option of the day</div>
        <div className="mt-1 font-semibold text-[#1b2c46]">{o.name}</div>
        <div className="text-xs text-slate-600">{o.description}</div>
        <div className="mt-1"><span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">{usd(Number(o.price_pp))} per person</span> <span className="ml-1 text-[11px] text-slate-400">{o.validity_note || `Price valid for groups of ${o.min_pax} pax and more.`}</span></div>
      </div>

      {showProfit && (
        <>
          {/* cost lines */}
          <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-500">🔒 Net cost lines (internal)</div>
            <div tabIndex={0} role="region" aria-label="Net cost lines" className="overflow-x-auto">
              <table className="mt-1 w-full min-w-[560px] text-sm">
                <thead><tr className="text-left text-[11px] uppercase text-slate-400"><th className="py-1">Item</th><th>Supplier</th><th>Basis</th><th className="text-right">Amount</th><th>Cur</th><th></th></tr></thead>
                <tbody>
                  {costs.map((c) => (
                    <tr key={c.id} className="border-t border-slate-100"><td className="py-1.5">{c.label ?? "—"}</td><td>{c.supplier ?? "—"}</td><td>{c.basis === "pp" ? "per person" : "per group"}</td><td className="text-right tabular-nums">{Number(c.amount)}</td><td>{c.currency}</td><td className="text-right">{canEdit && <span className="flex justify-end gap-2 text-xs"><button onClick={() => cOpen(c)} className="text-[#0c6f84] hover:underline">edit</button><button onClick={() => wrap(() => deleteOptCost(c.id))} className="text-slate-400 hover:text-red-600">✕</button></span>}</td></tr>
                  ))}
                  {costs.length === 0 && <tr><td colSpan={6} className="py-2 text-slate-400">No cost lines yet.</td></tr>}
                </tbody>
              </table>
            </div>
            {canEdit && (cEdit !== null
              ? <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-6">
                  <input placeholder="Item" value={cf.label ?? ""} onChange={(e) => setCf({ ...cf, label: e.target.value })} className={inp + " sm:col-span-2"} />
                  <input placeholder="Supplier" value={cf.supplier ?? ""} onChange={(e) => setCf({ ...cf, supplier: e.target.value })} className={inp + " sm:col-span-2"} />
                  <select value={cf.basis} onChange={(e) => setCf({ ...cf, basis: e.target.value })} className={inp}><option value="pp">per person</option><option value="group">per group</option></select>
                  <input type="number" step="any" placeholder="Amount" value={cf.amount ?? 0} onChange={(e) => setCf({ ...cf, amount: parseFloat(e.target.value) || 0 })} className={inp} />
                  <input placeholder="Cur" value={cf.currency ?? ""} onChange={(e) => setCf({ ...cf, currency: e.target.value })} className={inp} />
                  <div className="flex gap-2 sm:col-span-2"><button onClick={() => wrap(async () => { await saveOptCost(cEdit || null, cf); setCEdit(null); })} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Save</button><button onClick={() => setCEdit(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Cancel</button></div>
                </div>
              : <button onClick={cNew} className="mt-2 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add cost line</button>)}
          </div>

          {/* P/L preview */}
          <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500">📊 P/L preview</div>
              <label className="text-xs text-slate-500">pax<input type="number" value={pax} onChange={(e) => setPax(parseInt(e.target.value) || 1)} className={inp + " ml-1 w-16"} /></label>
              <label className="text-xs text-slate-500">channel<select value={chan} onChange={(e) => setChan(e.target.value as "onsite" | "operator")} className={inp + " ml-1"}><option value="onsite">On-site (off-invoice)</option><option value="operator">Operator-sold</option></select></label>
              <label className="text-xs text-slate-500">override $<input type="number" value={ovr || ""} onChange={(e) => setOvr(parseFloat(e.target.value) || 0)} className={inp + " ml-1 w-20"} placeholder="—" /></label>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Revenue pp" v={usd(pl.revenue)} /><Stat label="Cost pp" v={usd(pl.cost)} /><Stat label="Commissions pp" v={usd(pl.comm)} />
              {pl.net === null
                ? <Stat label="Net profit pp" v="Not translated" color="text-amber-700" hint="a cost line is in a currency with no reference rate — it is excluded, so no margin is shown" />
                : <Stat label="Net profit pp" v={usd(pl.net)} color={pl.net >= 0 ? "text-emerald-700" : "text-red-600"} hint={`× ${pax} = ${usd(pl.net * pax)}`} />}
            </div>
            {pax < o.min_pax && <div className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">⚠ {pax} pax is below the minimum of {o.min_pax}. Use the override $ to model the small-group price.</div>}
            {pl.net !== null && pl.net < 0 && <div className="mt-2 rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-700">⚠ Net profit is negative at this pax/price.</div>}
            {!pl.complete && (
              <div className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                ⚠ {pl.untranslatedRows === 1 ? "1 cost line is" : `${pl.untranslatedRows} cost lines are`} not included in the cost above:{" "}
                {pl.buckets.map((b) => `${b.currency} ${b.amount.toFixed(2)}`).join(", ")}. There is no reference rate on file for
                {pl.buckets.length === 1 ? " that currency" : " those currencies"}, so no margin is shown for this optional.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const F = ({ k, v }: { k: string; v: string }) => (<div className="border-b border-dashed border-slate-100 py-1"><span className="text-xs text-slate-500">{k}</span><div className="font-medium text-[#1b2c46]">{v}</div></div>);
const Stat = ({ label, v, color, hint }: { label: string; v: string; color?: string; hint?: string }) => (<div className="rounded-xl border border-slate-200 bg-white p-2"><div className="text-[10px] font-semibold uppercase text-slate-400">{label}</div><div className={`text-base font-bold ${color ?? "text-[#1b2c46]"}`}>{v}</div>{hint && <div className="text-[10px] text-slate-400">{hint}</div>}</div>);
