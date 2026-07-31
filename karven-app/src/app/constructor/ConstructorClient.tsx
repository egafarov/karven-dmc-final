"use client";

import { useState, useRef, useMemo } from "react";
import Link from "next/link";
import ItinerariesNav from "@/components/nav/ItinerariesNav";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import NumberField from "@/components/ui/NumberField";
import { overlaps, dayWarnings, fmtMin, type PlanItem } from "@/lib/constructor/conflicts";
import { DRAFT_COUNTRY_CODES, NIGHTS_MIN, NIGHTS_MAX, daysFromNights, nightsFromDateSpan, draftSummary, type DraftCountry } from "@/lib/constructor/drafts";
import { createPlan, updatePlan, deletePlan, savePlanItems, type PlanItemInput } from "./actions";
import { constructorQuoteHref } from "@/lib/quote/constructorOriginUi";
import { CUSTOM_CHOICE, mealPickerOptions, notePickerOptions, notePresetNeedsCity, buildTypicalMeal, buildProgrammeNote, itemDisplayKind, isSemanticContent } from "@/lib/constructor/programmeItemView";
import AutoNotesPanel from "./AutoNotesPanel";
import { isUneditedAuto, type AutoNotePlanItemInput } from "@/lib/constructor/itineraryAutoNotes";
import type { UiAutoNoteItem } from "@/lib/constructor/autoNotesUi";

export type LibItem = { sourceKind: "landmark" | "restaurant" | "custom"; sourceId: string | null; title: string; type: "museum" | "activity" | "meal" | "transfer"; durationMin: number; fee: number; currency: string; city: string; closedDays: number[] };
type Plan = { id: string; name: string; nights: number | null; countries: string[] | null; halal: boolean; start_date: string | null; end_date: string | null; updated_at?: string };
type SrvItem = { id: string; day_no: number; source_kind: string; source_id: string | null; title: string; type: string; start_min: number; duration_min: number; fee: number; currency: string; city: string | null; closed_days: number[]; note: string | null; origin: string; auto_hash: string | null };
type Local = { lid: string } & PlanItemInput;

const H0 = 6, H1 = 20, PXH = 44; // 06:00–20:00 timeline
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TRANSFERS: LibItem[] = [
  { sourceKind: "custom", sourceId: null, title: "Airport → hotel transfer", type: "transfer", durationMin: 45, fee: 0, currency: "USD", city: "", closedDays: [] },
  { sourceKind: "custom", sourceId: null, title: "City transfer", type: "transfer", durationMin: 30, fee: 0, currency: "USD", city: "", closedDays: [] },
];
const TYPE_COLOR: Record<string, string> = { museum: "border-purple-400 bg-purple-50", activity: "border-sky-400 bg-sky-50", meal: "border-amber-400 bg-amber-50", transfer: "border-slate-400 bg-slate-50", note: "border-teal-400 bg-teal-50" };

// Date-free day slots for a reusable draft — Day 1…count; weekday −1 keeps closed-day checks advisory.
const dayTabs = (count: number): { date: string | null; wd: number }[] =>
  Array.from({ length: Math.max(1, count) }, () => ({ date: null as string | null, wd: -1 }));

function CountryPicker({ value, onChange }: { value: string[]; onChange: (c: string[]) => void }) {
  const toggle = (c: DraftCountry) => onChange(value.includes(c) ? value.filter((x) => x !== c) : [...value, c]);
  return (
    <div className="flex flex-wrap gap-1">
      {DRAFT_COUNTRY_CODES.map((c) => (
        <button type="button" key={c} onClick={() => toggle(c)} className={`rounded-lg border px-2 py-1 text-xs font-semibold ${value.includes(c) ? "border-[#16a9c7] bg-[#16a9c7] text-white" : "border-slate-300 bg-white text-slate-600"}`}>{c}</button>
      ))}
    </div>
  );
}

