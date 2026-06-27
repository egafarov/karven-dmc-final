// Pricing "rules brain" — PURE functions ported 1:1 from the approved prototype
// (DMC_Pricing_Engine_v4.html). No DOM, no globals: everything is passed in.
// Numbers are verified against the prototype in engine.test.ts (tests-first).

export type Cur = string;
export type FxTable = Record<Cur, number>; // units of `cur` per 1 USD (USD:1, AZN:1.70, ...)

export const toUSD = (amt: number, cur: Cur, fx: FxTable): number => amt / (fx[cur] ?? 1);
/** prototype's ceil: rounds up with a tiny epsilon to avoid float noise. */
export const ceil = (x: number): number => Math.ceil(x - 1e-9);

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
  overrides?: Record<string, number>; // key "t<index>" → manual sell override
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

/** Selling price from net + tier markup (% on cost, or fixed $/pp, else cost). */
export const baseSell = (net: number, t: Tier): number =>
  t.pct > 0 ? ceil(net * (1 + t.pct / 100)) : t.pp > 0 ? ceil(net + t.pp) : ceil(net);

export function sell(ti: number, i: PricingInput): number {
  const ov = i.overrides?.["t" + ti];
  if (ov != null) return ov;
  return baseSell(netCost(i.tiers[ti], i), i.tiers[ti]);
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
  const s = sell(ti, i);
  if (c.age <= 2) return { sale: 0, rule: "0–2 free" };
  if (c.age >= p.adult) return { sale: s, rule: `${p.adult}+ adult` };
  const d = c.extraBed ? p.bed : p.noBed;
  return {
    sale: ceil(s * (1 - d / 100)),
    rule: `3–${p.adult - 1}${c.extraBed ? ` +bed −${p.bed}%` : ` no-bed −${p.noBed}%`}`,
  };
}
export function childCost(c: Child, t: Tier, i: PricingInput): number {
  const p = i.childPolicy ?? DEFAULT_CHILD;
  if (c.age <= 2) return 0;
  if (c.age >= p.adult) return netCost(t, i);
  const H = hotelAgg(i.hotels, i.fx);
  return netCost(t, i) - H.dblpp + (c.extraBed ? H.exbed : 0);
}

export const marginPct = (sellPrice: number, net: number): number => ((sellPrice - net) / sellPrice) * 100;

/** Validation warnings (missing nights, zero price, sell<cost, pax+TL>vehicle,
 *  markup conflict, pax<=0, currency missing from FX). */
export function warnings(i: PricingInput): string[] {
  const w: string[] = [];
  const H = hotelAgg(i.hotels, i.fx);
  if (H.nights === 0) w.push("no hotel nights");
  for (const l of i.lines) if (l.price === 0) w.push(`${l.name}: price 0`);

  // any cost currency not in the FX table would be silently treated as USD
  const used = new Set<Cur>([...i.hotels.map((h) => h.cur), ...i.lines.map((l) => l.cur), i.veh.cur]);
  for (const c of used) if (i.fx[c] == null) w.push(`currency ${c} missing from FX — treated as USD`);

  i.tiers.forEach((t, idx) => {
    if (t.pax <= 0) { w.push(`tier ${idx}: pax must be > 0`); return; }
    if (sell(idx, i) < netCost(t, i)) w.push(`tier ${idx}: sell<cost`);
    if (t.pax + i.leaders.length > VEH_CAP[t.veh]) w.push(`tier ${idx}: pax+TL>vehicle`);
  });
  const both = i.tiers.filter((t) => t.pct > 0 && t.pp > 0).length;
  if (both) w.push(`${both} tier(s) BOTH % and $/pp`);
  return w;
}
