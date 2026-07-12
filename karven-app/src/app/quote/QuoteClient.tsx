"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ItinerariesNav from "@/components/nav/ItinerariesNav";
import {
  type PricingInput, type VehKey, type Line,
  hotelAgg, ssCost, netCost, sell, sellLocal, marginPct, warnings as engineWarnings, VEH_CAP,
} from "@/lib/pricing/engine";
import { type Market, type Board, type RateRow, type StopSaleRow } from "@/lib/rates/resolve";
import { type Stay, buildQuoteHotels, addDaysStr } from "@/lib/quote/build";
import { type QuotationStatus, QUOTATION_STATUSES, QUOTATION_LABEL } from "@/lib/quote/status";
import { parseSnapshot } from "@/lib/quote/snapshot";
import { MAX_ALTS, findDuplicateOptions, type HotelAlt } from "@/lib/quote/hotelOptions";
import { ORDER_TYPES, headerMetaFromSnapshot, headerMetaToSnapshotFields } from "@/lib/quote/headerMeta";
import { fxForNewQuote } from "@/lib/settings/config";
import type { Tier } from "@/lib/pricing/engine";
import { type ProgramDay, type ProgramCat, seedProgram, usageCount, cleanProgram } from "@/lib/quote/program";
import { DEMO_INPUT } from "../pricing/demoInput";
import { saveQuotation, saveQuotationVersion, saveTemplate, recalcTemplate } from "./actions";
import { builderDurationDecision, builderDurationWarnings } from "./builderDuration";
import { constructorOriginUi } from "@/lib/quote/constructorOriginUi";
import { useRouter } from "next/navigation";

/* ---------- helpers ---------- */
const fmt = (x: number) => x.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const num = (x: number, d = 1) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const n = (v: unknown) => (v == null ? 0 : Number(v));
const VEHS: VehKey[] = ["sedan", "sprinter", "midi", "bus"];
const MARKETS: Market[] = ["group", "individual"];
const BOARDS = ["any", "RO", "BB", "HB", "FB"] as const;
const MANUAL = "__manual__";

type Hotel = { id: string; name: string; city: string | null; country: string | null; currency: string; stars: number | null };
type RawRate = Record<string, unknown> & { id: string; supplier_id: string };
type RawStop = Record<string, unknown> & { supplier_id: string };

const toRate = (r: RawRate): RateRow => ({
  id: r.id, market: r.market as Market, board: r.board as Board, currency: String(r.currency),
  sgl: n(r.sgl), dbl_twin: n(r.dbl_twin), trpl: r.trpl == null ? null : n(r.trpl), exb: n(r.exb),
  valid_from: String(r.valid_from), valid_to: String(r.valid_to),
  active: Boolean(r.active), created_at: String(r.created_at), contract_ref: (r.contract_ref as string) ?? null,
});
const toStop = (s: RawStop): StopSaleRow => ({
  room_type: (s.room_type as StopSaleRow["room_type"]) ?? null, market: (s.market as Market) ?? null,
  date_from: String(s.date_from), date_to: String(s.date_to), active: Boolean(s.active), reason: (s.reason as string) ?? null,
});

/* ---------- tiny inputs ---------- */
function NumIn(p: { value: number; onChange: (n: number) => void; w?: string; placeholder?: string }) {
  return <input type="number" step="any" value={Number.isFinite(p.value) ? p.value : ""} placeholder={p.placeholder}
    onChange={(e) => p.onChange(e.target.value === "" ? 0 : parseFloat(e.target.value))}
    className={`${p.w ?? "w-20"} rounded border border-slate-300 bg-white px-2 py-1 text-right text-sm text-slate-800 tabular-nums focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]`} />;
}
function TxtIn(p: { value: string; onChange: (s: string) => void; w?: string; placeholder?: string }) {
  return <input value={p.value} placeholder={p.placeholder} onChange={(e) => p.onChange(e.target.value)}
    className={`${p.w ?? "w-full"} rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]`} />;
}
function Sel<T extends string>(p: { value: T; options: readonly T[]; labels?: Record<string, string>; onChange: (v: T) => void; w?: string }) {
  return <select value={p.value} onChange={(e) => p.onChange(e.target.value as T)}
    className={`${p.w ?? "w-32"} rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]`}>
    {p.options.map((o) => <option key={o} value={o}>{p.labels?.[o] ?? o}</option>)}
  </select>;
}
function Card({ title, sub, accent, children }: { title: string; sub?: string; accent?: boolean; children: React.ReactNode }) {
  return (
    <section className={`rounded-2xl border bg-white p-5 shadow-sm ${accent ? "border-[#16a9c7]/40" : "border-slate-200"}`}>
      <div className="mb-3"><h2 className={`text-sm font-bold uppercase tracking-wide ${accent ? "text-[#0c6f84]" : "text-[#1b2c46]"}`}>{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}</div>
      {children}
    </section>
  );
}
function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
    <div className="text-lg font-bold tabular-nums text-[#1b2c46]">{value}</div>
    {hint && <div className="text-[11px] text-slate-500">{hint}</div>}</div>;
}

function CustomAdd({ onAdd, placeholder = "+ custom note" }: { onAdd: (name: string) => void; placeholder?: string }) {
  const [v, setV] = useState("");
  const add = () => { const t = v.trim(); if (!t) return; onAdd(t); setV(""); };
  return (
    <span className="flex items-center gap-1">
      <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
        placeholder={placeholder} className="w-36 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none" />
      <button onClick={add} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">add</button>
    </span>
  );
}

type UIStay = { hotelId: string; hotelName: string; nights: number; board: typeof BOARDS[number]; useManual: boolean; mCur: string; mSingle: number; mSuppl: number; mExb: number; alts: HotelAlt[]; orSimilar: boolean };

