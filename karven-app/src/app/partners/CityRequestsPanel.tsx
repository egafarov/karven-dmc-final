"use client";
// S1 / LEG-001 — governed approval view for pending city requests. Rendered on /partners
// for Admin (tenant-global) and Master (own office tree). Approve links-or-creates the
// canonical City (DEFINER RPC enforces the role matrix server-side; Finance/Supervisor/
// Regular are always rejected there regardless of what the UI shows). Reject REQUIRES a
// meaningful reason (trimmed, 1–300 chars) — the UI blocks empty input with a clear
// message and the 0069 RPC + durable CHECKs stay authoritative. Pending rows are visibly
// pending — never canonical.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { countryName } from "@/lib/geo/countries";
import { approveCityRequest, rejectCityRequest } from "./actions";

export interface CityRequestRow {
  id: string; countryCode: string; requestedName: string; officeName: string; requestedByName: string; createdAt: string;
}

export default function CityRequestsPanel({ rows }: { rows: CityRequestRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  if (rows.length === 0) return null;

  const run = async (fn: () => Promise<unknown>, id: string) => {
    setBusy(id); setMsg(null);
    try { await fn(); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); setRejecting(null); setReason(""); }
  };

  return (
    <section className="rounded-2xl border border-amber-300 bg-white p-5 shadow-sm">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">City requests pending approval ({rows.length})</h2>
      <p className="mb-3 text-xs text-slate-500">Approval creates (or links) a canonical city under the request&apos;s country. Admin approves tenant-wide; Master approves requests from their office tree.</p>
      {msg && <div className="mb-2 text-xs text-red-600">{msg}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
            <th className="py-1.5" scope="col">City</th><th scope="col">Country</th><th scope="col">Office</th><th scope="col">Requested by</th><th scope="col">Date</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 text-slate-800">
                <td className="py-1.5 font-medium">{r.requestedName}</td>
                <td>{countryName(r.countryCode)} <span className="text-xs text-slate-400">{r.countryCode}</span></td>
                <td className="text-xs">{r.officeName}</td>
                <td className="text-xs">{r.requestedByName}</td>
                <td className="text-xs text-slate-500">{r.createdAt.slice(0, 10)}</td>
                <td className="whitespace-nowrap text-right">
                  {rejecting !== r.id && (<>
                    <button type="button" disabled={busy === r.id} onClick={() => run(() => approveCityRequest(r.id), r.id)}
                      className="mr-1 rounded bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">Approve</button>
                    <button type="button" disabled={busy === r.id} onClick={() => { setRejecting(r.id); setReason(""); }}
                      className="rounded border border-red-200 px-2 py-0.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">Reject</button>
                  </>)}
                  {rejecting === r.id && (
                    <span className="inline-flex flex-wrap items-center gap-1">
                      <span className="inline-flex flex-col items-start gap-0.5">
                        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason (required)"
                          aria-label={`Rejection reason for ${r.requestedName}`} aria-required="true"
                          className="w-44 rounded border border-slate-300 px-1.5 py-0.5 text-xs focus:border-[#16a9c7] focus:outline-none" />
                        {reason.trim() === "" && <span className="text-[10px] text-red-600">A rejection reason is required (1–300 characters).</span>}
                      </span>
                      <button type="button" disabled={busy === r.id || reason.trim() === ""}
                        onClick={() => run(() => rejectCityRequest(r.id, reason.trim()), r.id)}
                        className="rounded bg-red-600 px-2 py-0.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50">Confirm reject</button>
                      <button type="button" disabled={busy === r.id} onClick={() => setRejecting(null)}
                        className="rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-600">Cancel</button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
