// PFR-AC2 — THE RULES A DRAFTED COST LINE IS BUILT FROM, PURE AND THEREFORE EXECUTABLE.
//
// WHY THIS MODULE EXISTS AT ALL. `createDefaultCostLines` is "use server" and imports through
// "@/…", so this repo's vitest cannot import it: every claim about it has to be pinned by reading
// source as text. That is acceptable for wiring. It is NOT acceptable for arithmetic on a money
// screen — "the amount is the sum of (single + suppl) over the stay's nights, rounded to cents" is
// a statement that should be RUN against real inputs, not matched as a string. So the rules move
// here, unchanged in behaviour, and the action calls them. There is still exactly ONE cost
// calculator; it simply lives where it can be tested.
//
// SCOPE, AND WHY IT IS NOT A BOOLEAN. PFR-AC2 auto-creates HOTEL cost lines on quote conversion
// (owner decision 2026-08-11) and deliberately leaves meals, entrances, transport, combos,
// optionals and anything derived from `results[]` alone — see the PFR-AC1 discovery for why each
// of those is unsafe or impossible from the frozen snapshot. The manual "Draft from quotation"
// button keeps drafting everything. Two callers, two scopes, one builder.
//
// THE TOP-UP RULE, AND THE TRADE IT MAKES. Before this slice the drafter refused outright when the
// reservation had ANY cost line. That was right when the only caller was a button on an empty
// table; it is wrong the moment conversion pre-fills the hotel rows, because the button that
// drafts the REST is only rendered when the table is empty — the operator would be left typing
// every meal and entrance by hand, which is the opposite of what the automation is for.
//
// So a candidate row is dropped when its CATEGORY already has a line on the reservation. Coarse,
// on purpose: matching per row would need a durable identity that `reservation_cost` does not
// have, and the only available proxy — the generated description — stops matching the moment an
// operator edits it, which on a money screen produces a DUPLICATE. A category can never
// half-match. The cost is that a manually added restaurant line suppresses the quotation's other
// restaurant lines; the benefit is that no press of this button can ever double a cost. On a
// money screen that is the right way round, and it is the same instinct as the fail-closed probe
// below: when unsure, write nothing.
//
// COST-DRAFT-01 — AND THE SHAPE OF THE ROWS IS PART OF THE ARITHMETIC. The two halves below are
// handed to ONE PostgREST bulk insert, which refuses any array whose objects do not carry the same
// keys. The hotel half set three columns the service half left to their defaults, so the manual
// `Draft from quotation` button was refused with PGRST102 — before a single row reached Postgres —
// on every quotation that had both a stay and a service line left to draft. The candidate type has
// no optional fields any more, and both halves emit through `costCandidate`. See the type's own
// comment for the full account.
//
// PURE: no React, no DB, no server runtime, no clock.

/** One night of a stay, as the frozen quotation snapshot stores it. */
export interface DraftNight { stayIndex: number; cur: string; single: number; suppl: number }

/** Which line types a caller wants built. */
export type DraftCostScope = "all" | "hotel";

/** Rounded to cents. `reservation_cost.amount` is numeric(14,2) with a `>= 0` CHECK (0035), so an
 *  unrounded or negative value is a hard database refusal rather than a cosmetic problem. */
const cents = (x: number): number => {
  const v = Math.round((Number(x) || 0) * 100) / 100;
  return v > 0 ? v : 0;
};

/** The nights belonging to one stay, in snapshot order. */
export function nightsOfStay(nights: readonly DraftNight[], index: number): DraftNight[] {
  return (nights ?? []).filter((n) => Number(n?.stayIndex) === index);
}

/** ONE DOUBLE ROOM for the whole stay — unchanged from what the drafter has always written.
 *  Deliberately NOT scaled by pax or by a room count: the booked room mix is not known at
 *  conversion, inventing one would put a fabricated number on the cost sheet, and the description
 *  says "set rooms" precisely because a human has to. */
