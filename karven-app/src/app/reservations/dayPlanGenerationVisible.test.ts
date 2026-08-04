// A-006 (alpha) — THE DAY SKELETON STOPS LYING, AND STOPS FAILING SILENTLY.
//
// Reported: "Generate skeleton" returned HTTP 503 with no useful visible message, and the plan it
// did produce was one day for a 2-night / 3-calendar-day booking.
//
// Two separate defects, both app-level:
//   * the count came from `snapshot.stays` alone. directActions.ts freezes a direct snapshot as
//     `{ direct, saleCurrency, fx, startDate }` — stays ABSENT by design — so `Math.max(1, 0 + 1)`
//     produced exactly one day for every direct reservation, and then said
//     "Generated 1-day skeleton from the booking." as if it had read the booking.
//   * the refusal was THROWN, and Next replaces a thrown action message in production with a
//     generic sentence plus a digest. dayActions.ts recorded that limit itself and said the fix
//     "needs a change in the CALLER, which is outside this slice". This is that change.
//
// The 503 itself is NOT claimed to be fixed here — heavy `force-dynamic` route renders are the
// established suspected root cause (lib/ui/saveOutcome.ts), and route-lightening is a later
// slice. What changed is that this action no longer COUPLES its committed insert to one of those
// renders via `revalidatePath`, which is exactly the amplification W3-004-A removed from
// serviceLineActions.ts.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dayPlanDayCount } from "../../lib/reservation/dayPlanSpan";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const A = () => code(RAW("app/reservations/dayActions.ts"));
const UI = () => code(RAW("app/reservations/[id]/ReservationDetailClient.tsx"));

