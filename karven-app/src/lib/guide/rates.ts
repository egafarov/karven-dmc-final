// Guide rate helpers — PURE, no DB. Tested in rates.test.ts.
// A guide service is a GROUP cost in pricing (one guide for the whole group), divided across paying
// pax, never charged to the tour leader.

export const LANGS = ["EN", "RU", "TR", "CN", "AR", "FR", "DE", "ES", "IT", "FA", "AZ", "KO", "JP"] as const;
export const LICENSES = ["Licensed", "Licensed (national)", "Certificate", "none"] as const;

export interface GuideRate { service_type: string; amount: number; active?: boolean }

/** The guide's full-day rate (first active rate whose service type mentions "full-day"), else 0. */
export function fullDayRate(rates: GuideRate[]): number {
  const r = (rates ?? []).find((x) => x.active !== false && /full[\s-]?day/i.test(x.service_type || ""));
  return r ? Number(r.amount) || 0 : 0;
}