export function hotelCostAmount(nights: readonly DraftNight[], index: number): number {
  return cents(nightsOfStay(nights, index)
    .reduce((sum, n) => sum + ((Number(n.single) || 0) + (Number(n.suppl) || 0)), 0));
}

/** The stay's own currency, frozen at quotation time. Never undefined: an empty currency would be
 *  stored as the column default and silently re-price the line in the wrong money. */
export function hotelCostCurrency(nights: readonly DraftNight[], index: number): string {
  const first = nightsOfStay(nights, index)[0];
  const cur = String(first?.cur ?? "").trim();
  return cur === "" ? "USD" : cur;
}

/** What the operator reads in the cost table. Keeps the wording the drafter has always used —
 *  including "set rooms", which is the instruction that makes the one-room amount honest — and
 *  adds the state the row is actually in. A drafted line is NOT an agreement with the hotel, and
 *  after PFR-AC2 it can appear without anybody pressing anything, so the row has to say so itself. */
export function hotelCostDescription(hotelName: unknown, nights: unknown): string {
  const name = String(hotelName ?? "").trim() || "Hotel";
  const n = Math.max(0, Math.floor(Number(nights) || 0));
  return `Accommodation — ${name} (${n} nts, 1 DBL room — set rooms) — DRAFT, not confirmed`;
}

/** The sentence in the row's `note`. The description is a table cell and has to stay short; this
 *  is where the full warning lives, and it names the four things a human must check before money
 *  moves. */
export const HOTEL_DRAFT_NOTE =
  "Drafted from the quotation this booking was built from. Nothing here is agreed with the hotel — "
  + "check the supplier, the amount, the currency and the dates before paying.";

/** ISO calendar date, or nothing. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The stay's check-in, used as the line's service date.
 *
 *  `snapshot.checkIns` is a SEPARATE array that runs parallel to `stays`, with exactly one entry
 *  per stay in stays order — the alignment is documented and relied on by the sales itinerary, the
 *  guide sheet, the voucher and the hold seeder (lib/reservation/holdSeedStay). This reads the
 *  same way and refuses to guess: anything that is not a real ISO date at that exact index is
 *  `null`, because a wrong service date on a cost line is worse than no service date. */
