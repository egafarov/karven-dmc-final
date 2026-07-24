// alpha Repair Pack 1c — source-pin (same style as alphaRepairPack1b.test.ts). Pins the no-migration
// date-display polish: the reservation detail header subtitle + "Dates" row, the quotations pipeline
// list (travel range + sent date), and the guides/restaurants catalog validity dates now render
// through the shared formatDMY / formatDMYRange helpers ("17 Jul 2026") instead of raw ISO
// ("2026-07-17"). Display-only — no DB values, no business/pricing logic touched.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

describe("alpha Repair Pack 1c — reservation detail dates are day-month-year", () => {
  const client = stripComments(read("./reservations/[id]/ReservationDetailClient.tsx"));
  const page = stripComments(read("./reservations/[id]/page.tsx"));

  it("the header subtitle renders the travel range via formatDMYRange, not raw ISO", () => {
    expect(client).toContain('import { formatDMYRange } from "@/lib/format/date"');
    expect(client).toContain("{formatDMYRange(r.start_date, r.end_date)}");
    expect(client).not.toContain('{r.start_date ?? "—"}{r.end_date');
  });

  it("the header 'Dates' payload is built with formatDMYRange, not a raw ISO string", () => {
    expect(page).toContain('import { formatDMYRange } from "@/lib/format/date"');
    expect(page).toContain("dates: formatDMYRange(");
    expect(page).not.toContain("${r.start_date} → ${r.end_date");
  });
});

describe("alpha Repair Pack 1c — quotations pipeline list dates are day-month-year", () => {
  const src = stripComments(read("./quotations/QuotationsClient.tsx"));

  it("imports the shared date helpers", () => {
    expect(src).toContain('import { formatDMY, formatDMYRange } from "@/lib/format/date"');
  });

  it("renders the travel range + sent date via the helpers, not raw ISO", () => {
    expect(src).toContain("{formatDMYRange(r.start_date, r.end_date)}");
    expect(src).toContain("{formatDMY(r.sent_at)}");
    expect(src).not.toContain('{r.start_date ?? "—"}{r.end_date');
    expect(src).not.toContain('{r.sent_at ?? "—"}');
  });
});

describe("alpha Repair Pack 1c — catalog validity dates are day-month-year", () => {
  const guides = stripComments(read("./guides/GuidesClient.tsx"));
  const restaurants = stripComments(read("./restaurants/RestaurantsClient.tsx"));

  it("guide rate validity renders via formatDMY, not raw ISO", () => {
    expect(guides).toContain('import { formatDMY } from "@/lib/format/date"');
    expect(guides).toContain("{formatDMY(r.valid_to)}");
    expect(guides).not.toContain('{r.valid_to ?? "—"}');
  });

  it("restaurant menu validity renders via formatDMY, not raw ISO", () => {
    expect(restaurants).toContain('import { formatDMY } from "@/lib/format/date"');
    expect(restaurants).toContain("{formatDMY(m.valid_to)}");
    expect(restaurants).not.toContain('{m.valid_to ?? "—"}');
  });
});
