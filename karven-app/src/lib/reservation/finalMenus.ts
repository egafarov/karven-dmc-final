// S4 (LEG-013) — Final document MENUS section: client-safe dish content only.
//
// Builds the MENUS list for the Final itinerary from the CONFIRMED restaurant assignments
// (0064 reservation_supplier_assignment) plus the restaurant / restaurant_menu catalogues.
// Client-safety rules (LEG-012/LEG-013, and AQA-030/031 financial separation):
//   * only CONFIRMED restaurant assignments appear (status = 'confirmed');
//   * each entry shows the confirmed restaurant NAME + the selected menu's client-safe `content`
//     (the dishes) — NEVER the internal technical menu name (`restaurant_menu.name`);
//   * a confirmed restaurant WITHOUT a selected menu → `content = null` → render "Menu: TBA";
//   * no cost/currency/menu-name/id ever enters the returned model (nothing internal can leak);
//   * an assignment whose restaurant is missing from the catalogue is skipped (never emit a raw id).
// Pure + deterministic (no I/O, no clock) so it is fully unit-testable.

export type RestaurantAssignmentLite = {
  category: string;
  status: string;
  restaurant_id: string | null;
  restaurant_menu_id: string | null;
};
export type RestaurantLite = { id: string; name: string | null };
export type RestaurantMenuLite = { id: string; content: string | null };

export type FinalMenuEntry = {
  restaurantName: string;
  content: string | null; // client-safe dish content; null → the UI renders MENU_TBA
};

export const MENU_TBA = "Menu: TBA";

export function finalMenus(
  assignments: RestaurantAssignmentLite[],
  restaurants: RestaurantLite[],
  menus: RestaurantMenuLite[],
): FinalMenuEntry[] {
  const nameById = new Map(restaurants.map((r) => [r.id, (r.name ?? "").trim()]));
  const contentById = new Map(menus.map((m) => [m.id, (m.content ?? "").trim() || null]));
  const seen = new Set<string>();
  const out: FinalMenuEntry[] = [];

  for (const a of assignments ?? []) {
    if (a.category !== "restaurant") continue; // only restaurants have menus
    if (a.status !== "confirmed") continue; // only confirmed restaurants reach the Final doc
    if (!a.restaurant_id) continue;
    const restaurantName = nameById.get(a.restaurant_id) ?? "";
    if (!restaurantName) continue; // unknown/inactive catalogue row → skip, never expose an id

    // client-safe dish content ONLY — the internal restaurant_menu.name is never read here
    const content = a.restaurant_menu_id ? contentById.get(a.restaurant_menu_id) ?? null : null;

    const key = restaurantName.toLowerCase() + "|" + (a.restaurant_menu_id ?? "");
    if (seen.has(key)) continue; // dedupe identical confirmed restaurant+menu
    seen.add(key);
    out.push({ restaurantName, content });
  }

  out.sort((x, y) => x.restaurantName.localeCompare(y.restaurantName));
  return out;
}