type PartnerOpt = { id: string; name: string; default_commission_pct: number };
type Loaded = {
  id: string; parent_quotation_id: string | null; version: number; title: string | null; status?: QuotationStatus;
  partner_id: string | null; partner_name: string | null; market: string; start_date: string | null; end_date?: string | null; snapshot: unknown;
  countries?: string[] | null; halal_friendly?: boolean | null; template_id?: string | null;
  kind?: "version" | "template" | "constructor";
} | null;

const COUNTRY_OPTS: [string, string][] = [["AZ", "Azerbaijan"], ["GE", "Georgia"], ["AM", "Armenia"], ["TR", "Türkiye"]];

type ProgramCatalog = { land: { name: string; desc: string; city: string }[]; meal: { name: string; city: string }[] };

export default function QuoteClient(props: { hotels: Hotel[]; rates: RawRate[]; stops: RawStop[]; partners: PartnerOpt[]; loaded?: Loaded; templateRecalc?: boolean; programCatalog?: ProgramCatalog; fxDefaults?: Record<string, number>; validityDaysDefault?: number; commercialDefaults?: { leaders: number; tiers: Tier[] } }) {
  const router = useRouter();
  const loaded = props.loaded ?? null;
  // CORE-2B B2: a Constructor import seeds programme/title/countries/halal from the draft, but
  // otherwise behaves like a BRAND-NEW quote (fresh commercial defaults, empty stays) - so it is
  // deliberately NOT parsed as a frozen snapshot the way a version/template load is.
  const isConstructor = loaded?.kind === "constructor";
  const init = loaded && !isConstructor ? parseSnapshot(loaded.snapshot) : null;
  const boardOf = (b: string): typeof BOARDS[number] => (BOARDS as readonly string[]).includes(b) ? (b as typeof BOARDS[number]) : "any";
  const ratesByHotel = useMemo(() => {
    const m: Record<string, RateRow[]> = {};
    for (const r of props.rates) (m[r.supplier_id] ??= []).push(toRate(r));
    return m;
  }, [props.rates]);
  const stopsByHotel = useMemo(() => {
    const m: Record<string, StopSaleRow[]> = {};
    for (const s of props.stops) (m[s.supplier_id] ??= []).push(toStop(s));
    return m;
  }, [props.stops]);
  const hotelById = useMemo(() => Object.fromEntries(props.hotels.map((h) => [h.id, h])), [props.hotels]);

  // non-hotel pricing inputs reuse the verified demo fixture (or the loaded snapshot)
  const [startDate, setStartDate] = useState(init?.startDate ?? "2026-07-10");
  const [market, setMarket] = useState<Market>(init?.market ?? "group");
  const initSnapCcy = (loaded?.snapshot as { saleCurrency?: string } | null)?.saleCurrency;
  const [saleCurrency, setSaleCurrency] = useState<string>(initSnapCcy || "USD");
  // P1-C — quotation header/meta fields (operational, client-safe; stored in snapshot)
  const [meta, setMeta] = useState(() => headerMetaFromSnapshot(loaded?.snapshot));
  const setMetaField = (k: keyof typeof meta, v: string) => setMeta((p) => ({ ...p, [k]: v }));
  const [stays, setStays] = useState<UIStay[]>(() => {
    if (init) return init.stays.map((s) => ({ hotelId: s.hotelId || MANUAL, hotelName: s.hotelName, nights: s.nights, board: boardOf(s.board), useManual: s.useManual, mCur: s.mCur, mSingle: s.mSingle, mSuppl: s.mSuppl, mExb: s.mExb, alts: s.alts, orSimilar: s.orSimilar }));
    if (isConstructor) return []; // CORE-2B B2: an imported draft starts with NO hotels (no placeholder stays)
    const seed = props.hotels.slice(0, 3);
    const nightsSeq = [2, 1, 3];
    if (seed.length === 0) return [{ hotelId: MANUAL, hotelName: "Hotel 1", nights: 2, board: "any", useManual: true, mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30, alts: [], orSimilar: true }];
    return seed.map((h, i) => ({ hotelId: h.id, hotelName: h.name, nights: nightsSeq[i] ?? 1, board: "any" as const, useManual: false, mCur: h.currency, mSingle: 0, mSuppl: 0, mExb: 0, alts: [] as HotelAlt[], orSimilar: true }));
  });
  const [lines, setLines] = useState<Line[]>(() => (init?.lines.length ? structuredClone(init.lines) : structuredClone(DEMO_INPUT.lines)));
  const [veh] = useState(() => structuredClone(DEMO_INPUT.veh));
  // P1-A1: NEW quotes seed FX from tenant defaults (Settings) when configured;
  // loaded snapshots ALWAYS keep their frozen FX; empty config = DEMO defaults (D12).
  const [fx, setFx] = useState(() => (init ? structuredClone(init.fx) : fxForNewQuote({ fxDefaults: props.fxDefaults ?? {} }, DEMO_INPUT.fx)));
  // P1-A2/S2: blank NEW quotes seed leaders/tiers from tenant commercial defaults (Q4);
  // loaded quotes/templates ALWAYS keep their frozen snapshot values; absent config
  // falls back to DEMO_INPUT (parser guarantees deep-equality → identical pricing).
  const [leaders, setLeaders] = useState(() => (init ? structuredClone(init.leaders)
    : props.commercialDefaults ? Array.from({ length: props.commercialDefaults.leaders }, () => ({ cost: null }))
    : structuredClone(DEMO_INPUT.leaders)));
  const [tiers, setTiers] = useState(() => (init?.tiers.length ? structuredClone(init.tiers)
    : props.commercialDefaults?.tiers.length ? structuredClone(props.commercialDefaults.tiers)
    : structuredClone(DEMO_INPUT.tiers)));
  const [overrides, setOverrides] = useState<Record<string, number>>(() => init?.overrides ?? {});

  // save panel
  const [partnerId, setPartnerId] = useState(loaded?.partner_id ?? "");
  const [partnerName, setPartnerName] = useState(loaded?.partner_name ?? "");
  const [title, setTitle] = useState(loaded?.title ?? "");
  // tour attributes (captured for the Tour Library filters)
  const [countries, setCountries] = useState<string[]>(loaded?.countries ?? []);
  const [halalFriendly, setHalalFriendly] = useState<boolean>(loaded?.halal_friendly ?? false);
  // P1-A2/S1: blank NEW quotes pre-fill validity from tenant config (today + validityDays,
  // fallback 30). Loaded quotes/templates are never reseeded; the field stays editable/clearable.
  const [validUntil, setValidUntil] = useState<string>(() =>
    loaded && !isConstructor ? "" : addDaysStr(new Date().toISOString().slice(0, 10), Math.max(1, Math.floor(props.validityDaysDefault ?? 30))));
  // day-by-day commercial programme (descriptive — no pricing effect)
  const [program, setProgram] = useState<ProgramDay[]>(() => {
    const fromSnap = cleanProgram((loaded?.snapshot as { program?: unknown } | null)?.program);
    if (fromSnap.length) return fromSnap;
    const totalN = stays.reduce((a, s) => a + Math.max(0, Math.floor(s.nights)), 0);
    return seedProgram(totalN + 1);
  });
  const cat = props.programCatalog ?? { land: [], meal: [] };
  const patchDay = (di: number, fn: (d: ProgramDay) => void) =>
    setProgram((p) => { const nx = structuredClone(p); fn(nx[di]); return nx; });
  const addProgItem = (di: number, c: ProgramCat, name: string) => {
    if (!name) return;
    const desc = c === "land" ? (cat.land.find((l) => l.name === name)?.desc || undefined) : undefined;
    patchDay(di, (d) => { d.items.push(desc ? { cat: c, name, desc } : { cat: c, name }); });
  };
  // a quotation built from a template stays linked to it (tour identity across partners).
  // A "version" recalc inherits its link server-side; here we forward a template load.
  const templateId = loaded?.kind === "template" ? loaded.id : (loaded?.template_id ?? null);
  const toggleCountry = (c: string) =>
    setCountries((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const [qStatus, setQStatus] = useState<QuotationStatus>(
    loaded?.status && loaded.status !== "won" && loaded.status !== "lost" ? loaded.status : "draft",
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null); // P1-C: fresh-save id → "Generate Sales Itinerary" button (Q3)

  const patchStay = (i: number, fn: (s: UIStay) => void) =>
    setStays((p) => { const nx = structuredClone(p); fn(nx[i]); return nx; });

  // chain check-in dates
  const checkIns = useMemo(() => {
    const out: string[] = []; let acc = 0;
    for (const s of stays) { out.push(addDaysStr(startDate, acc)); acc += Math.max(0, Math.floor(s.nights)); }
    return out;
  }, [stays, startDate]);
  // CORE-2B B1.4 — the builder mirrors B1.3's authoritative duration decision (programme-derived,
  // or preserved-legacy) via the pure adapter. Hotel nights never move the tour departure.
  const durationDecision = builderDurationDecision({
    startDate, program, stays,
    templateId,
    origin: isConstructor ? "constructor" : null, // CORE-2B B2: builder provenance mirrors persistence
    source: loaded?.kind === "version" ? { start_date: loaded.start_date, end_date: loaded.end_date ?? null, snapshot: loaded.snapshot } : null,
  });
  const tourEnd = durationDecision.ok ? (durationDecision.endDate ?? "—") : "—";
  const tourNights = durationDecision.ok ? durationDecision.nights : null;
  const durationWarnings = durationDecision.ok ? builderDurationWarnings(durationDecision.notices) : [];
  // CORE-2B B3 — lineage-free origin indication: a title banner on the initial Constructor import,
  // a generic "Constructor origin" badge on a later version whose persisted source is constructor.
  const originUi = constructorOriginUi({ kind: loaded?.kind, title: loaded?.title, persistedSource: init?.tourDuration?.source ?? null });

  // build engine hotels from itinerary
  const built = useMemo(() => {
    const apiStays: Stay[] = stays.map((s, i) => ({
      hotelId: s.hotelId === MANUAL ? "" : s.hotelId,
      hotelName: s.hotelName,
      checkIn: checkIns[i],
      nights: s.nights,
      board: s.board === "any" ? undefined : (s.board as Board),
      manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,
    }));
    return buildQuoteHotels(apiStays, { market, ratesByHotel, stopsByHotel });
  }, [stays, checkIns, market, ratesByHotel, stopsByHotel]);

  const input: PricingInput = { hotels: built.hotels, lines, combos: DEMO_INPUT.combos, veh, fx, leaders, tiers, childPolicy: DEMO_INPUT.childPolicy, overrides, saleCurrency };
  const H = hotelAgg(input.hotels, input.fx);
  const allWarnings = [...built.warnings, ...engineWarnings(input)];

  const results = tiers.map((t, i) => ({ pax: t.pax, veh: t.veh, note: t.note ?? "", net: netCost(t, input), sell: sell(i, input), sellLocal: sellLocal(i, input), margin: marginPct(sell(i, input), netCost(t, input)) }));
  const localFmt = (x: number) => `${saleCurrency} ${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // Add / remove a pax option. Overrides are keyed by tier index ("t<i>"), so a removal
  // must drop t<i> and shift higher keys down by one to stay aligned with the tiers array.
  const addTier = () => setTiers((p) => [...p, { pax: 10, veh: "sprinter", pct: 0, pp: 0, note: "" }]);
  const removeTier = (i: number) => {
    setTiers((p) => p.filter((_, k) => k !== i));
    setOverrides((o) => {
      const nx: Record<string, number> = {};
      for (const key of Object.keys(o)) {
        const idx = Number(key.slice(1));
        if (idx === i) continue;
        nx["t" + (idx > i ? idx - 1 : idx)] = o[key];
      }
      return nx;
    });
  };

  async function onSave() {
    // CORE-2B B1.4 — never call the server while the duration is locally invalid (0/1 programme
    // day in an authoritative mode). Preserved-legacy no-ops stay valid (durationDecision.ok).
    if (!durationDecision.ok) { setSavedMsg(`Save failed: ${durationDecision.message}`); return; }
    setSaving(true); setSavedMsg(null);
    try {
      const snapshot = {
        startDate, market, stays, checkIns,
        lines, fx, leaders, tiers, overrides,
        nights: built.nights, hotelAgg: H, results, warnings: allWarnings, saleCurrency,
        countries, halalFriendly, program,
        ...headerMetaToSnapshotFields(meta), // P1-C: tourCode/orderType/airports/flights (empty fields omitted)
        savedAt: new Date().toISOString(),
      };
      const payload = {
        partnerId: partnerId || null, partnerName, title: title || `${partnerName || "Quotation"} · ${startDate}`,
        market, startDate, endDate: durationDecision.ok ? (durationDecision.endDate ?? undefined) : undefined, status: qStatus, snapshot,
        countries, halalFriendly, templateId, validUntil: validUntil || null,
        constructorId: isConstructor && loaded ? loaded.id : undefined, // CORE-2B B2: server verifies before trusting
      };
      if (loaded?.kind === "version") {
        const id = await saveQuotationVersion(loaded.id, payload);
        setSavedMsg(`Saved new version ✓ (id ${id.slice(0, 8)}…). Opening Quotations…`);
        router.push("/quotations");
      } else {
        const id = await saveQuotation(payload);
        setSavedId(id); // enables the Generate Sales Itinerary button (fresh saves only — Q3)
        setSavedMsg(`Saved ✓ (id ${id.slice(0, 8)}…). See it in Quotations.`);
      }
    } catch (e) {
      setSavedMsg(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  async function onSaveTemplate() {
    setSaving(true); setSavedMsg(null);
    try {
      const snapshot = { startDate, market, stays, checkIns, lines, fx, leaders, tiers, overrides, saleCurrency, nights: built.nights, hotelAgg: H, results, countries, halalFriendly, program, ...headerMetaToSnapshotFields(meta), savedAt: new Date().toISOString() };
      if (props.templateRecalc && templateId) {
        const ver = await recalcTemplate(templateId, { snapshot, market, countries, halalFriendly });
        setSavedMsg(`Template recalculated ✓ — saved as version v${ver} (old versions kept).`);
        router.push(`/templates/${templateId}`);
      } else {
        const name = (title || partnerName || `Template · ${startDate}`).trim();
        await saveTemplate({ name, market, snapshot, countries, halalFriendly });
        setSavedMsg(`Saved as template ✓ "${name}". Reusable from Templates.`);
      }
    } catch (e) {
      setSavedMsg(`Template save failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <ItinerariesNav />
        <div className="flex items-center justify-between">
          <div>
            <img src="/karven-logo.png" alt="KARVEN" className="mb-1 h-8 object-contain" />
            <h1 className="text-2xl font-bold text-[#1b2c46]">Quotation builder</h1>
            <p className="text-sm text-slate-600">Itinerary → catalogue rates (per-night, newest-wins) → live price from the verified engine.</p>
            {loaded?.kind === "version" && <p className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Recalculating from v{loaded.version} — prices refreshed against current rates; saving creates a new version (old kept).</p>}
            {loaded?.kind === "template" && !props.templateRecalc && <p className="mt-1 inline-block rounded bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">From template &ldquo;{loaded.title}&rdquo; — prices recalculated at current rates; pick a partner and save as a new quotation.</p>}
            {props.templateRecalc && <p className="mt-1 inline-block rounded bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">Recalculating template &ldquo;{loaded?.title}&rdquo; at current rates — &ldquo;Save template version&rdquo; stores a new version (old versions kept).</p>}
            {originUi && (
              <div className="mt-1">
                <span className="inline-block rounded bg-[#e6f7fb] px-2 py-0.5 text-xs font-semibold text-[#0c6f84]">{originUi.label}</span>
                {originUi.description && <p className="mt-0.5 text-xs text-slate-500">{originUi.description}</p>}
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <Link href="/quote/multi" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Multi-country</Link>
            <Link href="/templates" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Templates</Link>
            <Link href="/quotations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Quotations</Link>
            <Link href="/hotels" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Hotels</Link>
            <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
          </div>
        </div>

        {/* tour params */}
        <Card title="Tour" sub="Check-in dates chain automatically from the start date and each stay's nights.">
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Start date</div>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]" /></label>
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Market</div>
              <Sel value={market} options={MARKETS} w="w-32" onChange={setMarket} /></label>
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Sale currency</div>
              <Sel value={saleCurrency} options={["USD", "EUR"]} w="w-24" onChange={setSaleCurrency} /></label>
            <div className="text-xs text-slate-500">
              Departure <b className="text-slate-700">{tourEnd}</b>
              {tourNights != null && <span> · <b className="text-slate-700">{tourNights}</b> tour night{tourNights === 1 ? "" : "s"} <span className="text-slate-400">({tourNights + 1} days)</span></span>}
              <span className="text-slate-400"> · {H.nights} hotel night{H.nights === 1 ? "" : "s"} (accommodation)</span>
            </div>
          </div>
          {/* CORE-2B B1.4 — programme-authoritative tour duration: invalid-save block + advisory warnings */}
          {!durationDecision.ok && (
            <div className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              ⚠ {durationDecision.message} <span className="font-normal">(invalid_duration)</span>
            </div>
          )}
          {durationDecision.ok && durationDecision.preservedLegacy && (
            <div className="mt-2 text-xs text-slate-500">Stored tour dates are preserved until you change the arrival date or the number of programme days.</div>
          )}
          {durationWarnings.length > 0 && (
            <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {durationWarnings.map((w, i) => <div key={i}>⚠ {w.message}</div>)}
            </div>
          )}
          {/* P1-C — operational header/meta fields (optional; printed on the Sales Itinerary) */}
          <div className="mt-3 flex flex-wrap items-end gap-4 border-t border-slate-100 pt-3">
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Tour code</div>
              <TxtIn w="w-40" value={meta.tourCode} onChange={(v) => setMetaField("tourCode", v)} /></label>
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Order type</div>
              <select value={meta.orderType} onChange={(e) => setMetaField("orderType", e.target.value)}
                className="w-40 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]">
                <option value="">—</option>
                {ORDER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select></label>
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Arrival airport</div>
              <TxtIn w="w-24" value={meta.arrivalAirport} onChange={(v) => setMetaField("arrivalAirport", v)} /></label>
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Departure airport</div>
              <TxtIn w="w-24" value={meta.departureAirport} onChange={(v) => setMetaField("departureAirport", v)} /></label>
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Arrival flight</div>
              <TxtIn w="w-44" value={meta.flightArrival} onChange={(v) => setMetaField("flightArrival", v)} /></label>
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Departure flight</div>
              <TxtIn w="w-44" value={meta.flightDeparture} onChange={(v) => setMetaField("flightDeparture", v)} /></label>
          </div>
        </Card>

        {/* warnings */}
        {allWarnings.length > 0 ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <b>⚠ {allWarnings.length} warning{allWarnings.length > 1 ? "s" : ""}:</b> {allWarnings.join(" · ")}
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">✓ Every night priced from the catalogue — no warnings.</div>
        )}

        {/* ITINERARY */}
        <Card title="Itinerary (hotels)" accent sub="Pick hotels from the catalogue; rates resolve per night. Use Manual for off-catalogue hotels or to override a missing night.">
          <div className="space-y-3">
            {stays.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-500">
                <div className="font-semibold text-slate-600">No accommodation added yet.</div>
                Add real hotel stays to calculate accommodation and pricing.
              </div>
            )}
            {stays.map((s, i) => {
              const isManual = s.hotelId === MANUAL;
              const showManual = isManual || s.useManual;
              const nightsOfStay = built.nights.filter((nn) => nn.stayIndex === i);
              return (
                <div key={i} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Hotel</div>
                      <Sel value={s.hotelId} options={[...props.hotels.map((h) => h.id), MANUAL]}
                        labels={{ ...Object.fromEntries(props.hotels.map((h) => [h.id, h.name])), [MANUAL]: "— Manual / off-catalogue —" }}
                        w="w-60" onChange={(v) => patchStay(i, (st) => { st.hotelId = v; if (v !== MANUAL) { st.hotelName = hotelById[v]?.name ?? ""; st.mCur = hotelById[v]?.currency ?? "USD"; } })} /></label>
                    {isManual && (<label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Name</div>
                      <TxtIn w="w-44" value={s.hotelName} onChange={(v) => patchStay(i, (st) => { st.hotelName = v; })} /></label>)}
                    <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Check-in</div>
                      <input value={checkIns[i]} readOnly className="w-32 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-sm text-slate-500" /></label>
                    <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Nights</div>
                      <NumIn w="w-16" value={s.nights} onChange={(v) => patchStay(i, (st) => { st.nights = v; })} /></label>
                    <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Board</div>
                      <Sel value={s.board} options={BOARDS} w="w-20" onChange={(v) => patchStay(i, (st) => { st.board = v; })} /></label>
                    {!isManual && (<label className="flex items-center gap-1.5 pb-1.5 text-xs text-slate-600">
                      <input type="checkbox" checked={s.useManual} onChange={(e) => patchStay(i, (st) => { st.useManual = e.target.checked; })} className="h-4 w-4 accent-[#16a9c7]" />manual override</label>)}
                    {stays.length > 1 && <button onClick={() => setStays((p) => p.filter((_, k) => k !== i))} className="ml-auto pb-1.5 text-slate-400 hover:text-red-600" title="Remove stay">✕</button>}
                  </div>

                  {showManual && (
                    <div className="mt-2 flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-2">
                      <span className="text-xs font-semibold uppercase text-slate-500">Manual /night:</span>
                      <label className="text-xs text-slate-600">Cur <TxtIn w="w-16" value={s.mCur} onChange={(v) => patchStay(i, (st) => { st.mCur = v; })} /></label>
                      <label className="text-xs text-slate-600">SGL <NumIn w="w-20" value={s.mSingle} onChange={(v) => patchStay(i, (st) => { st.mSingle = v; })} /></label>
                      <label className="text-xs text-slate-600">DBL suppl <NumIn w="w-20" value={s.mSuppl} onChange={(v) => patchStay(i, (st) => { st.mSuppl = v; })} /></label>
                      <label className="text-xs text-slate-600">EXB <NumIn w="w-20" value={s.mExb} onChange={(v) => patchStay(i, (st) => { st.mExb = v; })} /></label>
                    </div>
                  )}

                  {/* per-night resolution chips */}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {nightsOfStay.map((nn, k) => (
                      <span key={k} className={`rounded-full border px-2 py-0.5 text-[11px] ${
                        nn.stopped ? "border-red-200 bg-red-50 text-red-700"
                        : nn.source === "catalogue" ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : nn.source === "manual" ? "border-sky-200 bg-sky-50 text-sky-700"
                        : "border-amber-200 bg-amber-50 text-amber-800"}`}>
                        {nn.date.slice(5)} · {nn.cur} {num(nn.single, 0)}/{num(nn.single + nn.suppl, 0)}
                        {nn.stopped ? " ⛔" : nn.source === "manual" ? " ✎" : nn.source === "none" ? " ⚠" : ""}
                      </span>
                    ))}
                  </div>

                  {/* P0-1 — hotel alternatives ("or similar"): commercial only, never priced */}
                  <div className="mt-2 border-t border-slate-100 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#16a9c7]/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[#0c6f84]">LEAD</span>
                      <span className="text-xs font-semibold uppercase text-slate-500">Alternatives</span>
                      {s.alts.map((a, ai) => (
                        <span key={ai} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                          <span className="rounded bg-slate-200 px-1 py-0.5 text-[10px] font-bold text-slate-600">ALT</span>
                          <Sel value={a.hotelId ?? MANUAL} options={[...props.hotels.map((h) => h.id), MANUAL]}
                            labels={{ ...Object.fromEntries(props.hotels.map((h) => [h.id, h.name])), [MANUAL]: "— typed name —" }}
                            w="w-44"
                            onChange={(v) => patchStay(i, (st) => {
                              st.alts[ai] = v === MANUAL ? { hotelName: st.alts[ai].hotelName || "Hotel" } : { hotelId: v, hotelName: hotelById[v]?.name ?? "" };
                            })} />
                          {!a.hotelId && <TxtIn w="w-36" placeholder="Hotel name…" value={a.hotelName} onChange={(v) => patchStay(i, (st) => { st.alts[ai] = { hotelName: v }; })} />}
                          <button type="button" title="Make this the lead (priced) hotel"
                            onClick={() => patchStay(i, (st) => {
                              const alt = st.alts[ai];
                              const formerLead: HotelAlt = { ...(st.hotelId !== MANUAL ? { hotelId: st.hotelId } : {}), hotelName: st.hotelName || "Hotel" };
                              if (alt.hotelId) {
                                st.hotelId = alt.hotelId; st.hotelName = hotelById[alt.hotelId]?.name ?? alt.hotelName;
                                st.useManual = false; st.mCur = hotelById[alt.hotelId]?.currency ?? st.mCur;
                              } else {
                                st.hotelId = MANUAL; st.hotelName = alt.hotelName || "Hotel"; st.useManual = true;
                              }
                              st.alts[ai] = formerLead;
                            })}
                            className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-[#16a9c7]">make lead</button>
                          <button type="button" title="Remove alternative" onClick={() => patchStay(i, (st) => { st.alts = st.alts.filter((_, k) => k !== ai); })}
                            className="px-0.5 text-slate-400 hover:text-red-600">✕</button>
                        </span>
                      ))}
                      {s.alts.length < MAX_ALTS && (
                        <button type="button"
                          onClick={() => patchStay(i, (st) => { st.alts = [...st.alts, { hotelName: "" }]; })}
                          className="rounded-lg border border-dashed border-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ option</button>
                      )}
                      {s.alts.length >= MAX_ALTS && <span className="text-[11px] text-slate-400">max 3 hotel options</span>}
                      <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-600">
                        <input type="checkbox" checked={s.orSimilar} onChange={(e) => patchStay(i, (st) => { st.orSimilar = e.target.checked; })} className="h-4 w-4 accent-[#16a9c7]" />
                        print &ldquo;or similar&rdquo;
                      </label>
                    </div>
                    {s.alts.length > 0 && <p className="mt-1 text-[11px] text-slate-500">Alternates are not priced — the lead hotel drives the price.</p>}
                    {/* E2 — duplicate-option guard: WARN only, never blocks save/version/doc, never written to the snapshot */}
                    {findDuplicateOptions({ hotelId: s.hotelId === MANUAL ? undefined : s.hotelId, hotelName: s.hotelName, alts: s.alts }).map((msg) => (
                      <p key={msg} className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{msg}</p>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <button onClick={() => setStays((p) => [...p, { hotelId: props.hotels[0]?.id ?? MANUAL, hotelName: props.hotels[0]?.name ?? "Hotel", nights: 1, board: "any", useManual: !props.hotels[0], mCur: "USD", mSingle: 100, mSuppl: 20, mExb: 30, alts: [], orSimilar: true }])}
            className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add stay</button>
        </Card>

        {/* RESULTS */}
        <Card title="Price per pax tier" sub={`Supplier costs convert to the sale currency (${saleCurrency}); markup/fixed profit is added in it; the partner is QUOTED in ${saleCurrency}, rounded up to the cent. The USD column is the management/P&L figure.`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-2" scope="col">Label</th><th scope="col">Pax</th><th scope="col">Vehicle</th><th scope="col">Markup %</th><th scope="col">Markup /pp ({saleCurrency})</th>
                <th className="text-right" scope="col">Net /pp ({saleCurrency})</th><th className="text-right" scope="col">Sale /pp ({saleCurrency})</th><th className="text-right" scope="col">Sale /pp (USD)</th>
                <th className="text-right" scope="col">Margin</th><th className="text-right" scope="col">Override ({saleCurrency})</th><th></th></tr></thead>
              <tbody>
                {tiers.map((t, i) => {
                  const net = netCost(t, input); const s = sell(i, input); const sLocal = sellLocal(i, input); const m = marginPct(s, net);
                  const netLocal = net * (fx[saleCurrency] ?? 1);
                  const overCap = t.pax + leaders.length > VEH_CAP[t.veh]; const ov = overrides["t" + i];
                  return (
                    <tr key={i} className="border-t border-slate-100 text-slate-800">
                      <td className="py-2"><input value={t.note ?? ""} placeholder="e.g. 23+1 FOC" onChange={(e) => setTiers((p) => p.map((x, k) => k === i ? { ...x, note: e.target.value } : x))} className="w-28 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]" /></td>
                      <td><NumIn w="w-16" value={t.pax} onChange={(v) => setTiers((p) => p.map((x, k) => k === i ? { ...x, pax: v } : x))} /></td>
                      <td><Sel value={t.veh} options={VEHS} w="w-24" onChange={(v) => setTiers((p) => p.map((x, k) => k === i ? { ...x, veh: v } : x))} />
                        <span className={`ml-1 text-[11px] ${overCap ? "font-bold text-red-600" : "text-slate-400"}`}>cap {VEH_CAP[t.veh]}</span></td>
                      <td><NumIn w="w-14" value={t.pct} onChange={(v) => setTiers((p) => p.map((x, k) => k === i ? { ...x, pct: v } : x))} /></td>
                      <td><NumIn w="w-20" value={t.pp} onChange={(v) => setTiers((p) => p.map((x, k) => k === i ? { ...x, pp: v } : x))} /></td>
                      <td className="text-right tabular-nums text-slate-500">{localFmt(netLocal)}</td>
                      <td className="text-right font-bold tabular-nums text-[#1b2c46]">{localFmt(sLocal)}</td>
                      <td className="text-right tabular-nums text-slate-600">{fmt(s)}</td>
                      <td className="text-right"><span className={`rounded px-1.5 py-0.5 text-xs font-bold tabular-nums ${m < 0 ? "bg-red-100 text-red-700" : m < 10 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"}`}>{num(m, 1)}%</span></td>
                      <td className="text-right"><NumIn w="w-20" placeholder="auto" value={ov ?? NaN}
                        onChange={(v) => setOverrides((o) => { const nx = { ...o }; if (!v) delete nx["t" + i]; else nx["t" + i] = v; return nx; })} /></td>
                      <td className="text-right"><button type="button" onClick={() => removeTier(i)} disabled={tiers.length <= 1} title="Remove option" className="px-1 text-slate-400 hover:text-red-600 disabled:opacity-30">✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={addTier} className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add pax option</button>
          <p className="mt-1 text-xs text-slate-500">Add multiple options for the same pax range (e.g. <b>10+1 FOC Sprinter</b> vs <b>10+1 FOC coach</b>) or a custom group like <b>23+1 FOC</b>. The +1 FOC / tour leader is set in the leaders section, not the pax count.</p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Hotel DBL pp" value={fmt(H.dblpp)} hint={`${H.nights} nights`} />
            <Stat label="Single suppl." value={fmt(ssCost(input))} />
            <Stat label="Extra bed" value={fmt(H.exbed)} />
            <Stat label="Stays" value={String(stays.length)} hint={`${tourEnd} end`} />
          </div>
        </Card>

        {/* SERVICES (compact) + FX */}
        <Card title="Services & rates" sub="Group/per-pax services carried from the standard programme; edit prices or FX as needed.">
          <div className="mb-3 flex flex-wrap gap-2">
            {Object.keys(fx).map((k) => (
              <label key={k} className="flex items-center gap-1 text-sm text-slate-700"><span className="font-semibold">{k}</span>
                <NumIn w="w-20" value={fx[k]} onChange={(v) => setFx((p) => ({ ...p, [k]: v }))} /></label>
            ))}
            <label className="flex items-center gap-2 text-sm text-slate-700 ml-2"><span>Leaders/TL</span>
              <NumIn w="w-14" value={leaders.length} onChange={(v) => setLeaders(Array.from({ length: Math.max(0, Math.round(v)) }, (_, k) => leaders[k] ?? { cost: null }))} /></label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1.5" scope="col">Service</th><th scope="col">Scope</th><th className="text-right" scope="col">Units</th><th className="text-right" scope="col">Price</th><th scope="col">Cur</th></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i} className="border-t border-slate-100 text-slate-800">
                    <td className="py-1.5 pr-2"><TxtIn value={l.name} onChange={(v) => setLines((p) => p.map((x, k) => k === i ? { ...x, name: v } : x))} /></td>
                    <td className="text-xs uppercase text-slate-500">{l.scope}</td>
                    <td><NumIn w="w-14" value={l.units} onChange={(v) => setLines((p) => p.map((x, k) => k === i ? { ...x, units: v } : x))} /></td>
                    <td><NumIn w="w-20" value={l.price} onChange={(v) => setLines((p) => p.map((x, k) => k === i ? { ...x, price: v } : x))} /></td>
                    <td>{l.cur}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* DAY-BY-DAY PROGRAMME */}
        <Card title="Day-by-day programme" sub="The commercial itinerary printed on the Sales Itinerary. Landmarks bring their description. Descriptive only — no effect on price.">
          <div className="space-y-3">
            {program.map((d, di) => (
              <div key={di} className="rounded-xl border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                  <span className="text-xs font-bold uppercase text-slate-500">Day {di + 1}</span>
                  <input value={d.title} onChange={(e) => patchDay(di, (dd) => { dd.title = e.target.value; })}
                    className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none" placeholder="e.g. Baku · Arrival" />
                  <button onClick={() => setProgram((p) => p.filter((_, k) => k !== di))} className="text-xs font-semibold text-slate-400 hover:text-red-600">remove day</button>
                </div>
                <ul className="divide-y divide-dashed divide-slate-100">
                  {d.items.map((it, ii) => (
                    <li key={ii} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${it.cat === "land" ? "bg-sky-100 text-sky-700" : it.cat === "meal" ? "bg-amber-100 text-amber-700" : it.cat === "guide" ? "bg-emerald-100 text-emerald-700" : it.cat === "trans" ? "bg-slate-200 text-slate-600" : it.cat === "note" ? "bg-teal-100 text-teal-700" : "bg-violet-100 text-violet-700"}`}>{it.cat}</span>
                      <span className="flex-1 text-slate-800">{it.name}{usageCount(program, it.name) > 1 && <span className="ml-1 text-xs font-bold text-emerald-600" title="used more than once">✔{usageCount(program, it.name)}</span>}</span>
                      <button onClick={() => patchDay(di, (dd) => { dd.items.splice(ii, 1); })} className="text-xs text-slate-400 hover:text-red-600">✕</button>
                    </li>
                  ))}
                  {d.items.length === 0 && <li className="px-3 py-1.5 text-xs text-slate-400">No items yet — add from the catalogue below.</li>}
                </ul>
                <div className="flex flex-wrap items-center gap-2 bg-[#fcfdff] px-3 py-2">
                  <select value="" onChange={(e) => { const v = e.target.value; if (!v) return; const [c, nm] = v.split("::"); addProgItem(di, c as ProgramCat, nm); e.currentTarget.value = ""; }}
                    className="min-w-[220px] flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none">
                    <option value="">+ add from catalogue…</option>
                    {cat.land.length > 0 && <optgroup label="Landmarks">{cat.land.map((l) => <option key={l.name} value={`land::${l.name}`}>{l.city ? `${l.city} · ` : ""}{l.name}</option>)}</optgroup>}
                    {cat.meal.length > 0 && <optgroup label="Meals / restaurants">{cat.meal.map((m) => <option key={m.name} value={`meal::${m.name}`}>{m.city ? `${m.city} · ` : ""}{m.name}</option>)}</optgroup>}
                    <optgroup label="Services">
                      <option value="guide::Professional guide (full day)">Professional guide (full day)</option>
                      <option value="trans::Transfer / coach">Transfer / coach</option>
                    </optgroup>
                  </select>
                  <CustomAdd onAdd={(name) => addProgItem(di, "custom", name)} />
                  <CustomAdd onAdd={(name) => addProgItem(di, "note", name)} placeholder="+ programme note" />
                </div>
              </div>
            ))}
            <button onClick={() => setProgram((p) => [...p, { title: `Day ${p.length + 1}`, items: [] }])}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-600 hover:border-[#16a9c7]">+ day</button>
          </div>
        </Card>

        {/* SAVE */}
        <Card title="Save quotation" accent sub="Freezes this calculation (itinerary + prices + results) under the partner. A quotation is not a reservation until confirmed.">
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Partner</div>
              <select value={partnerId} onChange={(e) => { const v = e.target.value; setPartnerId(v); const found = props.partners.find((x) => x.id === v); if (found) setPartnerName(found.name); }}
                className="w-48 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]">
                <option value="">— free text / none —</option>
                {props.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></label>
            {!partnerId && <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Partner name (free)</div>
              <TxtIn w="w-44" value={partnerName} onChange={setPartnerName} /></label>}
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Title</div>
              <TxtIn w="w-64" value={title} onChange={setTitle} /></label>
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Status</div>
              <Sel value={qStatus} options={QUOTATION_STATUSES.filter((s) => s !== "won")} labels={QUOTATION_LABEL} w="w-44" onChange={setQStatus} /></label>
            <div className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Countries <span className="font-normal normal-case text-slate-400">(for the library)</span></div>
              <div className="flex flex-wrap gap-1.5">
                {COUNTRY_OPTS.map(([code, label]) => (
                  <button key={code} type="button" onClick={() => toggleCountry(code)} title={label}
                    className={`rounded-md border px-2 py-1 text-xs font-semibold ${countries.includes(code) ? "border-[#16a9c7] bg-[#e7f6f9] text-[#0c6f84]" : "border-slate-300 bg-white text-slate-600 hover:border-[#16a9c7]"}`}>
                    {code}
                  </button>
                ))}
              </div></div>
            <label className="flex cursor-pointer items-center gap-2 self-end pb-1.5 text-sm text-slate-700">
              <input type="checkbox" checked={halalFriendly} onChange={(e) => setHalalFriendly(e.target.checked)} className="h-4 w-4 accent-[#16a9c7]" />
              <span className="font-semibold">Halal-friendly</span>
            </label>
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Valid until <span className="font-normal normal-case text-slate-400">(offer expiry)</span></div>
              <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]" /></label>
            <button onClick={onSave} disabled={saving || !durationDecision.ok}
              className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
              {saving ? "Saving…" : loaded?.kind === "version" ? "Save new version" : "Save quotation"}
            </button>
            <button onClick={onSaveTemplate} disabled={saving}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">
              {props.templateRecalc ? "Save template version" : "Save as template"}
            </button>
            {savedId && (
              <a href={`/quotations/${savedId}/sales-itinerary`} target="_blank" rel="noopener noreferrer"
                className="rounded-lg border border-[#16a9c7] bg-white px-4 py-2 text-sm font-semibold text-[#0c6f84] hover:bg-[#e7f6f9]">
                Generate Sales Itinerary ↗
              </a>
            )}
            {savedMsg && <span className={`text-sm ${savedMsg.startsWith("Save failed") ? "text-red-600" : "text-emerald-700"}`}>{savedMsg}</span>}
          </div>
        </Card>

        <p className="pb-6 text-center text-xs text-slate-400">
          Hotels are resolved live from your catalogue (per night, newest-wins). Engine = same verified rules brain · 72/72 tests green.
        </p>
      </div>
    </main>
  );
}
