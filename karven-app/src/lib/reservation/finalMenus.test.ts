import { describe, it, expect } from "vitest";
import { finalMenus, MENU_TBA, type RestaurantAssignmentLite } from "./finalMenus";

const rest = [
  { id: "r1", name: "Novbahar" },
  { id: "r2", name: "Khan Baghi" },
  { id: "r3", name: "Mugam Club" },
];
const menus = [
  { id: "m1", content: "Salads · Qutab · Shah Plov · Tea" },
  { id: "m2", content: "Open buffet — hot & cold, dessert station" },
  { id: "m3", content: "   " }, // blank content → treated as no menu
];
const A = (p: Partial<RestaurantAssignmentLite>): RestaurantAssignmentLite => ({
  category: "restaurant",
  status: "confirmed",
  restaurant_id: null,
  restaurant_menu_id: null,
  ...p,
});

describe("finalMenus (LEG-013 — client-safe MENUS)", () => {
  it("confirmed restaurant WITH a menu shows the client-safe dish content", () => {
    const out = finalMenus([A({ restaurant_id: "r1", restaurant_menu_id: "m1" })], rest, menus);
    expect(out).toEqual([{ restaurantName: "Novbahar", content: "Salads · Qutab · Shah Plov · Tea" }]);
  });

  it("confirmed restaurant WITHOUT a menu → content null (UI renders Menu: TBA)", () => {
    const out = finalMenus([A({ restaurant_id: "r2" })], rest, menus);
    expect(out).toEqual([{ restaurantName: "Khan Baghi", content: null }]);
    expect(MENU_TBA).toBe("Menu: TBA");
  });

  it("a menu row with blank content is treated as no menu (TBA), never an empty string", () => {
    const out = finalMenus([A({ restaurant_id: "r3", restaurant_menu_id: "m3" })], rest, menus);
    expect(out).toEqual([{ restaurantName: "Mugam Club", content: null }]);
  });

  it("excludes non-confirmed restaurants (assigned / cancelled)", () => {
    const out = finalMenus(
      [A({ restaurant_id: "r1", restaurant_menu_id: "m1", status: "assigned" }),
       A({ restaurant_id: "r2", status: "cancelled" })],
      rest, menus,
    );
    expect(out).toEqual([]);
  });

  it("excludes non-restaurant categories entirely", () => {
    const out = finalMenus(
      [{ category: "hotel", status: "confirmed", restaurant_id: null, restaurant_menu_id: null },
       { category: "guide", status: "confirmed", restaurant_id: null, restaurant_menu_id: null }],
      rest, menus,
    );
    expect(out).toEqual([]);
  });

  it("skips an assignment whose restaurant is not in the catalogue (never leaks a raw id)", () => {
    const out = finalMenus([A({ restaurant_id: "unknown", restaurant_menu_id: "m1" })], rest, menus);
    expect(out).toEqual([]);
  });

  it("dedupes an identical confirmed restaurant+menu, keeps distinct menus at one restaurant", () => {
    const dup = finalMenus(
      [A({ restaurant_id: "r1", restaurant_menu_id: "m1" }),
       A({ restaurant_id: "r1", restaurant_menu_id: "m1" })],
      rest, menus,
    );
    expect(dup).toHaveLength(1);
    const twoMenus = finalMenus(
      [A({ restaurant_id: "r1", restaurant_menu_id: "m1" }),
       A({ restaurant_id: "r1", restaurant_menu_id: "m2" })],
      rest, menus,
    );
    expect(twoMenus).toHaveLength(2);
  });

  it("sorts entries by restaurant name and never exposes internal fields (only name + content)", () => {
    const out = finalMenus(
      [A({ restaurant_id: "r3" }), A({ restaurant_id: "r1", restaurant_menu_id: "m1" }), A({ restaurant_id: "r2" })],
      rest, menus,
    );
    expect(out.map((e) => e.restaurantName)).toEqual(["Khan Baghi", "Mugam Club", "Novbahar"]);
    // structural client-safety: each entry has EXACTLY restaurantName + content (no menu name / id / cost)
    for (const e of out) expect(Object.keys(e).sort()).toEqual(["content", "restaurantName"]);
  });
});
