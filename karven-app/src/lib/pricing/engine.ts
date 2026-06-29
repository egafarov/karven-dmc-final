// Pricing "rules brain" — PURE functions ported 1:1 from the approved prototype
// (DMC_Pricing_Engine_v4.html). No DOM, no globals: everything is passed in.
// Numbers are verified against the prototype in engine.test.ts (tests-first).

export type Cur = string;
export type FxTable = Record<Cur, number>; // units of `cur` per 1 USD (USD:1, AZN:1.70, ...)

export const toUSD = (amt: number, cur: Cur, fx: FxTable): number => amt / (fx[cur] ?? 1);
/** round UP to a whole unit (tiny epsilon kills float noise). */
export const ceil = (x: number): number => Math.ceil(x - 1e-9);
/** round UP to the nearest cent (used for the sale price in the sale currency). */
export const ceilCents = (x: number): number => Math.ceil((x - 1e-9) * 100) / 100;

export interface Hotel { name: string; cur: Cur; nts: number; single: number; suppl: number; exb: number; }
export interface Line { name: string; cat: string; scope: "pp" | "grp"; units: number; price: number; cur: Cur; foc: boolean; }
export interface Combo { name: string; members: string[]; price: number; cur: Cur; applied: boolean; }
export type VehKey = "sedan" | "sprinter" | "midi" | "bus";
export interface Veh { cur: Cur; sedan: number; sprinter: number; midi: number; bus: number; }
export interface Tier { pax: number; veh: VehKey; pct: number; pp: number; note?: string; }
export interface Leader { cost: number | null; } // null = use computed default
export interface ChildPolicy { bed: number; noBed: number; adult: number; }
export interface Child { age: number; extraBed: boolean; }

export const VEH_CAP: Record<VehKey, number> = { sedan: 4, sprinter: 14, midi: 32, bus: 55 };

export interface PricingInput {
  hotels: Hotel[];
  lines: Line[];
  combos: Combo[];
  veh: Veh;
  fx: FxTable;
  leaders: Leader[];
  tiers: Tier[];
  childPolicy?: ChildPolicy;
  overrides?: Record<string, number>; // key "t<index>" → manual sell override (in the sale currency)
  saleCurrency?: Cur;                  // currency the partner is QUOTED in; costs convert to it, profit is in it (default USD)
}

const DEFAULT_CHILD: ChildPolicy = { bed: 10, noBed: 20, adult: 11 };

export interface HotelAgg { dblpp: number; single: number; exbed: number; nights: number; }
export function hotelAgg(hotels: Hotel[], fx: FxTable): HotelAgg {
  let dblpp = 0, single = 0, exbed = 0, nights = 0;
  for (const h of hotels) {
    nights += h.nts;
    dblpp += toUSD((h.nts * (h.single + h.suppl)) / 2, h.cur, fx);
    single += toUSD(h.nts * h.single, h.cur, fx);
    exbed += toUSD(h.nts * h.exb, h.cur, fx);
  }
  return { dblpp, single, exbed, nights };
}

const comboCovers = (l: Line, combos: Combo[]): boolean =>
  l.cat === "museum" && combos.some((c) => c.applied && c.members.includes(l.name));

export function perPersonCost(lines: Line[], combos: Combo[], fx: FxTable, focOnly: boolean): number {
  let s = 0;
  for (const l of lines) {
    if (l.scope === "pp" && (!focOnly || l.foc)) {
      if (comboCovers(l, combos)) continue;
      s += toUSD(l.units * l.price, l.cur, fx);
    }
  }
  for (const c of combos) if (c.applied) s += toUSD(c.price, c.cur, fx);
  return s;
}

export const groupTotalUSD = (lines: Line[], fx: FxTable): number =>
  lines.filter((l) => l.scope === "grp").reduce((s, l) => s + toUSD(l.units * l.price, l.cur, fx), 0);

export const transportUSD = (veh: Veh, vk: VehKey, fx: FxTable): number => toUSD(veh[vk], veh.cur, fx);

export const computedLeaderCost = (i: PricingInput): number =>
  hotelAgg(i.hotels, i.fx).single + perPersonCost(i.lines, i.combos, i.fx, true);
export const leaderCost = (L: Leader, i: PricingInput): number => (L.cost != null ? L.cost : computedLeaderCost(i));
export const focTotal = (i: PricingInput): number => i.leaders.reduce((s, L) => s + leaderCost(L, i), 0);

/** Net cost per paying person for a tier (FOC/TL spread over paying pax). */
export function netCost(t: Tier, i: PricingInput): number {
  const H = hotelAgg(i.hotels, i.fx);
  const grp = (groupTotalUSD(i.lines, i.fx) + transportUSD(i.veh, t.veh, i.fx)) / t.pax;
  const focDist = focTotal(i) / t.pax;
  return H.dblpp + perPersonCost(i.lines, i.combos, i.fx, false) + grp + focDist;
}

export const ssCost = (i: PricingInput): number => {
  const H = hotelAgg(i.hotels, i.fx);
  return H.single - H.dblpp;
};

const round2 = (x: number): number => Math.round((x + Number.EPSILON) * 100) / 100;
const saleCcy = (i: PricingInput): Cur => i.saleCurrency ?? "USD";
const saleRate = (i: PricingInput): number => i.fx[saleCcy(i)] ?? 1; // units of sale ccy per USD

/** Selling price in the SALE currency the partner is quoted in: net cost (converted to that
 *  currency) plus the tier markup (% on cost, or a FIXED amount IN THE SALE CURRENCY, else
 *  cost), rounded UP to the cent. A manual override (in the sale currency) wins. */
export function sellLocal(ti: number, i: PricingInput): number {
  const ov = i.overrides?.["t" + ti];
  if (ov != null) return ov;
  const t = i.tiers[ti];
  const netLocal = netCost(t, i) * saleRate(i);
  const base = t.pct > 0 ? netLocal * (1 + t.pct / 100) : t.pp > 0 ? netLocal + t.pp : netLocal;
  return ceilCents(base);
}

/** The sale price expressed in USD for management/P&L (= the sale price when selling in USD,
 *  otherwise the sale price converted to USD, to the cent). */
export function sell(ti: number, i: PricingInput): number {
  const local = sellLocal(ti, i);
  return saleCcy(i) === "USD" ? local : round2(local / saleRate(i));
}

export const tripleHotelPP = (i: PricingInput): number => {
  const H = hotelAgg(i.hotels, i.fx);
  return (H.dblpp * 2 + H.exbed) / 3;
};
export const tripleNet = (t: Tier, i: PricingInput): number => {
  const H = hotelAgg(i.hotels, i.fx);
  return netCost(t, i) - H.dblpp + tripleHotelPP(i);
};

export function childInfo(c: Child, ti: number, i: PricingInput): { sale: number; rule: string } {
  const p = i.childPolicy ?? DEFAULT_CHILD;
  const s = sellLocal(ti, i); // child price in the sale currency
  if (c.age <= 2) return { sale: 0, rule: "0–2 free" };
  if (c.age >= p.adult) return { sale: s, rule: `${p.adult}+ adult` };
  const d = c.extraBed ? p.bed : p.noBed;
  return {
    sale: ceilCents(s * (1 - d / 100)),
    rule: `3–${p.adult - 1}${c.extraBed ? ` +bed −${p.bed}%` : ` no-be