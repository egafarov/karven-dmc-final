/**
 * F4.3 — PURE materialization helpers (no Supabase, no env, no calculation).
 *
 * SALES: merge an approved contribution's days into snapshot.program.
 * FINAL: convert an approved contribution's day patches into itinerary_day
 *        insert/update operations.
 *
 * HARD RULES (F4.0 §5 / F1 §6): only the contribution's own days are touched;
 * other offices' and the owner's days are never overwritten; a day_no owned by
 * someone else is a CONFLICT that STOPS materialization; NO pricing/results/
 * tiers/fx/markup/cost/sell field is ever read or written; usageCount is NOT
 * recalculated; NO reservation_segment writes; NO money fields.
 */
import { assertDaysContentAllowed } from "./contributionGuards";

/** Program day as stored in snapshot.program after materialization.
 *  `officeId` marks contributed days so re-approves replace only OWN days. */
export interface MaterializedProgramDay {
  title: string;
  items: Array<{ name: string }>;
  officeId?: string;
}

export class MaterializeConflictError extends Error {
  readonly conflicts: string[];
  constructor(conflicts: string[]) {
    super(`Day conflict — materialization stopped: ${conflicts.join("; ")}. Resolve manually, then approve again.`);
    this.name = "MaterializeConflictError";
    this.conflicts = conflicts;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

const dayNoOf = (day: Record<string, unknown>, fallback: number): number => {
  const raw = day.dayNo ?? day.day_no ?? fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error(`Invalid day number: ${String(raw)}`);
  return n;
};

/* ── SALES: merge into snapshot.program ───────────────────────────────────── */

/** Merges contribution days into the existing program array (never mutates the
 *  input). Position = dayNo (1-based). Replacing is allowed ONLY when the slot
 *  is already owned by the SAME office; anything else (owner's day / another
 *  office / gap beyond the program end) is a conflict. Written days carry a
 *  strict whitelist: title, items[].name, officeId — nothing else survives. */
export function mergeSalesProgram(
  existingProgram: unknown, contributionDays: unknown, officeId: string,
): MaterializedProgramDay[] {
  assertDaysContentAllowed(contributionDays); // array + no money keys (defense in depth)
  if (!officeId) throw new Error("Missing contribution office.");

  const program: MaterializedProgramDay[] = Array.isArray(existingProgram)
    ? existingProgram.map((d) => (isObj(d)
        ? {
            title: typeof d.title === "string" ? d.title : "",
            items: Array.isArray(d.items)
              ? d.items.filter(isObj).map((i) => ({ name: typeof i.name === "string" ? i.name : "" }))
              : [],
            ...(typeof d.officeId === "string" ? { officeId: d.officeId } : {}),
          }
        : { title: "", items: [] }))
    : [];

  const entries = (contributionDays as unknown[])
    .map((day, idx) => {
      if (!isObj(day)) throw new Error(`Day ${idx + 1} of the contribution is not an object.`);
      return { day, dayNo: dayNoOf(day, idx + 1) };
    })
    .sort((a, b) => a.dayNo - b.dayNo);

  const conflicts: string[] = [];
  for (const { day, dayNo } of entries) {
    const pos = dayNo - 1;
    const clean: MaterializedProgramDay = {
      title: typeof day.title === "string" ? day.title : "",
      items: Array.isArray(day.items)
        ? day.items.filter(isObj).map((i) => ({ name: typeof i.name === "string" ? i.name : "" }))
        : [],
      officeId,
    };
    if (pos < program.length) {
      const slotOffice = program[pos].officeId;
      if (slotOffice !== officeId) {
        conflicts.push(`day ${dayNo} belongs to ${slotOffice ? `office ${slotOffice}` : "the owner office"}`);
        continue;
      }
      program[pos] = clean;
    } else if (pos === program.length) {
      program.push(clean);
    } else {
      conflicts.push(`day ${dayNo} is beyond the program (program has ${program.length} days)`);
    }
  }
  if (conflicts.length) throw new MaterializeConflictError(conflicts);
  return program;
}

/* ── FINAL: itinerary_day upsert operations ───────────────────────────────── */

/** Whitelisted contribution-day fields → itinerary_day columns (NO money). */
const FINAL_FIELD_MAP: ReadonlyArray<readonly [camel: string, column: string]> = [
  ["dayDate", "day_date"], ["title", "title"], ["summary", "summary"],
  ["hotel", "hotel"], ["guide", "guide"], ["transport", "transport"],
  ["meals", "meals"], ["notes", "notes"],
];

export interface ExistingFinalDay { id: string; day_no: number; office_id: string | null }
export interface FinalDayOps {
  /** New rows — caller completes them with tenant_id/reservation_id/created_by. */
  inserts: Array<Record<string, unknown>>;
  updates: Array<{ id: string; patch: Record<string, unknown> }>;
}

/** Converts final-stage contribution days into insert/update ops against the
 *  reservation's existing itinerary_day rows. A day_no that exists with a
 *  DIFFERENT office_id is a conflict (owner's/another office's row is never
 *  overwritten). office_id is ALWAYS the contribution's office. */
export function buildFinalDayOps(
  contributionDays: unknown, officeId: string, existing: ExistingFinalDay[],
): FinalDayOps {
  assertDaysContentAllowed(contributionDays);
  if (!officeId) throw new Error("Missing contribution office.");

  const byNo = new Map<number, ExistingFinalDay>();
  for (const row of existing) byNo.set(row.day_no, row);

  const ops: FinalDayOps = { inserts: [], updates: [] };
  const conflicts: string[] = [];
  const seen = new Set<number>();

  (contributionDays as unknown[]).forEach((day, idx) => {
    if (!isObj(day)) throw new Error(`Day ${idx + 1} of the contribution is not an object.`);
    const dayNo = dayNoOf(day, idx + 1);
    if (seen.has(dayNo)) throw new Error(`Duplicate day ${dayNo} in the contribution.`);
    seen.add(dayNo);

    const fields: Record<string, unknown> = {};
    for (const [camel, column] of FINAL_FIELD_MAP) {
      if (day[camel] !== undefined) fields[column] = day[camel];
    }

    const current = byNo.get(dayNo);
    if (current) {
      if (current.office_id !== officeId) {
        conflicts.push(`day ${dayNo} belongs to ${current.office_id ? `office ${current.office_id}` : "the owner office"}`);
        return;
      }
      ops.updates.push({ id: current.id, patch: { ...fields, office_id: officeId } });
    } else {
      ops.inserts.push({ day_no: dayNo, ...fields, office_id: officeId });
    }
  });

  if (conflicts.length) throw new MaterializeConflictError(conflicts);
  return ops;
}