export function hotelCostDate(checkIns: unknown, index: number): string | null {
  if (!Array.isArray(checkIns)) return null;
  if (!Number.isInteger(index) || index < 0 || index >= checkIns.length) return null;
  const raw = String(checkIns[index] ?? "").trim();
  if (!ISO_DATE.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw ? null : raw;
}

/** THE TOP-UP RULE. Drop every candidate whose category already has a line on this reservation.
 *  See the module header for why the key is the category and not the row. */
export function withoutFilledCategories<T extends { category: string }>(
  candidates: readonly T[], filled: readonly string[],
): T[] {
  const taken = new Set((filled ?? []).map((c) => String(c ?? "")));
  return (candidates ?? []).filter((r) => !taken.has(String(r.category)));
}

/** WHICH of the three authored answers this run reached — total over the two counts, so the
 *  drafter cannot report "already has cost lines" at an operator whose snapshot was simply empty
 *  (the exact confusion PFR-E1-D existed to remove, preserved here under the top-up rule).
 *
 *    candidates 0            → the snapshot built nothing at all
 *    candidates > 0, left 0  → everything it could build is already on the reservation
 *    left > 0                → rows were written
 */
export function draftDecisionKind(candidates: number, remaining: number): "seeded" | "already_has_cost_lines" | "no_cost_lines_to_draft" {
  if (!(Number(candidates) > 0)) return "no_cost_lines_to_draft";
  if (!(Number(remaining) > 0)) return "already_has_cost_lines";
  return "seeded";
}

// ─────────────────────────────────────────────────────────────────────────────
// PFR-AC2 ADDENDUM (Revisor MINOR-1) — THE CANDIDATE ROWS THEMSELVES, ALSO EXECUTABLE.
//
// The first version of this module moved the ARITHMETIC out of the server action and left the
// LOOP behind. That was half a fix. Four realistic edits to the action survived every test:
// skipping the hotel loop when the scope is "hotel", wrapping the hotel loop inside the
// `scope === "all"` branch, reading the stays from the wrong snapshot key, and running the loop
// without pushing the row. All four produce a converted booking with NO cost lines and no error —
// the exact failure this slice exists to prevent — and all four were caught only by source pins,
// which is a string match dressed up as a guarantee.
//
// So the loop follows the arithmetic out. `buildCostCandidates` is a pure total function from
// (snapshot, owner, scope) to rows, which means the promise "hotel scope produces hotel rows" is
// RUN against a real-shaped snapshot instead of asserted about the text of a file. The action
// keeps everything only it can do: reading the reservation, probing for existing lines, inserting,
// and classifying the driver's answer.
// ─────────────────────────────────────────────────────────────────────────────

/** The identifiers every drafted row inherits from the RESERVATION it is written on — never from
 *  the signed-in user's own tenant/office, which is how a drafted line lands on the wrong books.
 *
 *  COST-DRAFT-02 — these were `unknown`, which was honest about where they come from (untyped
 *  driver JSON) and useless about what they must be. `reservation_cost.tenant_id`, `.office_id`
 *  and `.created_by` are NOT NULL columns, so the value that matters is the one the type could
 *  not exclude: `undefined`. An undefined here is not a null in the row — `JSON.stringify` drops
 *  the key entirely, the array stops being uniform, and the whole insert comes back PGRST102.
 *  Typing them `string` moves that from a runtime surprise to a compile error. */
export interface DraftCostOwner {
  readonly tenantId: string;
  readonly officeId: string;
  readonly reservationId: string;
  readonly userId: string;
}

/** One quoted stay, as the frozen snapshot stores it. */
export interface DraftStay { hotelId?: unknown; hotelName?: unknown; nights?: unknown }

/** One quoted service line. */
export interface DraftServiceLine {
  name?: unknown; cat?: unknown; scope?: unknown; units?: unknown; price?: unknown; cur?: unknown;
}

/** The parts of the frozen quotation snapshot a COST line may be built from. `results` is
 *  deliberately absent from this type as well as from the code: it is the SALE side, and writing
 *  it as cost would invert the P&L. */
export interface DraftSnapshot { stays?: unknown; nights?: unknown; lines?: unknown; checkIns?: unknown }

/** A candidate row, exactly as `reservation_cost` stores it — and EVERY field is required, which
 *  is the whole of the COST-DRAFT-01 fix.
 *
 *  THE DEFECT. The hotel half set `cost_date`, `status` and `note`; the service half left all
 *  three off and let the column defaults own them. Both halves are then handed to ONE
 *  `.insert(rows)` call, and a PostgREST bulk insert requires every object in the array to carry
 *  THE SAME KEYS. A mixed array is refused before the request reaches Postgres at all:
 *
 *      400  {"code":"PGRST102","message":"All object keys must match"}
 *
 *  `PGRST102` is not one of KARVEN's own SQLSTATEs, so the classifier correctly called it a
 *  decided refusal and the cost sheet correctly said "Nothing was written" — a true sentence
 *  about a feature that could not work. `Draft from quotation` therefore failed on every
 *  quotation-based reservation carrying at least one stay AND at least one service line still to
 *  draft, which is nearly all of them. Conversion never hit it: its scope is "hotel", so its
 *  array is uniform. Nor did a top-up press after conversion, which drafts services alone.
 *
 *  THE FIX IS THE TYPE. Optional fields are what let the two halves drift apart, so there are
 *  none: the service half now states the three values the column defaults would have given it
 *  (`null`, `'pending'`, `null`) and therefore stores exactly what it stored before. A fourteenth
 *  column added to one half and not the other stops compiling.
 *
 *  COST-DRAFT-02 — and the three NOT NULL identity columns are `string`, not `unknown`. See
 *  `DraftCostOwner` above: `unknown` could not exclude `undefined`, and `undefined` is the one
 *  value that silently removes a key from the request body. */
export interface DraftCostCandidate {
  tenant_id: string; office_id: string; reservation_id: string;
  supplier_id: string | null; category: string; description: string;
  amount: number; expected_amount: number; currency: string; created_by: string;
  cost_date: string | null; status: string; note: string | null;
}

/** The one key set every drafted row carries, written down once so it can be ASSERTED instead of
 *  eyeballed. Order is irrelevant to PostgREST; membership is not. */
export const DRAFT_COST_COLUMNS: readonly string[] = Object.freeze([
  "tenant_id", "office_id", "reservation_id", "supplier_id", "category", "description",
  "amount", "expected_amount", "currency", "cost_date", "status", "note", "created_by",
]);

/** Both halves emit through here, so neither can gain or lose a key on its own.
 *
 *  `undefined` is normalised away on the three NULLABLE columns for a reason the type system
 *  cannot see: `JSON.stringify` DROPS a key whose value is `undefined`, so a row that type-checks
 *  perfectly would arrive at PostgREST one key short and put the array straight back into
 *  PGRST102. Writing `null` keeps the key in the body and stores the same absence.
 *
 *  The three NOT NULL identity columns — `tenant_id`, `office_id`, `created_by` — are deliberately
 *  NOT given the same `?? null` treatment. Nulling them would turn a programming mistake into a
 *  `23502 not-null violation` at the database, which is a worse answer than a compile error. They
 *  are `string` (see the type above); the compiler is the guard.
 *
 *  ─── COST-DRAFT-02: THE CLIENT MECHANISM, WRITTEN DOWN ───────────────────────────────────────
 *  Why a missing key is fatal rather than merely defaulted. From the installed client,
 *  @supabase/postgrest-js 2.108.2, `PostgrestQueryBuilder.insert`:
 *
 *      insert(values, { count, defaultToNull = true } = {}) {
 *        ...
 *        if (!defaultToNull) headers.append("Prefer", `missing=default`);
 *        if (Array.isArray(values)) {
 *          const columns = values.reduce((acc, x) => acc.concat(Object.keys(x)), []);
 *          if (columns.length > 0) {
 *            const uniqueColumns = [...new Set(columns)].map((column) => `"${column}"`);
 *            url.searchParams.set("columns", uniqueColumns.join(","));
 *          }
 *        }
 *
 *  Three facts follow, and together they are the whole of COST-DRAFT-01:
 *    1. for an ARRAY the client sends the UNION of every row's keys as `?columns=` — so one row
 *       carrying an extra key puts that column in the contract for ALL of them;
 *    2. `defaultToNull` defaults to TRUE, so `Prefer: missing=default` is NOT sent;
 *    3. without that header PostgREST requires every object to carry exactly the declared
 *       columns, and answers `400 PGRST102 "All object keys must match"` when one does not —
 *       before any SQL runs, which is why the failure left no rows and no residue.
 *
 *  WHY NOT `defaultToNull: false`. It would make the transport tolerate a ragged array by
 *  filling the gaps with column defaults. We rejected it: the payload should be UNIFORM AT THE
 *  BUILDER, where a missing column is a compile error, rather than tolerated at the transport,
 *  where it becomes a silent per-row difference in what got written. It would also change the
 *  meaning of every other absent key in this app's inserts, which is far more than this bug. */
export function costCandidate(row: DraftCostCandidate): DraftCostCandidate {
  return {
    tenant_id: row.tenant_id,
    office_id: row.office_id,
    reservation_id: row.reservation_id,
    supplier_id: row.supplier_id ?? null,
    category: row.category,
    description: row.description,
    amount: row.amount,
    expected_amount: row.expected_amount,
    currency: row.currency,
    cost_date: row.cost_date ?? null,
    status: row.status,
    note: row.note ?? null,
    created_by: row.created_by,
  };
}

/** PostgREST's own precondition for a bulk insert, modelled here so a test can RUN it against the
 *  real builder output rather than assert it about the text of a file. Every object in the array
 *  must carry the same keys; otherwise the whole request is refused with PGRST102 and no SQL is
 *  executed — which is why the failure left no rows and no residue. */
export function allObjectKeysMatch(rows: readonly object[]): boolean {
  if ((rows?.length ?? 0) < 2) return true;
  const shape = (r: object): string => Object.keys(r ?? {}).slice().sort().join("|");
  const first = shape(rows[0]);
  return rows.every((r) => shape(r) === first);
}

/** Snapshots come out of the database as free-form JSON, so every list is read defensively: a
 *  missing, renamed or non-array key yields NOTHING rather than a crash or a fabricated row. */
const readArray = <T,>(v: unknown): readonly T[] => (Array.isArray(v) ? (v as T[]) : []);

export function snapshotStays(snapshot: DraftSnapshot | null | undefined): readonly DraftStay[] {
  return readArray<DraftStay>(snapshot?.stays);
}

export function snapshotNights(snapshot: DraftSnapshot | null | undefined): readonly DraftNight[] {
  return readArray<DraftNight>(snapshot?.nights);
}

export function snapshotServiceLines(snapshot: DraftSnapshot | null | undefined): readonly DraftServiceLine[] {
  return readArray<DraftServiceLine>(snapshot?.lines);
}

/** ONLY A REAL CATALOGUE UUID MAY BECOME A PAYABLE IDENTITY. A quoted stay may carry a placeholder
 *  or a free-typed hotel name instead of a catalogue id; attaching that to a cost line would put an
 *  invented supplier on the AP ledger. Anything that is not a uuid becomes null, and the row is
 *  still written — the operator picks the supplier. */
export function draftSupplierId(hotelId: unknown): string | null {
  const s = String(hotelId ?? "");
  return /^[0-9a-f-]{36}$/i.test(s) ? s : null;
}

/** The quotation's own service categories mapped onto the seven `reservation_cost.category` values
 *  the CHECK constraint allows (0015/0024). Unknown kinds fall to `other` rather than being dropped
 *  — a line the operator cannot see is worse than one filed under a generic heading. */
const SERVICE_CATEGORY: Readonly<Record<string, string>> = Object.freeze({
  meal: "restaurant", museum: "entrance", entrance: "entrance", guide: "guide",
  transport: "transport", water: "other", exp: "other", other: "other",
});

export function serviceCostCategory(cat: unknown): string {
  return SERVICE_CATEGORY[String(cat ?? "")] ?? "other";
}

/** units × price, rounded to cents. DELIBERATELY NOT the `cents()` helper above: that one also
 *  clamps at zero, and this half must keep the arithmetic it has always had, byte for byte. A
 *  negative here is only reachable from a negative quoted price and the numeric CHECK refuses it
 *  out loud — changing that is a behaviour question for its own slice, not a silent edit in a
 *  refactor. */
export function serviceCostAmount(units: unknown, price: unknown): number {
  return Math.round(((Number(units) || 0) * (Number(price) || 0)) * 100) / 100;
}

/** A per-person line is priced per pax and the cost column is a TOTAL, so the description carries
 *  the instruction rather than the code inventing a pax count. Unchanged wording. */
export function serviceCostDescription(name: unknown, scope: unknown): string {
  const n = String(name ?? "");
  return String(scope ?? "") === "pp" ? `${n} (per pax — set total)` : n;
}

/** Never empty: a blank currency would be stored as the column default and re-price the line. */
export function serviceCostCurrency(cur: unknown): string {
  return String(cur ?? "") || "USD";
}

/** THE HOTEL CANDIDATES — one per quoted stay, in snapshot order, always built regardless of
 *  scope. This is the promise PFR-AC2 makes to a converted booking, so it is a function that can
 *  be CALLED with a real-shaped snapshot rather than a loop that can only be read. */
export function buildHotelCostCandidates(
  snapshot: DraftSnapshot | null | undefined, owner: DraftCostOwner,
): DraftCostCandidate[] {
  const nights = snapshotNights(snapshot);
  const out: DraftCostCandidate[] = [];
  snapshotStays(snapshot).forEach((st, i) => {
    const amount = hotelCostAmount(nights, i);
    out.push(costCandidate({
      tenant_id: owner.tenantId, office_id: owner.officeId, reservation_id: owner.reservationId,
      supplier_id: draftSupplierId(st?.hotelId), category: "hotel",
      description: hotelCostDescription(st?.hotelName, st?.nights),
      amount, expected_amount: amount,
      currency: hotelCostCurrency(nights, i),
      cost_date: hotelCostDate(snapshot?.checkIns, i),
      status: "pending", note: HOTEL_DRAFT_NOTE, created_by: owner.userId,
    }));
  });
  return out;
}

/** THE SERVICE CANDIDATES — meals, entrances, guides and the rest of the quoted lines. Built ONLY
 *  for the manual button. PFR-AC2 does not auto-create these on conversion: a per-person price
 *  would land in a total column, a museum combo double-counts its member lines, and transport is
 *  not in the snapshot at all (PFR-AC1 discovery). No supplier id: the quotation does not name one
 *  for a service line, and inventing one would put a fabricated payee on the AP ledger.
 *
 *  COST-DRAFT-01 — the three trailing columns are now STATED rather than left off. Each one is
 *  set to exactly what the column default would have produced, so a service row stores what it
 *  has always stored:
 *      cost_date  → null      the column has no default; the quotation does not date a service
 *      status     → 'pending' the column default, and the only status a fresh draft may have
 *      note       → null      the column has no default; only the hotel half authors a warning
 *  Stating them is not cosmetic. These rows travel to the database in the SAME bulk insert as the
 *  hotel rows, and PostgREST refuses an array whose objects do not share one key set. */
export function buildServiceCostCandidates(
  snapshot: DraftSnapshot | null | undefined, owner: DraftCostOwner,
): DraftCostCandidate[] {
  return snapshotServiceLines(snapshot).map((l) => {
    const amount = serviceCostAmount(l?.units, l?.price);
    return costCandidate({
      tenant_id: owner.tenantId, office_id: owner.officeId, reservation_id: owner.reservationId,
      supplier_id: null, category: serviceCostCategory(l?.cat),
      description: serviceCostDescription(l?.name, l?.scope),
      amount, expected_amount: amount, currency: serviceCostCurrency(l?.cur),
      cost_date: null, status: "pending", note: null,
      created_by: owner.userId,
    });
  });
}

/** EVERY candidate row this project will build, for either caller.
 *
 *  The hotel rows are NOT inside a scope branch, and that is the point of the addendum: the only
 *  thing `scope` decides is whether the SERVICE rows are added on top. Written this way, "hotel
 *  scope still drafts the hotels" is a fact a test can execute, and the four mutants that survived
 *  the first version of this slice each change an observable answer. */
export function buildCostCandidates(
  snapshot: DraftSnapshot | null | undefined, owner: DraftCostOwner, scope: DraftCostScope,
): DraftCostCandidate[] {
  const hotel = buildHotelCostCandidates(snapshot, owner);
  return scope === "all" ? [...hotel, ...buildServiceCostCandidates(snapshot, owner)] : hotel;
}

/** How many candidates the top-up rule dropped. Reported to the operator (Revisor MINOR-3): the
 *  count of rows WRITTEN on its own reads as the whole answer, so a run that quietly skipped four
 *  restaurant lines looked identical to one that had four fewer to draft. */
export function skippedCandidateCount(candidates: number, remaining: number): number {
  const dropped = (Number(candidates) || 0) - (Number(remaining) || 0);
  return dropped > 0 ? Math.floor(dropped) : 0;
}
