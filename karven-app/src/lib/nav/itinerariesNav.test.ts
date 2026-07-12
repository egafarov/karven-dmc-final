// P2-CORE-2D B1 — Itineraries navigation model tests (pure).
import { describe, it, expect } from "vitest";
import {
  ITINERARIES_LABEL,
  ITINERARIES_NAV_ITEMS,
  isItinerariesNavItemActive,
  getActiveItinerariesNavItem,
} from "./itinerariesNav";

const ORDERED_IDS = [
  "new_quotation",
  "saved_quotations",
  "itinerary_constructor",
  "templates",
  "tour_library",
];

// Locked labels/routes + descriptions copied verbatim from dashboard/page.tsx navCards.
const EXPECTED = [
  { id: "new_quotation", label: "New Quotation", href: "/quote", description: "Build & price a tour from the catalogue" },
  { id: "saved_quotations", label: "Saved Quotations", href: "/quotations", description: "Saved offers, versions, convert to booking" },
  { id: "itinerary_constructor", label: "Itinerary Constructor", href: "/constructor", description: "Drag-and-drop day-by-day planner" },
  { id: "templates", label: "Templates", href: "/templates", description: "Reusable program itineraries" },
  { id: "tour_library", label: "Tour Library", href: "/library", description: "Every tour calculated — filter, reuse, recalc" },
];

