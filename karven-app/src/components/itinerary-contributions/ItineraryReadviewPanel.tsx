/**
 * F5.4 — participant's WHOLE-ITINERARY read-only panel. Presentational:
 * props in, JSX out — no data fetching, no actions, no Supabase, no env.
 * Data flows exclusively from getItineraryReadview (bound in the connected
 * wrapper); this panel renders ONLY the parsed whitelist model and never
 * enriches it from other tables. NO edit buttons. NOT wired into any page.
 */
import { ContributionStatusChip } from "./ContributionStatusChip";
import {
  parseReadview, NO_ACCESS_MSG, BLOCKED_MSG, type ReadviewModel,
} from "./readviewPanelLogic";

export interface ItineraryReadviewPanelProps {
  /** Raw payload from getItineraryReadview (null = no access). */
  data: unknown | null;
  loading?: boolean;
  /** Load/action error message (the F4.4 safety error included). */
  error?: string | null;
  /** Optional office id → label map for ownership badges. */
  officeLabels?: Record<string, string>;
}

function OfficeBadge({ officeId, labels }: { officeId: string; labels?: Record<string, string> }) {
  if (!officeId) return null;
  return (
    <span className="rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500">
      {labels?.[officeId] ?? officeId}
    </span>
  );
}

function Body({ model, officeLabels }: { model: ReadviewModel; officeLabels?: Record<string, string> }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-slate-800">
          {model.code ? `${model.code} · ` : ""}{model.title || "Itinerary"}
        </span>
        {model.status ? (
          <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500">{model.status}</span>
        ) : null}
        {model.startDate || model.endDate ? (
          <span className="text-[11px] text-slate-400">{model.startDate}{model.endDate ? ` → ${model.endDate}` : ""}</span>
        ) : null}
      </div>

      {model.stays.length > 0 ? (
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Stays</h4>
          <ul className="mt-1 space-y-0.5">
            {model.stays.map((st, i) => (
              <li key={i} className="text-xs text-slate-700">
                {st.hotelName || "Hotel TBD"} · {st.nights} night(s){st.orSimilar ? " · or similar" : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {model.program.length > 0 ? (
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Program</h4>
          <ul className="mt-1 space-y-0.5">
            {model.program.map((d, i) => (
              <li key={i} className="text-xs text-slate-700">
                <span className="font-medium">Day {i + 1}{d.title ? ` — ${d.title}` : ""}</span>
                {d.items.length > 0 ? <span className="text-slate-500"> · {d.items.join(", ")}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {model.days.length > 0 ? (
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Final itinerary days</h4>
          <ul className="mt-1 space-y-0.5">
            {model.days.map((d, i) => (
              <li key={i} className="flex flex-wrap items-center gap-1 text-xs text-slate-700">
                <span className="font-medium">Day {d.dayNo}{d.dayDate ? ` (${d.dayDate})` : ""}{d.title ? ` — ${d.title}` : ""}</span>
                <OfficeBadge officeId={d.officeId} labels={officeLabels} />
                {[d.summary, d.hotel, d.guide, d.transport, d.meals, d.notes].filter(Boolean).length > 0 ? (
                  <span className="text-slate-500">
                    {[d.summary && `· ${d.summary}`, d.hotel && `· Hotel: ${d.hotel}`, d.guide && `· Guide: ${d.guide}`,
                      d.transport && `· Transport: ${d.transport}`, d.meals && `· Meals: ${d.meals}`,
                      d.notes && `· Notes: ${d.notes}`].filter(Boolean).join(" ")}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {model.contributions.length > 0 ? (
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Office contributions</h4>
          <ul className="mt-1 space-y-0.5">
            {model.contributions.map((c, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                <OfficeBadge officeId={c.officeId} labels={officeLabels} />
                {c.stage ? <span className="text-[11px] text-slate-500">{c.stage === "sales" ? "Sales" : "Final"}</span> : null}
                {c.status ? <ContributionStatusChip status={c.status} /> : null}
                {c.note ? <span className="text-[11px] text-slate-500">{c.note}</span> : null}
                {c.returnedReason ? (
                  <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800">
                    Returned: {c.returnedReason}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function ItineraryReadviewPanel({ data, loading, error, officeLabels }: ItineraryReadviewPanelProps) {
  const parsed = parseReadview(data);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="mb-2 text-sm font-semibold text-slate-800">Whole itinerary (read-only)</h3>
      {loading ? (
        <p className="px-1 py-2 text-xs text-slate-400">Loading itinerary…</p>
      ) : error ? (
        <p className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>
      ) : parsed.kind === "none" ? (
        <p className="px-1 py-2 text-xs text-slate-400">{NO_ACCESS_MSG}</p>
      ) : parsed.kind === "blocked" ? (
        <p className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">{BLOCKED_MSG}</p>
      ) : (
        <Body model={parsed.model} officeLabels={officeLabels} />
      )}
    </section>
  );
}