describe("the scans are not vacuous", () => {
  it("the files are there and are the right ones", () => {
    expect(RAW("app/reservations/dayActions.ts")).toMatch(/^\s*["']use server["']/);
    expect(A()).toContain("export async function generateDaysFromSnapshot(");
    expect(UI()).toContain("const genDays = () => wrap(async () => {");
    expect(A().length).toBeGreaterThan(1200);
  });

  it("the stripper removes prose but keeps live code", () => {
    expect(A()).toContain('.from("itinerary_day").insert(rows)');
    const sample = ["// revalidatePath(`/x`)", "/* Math.max(1, totalNights + 1) */", "const live = keep();"].join("\n");
    expect(code(sample)).not.toContain("revalidatePath");
    expect(code(sample)).not.toContain("Math.max(1, totalNights + 1)");
    expect(code(sample)).toContain("const live = keep();");
  });
});

describe("the day count asks the booking, not only the snapshot", () => {
  it("the alpha reservation now generates 3 days instead of 1", () => {
    // 10-12 Sep 2026, direct, no stays. This is the exact reported case.
    expect(dayPlanDayCount(0, "2026-09-10", "2026-09-12")).toBe(3);
  });

  it("the action reads end_date and delegates the count", () => {
    const a = A();
    expect(a, "the column is selected").toContain('.select("tenant_id, office_id, start_date, end_date, snapshot")');
    expect(a).toContain("const dayCount = dayPlanDayCount(totalNights, start, r.end_date);");
    expect(a, "the silent floor is gone").not.toContain("Math.max(1, totalNights + 1)");
    expect(a, "and nothing else floors it either").not.toMatch(/Math\.max\(\s*1\s*,/);
  });

  it("the quotation path is untouched - stays still win", () => {
    // Guarded in dayPlanSpan.test.ts on behaviour; pinned here on the call, because the ORDER of
    // the two sources is the whole reason this is a fallback and not a redefinition.
    expect(dayPlanDayCount(3, "2026-09-10", "2026-09-12"), "stays say 4, dates say 3").toBe(4);
    expect(A(), "nights are still summed from the stays first").toContain("const totalNights = stays.reduce((n, s) => n + (Number(s.nights) || 0), 0);");
  });

  it("the row shape is byte-for-byte what it always was", () => {
    const a = A();
    expect(a).toContain("day_no: i + 1, day_date: addDaysStr(start, i),");
    expect(a).toContain('title: i === 0 ? "Arrival" : i === dayCount - 1 ? "Departure" : `Day ${i + 1}`');
    expect(a).toContain("hotel: i < totalNights ? (hotelByOffset[i] ?? null) : null,");
  });
});

describe("it fails CLOSED when the dates cannot answer", () => {
  it("an unknowable length refuses instead of generating one day", () => {
    expect(dayPlanDayCount(0, "2026-09-10", null), "no end date").toBeNull();
    expect(A()).toContain("if (dayCount === null) return { created: 0, refusal: DAY_PLAN_NEEDS_END_DATE };");
  });

  it("the refusal fires before any row is built and before the insert", () => {
    const a = A();
    const gate = a.indexOf("if (dayCount === null) return { created: 0, refusal: DAY_PLAN_NEEDS_END_DATE };");
    expect(gate).toBeGreaterThan(-1);
    expect(gate, "before the rows").toBeLessThan(a.indexOf("Array.from({ length: dayCount }"));
    expect(gate, "before the insert").toBeLessThan(a.indexOf('.from("itinerary_day").insert(rows)'));
  });

  it("the sentence names the field to fill in and states nothing was created", () => {
    // Extract the WHOLE declaration, not the first string literal: this sentence is written as two
    // concatenated parts, and a `"([^"]+)"` capture silently read only the first half — which is
    // exactly how a guard passes while protecting nothing.
    const decl = (RAW("app/reservations/dayActions.ts").match(/const DAY_PLAN_NEEDS_END_DATE =[\s\S]*?;/) ?? [""])[0];
    const s = (decl.match(/"([^"]*)"/g) ?? []).map((q) => q.slice(1, -1)).join("");
    expect(s, "the sentence exists").not.toBe("");
    expect(s, "and both halves were captured").toContain("KARVEN counts the days from the booking");
    expect(s.toLowerCase()).toContain("end date");
    expect(s).toMatch(/Nothing has been created/i);
    for (const leak of ["null", "undefined", "snapshot", "end_date", "itinerary_day", "supabase", "PGRST", "row-level security"]) {
      expect(s, `leaks "${leak}"`).not.toContain(leak);
    }
  });
});

describe("the refusal actually reaches the operator", () => {
  it("the action RETURNS it - a throw would be masked by Next in production", () => {
    const a = A();
    expect(a).toContain("Promise<{ created: number; refusal: string | null }>");
    expect(a, "start-date refusal").toContain("return { created: 0, refusal: DAY_PLAN_NEEDS_START_DATE };");
    expect(a, "end-date refusal").toContain("return { created: 0, refusal: DAY_PLAN_NEEDS_END_DATE };");
    expect(a, "read failure").toContain("return { created: 0, refusal: DAY_PLAN_READ_FAILED };");
    expect(a, "refused insert").toContain("return { created: 0, refusal: DAY_PLAN_WRITE_REFUSED };");
  });

  it("the caller re-throws it LOCALLY, where wrap prints it verbatim", () => {
    const u = UI();
    expect(u).toContain("const res = await generateDaysFromSnapshot(r.id);");
    expect(u).toContain("if (res.refusal) throw new Error(res.refusal);");
    expect(u, "and the success line reports the real count")
      .toContain('setMsg(res.created ? `Generated ${res.created}-day skeleton from the booking.` : "Day plan already exists.");');
  });

  it("`wrap` shows a thrown message and refreshes either way - so nothing is silent", () => {
    const u = UI();
    expect(u, "the message is printed, not discarded")
      .toContain("catch (e) { const m = e instanceof Error ? e.message : String(e);");
    expect(u).toContain("finally { router.refresh(); setBusy(false); }");
  });

  it("the button cannot be double-clicked while a generate is in flight", () => {
    const raw = RAW("app/reservations/[id]/ReservationDetailClient.tsx");
    expect(raw).toMatch(/onClick=\{genDays\}\s+disabled=\{busy\}/);
    // ...and `busy` is really raised by `wrap` before the await, or the guard would be decorative.
    expect(UI()).toContain("setBusy(true); setMsg(null); setMsgErr(false); setMsgWarn(false);");
  });
});

describe("no raw database text, and no marker that wrap would print literally", () => {
  it("no driver message is echoed from any day action", () => {
    const a = A();
    expect(a).not.toContain("new Error(error.message)");
    expect(a).not.toContain("new Error(ei.message)");
    expect(a, "no bare .message echo anywhere").not.toMatch(/\.message/);
  });

  it("the module still carries no refusal marker - `wrap` has no decoder", () => {
    // Unchanged rule from PR #102: costActions/serviceLineActions mark refusals because their
    // caller is `wrapMoney`, which decodes. This caller is `wrap`, which prints raw.
    // CODE, not RAW. The module explains in prose WHY it carries no marker, so it necessarily
    // names the marker in a comment — scanning the raw file would fail on the explanation rather
    // than on a defect. (dayActionsStartDateRefusal.test.ts scans the extracted sentence for the
    // same reason.) What must be free of it is the shipped code.
    expect(A(), "no marker in live code").not.toContain("KARVEN_REFUSED");
    expect(A(), "and it imports none of the marker helpers").not.toContain("saveOutcome");
  });

  it("a lost answer is thrown, not reported as 'nothing has been created'", () => {
    const a = A();
    expect(a).toContain('if (String(ei.code ?? "")) return { created: 0, refusal: DAY_PLAN_WRITE_REFUSED };');
    expect(a).toContain('throw new Error("DAY_PLAN_INSERT_LOST_ANSWER");');
    const refused = (RAW("app/reservations/dayActions.ts").match(/const DAY_PLAN_WRITE_REFUSED =[\s\S]*?;/) ?? [""])[0];
    expect(refused, "the coded branch may safely say so").toMatch(/Nothing has been created/);
  });
});

describe("the idempotency that makes a retry safe here is intact", () => {
  it("an existing plan is never regenerated", () => {
    const a = A();
    expect(a).toContain('if ((count ?? 0) > 0) return { created: 0, refusal: null };');
    const guard = a.indexOf('if ((count ?? 0) > 0) return { created: 0, refusal: null };');
    expect(guard, "and it is checked before anything is built")
      .toBeLessThan(a.indexOf('.from("itinerary_day").insert(rows)'));
  });

  it("generate still performs exactly one write and no update or delete", () => {
    const body = A().slice(
      A().indexOf("export async function generateDaysFromSnapshot("),
      A().indexOf("export interface DayInput"),
    );
    expect(body).not.toContain(".delete(");
    expect(body).not.toContain(".update(");
    expect((body.match(/\.insert\(/g) ?? []).length).toBe(1);
  });
});

describe("the day row actions are bound to their reservation", () => {
  it("update and delete match on the reservation id too, not the day id alone", () => {
    const a = A();
    // The two WRITES that gained the binding, pinned by their full expression rather than by a
    // count — `reservation_id` is also (and always was) the filter on the generate-path count
    // query and on addDay's next-number lookup, so a bare occurrence count says nothing about
    // whether the update and the delete are bound.
    expect(a, "update").toContain('.update(clean)\n    .eq("id", id).eq("reservation_id", reservationId).select("id")');
    expect(a, "delete").toContain('.delete()\n    .eq("id", id).eq("reservation_id", reservationId).select("id")');
    expect((a.match(/\.eq\("reservation_id", reservationId\)/g) ?? []).length,
      "two reads (generate count, addDay last) + the two writes above").toBe(4);
    // Non-vacuity: neither write may match on the day id alone any more.
    expect(a, "the unbound update is gone").not.toContain('.update(clean).eq("id", id).select("id")');
    expect(a, "the unbound delete is gone").not.toContain('.delete().eq("id", id).select("id")');
  });
});