describe("itinerariesNav — model shape (§12.1–10)", () => {
  it("1: parent label is exactly 'Itineraries'", () => {
    expect(ITINERARIES_LABEL).toBe("Itineraries");
  });
  it("2: has exactly five items", () => {
    expect(ITINERARIES_NAV_ITEMS).toHaveLength(5);
  });
  it("3: items are in the exact locked order", () => {
    expect(ITINERARIES_NAV_ITEMS.map((i) => i.id)).toEqual(ORDERED_IDS);
  });
  it("4: stable IDs are unique", () => {
    const ids = ITINERARIES_NAV_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("5: labels are unique", () => {
    const labels = ITINERARIES_NAV_ITEMS.map((i) => i.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
  it("6: href values are unique", () => {
    const hrefs = ITINERARIES_NAV_ITEMS.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
  it("7: every href is absolute (starts with '/')", () => {
    ITINERARIES_NAV_ITEMS.forEach((i) => expect(i.href.startsWith("/")).toBe(true));
  });
  it("8: exact id/label/href/description mapping (verbatim dashboard descriptions)", () => {
    expect(
      ITINERARIES_NAV_ITEMS.map((i) => ({ id: i.id, label: i.label, href: i.href, description: i.description })),
    ).toEqual(EXPECTED);
  });
  it("9: descriptions are non-empty", () => {
    ITINERARIES_NAV_ITEMS.forEach((i) => expect(i.description.trim().length).toBeGreaterThan(0));
  });
  it("10: canonical collection cannot be accidentally mutated", () => {
    expect(Object.isFrozen(ITINERARIES_NAV_ITEMS)).toBe(true);
    ITINERARIES_NAV_ITEMS.forEach((i) => expect(Object.isFrozen(i)).toBe(true));
    const before = ITINERARIES_NAV_ITEMS.length;
    expect(() => (ITINERARIES_NAV_ITEMS as unknown as { push: (x: unknown) => void }).push({})).toThrow();
    expect(() => { (ITINERARIES_NAV_ITEMS[0] as unknown as { label: string }).label = "x"; }).toThrow();
    expect(ITINERARIES_NAV_ITEMS.length).toBe(before);
    expect(ITINERARIES_NAV_ITEMS[0].label).toBe("New Quotation");
  });
});

describe("itinerariesNav — exact active matching (§12.11–15)", () => {
  it("11: /quote activates New Quotation", () => {
    expect(getActiveItinerariesNavItem("/quote")?.id).toBe("new_quotation");
  });
  it("12: /quotations activates Saved Quotations", () => {
    expect(getActiveItinerariesNavItem("/quotations")?.id).toBe("saved_quotations");
  });
  it("13: /constructor activates Itinerary Constructor", () => {
    expect(getActiveItinerariesNavItem("/constructor")?.id).toBe("itinerary_constructor");
  });
  it("14: /templates activates Templates", () => {
    expect(getActiveItinerariesNavItem("/templates")?.id).toBe("templates");
  });
  it("15: /library activates Tour Library", () => {
    expect(getActiveItinerariesNavItem("/library")?.id).toBe("tour_library");
  });
  it("15b: isItinerariesNavItemActive is true for each item on its own exact href", () => {
    ITINERARIES_NAV_ITEMS.forEach((i) => expect(isItinerariesNavItemActive(i.href, i.href)).toBe(true));
  });
});

describe("itinerariesNav — boundary safety (§12.16–20)", () => {
  it("16: /quote does not match /quotations", () => {
    expect(isItinerariesNavItemActive("/quote", "/quotations")).toBe(false);
    expect(getActiveItinerariesNavItem("/quote")?.id).toBe("new_quotation");
  });
  it("17: /quotations does not match /quote", () => {
    expect(isItinerariesNavItemActive("/quotations", "/quote")).toBe(false);
    expect(getActiveItinerariesNavItem("/quotations")?.id).toBe("saved_quotations");
  });
  it("18: /library-old does not match /library", () => {
    expect(isItinerariesNavItemActive("/library-old", "/library")).toBe(false);
    expect(getActiveItinerariesNavItem("/library-old")).toBeNull();
  });
  it("19: /templates2 does not match /templates", () => {
    expect(isItinerariesNavItemActive("/templates2", "/templates")).toBe(false);
    expect(getActiveItinerariesNavItem("/templates2")).toBeNull();
  });
  it("20: unknown routes return null", () => {
    ["/dashboard", "/reservations", "/partners", "/settings", "/random", "/quotebar"].forEach((p) =>
      expect(getActiveItinerariesNavItem(p)).toBeNull());
  });
});

describe("itinerariesNav — nested / deep routes (§12.21–26)", () => {
  it("21: /quote/multi activates New Quotation", () => {
    expect(getActiveItinerariesNavItem("/quote/multi")?.id).toBe("new_quotation");
  });
  it("22: quotation detail activates Saved Quotations", () => {
    expect(getActiveItinerariesNavItem("/quotations/449c8b2f-1234")?.id).toBe("saved_quotations");
  });
  it("23: Sales Itinerary detail activates Saved Quotations", () => {
    expect(getActiveItinerariesNavItem("/quotations/449c8b2f-1234/sales-itinerary")?.id).toBe("saved_quotations");
  });
  it("24: template detail activates Templates", () => {
    expect(getActiveItinerariesNavItem("/templates/tmpl-42")?.id).toBe("templates");
  });
  it("25: constructor nested path behaves deterministically", () => {
    expect(getActiveItinerariesNavItem("/constructor/anything/deep")?.id).toBe("itinerary_constructor");
  });
  it("26: library nested path behaves deterministically", () => {
    expect(getActiveItinerariesNavItem("/library/anything")?.id).toBe("tour_library");
  });
});

describe("itinerariesNav — deep-link (query/hash) compatibility (§10)", () => {
  it("resolves /quote?constructorId=... to New Quotation", () => {
    expect(getActiveItinerariesNavItem("/quote?constructorId=abc-123")?.id).toBe("new_quotation");
  });
  it("resolves /quote?from=... to New Quotation", () => {
    expect(getActiveItinerariesNavItem("/quote?from=dashboard")?.id).toBe("new_quotation");
  });
  it("resolves a query on the Sales Itinerary deep link to Saved Quotations", () => {
    expect(getActiveItinerariesNavItem("/quotations/abc/sales-itinerary?tab=day1")?.id).toBe("saved_quotations");
  });
  it("resolves /templates/<id>#section to Templates", () => {
    expect(getActiveItinerariesNavItem("/templates/tmpl-42#pricing")?.id).toBe("templates");
  });
  it("a query does not let /quote leak into /quotations", () => {
    expect(getActiveItinerariesNavItem("/quote?x=1")?.id).toBe("new_quotation");
    expect(getActiveItinerariesNavItem("/quotations?x=1")?.id).toBe("saved_quotations");
  });
});

describe("itinerariesNav — normalization (§12.27–31)", () => {
  it("27: trailing slash still matches", () => {
    expect(getActiveItinerariesNavItem("/quote/")?.id).toBe("new_quotation");
    expect(getActiveItinerariesNavItem("/templates/")?.id).toBe("templates");
    expect(isItinerariesNavItemActive("/templates/", "/templates")).toBe(true);
  });
  it("28: '/' returns null", () => {
    expect(getActiveItinerariesNavItem("/")).toBeNull();
  });
  it("29: empty / whitespace string returns null", () => {
    expect(getActiveItinerariesNavItem("")).toBeNull();
    expect(getActiveItinerariesNavItem("   ")).toBeNull();
  });
  it("30: invalid (non-string) input follows the typed contract deterministically", () => {
    const bad = [null, undefined, 123, {}, []];
    bad.forEach((v) => {
      expect(getActiveItinerariesNavItem(v as unknown as string)).toBeNull();
      expect(isItinerariesNavItemActive(v as unknown as string, "/quote")).toBe(false);
      expect(isItinerariesNavItemActive("/quote", v as unknown as string)).toBe(false);
    });
  });
  it("31: helpers do not mutate the model across calls", () => {
    const snapshot = JSON.stringify(ITINERARIES_NAV_ITEMS);
    ["/quote", "/quotations/x", "/", "", "/templates/", "/library/deep"].forEach((p) => {
      getActiveItinerariesNavItem(p);
      isItinerariesNavItemActive(p, "/quote");
    });
    expect(JSON.stringify(ITINERARIES_NAV_ITEMS)).toBe(snapshot);
  });
});

describe("itinerariesNav — scope invariants (§12.32–36)", () => {
  it("32: no /itineraries route exists in the model", () => {
    expect(ITINERARIES_NAV_ITEMS.some((i) => i.href === "/itineraries")).toBe(false);
    expect(ITINERARIES_NAV_ITEMS.some((i) => i.href.startsWith("/itineraries"))).toBe(false);
    expect(getActiveItinerariesNavItem("/itineraries")).toBeNull();
    expect(getActiveItinerariesNavItem("/itineraries/quote")).toBeNull();
  });
  it("33: no duplicate 'Quotation Builder' item; exactly one /quote entry", () => {
    expect(ITINERARIES_NAV_ITEMS.some((i) => i.label === "Quotation Builder")).toBe(false);
    expect(ITINERARIES_NAV_ITEMS.filter((i) => i.href === "/quote")).toHaveLength(1);
  });
  it("34: no reservations / pricing / catalogue / admin links", () => {
    const forbidden = new Set([
      "/reservations", "/partners", "/hotels", "/landmarks", "/restaurants", "/guides",
      "/transport", "/optionals", "/extra-services", "/reports", "/settings", "/offices",
      "/users", "/pricing", "/dashboard",
    ]);
    ITINERARIES_NAV_ITEMS.forEach((i) => expect(forbidden.has(i.href)).toBe(false));
  });
  it("35: items carry no permission/auth/role/icon metadata", () => {
    ITINERARIES_NAV_ITEMS.forEach((i) =>
      expect(Object.keys(i).sort()).toEqual(["description", "href", "id", "label"]));
  });
  it("36: matching returns at most one item for any path", () => {
    const paths = [
      "/quote", "/quotations", "/constructor", "/templates", "/library",
      "/quote/multi", "/quotations/x/sales-itinerary", "/templates/y", "/constructor/z", "/library/w",
      "/", "", "/dashboard", "/itineraries", "/quotebar", "/library-old",
    ];
    paths.forEach((p) => {
      const matches = ITINERARIES_NAV_ITEMS.filter((i) => isItinerariesNavItemActive(p, i.href));
      expect(matches.length).toBeLessThanOrEqual(1);
      const active = getActiveItinerariesNavItem(p);
      if (active) {
        expect(matches).toHaveLength(1);
        expect(matches[0].id).toBe(active.id);
      } else {
        expect(matches).toHaveLength(0);
      }
    });
  });
});
