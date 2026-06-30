// Hotel rate/contract status + price preview — PURE, no DB. Tested in status.test.ts.
// The DB stores dbl_twin (double/twin room rate); the engine derives suppl = dbl_twin - sgl. The
// management form lets the user enter Single + Double-supplement; storage = dbl_twin = single + suppl.

const days = (fromIso: string, toIso: string): number =>
  (new Date(toIso + "T00:00:00Z").getTime() - new Date(fromIso + "T00:00:00Z").getTime()) / 86_400_000;

export type RateStatus = "active" | "expiring" | "expired" | "future" | "none";
export function rateStatus(validFrom: string | null | undefined, validTo: string | null | undefined, today: string): RateStatus {
  if (!validTo || !validFrom) return "none";
  if (today > validTo) return "expired";
  if (today < validFrom) return "future";
  return days(today, validTo) < 30 ? "expiring" : "active";
}

export type ContractStatus = "valid" | "expiring" | "expired" | "none";
export function contractStatus(contractUntil: string | null | undefined, today: string): ContractStatus {
  if (!contractUntil) return "none";
  if (today > contractUntil) return "expired";
  return days(today, contractUntil) < 30 ? "expiring" : "valid";
}

/** Preview the engine figures from Single + Double-supplement + Extra bed over N nights. */
export function derivePreview(single: number, suppl: number, exb: number, nights: number): { dblPP: number; ss: number; exbPP: number; roomTriple: number } {
  const s = Number(single) || 0, su = Number(suppl) || 0, e = Number(exb) || 0, n = Math.max(0, Number(nights) || 0);
  const dblPP = n * (s + su) / 2;
  const r2 = (x: number) => Math.round(x * 100) / 100;
  return { dblPP: r2(dblPP), ss: r2(n * s - dblPP), exbPP: r2(n * (s + su + e) / 3), roomTriple: r2(n * (s + su + e)) };
}
