"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addReservationNote, deleteReservationNote } from "../noteActions";
import { OPERATIONAL_TIME_ZONE } from "@/lib/time/operationalDay";

export type NoteRow = { id: string; body: string; visibility: string; created_at: string; author_name: string; office_code: string | null; own: boolean };
export type AuditRow = { id: string; action: string; table_name: string; created_at: string; actor_name: string; reason: string | null };

const VIS_LABEL: Record<string, string> = { private: "Private (me)", office: "My office", shared: "All offices on this tour" };
const VIS_BADGE: Record<string, string> = { private: "bg-zinc-100 text-zinc-600", office: "bg-sky-100 text-sky-700", shared: "bg-emerald-100 text-emerald-700" };
// TIMESTAMP FORMATTING - the zone is EXPLICIT, and that is the whole point.
//
// This is a "use client" component, so every note and audit row is formatted TWICE for a fresh
// load: once on the server into the HTML, then again in the browser to hydrate. Without a
// `timeZone` option, `toLocaleString` uses whatever zone the MACHINE is in - UTC on the server,
// Asia/Baku in the operator's browser. The same instant then renders as two different strings
// (10:04 vs 14:04), which is a text hydration mismatch: React #418.
//
// It was measured on production R-260723-FB4A, which has exactly one note and rendered exactly
// one timestamp; control R-260729-136D has no notes, rendered none, and was clean on the same
// build. One formatted timestamp was the whole difference.
//
// Asia/Baku, not UTC: the operator already reads these in Baku time, so pinning the zone keeps
// the visible meaning and makes the SERVER agree with the browser instead of the other way
// round. Same constant the operational-day helper uses, so there is one source of truth.
const dt = (s: string) =>
  new Date(s).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    timeZone: OPERATIONAL_TIME_ZONE,
  });
const ACTION_LABEL: Record<string, string> = { INSERT: "created", UPDATE: "updated", DELETE: "removed" };

export default function NotesActivity({ reservationId, notes, audit, canSeeAudit, canDeleteAny }: {
  reservationId: string; notes: NoteRow[]; audit: AuditRow[]; canSeeAudit: boolean; canDeleteAny: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"notes" | "activity">("notes");
  const [body, setBody] = useState("");
  const [vis, setVis] = useState("office");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function add() {
    if (!body.trim()) return;
    setBusy(true); setMsg(null);
    try { await addReservationNote(reservationId, body, vis); setBody(""); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function del(id: string) {
    setBusy(true); setMsg(null);
    try { await deleteReservationNote(id, reservationId); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={() => setTab("notes")} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === "notes" ? "bg-[#1b2c46] text-white" : "border border-slate-300 text-slate-700 hover:border-[#16a9c7]"}`}>Notes</button>
        {canSeeAudit && <button onClick={() => setTab("activity")} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === "activity" ? "bg-[#1b2c46] text-white" : "border border-slate-300 text-slate-700 hover:border-[#16a9c7]"}`}>Activity log</button>}
      </div>

      {msg && <div className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</div>}

      {tab === "notes" ? (
        <>
          <div className="mb-3 rounded-xl border border-slate-200 p-3">
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} placeholder="Add an internal note…"
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-[#16a9c7] focus:outline-none" />
            <div className="mt-2 flex items-center gap-2">
              <label className="text-xs text-slate-500">Visibility</label>
              <select value={vis} onChange={(e) => setVis(e.target.value)} className="rounded border border-slate-300 px-2 py-1 text-sm text-slate-700 focus:border-[#16a9c7] focus:outline-none">
                {Object.entries(VIS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <button onClick={add} disabled={busy || !body.trim()} className="ml-auto rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Add note</button>
            </div>
          </div>
          <ul className="space-y-2">
            {notes.map((n) => (
              <li key={n.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <div className="mb-1 flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">{n.author_name}</span>
                  {n.office_code && <span className="text-slate-400">· {n.office_code}</span>}
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${VIS_BADGE[n.visibility] ?? "bg-slate-100 text-slate-600"}`}>{VIS_LABEL[n.visibility] ?? n.visibility}</span>
                  <span className="ml-auto">{dt(n.created_at)}</span>
                  {(n.own || canDeleteAny) && <button onClick={() => del(n.id)} disabled={busy} className="text-slate-400 hover:text-red-600">✕</button>}
                </div>
                <div className="whitespace-pre-wrap text-sm text-slate-800">{n.body}</div>
              </li>
            ))}
            {notes.length === 0 && <li className="py-4 text-center text-sm text-slate-400">No notes yet.</li>}
          </ul>
        </>
      ) : (
        <ul className="divide-y divide-slate-100">
          {audit.map((a) => (
            <li key={a.id} className="flex items-start gap-2 py-2 text-sm">
              <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${a.action === "DELETE" ? "bg-red-100 text-red-700" : a.action === "INSERT" ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700"}`}>{ACTION_LABEL[a.action] ?? a.action}</span>
              <div className="flex-1">
                <span className="text-slate-700">{a.table_name.replace(/_/g, " ")}</span>
                {a.reason && <span className="text-slate-500"> — {a.reason}</span>}
                <div className="text-xs text-slate-400">{a.actor_name} · {dt(a.created_at)}</div>
              </div>
            </li>
          ))}
          {audit.length === 0 && <li className="py-4 text-center text-sm text-slate-400">No recorded activity for this reservation yet.</li>}
        </ul>
      )}
    </section>
  );
}
