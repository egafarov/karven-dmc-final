// D1-A — picking an OPTIONAL from the reusable catalogue, or a LANDMARK entrance, into the
// per-reservation `optional_tour` shape. PURE: no DB, no React, no FX. Tested in optionalPick.test.ts.
//
// Why this module exists at all: the two catalogues (0047 optional_catalog + optional_catalog_cost,
// 0041 landmark) hold MORE than a reservation optional can express, and the parts that do not fit
// are exactly the money-shaped ones. A prefill that silently drops them, or silently invents a
// divisor to make them fit, produces a reservation P&L that looks complete and is wrong. So every
// mapping here is one of three things and never a fourth:
//
//   CARRIED      the catalogue value fits the column exactly — copied.
//   CONVERTED    it fits only after an exact, reversible conversion — converted, and said out loud.
//   NOT CARRIED  it cannot fit without a decision the catalogue does not contain — left at zero and
//                reported to the operator in words, with the number, so THEY decide.
//
// There is deliberately no fourth branch that guesses. A group-basis cost line divided by a pax
// count nobody entered, or a landmark fee copied into the SELLING price, would each turn a
// prefill into a quiet lie about margin.

/** A row of `optional_catalog` (0047). Only the fields a pick reads. */
export interface CatalogOptional {
  id: string;
  name: string;
  city?: string | null;
  /** FREE TEXT (0047). optional_catalog was EXPLICITLY excluded from the 0077 controlled
   *  `country_code` columns, so this is the only country this catalogue has. It is resolved to a
   *  code in the picker for ORDERING and labelling only — never to filter a row out. */
  country?: string | null;
  type?: string | null;            // 'excursion' | 'meal'
  description?: string | null;
  price_pp?: number | null;
  currency?: string | null;
  min_pax?: number | null;
  guide_kind?: string | null;      // 'pct' | 'fixed'
  guide_val?: number | null;
  tl_kind?: string | null;         // 'pct' | 'fixed'
  tl_val?: number | null;
  op_kind?: string | null;         // 'pct' | 'fixed'  — operator commission
  op_val?: number | null;
  validity_note?: string | null;
}

/** A row of `optional_catalog_cost` (0047): one supplier cost behind a catalogue optional.
 *  The catalogue also records WHO that supplier is. It is deliberately not listed here and not
 *  fetched by the reservation page: a prefill needs the amount, never the name, and the
 *  reservation screen opens for every role. Do not add it back without a reason to show it. */
export interface CatalogOptionalCost {
  optional_id: string;
  label?: string | null;
  basis?: string | null;           // 'pp' | 'group'
  amount?: number | null;
  currency?: string | null;
}

/** A row of `landmark` (0041). Only the fields a pick reads. */
export interface CatalogLandmark {
  id: string;
  name: string;
  city?: string | null;
  /** FREE TEXT (0041) — same story as optional_catalog above: excluded from 0077, ordering only. */
  country?: string | null;
  type?: string | null;
  paid?: boolean | null;
  fee?: number | null;
  currency?: string | null;
  duration_min?: number | null;
  closed_days?: number[] | null;
  museum_guide_required?: boolean | null;
  museum_guide_cost?: number | null;
  museum_guide_currency?: string | null;
  description?: string | null;
}

/** What the OPERATOR has since typed over the prefill.
 *
 *  Both of these are inputs to the arithmetic, not decorations: a guide/TL commission held in the
 *  catalogue as a fixed amount becomes a percentage OF THE PRICE, and catalogue cost lines are
 *  only summed when their currency matches the row's. So when the operator corrects either one
 *  after picking, the pick has to be recomputed against what they now say — otherwise the
 *  percentages, the cost, and the sentences on screen describe a price that is no longer there. */
export interface PickOverride {
  price_pp?: number;
  currency?: string;
}

/** The subset of `optional_tour` a pick can fill. Mirrors optionalActions.OptionalInput. */
export interface OptionalDraft {
  name: string;
  channel: string;
  price_pp: number;
  cost_pp: number;
  currency: string;
  min_pax: number;
  pax: number;
  guide_pct: number;
  tl_pct: number;
  note: string;
}

export interface PickResult {
  draft: OptionalDraft;
  /** Values that fit only after a conversion. Reported with BOTH numbers, because a percentage
   *  carrying two decimals cannot always reproduce a fixed amount, and a conversion nobody
   *  mentions is indistinguishable from a plain copy. */
  converted: string[];
  /** Plain sentences naming what did NOT come across, and the number, so the operator can act. */
  notCarried: string[];
}

const n = (x: unknown) => Number(x) || 0;
const round2 = (x: number) => Math.round(x * 100) / 100;
/** `optionalActions.cap(note, 1000)` is what the server stores; echo the same limit here so the
 *  screen never shows a note the save will truncate. */
