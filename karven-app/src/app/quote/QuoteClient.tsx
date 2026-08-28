"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import Link from "next/link";
import ItinerariesNav from "@/components/nav/ItinerariesNav";
import PageHeader from "@/components/nav/PageHeader";
import {
  type PricingInput, type VehKey, type Line,
  hotelAgg, ssCost, netCost, sell, sellLocal, marginPct, warnings as engineWarnings, VEH_CAP,
} from "@/lib/pricing/engine";
import { type Market, type Board, type RateRow, type StopSaleRow } from "@/lib/rates/resolve";
import { type Stay, buildQuoteHotels, addDaysStr, unpricedNights } from "@/lib/quote/build";
import { type QuotationStatus, QUOTATION_STATUSES, QUOTATION_LABEL } from "@/lib/quote/status";
import { parseSnapshot } from "@/lib/quote/snapshot";
import { MAX_ALTS, findDuplicateOptions, type HotelAlt } from "@/lib/quote/hotelOptions";
// MC-1 — place labels + the client-side picker filter. Pure and import-free; see the module header.
import { hotelPlaceLabel, visibleHotelOptions } from "@/lib/quote/hotelPickerLabel";
import { ORDER_TYPES, headerMetaFromSnapshot, headerMetaToSnapshotFields } from "@/lib/quote/headerMeta";
import { fxForNewQuote } from "@/lib/settings/config";
import type { Tier } from "@/lib/pricing/engine";
import {
  resolvePaxTiers, parsePartnerPaxTiers, PAX_TIERS_ORIGIN_LABEL, type PaxTiersOrigin,
  addTierRow, removeTierRow, duplicateTierRow, moveTierRow,
} from "@/lib/pricing/paxTiers";
import { type ProgramDay, type ProgramCat, usageCount, cleanProgram } from "@/lib/quote/program";
// DR-A — the draft programme follows the stays until the operator writes one of their own.
// CORE-2B is untouched: the programme is still the sole authority for duration.
import { draftProgramme, effectiveProgramme, applyProgrammeEdit } from "@/lib/quote/draftProgramme";
import { DEMO_INPUT } from "../pricing/demoInput";
import { mealDefaultToLine, type MealPriceDefault } from "@/lib/restaurant/mealPriceDefault";
import { saveQuotation, saveQuotationVersion, saveTemplate, recalcTemplate } from "./actions";
import { savePartnerPaxTiers } from "../partners/actions";
// A-008 PARTNER-01 — this screen presses ONE partner write, so it reads the partner vocabulary for
// that one handler. It borrows nothing else: the quotation and template saves keep their own
// SaveResult transport, and no partner card imports anything from here.
import {
  isPartnerWriteResult, partnerWriteMessage, PARTNER_WRITE_SUBJECTS,
} from "@/lib/partner/writeOutcome";
import { classifySaveError, refusalMessage, asRefusal, UNCONFIRMED_QUOTATION_SAVE, UNCONFIRMED_TEMPLATE_SAVE, UNCONFIRMED_PARTNER_TIERS, type ScreenTone } from "@/lib/ui/saveOutcome";
// A-008 QUOTE-01 — the two quotation save actions RETURN their decided refusals now (a thrown
// message is replaced by Next in production, marker and all). `isSaveResult` is the total guard:
// an answer we do not recognise degrades to amber instead of being read as a save.
import { isSaveResult } from "@/lib/ui/saveResult";
import { PARTNER_FREE_TEXT_LABEL, PARTNER_FREE_TEXT_NOTE } from "@/lib/partner/catalogueAccess";
import { builderDurationDecision, builderDurationWarnings } from "./builderDuration";
import { hasStartDate, templateAutoName, START_DATE_REQUIRED } from "@/lib/quote/startDate";
import { constructorOriginUi } from "@/lib/quote/constructorOriginUi";
import { useRouter } from "next/navigation";
import DateRangePreviewPanel from "@/components/pricing-range/DateRangePreviewPanel";
import { buildItineraryHotelRates, defaultValidityWindow } from "@/lib/pricing-range/buildDerivationInput";
import { rangeHotelCosts } from "@/lib/pricing-range/rangeHotelCost";
import { deriveHotelDateRanges } from "@/lib/pricing-range/deriveHotelDateRanges";
import { type DateRange } from "@/lib/pricing-range/dateRange";
import { type CommercialRange, partsOf, validateCommercialChain, departuresInRange } from "@/lib/pricing-range/mergeAdjacent";
import { makeSaleRanges, type SaleRanges, type SaleRangeResult } from "@/lib/quote/saleRanges";
import { highestPerTier } from "@/lib/quote/mergedRangePrice";
import { type Blackout } from "@/lib/blackout";

/* ---------- helpers ---------- */
const fmt = (x: number) => x.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const num = (x: number, d = 1) => x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const n = (v: unknown) => (v == null ? 0 : Number(v));
const VEHS: VehKey[] = ["sedan", "sprinter", "midi", "bus"];
const MARKETS: Market[] = ["group", "individual"];
const BOARDS = ["any", "RO", "BB", "HB", "FB"] as const;
const MANUAL = "__manual__";
/** D0 — how many departures we are willing to price when resolving "the highest price in this
 *  range". A validity window longer than this is refused outright rather than sampled: sampling
 *  would quietly reintroduce the very defect D0 removes. 400 days covers any real offer validity. */
const D0_MAX_DEPARTURE_SCAN_DAYS = 400;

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

type PartnerOpt = { id: string; name: string; default_commission_pct: number; default_pax_tiers?: unknown };
type Loaded = {
  id: string; parent_quotation_id: string | null; version: number; title: string | null; status?: QuotationStatus;
  partner_id: string | null; partner_name: string | null; market: string; start_date: string | null; end_date?: string | null; snapshot: unknown;
  countries?: string[] | null; halal_friendly?: boolean | null; template_id?: string | null;
  kind?: "version" | "template" | "constructor";
} | null;

const COUNTRY_OPTS: [string, string][] = [["AZ", "Azerbaijan"], ["GE", "Georgia"], ["AM", "Armenia"], ["TR", "Türkiye"]];

type ProgramCatalog = { land: { name: string; desc: string; city: string }[]; meal: { name: string; city: string }[] };

