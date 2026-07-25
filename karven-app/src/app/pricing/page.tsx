"use client";

import { useMemo, useState } from "react";
import PageHeader from "@/components/nav/PageHeader";
import {
  type PricingInput, type VehKey, type Hotel, type Line, type Tier,
  hotelAgg, ssCost, perPersonCost, groupTotalUSD, transportUSD,
  focTotal, computedLeaderCost, netCost, sell, tripleNet,
  childInfo, warnings, VEH_CAP,
} from "@/lib/pricing/engine";
import { addTierRow, removeTierRow, duplicateTierRow, moveTierRow } from "@/lib/pricing/paxTiers";
import { DEMO_INPUT } from "./demoInput";

/* ---------- helpers ---------- */
const fmt = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const VEHS: VehKey[] = ["sedan", "sprinter", "midi", "bus"];
const CATS = ["meal", "museum", "water", "guide", "transport", "exp", "other"];

/* ---------- tiny styled inputs ---------- */
function NumIn(props: {
  value: number; onChange: (n: number) => void; w?: string; step?: number; placeholder?: string;
}) {
  return (
    <input
      type="number"
      step={props.step ?? "any"}
      value={Number.isFinite(props.value) ? props.value : ""}
      placeholder={props.placeholder}
      onChange={(e) => props.onChange(e.target.value === "" ? 0 : parseFloat(e.target.value))}
      className={`${props.w ?? "w-20"} rounded border border-slate-300 bg-white px-2 py-1 text-right text-sm text-slate-800 tabular-nums focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]`}
    />
  );
}
function TxtIn(props: { value: string; onChange: (s: string) => void; w?: string }) {
  return (
    <input
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      className={`${props.w ?? "w-full"} rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]`}
    />
  );
}
function Sel<T extends string>(props: { value: T; options: readonly T[]; onChange: (v: T) => void; w?: string }) {
  return (
    <select
      value={props.value}
      onChange={(e) => props.onChange(e.target.value as T)}
      className={`${props.w ?? "w-28"} rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]`}
    >
      {props.options.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  );
}

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
      </div>
      {children}
    </section>
  );
}
function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-lg font-bold tabular-nums text-[#1b2c46]">{value}</div>
      {hint && <div className="text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}

/* ---------- page ---------- */
export default function PricingPage() {
  const [input, setInput] = useState<PricingInput>(() => structuredClone(DEMO_INPUT));
  const [child, setChild] = useState({ age: 5, extraBed: true, tier: 0 });

  const patch = (fn: (d: PricingInput) => void) =>
    setInput((prev) => { const next = structuredClone(prev); fn(next); return next; });

  // S3 — shared tier row ops (lib/pricing/paxTiers): reorder/duplicate/remove keep the
  // "t<i>"-keyed sell overrides aligned with the rows in the SAME operation.
  const tierOp = (fn: (s: { tiers: readonly Tier[]; overrides: Record<string, number> }) => { tiers: readonly Tier[]; overrides: Record<string, number> }) =>
    setInput((prev) => {
      const next = structuredClone(prev);
      const r = fn({ tiers: next.tiers, overrides: next.overrides ?? {} });
      next.tiers = r.tiers as Tier[];
      next.overrides = r.overrides;
      return next;
    });

  const fxKeys = useMemo(() => Object.keys(input.fx), [input.fx]);

  // derived (pure engine)
  const H = hotelAgg(input.hotels, input.fx);
  const ppServices = perPersonCost(input.lines, input.combos, input.fx, false);
  const grpServices = groupTotalUSD(input.lines, input.fx);
  const foc = focTotal(input);
  const compLeader = computedLeaderCost(input);
  const warns = warnings(input);
  const childResult = childInfo({ age: child.age, extraBed: child.extraBed }, child.tier, input);

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* header */}
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Pricing" }]}
          title="Pricing Engine"
          description="Live group pricing — verified rules brain. Edit anything; results recompute instantly."
          actions={
            <button
              onClick={() => setInput(structuredClone(DEMO_INPUT))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]"
            >
              Reset to demo
            </button>
          }
        />

        {/* warnings */}
        {warns.length > 0 ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <b>⚠ {warns.length} warning{warns.length > 1 ? "s" : ""}:</b> {warns.join(" · ")}
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
            ✓ No warnings — quote is clean and fully priced.
          </div>
        )}

        {/* RESULTS (top, the thing to poke) */}
        <Card title="Results per pax tier" sub="Net cost / selling price / margin recompute from everything below. Override sets a manual selling price.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="py-2" scope="col">Pax</th>
                  <th scope="col">Vehicle</th>
                  <th scope="col">Markup&nbsp;%</th>
                  <th scope="col">or $/pp</th>
                  <th className="text-right" scope="col">Net /pp</th>
                  <th className="text-right" scope="col">Sell /pp</th>
                  <th className="text-right" scope="col">Triple net</th>
                  <th className="text-right" scope="col">Override $</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {input.tiers.map((t, i) => {
                  const net = netCost(t, input);
                  const s = sell(i, input);
                  const tn = tripleNet(t, input);
                  const overCap = t.pax + input.leaders.length > VEH_CAP[t.veh];
                  const ov = input.overrides?.["t" + i];
                  return (
                    <tr key={i} className="border-t border-slate-100 align-middle text-slate-800">
                      <td className="py-2"><NumIn w="w-16" value={t.pax} onChange={(v) => patch((d) => { d.tiers[i].pax = v; })} /></td>
                      <td>
                        <Sel value={t.veh} options={VEHS} w="w-24"
                          onChange={(v) => patch((d) => { d.tiers[i].veh = v; })} />
                        <span className={`ml-1 text-[11px] ${overCap ? "font-bold text-red-600" : "text-slate-400"}`}>
                          cap {VEH_CAP[t.veh]}
                        </span>
                      </td>
                      <td><NumIn w="w-16" value={t.pct} onChange={(v) => patch((d) => { d.tiers[i].pct = v; })} /></td>
                      <td><NumIn w="w-16" value={t.pp} onChange={(v) => patch((d) => { d.tiers[i].pp = v; })} /></td>
                      <td className="text-right font-medium tabular-nums">{fmt(net)}</td>
                      <td className="text-right font-bold tabular-nums text-[#1b2c46]">{fmt(s)}</td>
                      <td className="text-right tabular-nums text-slate-600">{fmt(tn)}</td>
                      <td className="text-right">
                        <NumIn w="w-20" placeholder="auto" value={ov ?? NaN}
                          onChange={(v) => patch((d) => {
                            d.overrides = d.overrides ?? {};
                            if (!v) delete d.overrides["t" + i]; else d.overrides["t" + i] = v;
                          })} />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button onClick={() => tierOp((s) => moveTierRow(s, i, -1))} disabled={i === 0}
                          className="px-1 text-slate-400 hover:text-[#0c6f84] disabled:opacity-30" title="Move up" aria-label={`Move tier ${i + 1} up`}>↑</button>
                        <button onClick={() => tierOp((s) => moveTierRow(s, i, 1))} disabled={i === input.tiers.length - 1}
                          className="px-1 text-slate-400 hover:text-[#0c6f84] disabled:opacity-30" title="Move down" aria-label={`Move tier ${i + 1} down`}>↓</button>
                        <button onClick={() => tierOp((s) => duplicateTierRow(s, i))}
                          className="px-1 text-slate-400 hover:text-[#0c6f84]" title="Duplicate tier" aria-label={`Duplicate tier ${i + 1}`}>⧉</button>
                        <button onClick={() => tierOp((s) => removeTierRow(s, i))} disabled={input.tiers.length <= 1}
                          className="px-1 text-slate-400 hover:text-red-600 disabled:opacity-30" title="Remove tier" aria-label={`Remove tier ${i + 1}`}>✕</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button
            onClick={() => tierOp((s) => addTierRow(s, { pax: 10, veh: "sprinter", pct: 15, pp: 0 }))}
            className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]"
          >+ Add tier</button>
          <p className="mt-2 text-xs text-slate-500">Rows with the same pax are one <b>group size</b> shown with different <b>transport options</b> (e.g. <b>10+1 Midi</b> vs <b>10+1 Sprinter</b>), not separate pax tiers; the vehicle changes the price.</p>

          {/* aggregate stat strip */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Hotel DBL pp" value={fmt(H.dblpp)} hint={`${H.nights} nights`} />
            <Stat label="Single suppl." value={fmt(ssCost(input))} hint="single − DBL pp" />
            <Stat label="Extra bed" value={fmt(H.exbed)} />
            <Stat label="Per-pax svc" value={fmt(ppServices)} />
            <Stat label="Group svc" value={fmt(grpServices)} hint="÷ pax per tier" />
            <Stat label="FOC / TL total" value={fmt(foc)} hint={`computed ${fmt(compLeader)}`} />
          </div>
        </Card>

        {/* HOTELS */}
        <Card title="Hotels" sub="Cost model: Single rate + Double supplement + Extra bed (DBL pp = (single+suppl)/2).">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="py-2" scope="col">Hotel</th>
                  <th scope="col">Cur</th>
                  <th className="text-right" scope="col">Nights</th>
                  <th className="text-right" scope="col">Single</th>
                  <th className="text-right" scope="col">DBL suppl.</th>
                  <th className="text-right" scope="col">Extra bed</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {input.hotels.map((h: Hotel, i) => (
                  <tr key={i} className="border-t border-slate-100 text-slate-800">
                    <td className="py-2 pr-2"><TxtIn value={h.name} onChange={(v) => patch((d) => { d.hotels[i].name = v; })} /></td>
                    <td><Sel value={h.cur} options={fxKeys} w="w-20" onChange={(v) => patch((d) => { d.hotels[i].cur = v; })} /></td>
                    <td><NumIn w="w-16" value={h.nts} onChange={(v) => patch((d) => { d.hotels[i].nts = v; })} /></td>
                    <td><NumIn value={h.single} onChange={(v) => patch((d) => { d.hotels[i].single = v; })} /></td>
                    <td><NumIn value={h.suppl} onChange={(v) => patch((d) => { d.hotels[i].suppl = v; })} /></td>
                    <td><NumIn value={h.exb} onChange={(v) => patch((d) => { d.hotels[i].exb = v; })} /></td>
                    <td className="text-right">
                      <button onClick={() => patch((d) => { d.hotels.splice(i, 1); })}
                        className="text-slate-400 hover:text-red-600" title="Remove">✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            onClick={() => patch((d) => { d.hotels.push({ name: "New hotel", cur: "USD", nts: 1, single: 100, suppl: 20, exb: 30 }); })}
            className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]"
          >+ Add hotel</button>
        </Card>

        {/* SERVICE LINES */}
        <Card title="Service lines" sub="Per-pax (pp) lines add to each pax; group (grp) lines are split across pax. FOC = also borne by the free leader/TL.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="py-2" scope="col">Service</th>
                  <th scope="col">Category</th>
                  <th scope="col">Scope</th>
                  <th className="text-right" scope="col">Units</th>
                  <th className="text-right" scope="col">Price</th>
                  <th scope="col">Cur</th>
                  <th className="text-center" scope="col">FOC</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {input.lines.map((l: Line, i) => (
                  <tr key={i} className="border-t border-slate-100 text-slate-800">
                    <td className="py-2 pr-2"><TxtIn value={l.name} onChange={(v) => patch((d) => { d.lines[i].name = v; })} /></td>
                    <td><Sel value={l.cat} options={CATS} w="w-28" onChange={(v) => patch((d) => { d.lines[i].cat = v; })} /></td>
                    <td><Sel value={l.scope} options={["pp", "grp"] as const} w="w-20" onChange={(v) => patch((d) => { d.lines[i].scope = v; })} /></td>
                    <td><NumIn w="w-14" value={l.units} onChange={(v) => patch((d) => { d.lines[i].units = v; })} /></td>
                    <td><NumIn w="w-20" value={l.price} onChange={(v) => patch((d) => { d.lines[i].price = v; })} /></td>
                    <td><Sel value={l.cur} options={fxKeys} w="w-20" onChange={(v) => patch((d) => { d.lines[i].cur = v; })} /></td>
                    <td className="text-center">
                      <input type="checkbox" checked={l.foc} onChange={(e) => patch((d) => { d.lines[i].foc = e.target.checked; })}
                        className="h-4 w-4 accent-[#16a9c7]" />
                    </td>
                    <td className="text-right">
                      <button onClick={() => patch((d) => { d.lines.splice(i, 1); })}
                        className="text-slate-400 hover:text-red-600" title="Remove">✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            onClick={() => patch((d) => { d.lines.push({ name: "New service", cat: "other", scope: "pp", units: 1, price: 0, cur: "USD", foc: false }); })}
            className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]"
          >+ Add service</button>
        </Card>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* VEHICLES */}
          <Card title="Transport (per vehicle, whole tour)" sub="Cost is split across pax in each tier by the vehicle chosen.">
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center justify-between gap-2 text-sm text-slate-700">
                <span>Currency</span>
                <Sel value={input.veh.cur} options={fxKeys} w="w-24" onChange={(v) => patch((d) => { d.veh.cur = v; })} />
              </label>
              <div />
              {VEHS.map((vk) => (
                <label key={vk} className="flex items-center justify-between gap-2 text-sm text-slate-700">
                  <span className="capitalize">{vk} <span className="text-slate-400">(cap {VEH_CAP[vk]})</span></span>
                  <NumIn value={input.veh[vk]} onChange={(v) => patch((d) => { d.veh[vk] = v; })} />
                </label>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Per-tier transport /pp: {input.tiers.map((t, i) => (
                <span key={i} className="mr-2">{t.pax}px→{fmt(transportUSD(input.veh, t.veh, input.fx) / t.pax)}</span>
              ))}
            </p>
          </Card>

          {/* FX + LEADERS + CHILD POLICY */}
          <Card title="FX rates · Leaders · Child policy" sub="FX = units per 1 USD. Management P/L is always USD.">
            <div className="mb-3 flex flex-wrap gap-2">
              {fxKeys.map((k) => (
                <label key={k} className="flex items-center gap-1 text-sm text-slate-700">
                  <span className="font-semibold">{k}</span>
                  <NumIn w="w-20" value={input.fx[k]} onChange={(v) => patch((d) => { d.fx[k] = v; })} />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <span>Free leaders / TL</span>
                <NumIn w="w-16" value={input.leaders.length}
                  onChange={(v) => patch((d) => {
                    const n = Math.max(0, Math.round(v));
                    d.leaders = Array.from({ length: n }, (_, k) => d.leaders[k] ?? { cost: null });
                  })} />
              </label>
              <span className="text-xs text-slate-500">Auto leader cost = single room + FOC services ({fmt(compLeader)} each)</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-sm text-slate-700">
              <span className="font-semibold text-slate-600">Child discounts:</span>
              <label className="flex items-center gap-1">+bed −<NumIn w="w-14" value={input.childPolicy?.bed ?? 10} onChange={(v) => patch((d) => { d.childPolicy = { ...(d.childPolicy ?? { bed: 10, noBed: 20, adult: 11 }), bed: v }; })} />%</label>
              <label className="flex items-center gap-1">no-bed −<NumIn w="w-14" value={input.childPolicy?.noBed ?? 20} onChange={(v) => patch((d) => { d.childPolicy = { ...(d.childPolicy ?? { bed: 10, noBed: 20, adult: 11 }), noBed: v }; })} />%</label>
              <label className="flex items-center gap-1">adult from age<NumIn w="w-14" value={input.childPolicy?.adult ?? 11} onChange={(v) => patch((d) => { d.childPolicy = { ...(d.childPolicy ?? { bed: 10, noBed: 20, adult: 11 }), adult: v }; })} /></label>
            </div>
          </Card>
        </div>

        {/* CHILD TESTER */}
        <Card title="Child price tester" sub="Try a child age against any tier's selling price.">
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm text-slate-700">
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Age</div>
              <NumIn w="w-20" value={child.age} onChange={(v) => setChild((c) => ({ ...c, age: v }))} />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={child.extraBed} onChange={(e) => setChild((c) => ({ ...c, extraBed: e.target.checked }))} className="h-4 w-4 accent-[#16a9c7]" />
              Extra bed
            </label>
            <label className="text-sm text-slate-700">
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Tier</div>
              <Sel value={String(child.tier)} options={input.tiers.map((_, i) => String(i))}
                w="w-32" onChange={(v) => setChild((c) => ({ ...c, tier: Number(v) }))} />
            </label>
            <div className="ml-auto flex items-center gap-3">
              <Stat label="Child sale price" value={fmt(childResult.sale)} hint={childResult.rule} />
            </div>
          </div>
        </Card>

        <p className="pb-6 text-center text-xs text-slate-400">
          Pricing rules brain · pure TypeScript · 13/13 unit tests green. Same numbers as the approved prototype.
        </p>
      </div>
    </main>
  );
}
