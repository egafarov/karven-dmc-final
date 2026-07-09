"use client";

// P2-CORE-1 — Group lifecycle / truth panel on the reservation card.
// Shows quoted tier (only if explicitly selected — NEVER the first quote tier),
// expected/actual pax, held rooms + append-only adjustment log, rooming status,
// room mix counts and sales stage. Operational data only — no money values.

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ROOM_MIX_KEYS, ROOM_MIX_LABEL, ROOMING_STATUSES, ROOMING_LABEL,
  SALES_STAGES, SALES_STAGE_LABEL, coerceRoomMix, roomMixTotal, coerceBlockLog,
  durationLabel, PAX_NOT_SELECTED, type RoomMix, type TierOption,
} from "@/lib/reservation/truth";
import { updateReservationTruth } from "../truthActions";

export type TruthData = {
  selected_tier_label: string | null;
  selected_tier_pax: number | null;
  selected_tier_foc: number | null;
  expected_pax: number | null;
  expected_foc: number | null;
  expected_pax_note: string | null;
  rooming_status: string;
  actual_pax: number | null;
  actual_foc: number | null;
  room_mix: unknown;
  held_rooms_summary: string | null;
  block_log: unknown;
  released_rooms_note: string | null;
  sales_stage: string;
  start_date: string | null;
  end_date: string | null;
};

const inp = "rounded border border-slate-300 px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none";
const lbl = "text-[11px] font-semibold uppercase tracking-wide text-slate-500";

const numOrEmpty = (v: number | null) => (v === null || v === undefined ? "" : String(v));
const parseIntField = (v: string): number | null => (v.trim() === "" ? null : Number(v));