export default function ConstructorClient({ plans, lib, plan, items }: { plans: Plan[]; lib: LibItem[]; plan: Plan | null; items: SrvItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  async function wrap(fn: () => Promise<unknown>) { setBusy(true); setMsg(null); try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } }

  // ---- list mode ----
  const [nf, setNf] = useState<{ name: string; nights: number; countries: string[]; halal: boolean }>({ name: "", nights: 4, countries: [], halal: false });
  if (!plan) {
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-4xl space-y-4">
          <PageHeader
            breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Itineraries" }, { label: "Constructor" }]}
            title="Itinerary Constructor"
            description="Build a reusable draft programme by nights — no fixed dates. Drag activities from the catalogue onto each day; exact dates are set later when the plan is used in a quotation."
            actions={<Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>}
            sectionNav={<ItinerariesNav />}
          />
          {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
          <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">New draft programme</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs text-slate-600">Name<input value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} className={inp + " w-full"} placeholder="e.g. AZ 4N classic" /></label>
              <label className="text-xs text-slate-600">Nights<NumberField emptyAsZero min={NIGHTS_MIN} max={NIGHTS_MAX} value={nf.nights} onChange={(v) => setNf({ ...nf, nights: v ?? 0 })} className={inp + " w-full"} /><span className="mt-0.5 block text-[11px] text-slate-400">= {daysFromNights(nf.nights) ?? "—"} days (nights + 1)</span></label>
              <div className="text-xs text-slate-600">Halal<label className="mt-1 flex items-center gap-2"><input type="checkbox" checked={nf.halal} onChange={(e) => setNf({ ...nf, halal: e.target.checked })} /> <span className="text-slate-500">halal programme</span></label></div>
            </div>
            <div className="mt-3 text-xs text-slate-600">Countries<div className="mt-1"><CountryPicker value={nf.countries} onChange={(c) => setNf({ ...nf, countries: c })} /></div></div>
            <button onClick={() => wrap(async () => { const id = await createPlan({ name: nf.name || "Untitled plan", nights: nf.nights, countries: nf.countries, halal: nf.halal }); router.push(`/constructor?plan=${id}`); })} disabled={busy} className="mt-3 rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Create &amp; build</button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-3 py-2 text-xs text-slate-500">{plans.length} draft programmes</div>
            <table className="w-full text-sm">
              <tbody>
                {plans.map((p) => (
                  <tr key={p.id} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => router.push(`/constructor?plan=${p.id}`)}>
                    <td className="px-3 py-2 font-semibold text-[#1b2c46]">{p.name}</td>
                    <td className="text-xs text-slate-500">{draftSummary(p)}</td>
                    <td className="px-3 py-2 text-right">
                      {/* ROUTE-LIGHTENING A — row-unique href into the QUOTE BUILDER (fourteen queries).
                          The single "Use in a quotation" button on the editor below keeps its prefetch:
                          it is one link, not one per row. Same rule as the /holds board (S3e-6). */}
                      <Link href={constructorQuoteHref(p.id)} prefetch={false} onClick={(e) => e.stopPropagation()} aria-label={`Use "${p.name}" in a quotation`} className="mr-3 rounded border border-[#16a9c7] bg-white px-2 py-0.5 text-xs font-semibold text-[#0c6f84] hover:bg-[#e6f7fb] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]">Use</Link>
                      <span className="text-[#0c6f84]">open ›</span>
                    </td>
                  </tr>
                ))}
                {plans.length === 0 && <tr><td className="px-3 py-6 text-center text-slate-400">No draft programmes yet — create one above.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    );
  }

  // ---- builder mode ----
  return <Builder lib={[...lib, ...TRANSFERS]} plan={plan} items={items} busy={busy} setBusy={setBusy} msg={msg} setMsg={setMsg} router={router} />;
}

