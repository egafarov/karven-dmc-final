// S4 (LEG-013) — Final itinerary MENUS wiring, source-pin (the page uses async server data +
// is large, so no render; mirrors lib/reports/profitDisplayCleanupS02.test.ts).
// Pins that the Final doc surfaces client-safe dish `content` for confirmed restaurants and
// never loads/shows the internal restaurant_menu.name.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const pageSrc = readFileSync(resolve(HERE, "final-itinerary/page.tsx"), "utf8");

describe("final-itinerary MENUS section (LEG-013) is wired client-safely", () => {
  it("imports and uses the finalMenus lib", () => {
    expect(pageSrc).toContain('from "@/lib/reservation/finalMenus"');
    expect(pageSrc).toContain("finalMenus(");
  });

  it("loads restaurant_menu with content only — never the internal menu name", () => {
    expect(pageSrc).toContain('.from("restaurant_menu").select("id, content")');
    // the Final page must not read the internal technical menu name anywhere
    expect(pageSrc).not.toMatch(/restaurant_menu[\s\S]{0,40}\bname\b/);
  });

  it("renders a MENUS section with a Menu: TBA fallback", () => {
    expect(pageSrc).toContain(">Menus<");
    expect(pageSrc).toContain("MENU_TBA");
    expect(pageSrc).toContain("menus.length > 0");
    expect(pageSrc).toContain("m.restaurantName");
    expect(pageSrc).toContain("m.content");
  });

  it("only confirmed restaurant assignments feed the MENUS load (no cost/currency selected)", () => {
    expect(pageSrc).toContain('.eq("category", "restaurant")');
    expect(pageSrc).toContain('a.status === "confirmed"');
    expect(pageSrc).not.toMatch(/restaurant_menu[\s\S]{0,60}(cost_pp|currency)/);
  });
});
