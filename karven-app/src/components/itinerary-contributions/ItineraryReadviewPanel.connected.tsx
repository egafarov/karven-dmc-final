"use client";

/**
 * F5.4 — the ONLY binding point between the read-view panel and the real F4.4
 * action. ONLY getItineraryReadview is bound; no other action, no direct
 * quotation/reservation selects, no Supabase client here.
 * NOT imported by any page/route/navigation (deployment guard F4.0 §10).
 */
import { useEffect, useState } from "react";
import { getItineraryReadview } from "../../app/itinerary-contributions/actions";
import type { ContributionObjectType } from "../../lib/itinerary/contributionTypes";
import { ItineraryReadviewPanel } from "./ItineraryReadviewPanel";

export interface ConnectedItineraryReadviewPanelProps {
  objectType: ContributionObjectType;
  objectId: string;
  officeLabels?: Record<string, string>;
}

export function ConnectedItineraryReadviewPanel({ objectType, objectId, officeLabels }: ConnectedItineraryReadviewPanelProps) {
  const [data, setData] = useState<unknown | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    // state resets live INSIDE the async chain (no synchronous setState in effect)
    Promise.resolve()
      .then(() => { if (alive) { setLoading(true); setError(null); } })
      .then(() => getItineraryReadview(objectType, objectId))
      .then((payload) => { if (alive) setData(payload); })
      .catch((err) => { if (alive) setError(err instanceof Error ? err.message : String(err)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [objectType, objectId]);

  return <ItineraryReadviewPanel data={data} loading={loading} error={error} officeLabels={officeLabels} />;
}
