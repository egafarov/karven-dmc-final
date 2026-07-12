// Quotation day-by-day programme — the commercial itinerary shown on the Sales Itinerary.
// Built inline in the quotation from the catalogue (landmarks bring their description).
// This is descriptive only — it has NO effect on pricing (hotels + service lines + tiers).

export type ProgramCat = "land" | "meal" | "guide" | "trans" | "note" | "custom";
export const PROGRAM_CATS: ProgramCat[] = ["land", "meal", "guide", "trans", "note", "custom"];

export type ProgramItem = { cat: ProgramCat; name: string; desc?: string };
export type ProgramDay = { title: string; items: ProgramItem[] };

const isCat = (x: unknown): x is ProgramCat => (PROGRAM_CATS as string[]).includes(String(x));
const str = (x: unknown, max = 300) => (typeof x === "string" ? x : String(x ?? "")).slice(0, max);

/** Seed N empty days titled "Day 1 … Day N" (N = nights + 1, at least 1). */
export function seedProgram(nDays: number): ProgramDay[] {
  const n = Math.max(1, Math.floor(nDays) || 1);
  return Array.from({ length: n }, (_, i) => ({ title: `Day ${i + 1}`, items: [] }));
}

/** Count how many times an item name appears across the whole programme (the ✔ usage tick). */
export function usageCount(days: ProgramDay[], name: string): number {
  let c = 0;
  for (const d of days) for (const it of d.items) if (it.name === name) c++;
  return c;
}

/** Safely parse a snapshot's programme into a typed structure (drops malformed entries). */
export function cleanProgram(raw: unknown): ProgramDay[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((d) => {
    const dd = (d ?? {}) as { title?: unknown; items?: unknown };
    const items = Array.isArray(dd.items)
      ? dd.items
          .map((it) => {
            const ii = (it ?? {}) as { cat?: unknown; name?: unknown; desc?: unknown };
            const name = str(ii.name, 200).trim();
            if (!name) return null;
            const item: ProgramItem = { cat: isCat(ii.cat) ? ii.cat : "custom", name };
            if (ii.desc != null && String(ii.desc).trim()) item.desc = str(ii.desc, 600);
            return item;
          })
          .filter((x): x is ProgramItem => x !== null)
      : [];
    return { title: str(dd.title, 120).trim() || "Day", items };
  });
}

/** True when the programme has at least one item anywhere. */
export function programHasContent(days: ProgramDay[]): boolean {
  return days.some((d) => d.items.length > 0);
}