const NOTE_MAX = 1000;
const capNote = (s: string) => (s.length > NOTE_MAX ? s.slice(0, NOTE_MAX) : s);
const cur = (x: unknown) => String(x ?? "").trim().toUpperCase() || "USD";
const money = (a: number, c: string) => `${c} ${a.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Uptake is a FACT the operator records after the tour sells, never a prefill. Seeding pax from
 *  min_pax would make the P&L claim revenue for an optional nobody has booked yet. */
const PAX_IS_NOT_PREFILLED = 0;

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function joinNote(parts: (string | null | undefined)[]): string {
  return capNote(parts.map((p) => (p ?? "").trim()).filter(Boolean).join(" · "));
}

/** The note actually STORED on the reservation optional: the catalogue's own words plus the
 *  warnings the pick produced.
 *
 *  A warning that lives only in the browser dies at the next page load, and these particular
 *  warnings are unfinished work — "this catalogue cost is for the whole group, divide it
 *  yourself". Whoever opens the reservation next needs to see them, so they travel with the row.
 *  `optional_tour` is read by no voucher, invoice or itinerary generator, so nothing here can
 *  reach a partner document.
 *
 *  When the two together exceed what the server stores the WARNINGS win: the description is
 *  trimmed first, and if even the warnings do not all fit, whole ones are dropped from the END.
 *  A warning cut mid-sentence is worse than an absent one, because it still reads as complete -
 *  "...is 400.00 for the whole gr" tells the operator nothing and looks like it did. */
export function noteWithWarnings(note: string, notCarried: readonly string[]): string {
  const desc = (note ?? "").trim();
  const marks = notCarried.map((w) => `CHECK: ${w}`);
  if (!marks.length) return capNote(desc);

  // Fit whole warnings, in order, and stop at the first one that will not fit.
  const kept: string[] = [];
  let used = 0;
  for (const mark of marks) {
    const cost = kept.length ? mark.length + 3 : mark.length; // 3 = the " · " joiner
    if (used + cost > NOTE_MAX) break;
    kept.push(mark);
    used += cost;
  }
  // Degenerate case: a SINGLE warning longer than the whole note. A cut warning still beats no
  // warning at all, so this one branch accepts the cut rather than storing silence.
  if (!kept.length) return capNote(marks[0]);

  const warn = kept.join(" · ");
  const room = NOTE_MAX - warn.length - 3;
  if (!desc || room <= 0) return warn;
  return desc.length <= room ? `${desc} · ${warn}` : `${desc.slice(0, room)} · ${warn}`;
}

/** Guide / TL commission. The catalogue stores either a percentage or a fixed amount per person;
 *  the reservation row has only a percentage. A fixed amount converts EXACTLY when there is a
 *  selling price to take a percentage of — and not at all when the price is zero, because x/0 is
 *  not a commission, it is a division by nothing. */
function commissionPct(
  kind: string | null | undefined,
  val: number | null | undefined,
  pricePP: number,
  currency: string,
  label: string,
  converted: string[],
  notCarried: string[],
): number {
  const v = n(val);
  if (v === 0) return 0;
  if ((kind ?? "pct") === "pct") return round2(v);
  if (pricePP > 0) {
    const pct = round2((v / pricePP) * 100);
    // Two decimals of percentage cannot always reproduce the amount: 7.00 on a price of 30.00
    // becomes 23.33%, which pays 6.999 per person. So the conversion is reported with what this
    // row will ACTUALLY pay per head - at which point any difference is either visible or too
    // small to be money. A silent conversion is the one thing this module must never do.
    converted.push(
      `${label} commission was ${money(round2(v), currency)} per person in the catalogue. This row holds a percentage, so it became ${pct}% of ${money(pricePP, currency)} - which pays ${money(round2((pct / 100) * pricePP), currency)} per person.`,
    );
    return pct;
  }
  notCarried.push(
    `${label} commission is a fixed amount per person in the catalogue (${money(round2(v), currency)}), and this row has no selling price yet, so it cannot be turned into a percentage. Set the price first, then enter the percentage.`,
  );
  return 0;
}

/** Pick a catalogue optional (and its cost lines) into a reservation optional.
 *
 *  `override` carries what the operator has typed since picking. Recomputing against it is what
 *  keeps the percentages, the cost and the sentences describing the SAME price. */
export function pickCatalogOptional(
  row: CatalogOptional,
  costs: CatalogOptionalCost[] = [],
  override: PickOverride = {},
): PickResult {
  const converted: string[] = [];
  const notCarried: string[] = [];
  const currency = override.currency !== undefined ? cur(override.currency) : cur(row.currency);
  const pricePP = override.price_pp !== undefined ? round2(n(override.price_pp)) : round2(n(row.price_pp));

  // Only this optional's own cost lines, and only the ones this row can actually hold.
  const mine = costs.filter((c) => c.optional_id === row.id);

  // Per-person lines in the SAME currency are the only ones that can be summed. A different
  // currency would need an exchange rate, and a rate belongs to the reservation's FX snapshot, not
  // to a catalogue prefill — converting here would freeze today's rate into a cost forever.
  let costPP = 0;
  for (const c of mine) {
    const amt = round2(n(c.amount));
    if (amt === 0) continue;
    const ccy = cur(c.currency);
    const what = (c.label ?? "").trim() || "cost";
    if ((c.basis ?? "pp") === "group") {
      notCarried.push(
        `The catalogue cost "${what}" is ${money(amt, ccy)} for the whole group, and this row holds a cost PER PERSON. Divide it by the number of people yourself and add it to Cost/pp.`,
      );
      continue;
    }
    if (ccy !== currency) {
      notCarried.push(
        `The catalogue cost "${what}" is in ${ccy} and this optional sells in ${currency}. It was not added — convert it yourself and add it to Cost/pp.`,
      );
      continue;
    }
    costPP = round2(costPP + amt);
  }

  const guide_pct = commissionPct(row.guide_kind, row.guide_val, pricePP, currency, "Guide", converted, notCarried);
  const tl_pct = commissionPct(row.tl_kind, row.tl_val, pricePP, currency, "Tour leader", converted, notCarried);

  // The operator commission has no column on a reservation optional and no agreed home in the P&L.
  // Dropping it in silence would overstate the margin of every catalogue row that carries one.
  const opVal = n(row.op_val);
  if (opVal !== 0) {
    notCarried.push(
      `The catalogue also holds an operator commission (${(row.op_kind ?? "pct") === "pct" ? `${round2(opVal)}%` : money(round2(opVal), currency)}). A reservation optional has no place for it, so it is not included in the profit shown here.`,
    );
  }

  return {
    draft: {
      name: (row.name ?? "").trim() || "Optional",
      channel: "on_site",
      price_pp: pricePP,
      cost_pp: costPP,
      currency,
      min_pax: Math.max(0, Math.trunc(n(row.min_pax))),
      pax: PAX_IS_NOT_PREFILLED,
      guide_pct,
      tl_pct,
      note: joinNote([row.city, row.type, row.description, row.validity_note]),
    },
    converted,
    notCarried,
  };
}

/** Pick a landmark entrance into a reservation optional.
 *
 *  A landmark fee is what KARVEN PAYS to get the group in. It is a COST. Copying it into Price/pp
 *  would sell the entrance at exactly cost and show a zero margin as if that were a decision
 *  somebody made. The selling price is left at zero and the operator is told to set it. */
export function pickLandmark(row: CatalogLandmark, override: PickOverride = {}): PickResult {
  const converted: string[] = [];
  const notCarried: string[] = [];
  const catalogueCurrency = cur(row.currency);
  const currency = override.currency !== undefined ? cur(override.currency) : catalogueCurrency;
  const pricePP = override.price_pp !== undefined ? round2(n(override.price_pp)) : 0;
  const paid = row.paid !== false;
  const fee = paid ? round2(n(row.fee)) : 0;

  // The fee IS carried - into COST. That is a conversion that happened, so it belongs with the
  // conversions, and it stays true whether or not a selling price has been set yet.
  if (fee > 0) {
    converted.push(
      `The entrance fee ${money(fee, catalogueCurrency)} was carried as the COST per person, not as a price — a landmark has no selling price of its own.`,
    );
  }
  // ...and only a row that STILL has no price needs to be told to set one. Once the operator has
  // priced it, repeating "set your own selling price" is simply false, and a warning that is
  // visibly wrong is how an operator learns to ignore the amber list.
  if (pricePP <= 0) {
    notCarried.push(
      fee > 0
        ? `This row has no selling price yet. Set your own selling price — the entrance fee is what the entrance COSTS you, not what you charge for it.`
        : `This landmark has no entrance fee. Set the selling price and any cost yourself.`,
    );
  }

  // The operator may have changed the row's currency after picking. The fee number stays what the
  // catalogue said, so under a different currency it now MEANS something else. Never silently
  // reinterpreted, because that is a cost figure feeding the P&L.
  if (fee > 0 && currency !== catalogueCurrency) {
    notCarried.push(
      `The entrance fee was recorded in ${catalogueCurrency} and this row is now in ${currency}. The number was NOT converted — check Cost/pp and convert it yourself.`,
    );
  }

  // The catalogue does not say whether the museum's own guide is charged per person or per visit,
  // and the two differ by the size of the group. Adding it to a per-person cost on a guess would
  // misstate the cost of every group that is not exactly one person.
  const mgc = round2(n(row.museum_guide_cost));
  if (row.museum_guide_required && mgc > 0) {
    const mgCur = cur(row.museum_guide_currency ?? row.currency);
    notCarried.push(
      `This landmark requires its own museum guide, ${money(mgc, mgCur)} in the catalogue. It is not included above: the catalogue does not say whether that is per person or per visit. Add it once you know.`,
    );
  }

  const closed = (row.closed_days ?? [])
    .map((d) => WEEKDAY[Number(d)] ?? null)
    .filter(Boolean)
    .join(", ");
  const dur = n(row.duration_min);

  return {
    draft: {
      name: (row.name ?? "").trim() || "Landmark",
      channel: "on_site",
      price_pp: pricePP,
      cost_pp: fee,
      currency,
      min_pax: 0,
      pax: PAX_IS_NOT_PREFILLED,
      guide_pct: 0,
      tl_pct: 0,
      note: joinNote([
        row.city,
        row.type,
        dur > 0 ? `${dur} min` : null,
        closed ? `closed ${closed}` : null,
        row.description,
      ]),
    },
    converted,
    notCarried,
  };
}