function Builder({ lib, plan, items, busy, setBusy, msg, setMsg, router }: { lib: LibItem[]; plan: Plan; items: SrvItem[]; busy: boolean; setBusy: (b: boolean) => void; msg: string | null; setMsg: (s: string | null) => void; router: ReturnType<typeof useRouter> }) {
  const [name, setName] = useState(plan.name);
  const initialNights = plan.nights ?? nightsFromDateSpan(plan.start_date, plan.end_date) ?? 4;
  const [nights, setNights] = useState<number>(initialNights);
  const [countries, setCountries] = useState<string[]>(plan.countries ?? []);
  const [halal, setHalal] = useState<boolean>(!!plan.halal);
  const [list, setList] = useState<Local[]>(items.map((i) => ({ lid: i.id, dayNo: i.day_no, sourceKind: i.source_kind, sourceId: i.source_id, title: i.title, type: i.type, startMin: i.start_min, durationMin: i.duration_min, fee: Number(i.fee), currency: i.currency, city: i.city ?? "", closedDays: i.closed_days ?? [], note: i.note ?? "", origin: i.origin ?? "manual", autoHash: i.auto_hash ?? null })));
  const [dirty, setDirty] = useState(false);
  const [curDay, setCurDay] = useState(0);
  const tl = useRef<HTMLDivElement>(null);
  const maxItemDay = useMemo(() => list.reduce((m, i) => Math.max(m, i.dayNo ?? 1), 1), [list]);
  const days = useMemo(() => dayTabs(Math.max(daysFromNights(nights) ?? 1, maxItemDay, 1)), [nights, maxItemDay]);
  const safeCur = Math.min(Math.max(0, curDay), days.length - 1);
  const dayNo = safeCur + 1;
  const dayItems = list.filter((i) => i.dayNo === dayNo);
  const dayTimeline = dayItems.filter((i) => i.origin !== "auto"); // auto notes render in the strip, not the 06:00–20:00 grid
  const dayAutoNotes = dayItems.filter((i) => i.origin === "auto");
  // CORE-2C B3 — manual authoring of the two supplier-less content items (typical meals + programme notes).
  const [mealSel, setMealSel] = useState(""); const [mealCustom, setMealCustom] = useState("");
  const [noteSel, setNoteSel] = useState(""); const [noteCustom, setNoteCustom] = useState(""); const [noteCity, setNoteCity] = useState("");
  const [addMsg, setAddMsg] = useState<string | null>(null);
  const addDraftToDay = (d: { title: string; source_kind: string; type: string; source_id: null; fee: number; currency: string }) => {
    setList((xs) => [...xs, { lid: crypto.randomUUID(), dayNo, sourceKind: d.source_kind, sourceId: d.source_id, title: d.title, type: d.type, startMin: 12 * 60, durationMin: 30, fee: d.fee, currency: d.currency, city: "", closedDays: [], note: "" }]);
    setDirty(true); setAddMsg(null);
  };
  const addMeal = () => { const r = buildTypicalMeal(mealSel, mealCustom); if (!r.ok) { setAddMsg(r.error); return; } addDraftToDay(r.draft); setMealSel(""); setMealCustom(""); };
  const addNote = () => { const r = buildProgrammeNote(noteSel, { customText: noteCustom, city: noteCity }); if (!r.ok) { setAddMsg(r.error); return; } addDraftToDay(r.draft); setNoteSel(""); setNoteCustom(""); setNoteCity(""); };
  const asPI = (i: Local): PlanItem => ({ title: i.title!, type: i.type as PlanItem["type"], start_min: i.startMin || 0, duration_min: i.durationMin || 0, fee: i.fee || 0, closed_days: i.closedDays ?? [] });
  const bad = overlaps(dayTimeline.map(asPI));
  const warns = dayWarnings(dayTimeline.map(asPI), days[safeCur]?.wd ?? -1);

  // filters for library
  const [q, setQ] = useState(""); const [fType, setFType] = useState(""); const [fCity, setFCity] = useState("");
  const cities = useMemo(() => [...new Set(lib.map((l) => l.city).filter(Boolean))], [lib]);
  const libRows = lib.filter((l) => (!fType || l.type === fType) && (!fCity || l.city === fCity) && (!q || l.title.toLowerCase().includes(q.toLowerCase())));

  const dropAt = (e: React.DragEvent) => {
    e.preventDefault();
    const data = e.dataTransfer.getData("text/plain"); const [src, payload] = [data.slice(0, data.indexOf(":")), data.slice(data.indexOf(":") + 1)];
    const rect = tl.current!.getBoundingClientRect(); const y = e.clientY - rect.top;
    let t = H0 * 60 + Math.round((y / PXH) * 60 / 30) * 30; t = Math.max(H0 * 60, Math.min(H1 * 60 - 30, t));
    if (src === "lib") {
      const it = lib[Number(payload)]; if (!it) return;
      setList((xs) => [...xs, { lid: crypto.randomUUID(), dayNo, sourceKind: it.sourceKind, sourceId: it.sourceId, title: it.title, type: it.type, startMin: t, durationMin: it.durationMin, fee: it.fee, currency: it.currency, city: it.city, closedDays: it.closedDays, note: "" }]);
    } else if (src === "move") {
      setList((xs) => xs.map((x) => (x.lid === payload ? { ...x, startMin: t } : x)));
    }
    setDirty(true);
  };
  const del = (lid: string) => { setList((xs) => xs.filter((x) => x.lid !== lid)); setDirty(true); };
  // S4b — auto itinerary notes: build a full Constructor row for an inserted note; apply engine plans in place (stays dirty until Save).
  const makeAutoInserted = (pi: AutoNotePlanItemInput): Local => ({ lid: crypto.randomUUID(), durationMin: 0, closedDays: [], note: "", city: "", ...pi });
  const applyAutoNotes = (next: UiAutoNoteItem[]) => { setList(next as Local[]); setDirty(true); };

  async function save() {
    setBusy(true); setMsg(null);
    try {
      await updatePlan(plan.id, { name, nights, countries, halal });
      await savePlanItems(plan.id, list.map(({ lid: _lid, ...rest }) => rest));
      setDirty(false); setMsg("Saved ✓"); router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-5">
      <div className="mx-auto max-w-6xl space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/constructor" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700">← Drafts</Link>
          <input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} className={inp + " w-56 font-semibold"} />
          <label className="text-xs text-slate-500">nights<NumberField emptyAsZero min={NIGHTS_MIN} max={NIGHTS_MAX} value={nights} onChange={(v) => { setNights(v ?? 0); setDirty(true); }} className={inp + " ml-1 w-16"} /><span className="ml-1 text-[11px] text-slate-400">= {daysFromNights(nights) ?? "—"} days</span></label>
          <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={halal} onChange={(e) => { setHalal(e.target.checked); setDirty(true); }} /> halal</label>
          <div className="flex items-center gap-1 text-xs text-slate-500">countries<CountryPicker value={countries} onChange={(c) => { setCountries(c); setDirty(true); }} /></div>
          <div className="ml-auto flex gap-2">
            {dirty && <span className="self-center text-xs text-amber-600">unsaved</span>}
            {/* CORE-2B B2 — use this saved draft in the single Quote Builder (same tab). Disabled while
                there are unsaved edits so the imported programme always matches the persisted draft. */}
            {dirty
              ? <button type="button" disabled title="Save the draft first to use it in a quotation" className="self-center cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-400">Save changes first</button>
              : <Link href={constructorQuoteHref(plan.id)} className="rounded-lg border border-[#16a9c7] bg-white px-3 py-2 text-sm font-semibold text-[#0c6f84] hover:bg-[#e6f7fb] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]">Use in quotation &rarr;</Link>}
            <button onClick={save} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "…" : "Save draft"}</button>
            <button onClick={() => { if (confirm("Delete this draft?")) { setBusy(true); deletePlan(plan.id).then(() => router.push("/constructor")).catch((e) => { setMsg(String(e)); setBusy(false); }); } }} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">Delete</button>
          </div>
        </div>
        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        {/* S4b — auto itinerary notes (Overnight/Return) derived from the day cities; operator confirms. */}
        <AutoNotesPanel list={list} onList={applyAutoNotes} makeInserted={makeAutoInserted} />

        {/* day tabs (date-free — Day 1…N by nights) */}
        <div className="flex flex-wrap gap-1">
          {days.map((_, i) => (
            <button key={i} onClick={() => setCurDay(i)} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${i === safeCur ? "border-[#16a9c7] bg-[#16a9c7] text-white" : "border-slate-200 bg-white text-slate-600"}`}>
              Day {i + 1}
              <span className="ml-1 opacity-70">({list.filter((x) => x.dayNo === i + 1).length})</span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 lg:flex-row">
          {/* library */}
          <div className="lg:w-72 lg:flex-none">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 p-2 text-xs font-bold uppercase tracking-wide text-slate-500">Library</div>
              <div className="space-y-1 border-b border-slate-200 p-2">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Search…" className={inp + " w-full"} />
                <div className="flex gap-1">
                  <select value={fType} onChange={(e) => setFType(e.target.value)} className={inp + " w-full"}><option value="">Type: all</option><option value="museum">Museum</option><option value="activity">Activity</option><option value="meal">Meal</option><option value="transfer">Transfer</option></select>
                  <select value={fCity} onChange={(e) => setFCity(e.target.value)} className={inp + " w-full"}><option value="">City: all</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>
                </div>
              </div>
              <div className="max-h-[560px] space-y-1.5 overflow-auto p-2">
                {libRows.map((l) => {
                  const gi = lib.indexOf(l);
                  return (
                    <div key={gi} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", "lib:" + gi)} className="cursor-grab rounded-lg border border-slate-200 bg-white p-2 hover:border-[#16a9c7]">
                      <div className="flex items-center justify-between"><b className="text-xs text-[#1b2c46]">{l.title}</b></div>
                      <div className="mt-0.5 text-[10px] text-slate-500"><span className="rounded bg-slate-100 px-1 font-semibold">{l.type}</span> {l.city && `· ${l.city}`} · {l.durationMin ? `${l.durationMin}m` : <span className="text-red-600">no duration</span>} · {l.fee ? `${l.fee} ${l.currency}` : <span className="text-amber-600">$0</span>}{(l.closedDays?.length ?? 0) > 0 && ` · closed ${l.closedDays.map((d) => WD[d]).join("/")}`}</div>
                    </div>
                  );
                })}
                {libRows.length === 0 && <div className="p-3 text-center text-xs text-slate-400">No items match.</div>}
              </div>
            </div>
            <p className="mt-1 text-[10px] text-slate-400">Drag a card onto the day timeline →</p>
            {/* CORE-2C B3 — manual sales content: typical meals + programme notes (no supplier, no price) */}
            <div className="mt-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Add sales content · Day {dayNo}</div>
              <div className="mb-2">
                <div className="mb-0.5 text-[11px] font-semibold text-slate-500">Typical meal</div>
                <div className="flex gap-1">
                  <select value={mealSel} onChange={(e) => setMealSel(e.target.value)} className={inp + " min-w-0 flex-1 text-xs"} aria-label="Typical meal preset">
                    <option value="">Preset…</option>
                    {mealPickerOptions().map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                    <option value={CUSTOM_CHOICE}>Custom…</option>
                  </select>
                  <button type="button" onClick={addMeal} disabled={!mealSel} className="shrink-0 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-40">Add</button>
                </div>
                {mealSel === CUSTOM_CHOICE && <input value={mealCustom} onChange={(e) => setMealCustom(e.target.value)} placeholder="e.g. Street food tasting" className={inp + " mt-1 w-full text-xs"} aria-label="Custom meal text" />}
                <p className="mt-0.5 text-[10px] text-slate-400">Typical meal — no real restaurant, no price.</p>
              </div>
              <div>
                <div className="mb-0.5 text-[11px] font-semibold text-slate-500">Programme note</div>
                <div className="flex gap-1">
                  <select value={noteSel} onChange={(e) => setNoteSel(e.target.value)} className={inp + " min-w-0 flex-1 text-xs"} aria-label="Programme note preset">
                    <option value="">Preset…</option>
                    {notePickerOptions().map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                    <option value={CUSTOM_CHOICE}>Custom…</option>
                  </select>
                  <button type="button" onClick={addNote} disabled={!noteSel} className="shrink-0 rounded border border-teal-300 bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-40">Add</button>
                </div>
                {noteSel === CUSTOM_CHOICE && <input value={noteCustom} onChange={(e) => setNoteCustom(e.target.value)} placeholder="e.g. Return to Baku by coach" className={inp + " mt-1 w-full text-xs"} aria-label="Custom note text" />}
                {notePresetNeedsCity(noteSel) && <input value={noteCity} onChange={(e) => setNoteCity(e.target.value)} placeholder="City (e.g. Baku)" className={inp + " mt-1 w-full text-xs"} aria-label="City for note" />}
                <p className="mt-0.5 text-[10px] text-slate-400">Narrative line — no supplier, no price.</p>
              </div>
              {addMsg && <div className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800" role="alert">{addMsg}</div>}
            </div>
          </div>

          {/* timeline + checks */}
          <div className="flex flex-1 flex-col gap-3 sm:flex-row">
            <div className="flex-1 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <div ref={tl} onDragOver={(e) => e.preventDefault()} onDrop={dropAt} className="relative rounded-lg border border-slate-200" style={{ height: (H1 - H0) * PXH, backgroundImage: "repeating-linear-gradient(to bottom,#fff 0,#fff 43px,#f3f5f9 43px,#f3f5f9 44px)" }}>
                {Array.from({ length: H1 - H0 + 1 }, (_, k) => H0 + k).map((h) => (
                  <div key={h} className="absolute left-0 w-12 pr-1 text-right text-[10px] tabular-nums text-slate-400" style={{ top: (h - H0) * PXH - 6 }}>{String(h).padStart(2, "0")}:00</div>
                ))}
                {dayTimeline.map((p) => {
                  const it = asPI(p); const top = (p.startMin! - H0 * 60) / 60 * PXH; const ht = Math.max(40, (p.durationMin! / 60) * PXH - 3);
                  const closed = (p.closedDays ?? []).includes(days[safeCur]?.wd ?? -1); const isBad = bad.has(dayTimeline.indexOf(p)) || closed;
                  const kindLabel = isSemanticContent(p) ? itemDisplayKind(p).label : null; // AQA-025 — semantic text label (never colour-only)
                  return (
                    <div key={p.lid} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", "move:" + p.lid)}
                      className={`absolute rounded-lg border-l-[3px] px-2 py-1 text-[11px] shadow-sm ${TYPE_COLOR[p.type as string] ?? "border-slate-400 bg-slate-50"} ${isBad ? "outline outline-2 outline-red-500" : ""}`}
                      style={{ left: 54, right: 8, top, height: ht, overflow: "hidden", cursor: "grab" }}>
                      <span onClick={() => del(p.lid)} className="absolute right-1 top-0.5 cursor-pointer font-bold text-slate-400 hover:text-red-600" role="button" aria-label="Remove item">✕</span>
                      <b className="block break-words pr-4 leading-tight">{p.title}</b>
                      <div className="flex items-baseline justify-between gap-1 text-[10px] text-slate-500">
                        <span className="truncate">{fmtMin(it.start_min)}–{fmtMin(it.start_min + it.duration_min)} · {it.duration_min}m{closed && <span className="font-bold text-red-600"> · CLOSED {WD[days[safeCur]?.wd ?? 0]}</span>}</span>
                        {kindLabel && <span className="shrink-0 font-semibold uppercase tracking-wide text-slate-400">{kindLabel}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
              {dayAutoNotes.length > 0 && (
                <div className="mt-2 rounded-lg border border-teal-200 bg-teal-50/50 p-2">
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-teal-700">Auto notes · Day {dayNo}</div>
                  <ul className="space-y-1">
                    {dayAutoNotes.map((p) => {
                      const edited = !isUneditedAuto(p);
                      return (
                        <li key={p.lid} className="flex items-center gap-1.5 text-xs">
                          <span className={`rounded px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white ${edited ? "bg-amber-500" : "bg-teal-600"}`}>{edited ? "auto·edited" : "auto"}</span>
                          <span className="flex-1 truncate text-slate-700">{p.title}</span>
                          <span onClick={() => del(p.lid)} className="cursor-pointer font-bold text-slate-400 hover:text-red-600" role="button" aria-label="Remove auto note">✕</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
            <div className="sm:w-56 sm:flex-none">
              <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Checks · Day {dayNo}{days[safeCur]?.date ? ` (${WD[days[safeCur].wd]})` : ""}</div>
                {warns.length === 0 ? <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs text-emerald-700">✓ No conflicts on this day.</div>
                  : <div className="space-y-1.5">{warns.map((w, i) => <div key={i} className={`rounded-lg px-2 py-1.5 text-[11px] ${w.startsWith("⛔") ? "border border-red-200 bg-red-50 text-red-700" : "border border-amber-200 bg-amber-50 text-amber-800"}`}>{w}</div>)}</div>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