export default function TruthPanel({ reservationId, t, tierOptions, editable }: {
  reservationId: string; t: TruthData; tierOptions: TierOption[]; editable: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [tierIdx, setTierIdx] = useState<string>(() => {
    if (!t.selected_tier_label) return "";
    const hit = tierOptions.find((o) => o.label === t.selected_tier_label);
    return hit ? String(hit.index) : "";
  });
  const [expPax, setExpPax] = useState(numOrEmpty(t.expected_pax));
  const [expFoc, setExpFoc] = useState(numOrEmpty(t.expected_foc));
  const [expNote, setExpNote] = useState(t.expected_pax_note ?? "");
  const [stage, setStage] = useState(t.sales_stage);
  const [held, setHeld] = useState(t.held_rooms_summary ?? "");
  const [rooming, setRooming] = useState(t.rooming_status);
  const [actPax, setActPax] = useState(numOrEmpty(t.actual_pax));
  const [actFoc, setActFoc] = useState(numOrEmpty(t.actual_foc));
  const [mix, setMix] = useState<RoomMix>(() => { try { return coerceRoomMix(t.room_mix); } catch { return coerceRoomMix({}); } });
  const [released, setReleased] = useState(t.released_rooms_note ?? "");
  const [endDate, setEndDate] = useState(t.end_date ?? "");
  const [blockNote, setBlockNote] = useState("");

  const log = coerceBlockLog(t.block_log);

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const sel = tierIdx === "" ? null : tierOptions.find((o) => String(o.index) === tierIdx) ?? null;
      await updateReservationTruth(reservationId, {
        selected_tier_label: sel ? sel.label : null,
        selected_tier_pax: sel ? sel.pax : null,
        selected_tier_foc: sel ? sel.foc : null,
        expected_pax: parseIntField(expPax),
        expected_foc: parseIntField(expFoc),
        expected_pax_note: expNote,
        sales_stage: stage,
        held_rooms_summary: held,
        rooming_status: rooming,
        actual_pax: parseIntField(actPax),
        actual_foc: parseIntField(actFoc),
        room_mix: mix,
        released_rooms_note: released,
        end_date: endDate,
      }, blockNote);
      setBlockNote("");
      setMsg("Saved.");
      router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  const quotedTier = t.selected_tier_label ? `${t.selected_tier_label}` : PAX_NOT_SELECTED;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Group lifecycle">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Group lifecycle</h2>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
          {SALES_STAGE_LABEL[stage as keyof typeof SALES_STAGE_LABEL] ?? stage} · Rooming: {ROOMING_LABEL[rooming as keyof typeof ROOMING_LABEL] ?? rooming}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <div>
          <div className={lbl}>Quoted tier (optional)</div>
          {editable ? (
            <select value={tierIdx} onChange={(e) => setTierIdx(e.target.value)} className={inp + " w-full"} aria-label="Quoted tier">
              <option value="">{PAX_NOT_SELECTED}</option>
              {tierOptions.map((o) => <option key={o.index} value={o.index}>{o.label}</option>)}
            </select>
          ) : <div className="text-sm font-semibold text-[#1b2c46]">{quotedTier}</div>}
        </div>
        <div>
          <div className={lbl}>Expected pax / FOC</div>
          <div className="flex gap-1">
            <input value={expPax} onChange={(e) => setExpPax(e.target.value)} disabled={!editable || busy} inputMode="numeric" placeholder="—" className={inp + " w-16 text-right"} aria-label="Expected pax" />
            <input value={expFoc} onChange={(e) => setExpFoc(e.target.value)} disabled={!editable || busy} inputMode="numeric" placeholder="FOC" className={inp + " w-14 text-right"} aria-label="Expected FOC" />
          </div>
        </div>
        <div>
          <div className={lbl}>Sales stage</div>
          <select value={stage} onChange={(e) => setStage(e.target.value)} disabled={!editable || busy} className={inp + " w-full"} aria-label="Sales stage">
            {SALES_STAGES.map((s) => <option key={s} value={s}>{SALES_STAGE_LABEL[s]}</option>)}
          </select>
        </div>
        <div>
          <div className={lbl}>Tour end date · duration</div>
          <div className="flex items-center gap-2">
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} disabled={!editable || busy} className={inp} aria-label="Tour end date" />
            <span className="whitespace-nowrap text-sm font-semibold text-[#1b2c46]">{durationLabel(t.start_date, endDate || null)}</span>
          </div>
        </div>

        <div className="col-span-2">
          <div className={lbl}>Expected pax note</div>
          <input value={expNote} onChange={(e) => setExpNote(e.target.value)} disabled={!editable || busy} placeholder='e.g. "partner aims 35, min 30"' className={inp + " w-full"} aria-label="Expected pax note" />
        </div>
        <div className="col-span-2">
          <div className={lbl}>Held rooms</div>
          <input value={held} onChange={(e) => setHeld(e.target.value)} disabled={!editable || busy} placeholder="e.g. 20 TWN · Hilton Baku 17–20 Jul" className={inp + " w-full"} aria-label="Held rooms summary" />
        </div>

        <div>
          <div className={lbl}>Rooming status</div>
          <select value={rooming} onChange={(e) => setRooming(e.target.value)} disabled={!editable || busy} className={inp + " w-full"} aria-label="Rooming status">
            {ROOMING_STATUSES.map((s) => <option key={s} value={s}>{ROOMING_LABEL[s]}</option>)}
          </select>
        </div>
        <div>
          <div className={lbl}>Actual pax / FOC</div>
          <div className="flex gap-1">
            <input value={actPax} onChange={(e) => setActPax(e.target.value)} disabled={!editable || busy} inputMode="numeric" placeholder="—" className={inp + " w-16 text-right"} aria-label="Actual pax" />
            <input value={actFoc} onChange={(e) => setActFoc(e.target.value)} disabled={!editable || busy} inputMode="numeric" placeholder="FOC" className={inp + " w-14 text-right"} aria-label="Actual FOC" />
          </div>
        </div>
        <div className="col-span-2">
          <div className={lbl}>Actual room mix {roomMixTotal(mix) > 0 ? `· ${roomMixTotal(mix)} rooms` : ""}</div>
          <div className="flex flex-wrap gap-2">
            {ROOM_MIX_KEYS.map((k) => (
              <label key={k} className="flex items-center gap-1 text-xs text-slate-600">
                {ROOM_MIX_LABEL[k]}
                <input value={mix[k] === 0 ? "" : String(mix[k])} placeholder="0"
                  onChange={(e) => { const v = e.target.value.trim(); setMix({ ...mix, [k]: v === "" ? 0 : Math.max(0, Math.floor(Number(v) || 0)) }); }}
                  disabled={!editable || busy} inputMode="numeric"
                  className={inp + " w-12 text-right"} aria-label={`Room mix ${ROOM_MIX_LABEL[k]}`} />
              </label>
            ))}
          </div>
        </div>

        <div className="col-span-2">
          <div className={lbl}>Released rooms note</div>
          <input value={released} onChange={(e) => setReleased(e.target.value)} disabled={!editable || busy} placeholder="e.g. released 4 TWN back to hotel on 05 Aug" className={inp + " w-full"} aria-label="Released rooms note" />
        </div>
        <div className="col-span-2">
          <div className={lbl}>Add block adjustment note</div>
          <input value={blockNote} onChange={(e) => setBlockNote(e.target.value)} disabled={!editable || busy} placeholder='appends to the log, e.g. "partner asked +5 TWN"' className={inp + " w-full"} aria-label="Block adjustment note" />
        </div>
      </div>

      {log.length > 0 && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3">
          <div className={lbl}>Block adjustment log</div>
          <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
            {log.slice().reverse().map((e, i) => (
              <li key={i}><span className="font-mono text-slate-400">{e.at.slice(0, 10)}</span> · {e.by}: {e.note}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        {editable && (
          <button onClick={save} disabled={busy}
            className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
            {busy ? "Saving…" : "Save lifecycle"}
          </button>
        )}
        {msg && <span className="text-sm text-slate-600">{msg}</span>}
      </div>
    </section>
  );
}
