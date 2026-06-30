"use client";

import { useState, useRef, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import { overlaps, dayWarnings, fmtMin, type PlanItem } from "@/lib/constructor/conflicts";
import { createPlan, updatePlan, deletePlan, savePlanItems, type PlanItemInput } from "./actions";

export type LibItem = { sourceKind: "landmark" | "restaurant" | "custom"; sourceId: string | null; title: string; type: "museum" | "activity" | "meal" | "transfer"; durationMin: number; fee: number; currency: string; city: string; closedDays: number[] };
type Plan = { id: string; name: string; start_date: string | null; end_date: string | null; updated_at?: string };
type SrvItem = { id: string; day_no: number; source_kind: string; source_id: string | null; title: string; type: string; start_min: number; duration_min: number; fee: number; currency: string; city: string | null; closed_days: number[]; note: string | null };
type Local = { lid: string } & PlanItemInput;

const H0 = 6, H1 = 20, PXH = 44; // 06:00–20:00 timeline
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TRANSFERS: LibItem[] = [
  { sourceKind: "custom", sourceId: null, title: "Airport → hotel transfer", type: "transfer", durationMin: 45, fee: 0, currency: "USD", city: "", closedDays: [] },
  { sourceKind: "custom", sourceId: null, title: "City transfer", type: "transfer", durationMin: 30, fee: 0, currency: "USD", city: "", closedDays: [] },
];
const TYPE_COLOR: Record<string, string> = { museum: "border-purple-400 bg-purple-50", activity: "border-sky-400 bg-sky-50", meal: "border-amber-400 bg-amber-50", transfer: "border-slate-400 bg-slate-50" };

const genDays = (a: string | null, b: string | null): { date: string | null; wd: number }[] => {
  if (!a || !b) return [{ date: null, wd: -1 }];
  const out: { date: string; wd: number }[] = []; let d = new Date(a + "T00:00:00Z"); const e = new Date(b + "T00:00:00Z");
  for (let n = 0; d <= e && n < 30; n++) { out.push({ date: d.toISOString().slice(0, 10), wd: d.getUTCDay() }); d = new Date(d.getTime() + 86_400_000); }
  return out.length ? out : [{ date: null, wd: -1 }];
};

export default function ConstructorClient({ plans, lib, plan, items }: { plans: Plan[]; lib: LibItem[]; plan: Plan | null; items: SrvItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  async function wrap(fn: () => Promise<unknown>) { setBusy(true); setMsg(null); try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } }

  // ---- list mode ----
  const [nf, setNf] = useState({ name: "", startDate: "", endDate: "" });
  if (!plan) {
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-4xl space-y-4">
          <div><Link href="/dashboard" className="text-xs text-slate-500 hover:underline">← Dashboard</Link>
            <h1 className="text-xl font-bold text-[#1b2c46]">Itinerary Constructor</h1>
            <p className="text-sm text-slate-500">Drag activities from the catalogue library onto each day&apos;s timeline. Duration sets the block height; conflicts (overlaps, closed-day) are flagged live.</p></div>
          {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
          <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">New plan</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs text-slate-600">Name<input value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} className={inp + " w-full"} placeholder="e.g. AZ 4N classic" /></label>
              <label className="text-xs text-slate-600">Arrival<input type="date" value={nf.startDate} onChange={(e) => setNf({ ...nf, startDate: e.target.value })} className={inp + " w-full"} /></label>
              <label className="text-xs text-slate-600">Departure<input type="date" value={nf.endDate} onChange={(e) => setNf({ ...nf, endDate: e.target.value })} className={inp + " w-full"} /></label>
            </div>
            <button onClick={() => wrap(async () => { const id = await createPlan({ name: nf.name || "Untitled plan", startDate: nf.startDate || null, endDate: nf.endDate || null }); router.push(`/constructor?plan=${id}`); })} disabled={busy} className="mt-3 rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Create &amp; build</button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-3 py-2 text-xs text-slate-500">{plans.length} plans</div>
            <table className="w-full text-sm">
              <tbody>
                {plans.map((p) => (
                  <tr key={p.id} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => router.push(`/constructor?plan=${p.id}`)}>
                    <td className="px-3 py-2 font-semibold text-[#1b2c46]">{p.name}</td>
                    <td className="text-xs text-slate-500">{p.start_date ?? "—"} → {p.end_date ?? "—"}</td>
                    <td className="px-3 text-right text-[#0c6f84]">open ›</td>
                  </tr>
                ))}
                {plans.length === 0 && <tr><td className="px-3 py-6 text-center text-slate-400">No plans yet — create one above.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    );
  }

  // ---- builder mode ----
  return <Builder plans={plans} lib={[...lib, ...TRANSFERS]} plan={plan} items={items} busy={busy} setBusy={setBusy} msg={msg} setMsg={setMsg} router={router} />;
}