export default function QuoteClient(props: { hotels: Hotel[]; rates: RawRate[]; stops: RawStop[]; partners: PartnerOpt[];
  /** PCL-01 — may this reader choose from the partner catalogue? Decided on the SERVER from the
   *  profile role; `partners` arrives empty when this is false, so the picker has nothing to
   *  show even if this flag were ignored. Both halves are deliberate: the flag changes what the
   *  screen SAYS (a free-text field with an explanatory note instead of a dropdown), the empty
   *  array is what makes the data not be there. Defaults to true so every existing call site —
   *  and every test that renders this component without the prop — keeps the old behaviour. */
  canPickPartner?: boolean;
  loaded?: Loaded; templateRecalc?: boolean; programCatalog?: ProgramCatalog; fxDefaults?: Record<string, number>; validityDaysDefault?: number; commercialDefaults?: { leaders: number; tiers: Tier[] }; role?: string; mealDefaults?: MealPriceDefault[]; blackouts?: Blackout[];
  /** The Baku operational day, computed ONCE on the server for this request. Required, not
   *  optional: a default would silently reintroduce the client-side clock this prop removes. */
  today: string }) {
  const router = useRouter();
  // PCL-01 — server-decided, never inferred from `props.role` here: the client role is a display
  // value and this screen must not become a second place where the catalogue rule is written.
  const canPickPartner = props.canPickPartner !== false;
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
  // Q-SD: a BRAND-NEW quotation starts with NO start date. `init?.startDate` is untouched, so a
  // loaded quotation, a version being recalculated and a template all still open on their own
  // stored date exactly as before - only the invented 2026-07-10 seed is gone from THIS line.
  // (A second route to the same invented date lived in parseSnapshot, which used to hand back
  // 2026-07-10 for a stored snapshot with no startDate key. Removed in the PR #99 addendum, so
  // `init?.startDate` is now blank for such a row and this screen refuses it like any other.)
  const [startDate, setStartDate] = useState(init?.startDate ?? "");
  // One derived gate, used by every consumer below, so the screen, the Save refusal and the
  // document button cannot disagree about whether this quotation has a usable date.
  const startDateOk = hasStartDate(startDate);
  const [market, setMarket] = useState<Market>(init?.market ?? "group");
  const initSnapCcy = (loaded?.snapshot as { saleCurrency?: string } | null)?.saleCurrency;
  const [saleCurrency, setSaleCurrency] = useState<string>(initSnapCcy || "USD");
  // P1-C — quotation header/meta fields (operational, client-safe; stored in snapshot)
  const [meta, setMeta] = useState(() => headerMetaFromSnapshot(loaded?.snapshot));
  const setMetaField = (k: keyof typeof meta, v: string) => setMeta((p) => ({ ...p, [k]: v }));
  // QUOTEDEFAULT01 — A NEW QUOTATION STARTS WITH NO HOTEL STAYS.
  //
  // This initializer used to scaffold a brand-new quote out of the live catalogue:
  //
  //     const seed = props.hotels.slice(0, 3);
  //     const nightsSeq = [2, 1, 3];
  //
  // so every new quotation opened with the first three hotels the server's `order("name")`
  // happened to return, already SELECTED, at 2 / 1 / 3 nights. Alphabetical position is not a
  // reason to be in somebody's tour. In the AZ Supervisor office scope that list begins Macara
  // Sheki 4*, Wyndham Baku 4*, ZZ ALPHA TEST El Resort Sheki — so a real quotation for a real
  // partner started life containing a TEST fixture, and stayed that way unless the operator
  // noticed and deleted it. Pricing, the programme draft and the converted reservation all read
  // those stays, so the invented itinerary was not cosmetic.
  //
  // The empty-catalogue branch was no better: it invented a manual "Hotel 1" at 100 / 20 / 30 in
  // USD — a price nobody quoted, in a currency nobody contracted.
  //
  // Zero stays is NOT a new state. It is the one CORE-2B B2 already gives a Constructor import,
  // and the screen is authored for it: the itinerary card renders "No accommodation added yet."
  // and lib/quote/duration.ts answers with the `no_hotels` info notice rather than a refusal. So
  // both paths now return the same empty array and `props.hotels` is reachable from this
  // initializer by no route at all — which is what the QUOTEDEFAULT01 tests pin.
  //
  // LOADED quotations, versions and templates are untouched: `init` is still parsed from the
  // frozen snapshot and its stays are restored verbatim, on the line below.
  const [stays, setStays] = useState<UIStay[]>(() => {
    if (init) return init.stays.map((s) => ({ hotelId: s.hotelId || MANUAL, hotelName: s.hotelName, nights: s.nights, board: boardOf(s.board), useManual: s.useManual, mCur: s.mCur, mSingle: s.mSingle, mSuppl: s.mSuppl, mExb: s.mExb, alts: s.alts, orSimilar: s.orSimilar }));
    return [];
  });
  // MC-1 — the hotel-picker filter, one box per STAY ROW. Deliberately NOT global: an operator
  // hunting a Tbilisi hotel for stay 2 would otherwise see stay 1's and stay 3's dropdowns narrow
  // at the same time, including rows they had already decided. One box per row also beats one per
  // select — the lead picker and that row's alternates are the same question, so they share it.
  // Kept in its OWN state, parallel to `stays`: UIStay is the snapshot shape, and a view aid has no
  // business inside the thing that gets frozen. Spliced by the same two call sites that splice
  // stays, so a removed row cannot leave its filter behind on the next one.
  const [hotelQ, setHotelQ] = useState<string[]>([]);
  const setHotelQAt = (i: number, v: string) =>
    setHotelQ((p) => { const nx = [...p]; while (nx.length <= i) nx.push(""); nx[i] = v; return nx; });
  // A NEW quote starts from the original safe base lines (NOT auto-seeded from meal defaults — owner
  // watchpoint 2026-07-24: never blindly pull in all defaults across unrelated countries/offices). The
  // operator EXPLICITLY inserts a typical-meal line via the "Add typical meal" picker below. A LOADED
  // quote uses its frozen snapshot lines verbatim — editing defaults later never rewrites a saved quote.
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
  // S3 / LEG-009 — tiers + their EXPLICIT origin. Loaded snapshots keep their frozen rows; a
  // legacy snapshot without a marker is treated as an explicit override (authored-as-saved, so a
  // later Partner change can never silently rewrite it). NEW quotes resolve
  // Global default → Partner full setup (→ user edits create a Quotation override).
  const globalDefaultTiers = props.commercialDefaults?.tiers.length ? props.commercialDefaults.tiers : DEMO_INPUT.tiers;
  const partnerSetupOf = (pid: string): Tier[] | null =>
    parsePartnerPaxTiers(props.partners.find((x) => x.id === pid)?.default_pax_tiers);
  const [tiers, setTiers] = useState(() => (init?.tiers.length ? structuredClone(init.tiers)
    : resolvePaxTiers({ globalDefault: globalDefaultTiers, partnerSetup: partnerSetupOf(loaded?.partner_id ?? "") }).tiers));
  const [tiersOrigin, setTiersOrigin] = useState<PaxTiersOrigin>(() => (init?.tiers.length
    ? (init.tiersOrigin ?? "quotation")
    : resolvePaxTiers({ globalDefault: globalDefaultTiers, partnerSetup: partnerSetupOf(loaded?.partner_id ?? "") }).origin));
  const [overrides, setOverrides] = useState<Record<string, number>>(() => init?.overrides ?? {});
  const tiersReadOnly = props.role === "finance"; // LEG-010: Finance is read-only for tier authoring

  // save panel
  const [partnerId, setPartnerId] = useState(loaded?.partner_id ?? "");
  const [partnerName, setPartnerName] = useState(loaded?.partner_name ?? "");
  const [title, setTitle] = useState(loaded?.title ?? "");
  // tour attributes (captured for the Tour Library filters)
  const [countries, setCountries] = useState<string[]>(loaded?.countries ?? []);
  const [halalFriendly, setHalalFriendly] = useState<boolean>(loaded?.halal_friendly ?? false);
  // P1-A2/S1: blank NEW quotes pre-fill validity from tenant config (today + validityDays,
  // fallback 30). Loaded quotes/templates are never reseeded; the field stays editable/clearable.
  // B0: the seed counts from `props.today` - the BAKU operational day the server computed for
  // this request - not from the browser's UTC day. This initializer runs during RENDER, on the
  // server and again in the browser, and its result is rendered straight into
  // <input type="date" value={validUntil}>. The old expression took the UTC calendar day, so
  // between 00:00 and 04:00 in Baku (20:00-24:00 UTC the day before) a brand-new quotation was
  // pre-filled one day SHORT - and, unless the operator noticed, saved that way.
  // Only the STARTING day changed. The window itself is untouched: still today + validityDays,
  // floor'd, minimum 1, tenant default 30; addDaysStr is pure calendar arithmetic on the string.
  // Loaded quotes and templates are still never reseeded, and the field stays editable.
  const [validUntil, setValidUntil] = useState<string>(() =>
    loaded && !isConstructor ? "" : addDaysStr(props.today, Math.max(1, Math.floor(props.validityDaysDefault ?? 30))));
  // day-by-day commercial programme (descriptive — no pricing effect)
  // DR-A — THE FROZEN PLACEHOLDER IS GONE.
  //
  // This used to be a useState INITIALIZER that summed the stays ONCE, at mount, when `stays` was
  // still the placeholder seed (props.hotels.slice(0, 3), nights [2, 1, 3]). The operator then
  // built the real itinerary and the programme never moved — and since CORE-2B makes the
  // programme the sole authority for duration, the saved end_date, the reservation converted from
  // it and the header summary all reported a number computed before any real data existed. With a
  // two-hotel catalogue that number was 2+1 = 3 nights, on every booking, which is why it read as
  // a hardcoded "start + 3".
  //
  // Now there are two clearly separated things:
  //   · `programEdited` — the operator's OWN programme. A loaded snapshot's programme counts as
  //     theirs immediately, so opening an existing quote can never reseed it. `null` means they
  //     have never touched it.
  //   · `draftProgramme(stays)` — a convenience skeleton, RECOMPUTED EVERY RENDER from the
  //     current stays, so before they write a programme the draft follows the itinerary instead
  //     of a stale snapshot of it. Zero stay-nights yields an EMPTY programme, which the builder
  //     already reports as its authored "needs at least 2 days" refusal rather than a made-up trip.
  //
  // CORE-2B IS NOT CHANGED. Stays still never become the persisted source of truth: they seed a
  // DRAFT the operator can overwrite, and the programme alone is what deriveNewQuoteDuration reads.
  const [programEdited, setProgramEdited] = useState<ProgramDay[] | null>(() => {
    const fromSnap = cleanProgram((loaded?.snapshot as { program?: unknown } | null)?.program);
    return fromSnap.length ? fromSnap : null;
  });
  const programDraft = useMemo(() => draftProgramme(stays), [stays]);
  const program = effectiveProgramme(programEdited, programDraft);
  // Every existing call site keeps its `setProgram(prev => …)` shape. The FIRST edit promotes the
  // draft the operator is looking at into their own copy, which is what stops a later stay change
  // silently rewriting a programme they have started authoring.
  const setProgram = (updater: ProgramDay[] | ((p: ProgramDay[]) => ProgramDay[])) =>
    setProgramEdited((prev) => applyProgrammeEdit(prev, programDraft, updater));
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
  // W3-002 — the tone used to be sniffed out of the message text (a substring test for the word
  // "failed"), which cannot tell a refusal from a save whose answer never came back. Those two need
  // opposite reactions from the operator, so the outcome is now stated, not guessed:
  // ok = the server answered · err = the server refused, nothing written · warn = no answer, it
  // may already be saved, go and look before pressing Save again.
  const [savedTone, setSavedTone] = useState<"ok" | "warn" | "err">("ok");
  const [savedId, setSavedId] = useState<string | null>(null); // P1-C: fresh-save id → "Generate Sales Itinerary" button (Q3)

  const patchStay = (i: number, fn: (s: UIStay) => void) =>
    setStays((p) => { const nx = structuredClone(p); fn(nx[i]); return nx; });

  // chain check-in dates
  const checkIns = useMemo(() => {
    // Q-SD: `addDaysStr("")` builds an Invalid Date and THROWS on toISOString, which would crash
    // the whole builder during render the moment the seeded default was removed. With no start
    // date there is simply no chain to compute; each stay gets an empty check-in so the array
    // stays the same LENGTH as `stays` - everything downstream indexes into it positionally.
    if (!startDateOk) return stays.map(() => "");
    const out: string[] = []; let acc = 0;
    for (const s of stays) { out.push(addDaysStr(startDate, acc)); acc += Math.max(0, Math.floor(s.nights)); }
    return out;
  }, [stays, startDate, startDateOk]);

  // S3b (spec-pack-s3b) — PREVIEW-ONLY hotel-derived date ranges. Pure derivation over the offer's
  // validity window; NO persistence, NO snapshot write, NO pricing-engine change (the per-range
  // hotel-cost basis reuses the EXISTING engine outputs). See lib/pricing-range/*.
  const s3bStays = useMemo(
    () => stays.filter((s) => !s.useManual && s.hotelId && s.hotelId !== MANUAL)
      .map((s) => ({ hotelId: s.hotelId, hotelName: s.hotelName, nights: Math.max(0, Math.floor(s.nights)), board: s.board })),
    [stays],
  );
  const s3bHotels = useMemo(
    () => buildItineraryHotelRates(
      s3bStays,
      props.rates.map((r) => ({ supplierId: r.supplier_id, market: String(r.market), board: String(r.board), active: Boolean(r.active), validFrom: String(r.valid_from), validTo: String(r.valid_to) })),
      market,
    ),
    [s3bStays, props.rates, market],
  );
  const s3bWindow = useMemo(
    () => (startDate && validUntil && startDate <= validUntil ? { start: startDate, end: validUntil } : defaultValidityWindow(startDate, props.validityDaysDefault ?? 30)),
    [startDate, validUntil, props.validityDaysDefault],
  );
  const s3bCostFor = (ranges: { start: string; end: string }[]) => rangeHotelCosts(ranges, s3bStays, ratesByHotel, fx, market);
  const s3bCanApprove = props.role === "admin" || props.role === "master";
  // S3c-1 — persist the operator-APPROVED commercial ranges + frozen per-range prices. The panel's
  // validity window is CONTROLLED here (seeded from the offer validity, or a loaded quote's saved
  // window). The approval is lifted from the panel and cleared automatically whenever ANY input that
  // moves the frozen per-range prices changes (see the stamp below), so a stale approval never persists.
  const initSaleRanges = init?.saleRanges ?? null;
  const [s3bWin, setS3bWin] = useState<DateRange | null>(
    initSaleRanges ? { start: initSaleRanges.window.from, end: initSaleRanges.window.to } : s3bWindow,
  );
  const [approvedRanges, setApprovedRanges] = useState<CommercialRange[] | null>(
    initSaleRanges ? initSaleRanges.ranges.map((r) => ({ start: r.from, end: r.to, ...(r.label ? { label: r.label } : {}) })) : null,
  );
  const s3bDerivedNow = useMemo(() => (s3bWin ? deriveHotelDateRanges(s3bHotels, s3bWin) : null), [s3bHotels, s3bWin]);
  // A prior approval is invalidated by ANY change that would move the frozen per-range prices: the
  // derived hotel-rate date split, the validity window, OR the pricing inputs (fx / tiers / markup
  // overrides / service lines / leaders / sale currency). The stamp folds them together; the ref seeds
  // to the CURRENT stamp so a LOADED approved quote survives mount and clears only on a real post-mount
  // change (also robust to React StrictMode's double-invoked effect).
  const s3bApprovalStamp = useMemo(
    () => JSON.stringify({
      win: s3bWin,
      ranges: s3bDerivedNow ? s3bDerivedNow.ranges.map((r) => `${r.start}/${r.end}`) : null,
      fx, tiers, overrides, lines, leaders, saleCurrency,
      // D0 — the derived DATES do not move when a stay's hotel, board or nights change, nor when
      // the offer validity moves, yet all of those move the frozen figures. Without them here an
      // "Approved ✓" banner could outlive the numbers it approved.
      stays, offerWindow: s3bWindow, veh,
    }),
    [s3bWin, s3bDerivedNow, fx, tiers, overrides, lines, leaders, saleCurrency, stays, s3bWindow, veh],
  );
  const s3bSeenStamp = useRef(s3bApprovalStamp);
  useEffect(() => {
    if (s3bSeenStamp.current === s3bApprovalStamp) return; // unchanged (incl. mount) → keep approval
    s3bSeenStamp.current = s3bApprovalStamp;
    setApprovedRanges(null);
  }, [s3bApprovalStamp]);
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
    // Q-SD: buildQuoteHotels walks each stay night by night with addDaysStr, so an empty check-in
    // would throw exactly like the chain above. Delegating to the SAME function with no stays
    // returns the real empty shape rather than a hand-written literal that could drift from it -
    // and an empty itinerary is a state this screen already supports (a Constructor import opens
    // with no hotels). No price is shown for a tour whose dates nobody has chosen yet.
    if (!startDateOk) return buildQuoteHotels([], { market, ratesByHotel, stopsByHotel });
    const apiStays: Stay[] = stays.map((s, i) => ({
      hotelId: s.hotelId === MANUAL ? "" : s.hotelId,
      hotelName: s.hotelName,
      checkIn: checkIns[i],
      nights: s.nights,
      board: s.board === "any" ? undefined : (s.board as Board),
      manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,
    }));
    return buildQuoteHotels(apiStays, { market, ratesByHotel, stopsByHotel });
  }, [stays, checkIns, market, ratesByHotel, stopsByHotel, startDateOk]);

  const input: PricingInput = { hotels: built.hotels, lines, combos: DEMO_INPUT.combos, veh, fx, leaders, tiers, childPolicy: DEMO_INPUT.childPolicy, overrides, saleCurrency };
  const H = hotelAgg(input.hotels, input.fx);
  const allWarnings = [...built.warnings, ...engineWarnings(input)];

  const results = tiers.map((t, i) => ({ pax: t.pax, veh: t.veh, note: t.note ?? "", net: netCost(t, input), sell: sell(i, input), sellLocal: sellLocal(i, input), margin: marginPct(sell(i, input), netCost(t, input)) }));
  const localFmt = (x: number) => `${saleCurrency} ${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // S3c-1 — per-range FROZEN partner prices: recompute the quote's per-pax sell for a departure in
  // each range (hotels are the only date-variable cost; everything else is fixed) reusing the
  // EXISTING engine + rate resolution. The primary range departs on the tour start, so its prices
  // equal the canonical `results` above — the canonical single set is left untouched.
  const departurePricing = (departure: string): { unpricedDates: string[]; results: SaleRangeResult[] } => {
    const cks: string[] = []; let acc = 0;
    for (const st of stays) { cks.push(addDaysStr(departure, acc) ?? departure); acc += Math.max(0, Math.floor(st.nights)); }
    const apiStays: Stay[] = stays.map((st, i) => ({
      hotelId: st.hotelId === MANUAL ? "" : st.hotelId,
      hotelName: st.hotelName,
      checkIn: cks[i],
      nights: st.nights,
      board: st.board === "any" ? undefined : (st.board as Board),
      manual: st.useManual || st.hotelId === MANUAL ? { cur: st.mCur, single: st.mSingle, suppl: st.mSuppl, exb: st.mExb } : undefined,
    }));
    const b = buildQuoteHotels(apiStays, { market, ratesByHotel, stopsByHotel });
    const inp: PricingInput = { ...input, hotels: b.hotels };
    // D0 — a night with no hotel rate is priced at 0 by the engine, with only a warning. Such a
    // departure is cheap for the WRONG reason, so it must never be allowed to set — or to drag
    // down — the frozen price of a range. Detected from the STRUCTURED per-night source, never
    // from the warning prose: a guard a reword can switch off is not a guard.
    return { unpricedDates: unpricedNights(b), results: tiers.map((t, i) => ({ pax: t.pax, sell: sell(i, inp), sellLocal: sellLocal(i, inp), note: t.note ?? "" })) };
  };

  // D0 — what the panel shows the approver must be the PARTNER price the save will really freeze,
  // from the same engine and the same departure scan — not a hotel-cost proxy. Lead tier only: it
  // is the headline figure of the offer. null = the range is too long to scan honestly.
  const s3bPricesFor = (range: { start: string; end: string }): { date: string; pax: number; sell: number; unpricedDates: string[] }[] | null => {
    const departures = departuresInRange(range, D0_MAX_DEPARTURE_SCAN_DAYS);
    if (!departures) return null;
    return departures.map((d) => {
      const p = departurePricing(d);
      return { date: d, pax: p.results[0]?.pax ?? 0, sell: p.results[0]?.sell ?? 0, unpricedDates: p.unpricedDates };
    });
  };
  // Persist saleRanges ONLY when the owner office has an ACTIVE approval AND every itinerary date is
  // covered (F4). A stale/blocked approval yields null → nothing is written to the snapshot.
  // D0 also refuses a split that no longer describes the whole validity window (gap / overlap /
  // short cover): a half-covering split would leave the partner document with priced blocks and a
  // silent hole, so nothing is written and the operator re-approves a sound split.
  const buildSaleRangesForSave = (): SaleRanges | null => {
    if (!approvedRanges || approvedRanges.length === 0 || !s3bWin) return null;
    if (!s3bDerivedNow || !s3bDerivedNow.ok || !s3bDerivedNow.fullyCovered) return null;
    if (validateCommercialChain(approvedRanges, s3bWin)) return null;
    // D0 — an approval loaded from an OLDER hotel-rate layout may no longer tile onto today's
    // derived split. Guessing a departure for such a range is exactly the defect D0 removes, so
    // NOTHING is written and the panel asks the operator to Reset to derived and approve again.
    if (approvedRanges.some((r) => partsOf(r, s3bDerivedNow.ranges).length === 0)) return null;
    // D0 — the HIGHEST price is taken over EVERY departure inside a range, not over one sample per
    // hotel-rate period: a stay can cross a rate boundary on a later night, so a price step can
    // land on a date that is nobody's period start. A range too long to scan is REFUSED, never
    // sampled — a sampled maximum is the old defect with extra steps.
    const pricedByRange = new Map<string, SaleRangeResult[]>();
    for (const r of approvedRanges) {
      const departures = departuresInRange(r, D0_MAX_DEPARTURE_SCAN_DAYS);
      if (!departures) return null;
      const pricings = departures.map((d) => departurePricing(d));
      // D0 — one unpriced night anywhere in the range and NOTHING is written: a 0-priced night
      // makes its departure look cheap, which would hide the real maximum behind a false one.
      if (pricings.some((p) => p.unpricedDates.length > 0)) return null;
      pricedByRange.set(`${r.start}/${r.end}`, highestPerTier(pricings.map((p) => p.results)));
    }
    return makeSaleRanges(
      { from: s3bWin.start, to: s3bWin.end },
      approvedRanges,
      // D0 (owner decision A) — a MERGED range is sold at the HIGHEST price inside its span, never
      // at its start date's price. The candidate set is EVERY departure inside the range, scanned
      // in the loop above with the EXISTING engine; an unmerged range has the same single winner
      // it always had whenever its hotel rates really are flat across the range.
      (r) => {
        // every range was priced above, before makeSaleRanges, so a range that cannot be priced
        // honestly refuses the WHOLE save instead of reaching this point with a guess.
        return pricedByRange.get(`${r.start}/${r.end}`) ?? [];
      },
      new Date().toISOString(),
    );
  };

  // S3 — tier row operations (shared pure ops from lib/pricing/paxTiers; overrides "t<i>" keys
  // are remapped in the SAME operation). Any structural or field edit of inherited rows turns
  // the setup into an EXPLICIT Quotation override (LEG-009 — badge updates, nothing else moves).
  const markTiersEdited = () => setTiersOrigin((o) => (o === "quotation" ? o : "quotation"));
  const applyTierOp = (op: (s: { tiers: readonly Tier[]; overrides: Record<string, number> }) => { tiers: readonly Tier[]; overrides: Record<string, number> }) => {
    if (tiersReadOnly) return;
    const next = op({ tiers, overrides });
    setTiers(next.tiers as Tier[]);
    setOverrides(next.overrides);
    markTiersEdited();
  };
  const addTier = () => applyTierOp((s) => addTierRow(s));
  const removeTier = (i: number) => applyTierOp((s) => removeTierRow(s, i));
  const duplicateTier = (i: number) => applyTierOp((s) => duplicateTierRow(s, i));
  const moveTier = (i: number, dir: -1 | 1) => applyTierOp((s) => moveTierRow(s, i, dir));
  const editTier = (i: number, patch: Partial<Tier>) => {
    if (tiersReadOnly) return;
    setTiers((p) => p.map((x, k) => (k === i ? { ...x, ...patch } : x)));
    markTiersEdited();
  };
  // Explicit reset/revert to the CURRENT inherited resolution (Partner setup else global).
  const [confirmReset, setConfirmReset] = useState(false);
  const resetTiersToInherited = () => {
    const resolved = resolvePaxTiers({ globalDefault: globalDefaultTiers, partnerSetup: partnerSetupOf(partnerId) });
    setTiers(resolved.tiers);
    setTiersOrigin(resolved.origin);
    setOverrides({});
    setConfirmReset(false);
  };
  // Explicit, confirmed "Save current tiers as partner default" (Admin/Master only — LEG-009/010).
  const canSaveAsPartnerDefault = (props.role === "admin" || props.role === "master") && Boolean(partnerId);
  const [confirmSaveAsDefault, setConfirmSaveAsDefault] = useState(false);
  const [savingPartnerTiers, setSavingPartnerTiers] = useState(false);
  const [partnerTiersMsg, setPartnerTiersMsg] = useState<string | null>(null);
  // PFR-AH4 — the tone was inferred from the TEXT (`startsWith("Failed")`), which meant any
  // sentence that did not begin with that word rendered green. It is state now, like `savedTone`
  // twenty lines above, so a message and its colour cannot disagree.
  const [partnerTiersTone, setPartnerTiersTone] = useState<ScreenTone>("ok");
  async function saveTiersAsPartnerDefault() {
    setSavingPartnerTiers(true); setPartnerTiersMsg(null);
    try {
      // A-008 PARTNER-01 — HISTORICAL PIN, INVERTED. PFR-AH4 made this the last handler on either
      // quotation screen to stop printing `e.message` raw, and then classified the THROW: an
      // authored refusal if the server had marked one, amber otherwise. The marker never arrived.
      // A production build replaces a thrown server-action sentence with generic page text and a
      // digest, so `classifySaveError` saw no marker and EVERY refusal — including the role gate,
      // which runs before any database call — was painted amber over a write that never happened.
      //
      // The partner action RETURNS its decision now. This screen reads the partner union directly
      // rather than adapting a throw, and `isPartnerWriteResult` is the total guard: an action
      // that stops answering is not a success, it is the same "we do not know" as a rejection.
      const res = await savePartnerPaxTiers(partnerId, structuredClone(tiers));
      if (!isPartnerWriteResult(res)) {
        // Deliberately NOT `partnerUnconfirmedMessage`: that sentence says "reload this page and
        // check", which is the partner screen's advice. From the builder the partner is elsewhere,
        // and UNCONFIRMED_PARTNER_TIERS is the sentence that says so.
        setPartnerTiersMsg(UNCONFIRMED_PARTNER_TIERS);
        setPartnerTiersTone("warn");
      } else if (res.kind === "saved") {
        setPartnerTiersMsg("Partner default replaced ✓ (future/new quotations inherit it; this quotation and saved versions are unchanged)");
        setPartnerTiersTone("ok");
      } else {
        // The refusal's own words, authored by the partner vocabulary — including the office-tree
        // reason, which the generic role sentence would have contradicted.
        const shown = partnerWriteMessage(res, PARTNER_WRITE_SUBJECTS.savePaxTiers);
        setPartnerTiersMsg(shown.text);
        setPartnerTiersTone(shown.tone);
      }
    } catch {
      setPartnerTiersMsg(UNCONFIRMED_PARTNER_TIERS);
      setPartnerTiersTone("warn");
    } finally {
      setSavingPartnerTiers(false); setConfirmSaveAsDefault(false);
    }
  }
  // Picking a partner BEFORE any tier edit re-resolves the inherited setup; after an explicit
  // override it never touches the rows (no silent replacement — LEG-009).
  const onPartnerPicked = (pid: string) => {
    if (tiersReadOnly || tiersOrigin === "quotation") return;
    const resolved = resolvePaxTiers({ globalDefault: globalDefaultTiers, partnerSetup: partnerSetupOf(pid) });
    setTiers(resolved.tiers);
    setTiersOrigin(resolved.origin);
    setOverrides({});
  };

  async function onSave() {
    // CORE-2B B1.4 — never call the server while the duration is locally invalid (0/1 programme
    // day in an authoritative mode). Preserved-legacy no-ops stay valid (durationDecision.ok).
    // Refused by the screen itself — the server was never called, so nothing can have landed.
    // Q-SD - the start date is the more fundamental of the two, so it is checked first. Same
    // discipline as the duration block below: refused BY THE SCREEN, the server was never
    // called, so nothing can have landed and there is nothing for the operator to go and check.
    if (!startDateOk) { setSavedTone("err"); setSavedMsg(`Save failed: ${START_DATE_REQUIRED}`); return; }
    if (!durationDecision.ok) { setSavedTone("err"); setSavedMsg(`Save failed: ${durationDecision.message}`); return; }
    setSaving(true); setSavedMsg(null); setSavedTone("ok");
    try {
      const saleRanges = buildSaleRangesForSave(); // S3c-1: approved ranges + frozen per-range prices (else null)
      const snapshot = {
        startDate, market, stays, checkIns,
        lines, fx, leaders, tiers, overrides, tiersOrigin, // S3/LEG-009: explicit origin marker
        nights: built.nights, hotelAgg: H, results, warnings: allWarnings, saleCurrency,
        countries, halalFriendly, program,
        ...(saleRanges ? { saleRanges } : {}), // S3c-1: additive-optional; absent on non-approved saves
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
        // A-008 QUOTE-01 — the save actions ANSWER now. The refusal is re-thrown HERE, in the
        // browser, where it crosses no boundary and the marker survives, so the catch below is
        // unchanged and paints it red with the authored words. An answer we do not recognise is
        // NOT a decision: `if (!res.ok)` alone would read `undefined.ok`, and `res.ok === false`
        // alone would read a malformed answer as SUCCESS and navigate away from an unsaved quote.
        const res = await saveQuotationVersion(loaded.id, payload);
        if (!isSaveResult(res)) throw new Error(UNCONFIRMED_QUOTATION_SAVE);
        if (!res.ok) throw asRefusal(res.message);
        const id = res.data;
        setSavedTone("ok");
        setSavedMsg(`Saved new version ✓ (id ${id.slice(0, 8)}…). Opening Quotations…`);
        // W3-002: this navigation happens ONLY after the server answered. An unconfirmed save must
        // never push — leaving the operator on the builder, with their work still on screen, is
        // what lets them check instead of guessing.
        router.push("/quotations");
      } else {
        // Same three lines, same reason — see the version branch above.
        const res = await saveQuotation(payload);
        if (!isSaveResult(res)) throw new Error(UNCONFIRMED_QUOTATION_SAVE);
        if (!res.ok) throw asRefusal(res.message);
        const id = res.data;
        setSavedId(id); // enables the Generate Sales Itinerary button (fresh saves only — Q3)
        setSavedTone("ok");
        setSavedMsg("Quotation saved ✓ — open it in Quotations, or generate its Sales Itinerary.");
      }
    } catch (e) {
      // W3-002 — the version is INSERTED before `revalidatePath("/quotations")` runs, and that
      // revalidate re-renders the whole quotations list inside this response. This slice does not
      // claim to fix whatever makes that render fail (heavy force-dynamic routes are the likely
      // root cause, and lightening them is a later slice) — it stops the failure from being
      // reported as "the save failed" when the version already exists. That report is what
      // produced duplicate v2/v3 rows: the operator pressed Save again.
      const refused = classifySaveError(e) === "refused";
      setSavedTone(refused ? "err" : "warn");
      setSavedMsg(refused ? `Save failed: ${refusalMessage(e)}` : UNCONFIRMED_QUOTATION_SAVE);
    } finally {
      setSaving(false);
    }
  }

  async function onSaveTemplate() {
    setSaving(true); setSavedMsg(null); setSavedTone("ok");
    try {
      const snapshot = { startDate, market, stays, checkIns, lines, fx, leaders, tiers, overrides, saleCurrency, nights: built.nights, hotelAgg: H, results, countries, halalFriendly, program, ...headerMetaToSnapshotFields(meta), savedAt: new Date().toISOString() };
      if (props.templateRecalc && templateId) {
        // A-008 QUOTE-02 — the template actions ANSWER now, exactly as the quotation saves have
        // since QUOTE-01. The refusal is re-thrown HERE, in the browser, where it crosses no
        // boundary and the marker survives, so the catch below is unchanged. The amber substituted
        // for an unrecognised answer is the TEMPLATE one — a template does not appear in the
        // quotations list, and "go and check" is worthless pointed at the wrong screen.
        const res = await recalcTemplate(templateId, { snapshot, market, countries, halalFriendly });
        if (!isSaveResult(res)) throw new Error(UNCONFIRMED_TEMPLATE_SAVE);
        if (!res.ok) throw asRefusal(res.message);
        const ver = res.data;
        setSavedMsg(`Template recalculated ✓ — saved as version v${ver} (old versions kept).`);
        router.push(`/templates/${templateId}`);
      } else {
        // Q-SD/T: the auto-name is the last resort - title and partner both blank. A template
        // may legitimately have no start date (a reusable shell has no trip), and Save Template
        // stays allowed without one; this only stops the name from rendering as a dangling
        // "Template ·". No date is invented.
        const name = (title || partnerName || templateAutoName(startDate)).trim();
        // Same three lines, same reason — see the recalculate branch above.
        const res = await saveTemplate({ name, market, snapshot, countries, halalFriendly });
        if (!isSaveResult(res)) throw new Error(UNCONFIRMED_TEMPLATE_SAVE);
        if (!res.ok) throw asRefusal(res.message);
        setSavedMsg(`Saved as template ✓ "${name}". Reusable from Templates.`);
      }
    } catch (e) {
      // Same hazard, same rule: `recalcTemplate` writes a new template version and then
      // revalidates, so a lost answer here also means "it may already exist".
      // The sentence must name TEMPLATES, not Quotations — a template does not appear in the
      // quotations list, and "go and check" is worthless if it points at the wrong screen.
      const refused = classifySaveError(e) === "refused";
      setSavedTone(refused ? "err" : "warn");
      setSavedMsg(refused ? `Template save failed: ${refusalMessage(e)}` : UNCONFIRMED_TEMPLATE_SAVE);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Itineraries" }, { label: "Quotation Builder" }]}
          title="Quotation builder"
          description="Itinerary → catalogue rates (per-night, newest-wins) → live price from the verified engine."
          actions={
            <>
              <Link href="/quote/multi" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Multi-country</Link>
              <Link href="/templates" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Templates</Link>
              <Link href="/quotations" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Quotations</Link>
              <Link href="/hotels" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Hotels</Link>
              <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
            </>
          }
          sectionNav={<ItinerariesNav />}
        />
        {loaded?.kind === "version" && <p className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Recalculating from v{loaded.version} — prices refreshed against current rates; saving creates a new version (old kept).</p>}
        {loaded?.kind === "template" && !props.templateRecalc && <p className="mt-1 inline-block rounded bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">From template &ldquo;{loaded.title}&rdquo; — prices recalculated at current rates; pick a partner and save as a new quotation.</p>}
        {props.templateRecalc && <p className="mt-1 inline-block rounded bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">Recalculating template &ldquo;{loaded?.title}&rdquo; at current rates — &ldquo;Save template version&rdquo; stores a new version (old versions kept).</p>}
        {originUi && (
          <div className="mt-1">
            <span className="inline-block rounded bg-[#e6f7fb] px-2 py-0.5 text-xs font-semibold text-[#0c6f84]">{originUi.label}</span>
            {originUi.description && <p className="mt-0.5 text-xs text-slate-500">{originUi.description}</p>}
          </div>
        )}

        {/* tour params */}
        <Card title="Tour" sub="Check-in dates chain automatically from the start date and each stay's nights.">
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Start date</div>
              <input type="date" required aria-invalid={!startDateOk} value={startDate} onChange={(e) => setStartDate(e.target.value)}
                className={`rounded border bg-white px-2 py-1 text-sm text-slate-800 focus:outline-none focus:ring-1 ${startDateOk ? "border-slate-300 focus:border-[#16a9c7] focus:ring-[#16a9c7]" : "border-red-400 focus:border-red-500 focus:ring-red-300"}`} /></label>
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
          {/* `props.today` from the SERVER, never a clock of this component's own. QuoteClient is
              a "use client" component, so it renders on the server and again in the browser;
              calling the operational-day helper in this body asked TWO MACHINES' clocks, and any
              disagreement across Baku midnight flips this warning between the two renders - a
              React #418 text mismatch, the same seam PR #92 and #93 closed on the reservation
              screens. The Baku rule is unchanged; only WHERE the day is computed moved.
              (The literal helper name is kept out of this comment on purpose: the Pack A / A7
              guard scans this file's RAW source, comments included.) */}
          {/* Q-SD - a blank start date is a VISIBLE refusal, never a silent default. Same shape as
              the invalid_duration block below so the operator learns one pattern, not two. */}
          {!startDateOk && (
            <div className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              ⚠ {START_DATE_REQUIRED} This quotation cannot be saved or turned into a Sales Itinerary until it is set. <span className="font-normal">(start_date_required)</span>
            </div>
          )}
          {startDate && startDate < props.today && (
            <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
              ⚠ Start date is in the past. Check before sending this offer. <span className="font-normal">(past_start_date)</span>
            </div>
          )}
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
              // MC-1 — what THIS row's pickers may show. The list is only ever narrowed on screen:
              // the option set is still exactly what RLS returned, minus what the operator typed.
              const q = hotelQ[i] ?? "";
              const pickable = visibleHotelOptions(props.hotels, q, s.hotelId);
              const nightsOfStay = built.nights.filter((nn) => nn.stayIndex === i);
              return (
                <div key={i} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Hotel</div>
                      {/* QUOTE-MANUAL-HOTEL-01 — switching to Manual CLEARS the name.
                          Picking a catalogue hotel writes that hotel's name into st.hotelName. That
                          write used to survive the switch to "— Manual / off-catalogue —", so the Name
                          field opened pre-filled with the hotel the operator had just moved away from,
                          and hotelName is what a manual stay prints on the itinerary and the voucher.
                          A pre-filled wrong name is worse than an empty one: an empty field asks to be
                          typed in, a filled one asks to be believed. The manual currency (mCur) is
                          deliberately kept — a currency is a starting default the operator can see and
                          change in the Manual /night row, not a claim about which hotel this is. */}
                      <Sel value={s.hotelId} options={[...pickable.map((h) => h.id), MANUAL]}
                        labels={{ ...Object.fromEntries(props.hotels.map((h) => [h.id, hotelPlaceLabel(h) || h.id])), [MANUAL]: "— Manual / off-catalogue —" }}
                        w="w-60" onChange={(v) => patchStay(i, (st) => { st.hotelId = v; if (v !== MANUAL) { st.hotelName = hotelById[v]?.name ?? ""; st.mCur = hotelById[v]?.currency ?? "USD"; } else { st.hotelName = ""; } })} />
                      {/* MC-1 — a view aid, nothing more. It never writes to a stay, and the chosen
                          hotel is pinned into the list above by visibleHotelOptions even when it does
                          not match, so filtering after choosing cannot lose the choice. Clearing the
                          box restores the full RLS-visible list, because an empty query matches all. */}
                      <input value={q} onChange={(e) => setHotelQAt(i, e.target.value)}
                        aria-label={`Filter hotels for stay ${i + 1}`} placeholder="Filter hotels…"
                        className="mt-1 block w-60 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 placeholder:text-slate-400 focus:border-[#16a9c7] focus:outline-none" /></label>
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
                    {stays.length > 1 && <button onClick={() => { setStays((p) => p.filter((_, k) => k !== i)); setHotelQ((p) => p.filter((_, k) => k !== i)); }} className="ml-auto pb-1.5 text-slate-400 hover:text-red-600" title="Remove stay">✕</button>}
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
                          <Sel value={a.hotelId ?? MANUAL} options={[...visibleHotelOptions(props.hotels, q, a.hotelId).map((h) => h.id), MANUAL]}
                            labels={{ ...Object.fromEntries(props.hotels.map((h) => [h.id, hotelPlaceLabel(h) || h.id])), [MANUAL]: "— typed name —" }}
                            w="w-44"
                            onChange={(v) => patchStay(i, (st) => {
                              // QUOTE-MANUAL-HOTEL-01 addendum (MAJOR-1) — the lead's defect, in the
                              // alternates row. Switching a CATALOGUE alternative to "— typed name —"
                              // used to keep the catalogue name it had just been moved away from, and
                              // an alternative is not decoration: optionNames prints it on the Sales
                              // Itinerary, and applyPicksToSnapshot can promote it at conversion into
                              // hotelId "" + confirmedHotel true — a reservation, and then a voucher,
                              // carrying a hotel identity nobody chose.
                              // The name is cleared only when it CAME FROM THE CATALOGUE (hotelId set);
                              // a name the operator typed themselves is theirs and survives. No "Hotel"
                              // fallback here: coerceAlts already drops a nameless alternative before
                              // anything is saved or printed, so an empty one is correctly nothing —
                              // whereas "Hotel" would be a made-up option on a client document.
                              st.alts[ai] = v === MANUAL
                                ? { hotelName: st.alts[ai].hotelId ? "" : st.alts[ai].hotelName }
                                : { hotelId: v, hotelName: hotelById[v]?.name ?? "" };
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
          {/* QUOTEADDSTAY01 — A NEW STAY ROW STARTS BLANK. It used to open on props.hotels[0],
              the first row of a catalogue the server orders by name, so "+ Add stay" quietly meant
              "add Macara Sheki 4*" — and one place further down that same list sits a ZZ ALPHA TEST
              fixture. Alphabetical position is not a choice. QUOTEDEFAULT01 removed the identical
              default from the NEW-quotation initializer; this closes the one operator path that
              still had it, and it was the busier of the two.

              The row is created in the state the picker's OWN "— Manual / off-catalogue —" option
              produces: MANUAL id, empty name (QUOTE-MANUAL-HOTEL-01 — an empty field asks to be
              typed in, a filled one asks to be believed). No new model, no new sentinel.

              The manual /night figures start at 0 for the same reason the name is empty: this
              row's price is the operator's to state, and 100 / 20 / 30 was a price nobody quoted.
              `mCur` keeps its USD default — a currency is a visible starting point, not a claim
              about which hotel this is. `useManual` stays false so that choosing a catalogue
              hotel next behaves exactly as it always has. */}
          <button onClick={() => { setStays((p) => [...p, { hotelId: MANUAL, hotelName: "", nights: 1, board: "any", useManual: false, mCur: "USD", mSingle: 0, mSuppl: 0, mExb: 0, alts: [], orSimilar: true }]); setHotelQ((p) => [...p, ""]); }}
            className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add stay</button>
        </Card>

        {/* RESULTS */}
        <Card title="Price per pax tier" sub={`Supplier costs convert to the sale currency (${saleCurrency}); the markup/fixed uplift is added in it; the partner is QUOTED in ${saleCurrency}, rounded up to the cent. The USD column shows the sale price converted to USD for reference.`}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${tiersOrigin === "quotation" ? "border-violet-300 bg-violet-50 text-violet-700" : tiersOrigin === "partner" ? "border-sky-300 bg-sky-50 text-sky-700" : "border-slate-300 bg-slate-100 text-slate-600"}`}>
              {PAX_TIERS_ORIGIN_LABEL[tiersOrigin]}
            </span>
            {tiersReadOnly && <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-700">Finance · read-only</span>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-2" scope="col">Label</th><th scope="col">Pax</th><th scope="col">Vehicle</th><th scope="col">Markup %</th><th scope="col">Markup /pp ({saleCurrency})</th>
                <th className="text-right" scope="col">Net /pp ({saleCurrency})</th><th className="text-right" scope="col">Sale /pp ({saleCurrency})</th><th className="text-right" scope="col">Sale /pp (USD)</th>
                <th className="text-right" scope="col">Override ({saleCurrency})</th><th></th></tr></thead>
              <tbody>
                {tiers.map((t, i) => {
                  const net = netCost(t, input); const s = sell(i, input); const sLocal = sellLocal(i, input);
                  const netLocal = net * (fx[saleCurrency] ?? 1);
                  const overCap = t.pax + leaders.length > VEH_CAP[t.veh]; const ov = overrides["t" + i];
                  return (
                    <tr key={i} className="border-t border-slate-100 text-slate-800">
                      {tiersReadOnly ? (<>
                        <td className="py-2 text-slate-700">{t.note ?? ""}</td>
                        <td className="tabular-nums">{t.pax}</td>
                        <td>{t.veh}<span className="ml-1 text-[11px] text-slate-400">cap {VEH_CAP[t.veh]}</span></td>
                        <td className="tabular-nums">{t.pct}</td>
                        <td className="tabular-nums">{t.pp}</td>
                      </>) : (<>
                        <td className="py-2"><input value={t.note ?? ""} placeholder="e.g. 23+1 FOC" onChange={(e) => editTier(i, { note: e.target.value })} className="w-28 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]" /></td>
                        <td><NumIn w="w-16" value={t.pax} onChange={(v) => editTier(i, { pax: v })} /></td>
                        <td><Sel value={t.veh} options={VEHS} w="w-24" onChange={(v) => editTier(i, { veh: v })} />
                          <span className={`ml-1 text-[11px] ${overCap ? "font-bold text-red-600" : "text-slate-400"}`}>cap {VEH_CAP[t.veh]}</span></td>
                        <td><NumIn w="w-14" value={t.pct} onChange={(v) => editTier(i, { pct: v })} /></td>
                        <td><NumIn w="w-20" value={t.pp} onChange={(v) => editTier(i, { pp: v })} /></td>
                      </>)}
                      <td className="text-right tabular-nums text-slate-500">{localFmt(netLocal)}</td>
                      <td className="text-right font-bold tabular-nums text-[#1b2c46]">{localFmt(sLocal)}</td>
                      <td className="text-right tabular-nums text-slate-600">{fmt(s)}</td>
                      <td className="text-right">{tiersReadOnly ? <span className="tabular-nums text-slate-500">{ov ?? "—"}</span> : <NumIn w="w-20" placeholder="auto" value={ov ?? NaN}
                        onChange={(v) => { setOverrides((o) => { const nx = { ...o }; if (!v) delete nx["t" + i]; else nx["t" + i] = v; return nx; }); markTiersEdited(); }} />}</td>
                      <td className="text-right whitespace-nowrap">
                        {!tiersReadOnly && (<>
                          <button type="button" onClick={() => moveTier(i, -1)} disabled={i === 0} title="Move up" aria-label={`Move tier ${i + 1} up`} className="px-1 text-slate-400 hover:text-[#0c6f84] disabled:opacity-30">↑</button>
                          <button type="button" onClick={() => moveTier(i, 1)} disabled={i === tiers.length - 1} title="Move down" aria-label={`Move tier ${i + 1} down`} className="px-1 text-slate-400 hover:text-[#0c6f84] disabled:opacity-30">↓</button>
                          <button type="button" onClick={() => duplicateTier(i)} title="Duplicate option" aria-label={`Duplicate tier ${i + 1}`} className="px-1 text-slate-400 hover:text-[#0c6f84]">⧉</button>
                          <button type="button" onClick={() => removeTier(i)} disabled={tiers.length <= 1} title="Remove option" aria-label={`Remove tier ${i + 1}`} className="px-1 text-slate-400 hover:text-red-600 disabled:opacity-30">✕</button>
                        </>)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!tiersReadOnly && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={addTier} className="rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add pax option</button>
              {tiersOrigin === "quotation" && !confirmReset && (
                <button type="button" onClick={() => setConfirmReset(true)} className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">Reset to inherited tiers</button>
              )}
              {confirmReset && (
                <span className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">
                  Replace these rows with the current {partnerSetupOf(partnerId) ? "Partner default" : "Global default"} setup? Sell overrides are cleared.
                  <button type="button" onClick={resetTiersToInherited} className="rounded bg-amber-600 px-2 py-0.5 font-semibold text-white hover:bg-amber-700">Reset</button>
                  <button type="button" onClick={() => setConfirmReset(false)} className="rounded border border-amber-300 bg-white px-2 py-0.5 font-semibold text-amber-800">Cancel</button>
                </span>
              )}
              {canSaveAsPartnerDefault && !confirmSaveAsDefault && (
                <button type="button" onClick={() => setConfirmSaveAsDefault(true)} className="rounded-lg border border-[#16a9c7] bg-white px-3 py-1 text-xs font-semibold text-[#0c6f84] hover:bg-[#e7f6f9]">Save current tiers as partner default</button>
              )}
              {confirmSaveAsDefault && (
                <span className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-xs text-sky-900">
                  This REPLACES the partner’s complete default setup and affects future/new inherited quotations. Already saved quotations, versions and this quotation’s override are NOT rewritten.
                  <button type="button" onClick={saveTiersAsPartnerDefault} disabled={savingPartnerTiers} className="rounded bg-[#16a9c7] px-2 py-0.5 font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{savingPartnerTiers ? "Saving…" : "Replace partner default"}</button>
                  <button type="button" onClick={() => setConfirmSaveAsDefault(false)} disabled={savingPartnerTiers} className="rounded border border-sky-300 bg-white px-2 py-0.5 font-semibold text-sky-900">Cancel</button>
                </span>
              )}
              {partnerTiersMsg && <span role="alert" className={`text-xs ${partnerTiersTone === "err" ? "text-red-600" : partnerTiersTone === "warn" ? "text-amber-700" : "text-emerald-700"}`}>{partnerTiersMsg}</span>}
            </div>
          )}
          <p className="mt-1 text-xs text-slate-500">Add multiple options for the same pax range (e.g. <b>10+1 FOC Sprinter</b> vs <b>10+1 FOC coach</b>) or a custom group like <b>23+1 FOC</b>. The +1 FOC / tour leader is set in the leaders section, not the pax count.</p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Hotel DBL pp" value={fmt(H.dblpp)} hint={`${H.nights} nights`} />
            <Stat label="Single suppl." value={fmt(ssCost(input))} />
            <Stat label="Extra bed" value={fmt(H.exbed)} />
            <Stat label="Stays" value={String(stays.length)} hint={`${tourEnd} end`} />
          </div>
        </Card>

        {/* S3b/S3c-1 — HOTEL-derived date ranges; owner-office approval freezes per-range prices into the snapshot on Save */}
        <DateRangePreviewPanel
          hotels={s3bHotels}
          validityWindow={s3bWin}
          onWindowChange={setS3bWin}
          costFor={s3bCostFor}
          blackouts={props.blackouts ?? []}
          canApprove={s3bCanApprove}
          onApprovedChange={setApprovedRanges}
          approved={approvedRanges != null}
          initialCommercial={approvedRanges ?? undefined}
          pricesFor={s3bPricesFor}
          priceKey={s3bApprovalStamp}
        />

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
          {(props.mealDefaults?.length ?? 0) > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
              <label htmlFor="add-typical-meal" className="text-xs font-semibold text-slate-600">Add typical meal</label>
              <select id="add-typical-meal" aria-label="Add a typical meal price line" value=""
                onChange={(e) => { const i = Number(e.target.value); e.currentTarget.value = ""; const md = props.mealDefaults?.[i]; if (md) setLines((p) => [...p, mealDefaultToLine(md)]); }}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]">
                <option value="">+ typical meal from defaults…</option>
                {props.mealDefaults?.map((m, i) => (
                  <option key={i} value={i}>{(m.country || "any")} · {m.meal_kind}{m.label ? ` · ${m.label}` : ""} — {m.price_pp} {m.currency}</option>
                ))}
              </select>
              <span className="text-[11px] text-slate-400">inserts one editable per-person line; no restaurant needed — nothing is added automatically</span>
            </div>
          )}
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
            {canPickPartner && <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">Partner</div>
              <select value={partnerId} onChange={(e) => { const v = e.target.value; setPartnerId(v); const found = props.partners.find((x) => x.id === v); if (found) setPartnerName(found.name); onPartnerPicked(v); }}
                className="w-48 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]">
                <option value="">— free text / none —</option>
                {props.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></label>}
            {/* PCL-01 — the free-text field is the ONLY company input for a reader without
                catalogue access, so it is no longer conditional on an empty picker that is not
                rendered. The note beside it exists so the invoicing consequence is learned here,
                at the moment the quotation is authored, rather than by Finance weeks later. */}
            {(!canPickPartner || !partnerId) && <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">{canPickPartner ? "Partner name (free)" : PARTNER_FREE_TEXT_LABEL}</div>
              <TxtIn w="w-44" value={partnerName} onChange={setPartnerName} />
              {!canPickPartner && <span className="mt-1 block max-w-[18rem] text-[11px] font-normal normal-case leading-snug text-slate-500">{PARTNER_FREE_TEXT_NOTE}</span>}</label>}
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
            {/* Q-SD: disabled AND refused inside onSave. The disabled attribute is the courtesy;
                the refusal in the handler is the guarantee - a disabled button is a styling
                decision, and styling is not a control. */}
            <button onClick={onSave} disabled={saving || !startDateOk || !durationDecision.ok || tiersReadOnly}
              title={!startDateOk ? START_DATE_REQUIRED : tiersReadOnly ? "Finance is read-only for quotation authoring" : undefined}
              className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
              {saving ? "Saving…" : loaded?.kind === "version" ? "Save new version" : "Save quotation"}
            </button>
            <button onClick={onSaveTemplate} disabled={saving || tiersReadOnly}
              title={tiersReadOnly ? "Finance is read-only for quotation authoring" : undefined}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">
              {props.templateRecalc ? "Save template version" : "Save as template"}
            </button>
            {savedId && (
              <a href="/quotations"
                className="rounded-lg border border-[#16a9c7] bg-white px-4 py-2 text-sm font-semibold text-[#0c6f84] hover:bg-[#e7f6f9]">
                Open in Quotations ↗
              </a>
            )}
            {/* Q-SD: `savedId` alone already implies a date (the save that produced it refuses
                without one), but the document button states the requirement in its own right so
                the rule survives any future change to how savedId is set. */}
            {savedId && startDateOk && (
              <a href={`/quotations/${savedId}/sales-itinerary`} target="_blank" rel="noopener noreferrer"
                className="rounded-lg border border-[#16a9c7] bg-white px-4 py-2 text-sm font-semibold text-[#0c6f84] hover:bg-[#e7f6f9]">
                Generate Sales Itinerary ↗
              </a>
            )}
            {/* W3-002-A — the live region is mounted ALWAYS and starts empty. A region that
                appears already holding its text is treated as initial content by several screen
                readers and never announced, which is exactly how a blind operator ends up pressing
                Save twice. `aria-live` also stays fixed rather than flipping with the tone, which
                assistive tech handles unreliably; urgency is carried by the glyph and the colour. */}
            <div className="w-full" role="status" aria-live="polite" aria-atomic="true">
              {savedMsg && (
                <div
                  className={`w-full rounded-lg border px-3 py-2 text-sm font-semibold ${
                    savedTone === "err"
                      ? "border-red-300 bg-red-50 text-red-700"
                      : savedTone === "warn"
                        ? "border-amber-300 bg-amber-50 text-amber-800"
                        : "border-emerald-300 bg-emerald-50 text-emerald-800"
                  }`}
                >
                  {/* red and amber differ only in hue on a near-white background — unusable for a
                      colour-blind operator on the two most opposite instructions in the screen. */}
                  {savedTone === "err" ? "⛔ " : savedTone === "warn" ? "⚠️ " : ""}
                  {savedMsg}
                </div>
              )}
            </div>
          </div>
        </Card>

        <p className="pb-6 text-center text-xs text-slate-400">
          Hotels are resolved live from your catalogue (per night, newest-wins). Engine = same verified rules brain · 72/72 tests green.
        </p>
      </div>
    </main>
  );
}
