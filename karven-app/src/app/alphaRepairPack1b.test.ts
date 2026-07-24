// alpha Repair Pack 1b — source-pin (same style as hotelsRepairPack1.test.ts). These screens need
// Next/Supabase runtime context, so we pin the source of the no-migration UI fixes rather than
// mount them:
//   * the standalone catalog / master-data editors (restaurants, landmarks, extra-services,
//     transport, guides) route their zero-default numeric inputs through the shared <NumberField>
//     (clearable, no "can't delete the leading 0" trap) instead of value={x ?? 0} +
//     parse(...)|| 0 — completing the rollout RP1 started on hotels + constructor;
//   * the reservations cockpit renders the travel date as day-month-year via formatDMY, not raw ISO.
// The `?? 1` minimum-pax fields are intentionally NOT converted here — a "blank settles to 1"
// field conflicts with the clearable-field fix and needs an explicit product decision (see the
// extra-services minPax pin below), so it is deferred to a follow-up pack.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

describe("alpha Repair Pack 1b — Restaurants catalog numeric inputs", () => {
  const src = stripComments(read("./restaurants/RestaurantsClient.tsx"));

  it("imports the shared NumberField", () => {
    expect(src).toContain('import NumberField from "@/components/ui/NumberField"');
  });

  it("routes every restaurant/menu money + count field through NumberField", () => {
    expect(src).toContain("value={f.capacity} onChange={(v) => set({ capacity: v ?? 0 })}");
    expect(src).toContain("value={f.commissionPct} onChange={(v) => set({ commissionPct: v ?? 0 })}");
    expect(src).toContain("value={f.costPp} onChange={(v) => set({ costPp: v ?? 0 })}");
    expect(src).toContain("value={f.minPax} onChange={(v) => set({ minPax: v ?? 0 })}");
    expect(src).toContain("value={f.underMinPrice} onChange={(v) => set({ underMinPrice: v ?? 0 })}");
    expect(src).toContain("value={f.guideFreeMin} onChange={(v) => set({ guideFreeMin: v ?? 0 })}");
  });

  it("has no raw <input type=number> left — the buggy free-typed pattern is gone", () => {
    expect(src).not.toContain('type="number"');
    expect(src).not.toContain("parseInt(e.target.value)");
    expect(src).not.toContain("parseFloat(e.target.value)");
  });
});

describe("alpha Repair Pack 1b — Landmarks catalog numeric inputs", () => {
  const src = stripComments(read("./landmarks/LandmarksClient.tsx"));

  it("imports the shared NumberField", () => {
    expect(src).toContain('import NumberField from "@/components/ui/NumberField"');
  });

  it("routes duration, entrance fee, museum-guide cost and combo price through NumberField", () => {
    expect(src).toContain("value={form.durationMin} onChange={(v) => set({ durationMin: v ?? 0 })}");
    expect(src).toContain("value={form.fee} onChange={(v) => set({ fee: v ?? 0 })}");
    expect(src).toContain("value={form.museumGuideCost} onChange={(v) => set({ museumGuideCost: v ?? 0 })}");
    expect(src).toContain("value={f.price} onChange={(v) => setF({ ...f, price: v ?? 0 })}");
  });

  it("preserves the disabled bindings on the conditional fee fields", () => {
    expect(src).toContain("disabled={form.paid === false}");
    expect(src).toContain("disabled={!form.museumGuideRequired}");
  });

  it("has no raw <input type=number> left", () => {
    expect(src).not.toContain('type="number"');
    expect(src).not.toContain("parseInt(e.target.value)");
    expect(src).not.toContain("parseFloat(e.target.value)");
  });
});

describe("alpha Repair Pack 1b — Extra-services catalog numeric inputs", () => {
  const src = stripComments(read("./extra-services/ExtraServicesClient.tsx"));

  it("imports the shared NumberField and routes the cost field through it", () => {
    expect(src).toContain('import NumberField from "@/components/ui/NumberField"');
    expect(src).toContain("value={f.cost} onChange={(v) => setF({ ...f, cost: v ?? 0 })}");
  });

  it("intentionally leaves the min-pax field on the old pattern (deferred: blank-settles-to-1 needs a product decision)", () => {
    expect(src).toContain("value={f.minPax ?? 1}");
  });
});

describe("alpha Repair Pack 1b — Transport catalog numeric inputs", () => {
  const src = stripComments(read("./transport/TransportClient.tsx"));

  it("imports the shared NumberField", () => {
    expect(src).toContain('import NumberField from "@/components/ui/NumberField"');
  });

  it("routes the suggestion tester, vehicle capacity/suggested-from and route km through NumberField", () => {
    expect(src).toContain("value={testPax} onChange={(v) => setTestPax(v ?? 0)}");
    expect(src).toContain("value={f.maxCapacity} onChange={(v) => setF({ ...f, maxCapacity: v ?? 0 })}");
    expect(src).toContain("value={f.suggestedMin} onChange={(v) => setF({ ...f, suggestedMin: v ?? 0 })}");
    expect(src).toContain("value={f.km} onChange={(v) => setF({ ...f, km: v ?? 0 })}");
  });

  it("has no raw <input type=number> left", () => {
    expect(src).not.toContain('type="number"');
    expect(src).not.toContain("parseInt(e.target.value)");
  });
});

describe("alpha Repair Pack 1b — Guides catalog numeric inputs", () => {
  const src = stripComments(read("./guides/GuidesClient.tsx"));

  it("imports the shared NumberField", () => {
    expect(src).toContain('import NumberField from "@/components/ui/NumberField"');
  });

  it("routes the admin rating and rate amount through NumberField (rating keeps its 0..10 bounds)", () => {
    expect(src).toContain("value={f.rating} onChange={(v) => set({ rating: v ?? 0 })}");
    expect(src).toContain("value={rf.amount} onChange={(v) => setRf({ ...rf, amount: v ?? 0 })}");
    expect(src).toContain("min={0} max={10}");
  });

  it("has no raw <input type=number> left", () => {
    expect(src).not.toContain('type="number"');
    expect(src).not.toContain("parseInt(e.target.value)");
    expect(src).not.toContain("parseFloat(e.target.value)");
  });
});

describe("alpha Repair Pack 1b — Reservations cockpit travel date is day-month-year", () => {
  const src = stripComments(read("./reservations/ReservationsClient.tsx"));

  it("imports the shared formatDMY date helper", () => {
    expect(src).toContain('import { formatDMY } from "@/lib/format/date"');
  });

  it("renders the travel date via formatDMY, not the raw ISO string", () => {
    expect(src).toContain("{formatDMY(r.start_date)}");
    expect(src).not.toContain('{r.start_date ?? "—"}');
  });
});