function Builder({ lib, plan, items, busy, setBusy, msg, setMsg, router }: { plans: Plan[]; lib: LibItem[]; plan: Plan; items: SrvItem[]; busy: boolean; setBusy: (b: boolean) => void; msg: string | null; setMsg: (s: string | null) => void; router: ReturnType<typeof useRouter> }) {
  const [name, setName] = useState(plan.name);
  const [start, setStart] = useState(plan.start_date ?? "");
  const [end, setEnd] = useState(plan.end_date ?? "");
  const days = useMemo(() => genDays(start || null, end || null), [start, end]);
  const [curDay, setCurDay] = useState(0);
  const [list, setList] = useState<Local[]>(items.map((i) => ({ lid: i.id, dayNo: i.day_no, sourceKind: i.source_kind, sourceId: i.source_id, title: i.title, type: i.type, startMin: i.start_min, durationMin: i.duration_min, fee: Number(i.fee), currency: i.currency, city: i.city ?? "", closedDays: i.closed_days ?? [], note: i.note ?? "" })));
  const [dirty, setDirty] = useState(false);
  const tl = useRef<HTMLDivElement>(null);

  const dayNo = curDay + 1;
  const dayItems = list.filter((i) => i.dayNo === dayNo);
  const asPI = (i: Local): PlanItem => ({ title: i.title!, type: i.type as PlanItem["type"], start_min: i.startMin || 0, duration_min: i.durationMin || 0, fee: i.fee || 0, closed_days: i.closedDays ?? [] });
  const bad = overlaps(dayItems.map(asPI));
  const warns = dayWarnings(dayItems.map(asPI), days[curDay]?.wd ?? -1);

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

  async function save() {
    setBusy(true); setMsg(null);
    try {
      if (name !== plan.name || start !== (plan.start_date ?? "") || end !== (plan.end_date ?? "")) await updatePlan(plan.id, { name, startDate: start || null, endDate: end || null });
      await savePlanItems(plan.id, list.map(({ lid: _lid, ...rest }) => rest));
      setDirty(false); setMsg("Saved ✓"); router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-5">
      <div className="mx-auto max-w-6xl space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/constructor" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700">← Plans</Link>
          <input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} className={inp + " w-56 font-semibold"} />
          <label className="text-xs text-slate-500">in<input type="date" value={start} onChange={(e) => { setStart(e.target.value); setDirty(true); }} className={inp + " ml-1"} /></label>
          <label className="text-xs text-slate-500">out<input type="date" value={end} onChange={(e) => { setEnd(e.target.value); setDirty(true); }} className={inp + " ml-1"} /></label>
          <div className="ml-auto flex gap-2">
            {dirty && <span className="self-center text-xs text-amber-600">unsaved</span>}
            <button onClick={save} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "…" : "Save plan"}</button>
            <button onClick={() => { if (confirm("Delete this plan?")) { setBusy(true); deletePlan(plan.id).then(() => router.push("/constructor")).catch((e) => { setMsg(String(e)); setBusy(false); }); } }} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">Delete</button>
          </div>
        </div>
        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        {/* day tabs */}
        <div className="flex flex-wrap gap-1">
          {days.map((d, i) => (
            <button key={i} onClick={() => setCurDay(i)} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${i === curDay ? "border-[#16a9c7] bg-[#16a9c7] text-white" : "border-slate-200 bg-white text-slate-600"}`}>
              {d.date ? <><span className="block text-[9px] opacity-80">{WD[d.wd]} {d.date.slice(8)}/{d.date.slice(5, 7)}</span>Day {i + 1}</> : `Day ${i + 1}`}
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
          </div>

          {/* timeline + checks */}
          <div className="flex flex-1 flex-col gap-3 sm:flex-row">
            <div className="flex-1 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <div ref={tl} onDragOver={(e) => e.preventDefault()} onDrop={dropAt} className="relative rounded-lg border border-slate-200" style={{ height: (H1 - H0) * PXH, backgroundImage: "repeating-linear-gradient(to bottom,#fff 0,#fff 43px,#f3f5f9 43px,#f3f5f9 44px)" }}>
                {Array.from({ length: H1 - H0 + 1 }, (_, k) => H0 + k).map((h) => (
                  <div key={h} className="absolute left-0 w-12 pr-1 text-right text-[10px] tabular-nums text-slate-400" style={{ top: (h - H0) * PXH - 6 }}>{String(h).padStart(2, "0")}:00</div>
                ))}
                {dayItems.map((p) => {
                  const it = asPI(p); const top = (p.startMin! - H0 * 60) / 60 * PXH; const ht = Math.max(22, (p.durationMin! / 60) * PXH - 3);
                  const closed = (p.closedDays ?? []).includes(days[curDay]?.wd ?? -1); const isBad = bad.has(dayItems.indexOf(p)) || closed;
                  return (
                    <div key={p.lid} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", "move:" + p.lid)}
                      className={`absolute rounded-lg border-l-[3px] px-2 py-1 text-[11px] shadow-sm ${TYPE_COLOR[p.type as string] ?? "border-slate-400 bg-slate-50"} ${isBad ? "outline outline-2 outline-red-500" : ""}`}
                      style={{ left: 54, right: 8, top, height: ht, overflow: "hidden", cursor: "grab" }}>
                      <span onClick={() => del(p.lid)} className="absolute right-1 top-0.5 cursor-pointer font-bold text-slate-400 hover:text-red-600">✕</span>
                      <b>{p.title}</b>
                      <div className="text-[10px] text-slate-500">{fmtMin(it.start_min)}–{fmtMin(it.start_min + it.duration_min)} · {it.duration_min}m{closed && <span className="font-bold text-red-600"> · CLOSED {WD[days[curDay]?.wd ?? 0]}</span>}</div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="sm:w-56 sm:flex-none">
              <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Checks · Day {dayNo}{days[curDay]?.date ? ` (${WD[days[curDay].wd]})` : ""}</div>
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
