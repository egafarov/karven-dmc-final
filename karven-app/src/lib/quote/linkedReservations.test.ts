/**
 * QUOTEMULTIRES-UI-01 — the grouped read model, EXECUTED.
 *
 * The quotation pipeline used to reduce reservations into `new Map([quotation_id, code])`. A Map
 * holds one value per key, so a second reservation on one quotation silently replaced the first
 * and the screen showed no sign that it existed. `reservation_one_per_quotation` keeps that state
 * out of the database today; the multi-reservation model removes that index, so the read model is
 * corrected first.
 *
 * These tests run the real functions over real inputs. The companion file
 * `src/app/quotations/quotationLinkedReservationsQuoteMultiRes01.test.ts` pins the two screens
 * that consume them.
 */
import { describe, it, expect } from "vitest";
import {
  groupLinkedReservations,
  linkedReservationsFor,
  linkedReservationLabel,
  linkedReservationHref,
  linkedReservationAccessibleName,
  compareLinkedReservations,
  LINKED_RESERVATION_NO_CODE,
  type LinkedReservation,
  type LinkedReservationRow,
} from "./linkedReservations";

const Q1 = "11111111-1111-4111-8111-111111111111";
const Q2 = "22222222-2222-4222-8222-222222222222";

const row = (over: Partial<LinkedReservationRow> = {}): LinkedReservationRow => ({
  id: "r-1", quotation_id: Q1, code: "R-260801-0001", status: "option",
  created_at: "2026-08-01T10:00:00Z", ...over,
});

const codesOf = (list: LinkedReservation[]): string[] => list.map((r) => r.code);
const idsOf = (list: LinkedReservation[]): string[] => list.map((r) => r.id);

/** THE OLD, LOSSY STRUCTURE, kept here verbatim so the loss is demonstrated and not asserted
 *  from memory. This is exactly what `app/quotations/page.tsx` used to build. */
const lossyMap = (rows: LinkedReservationRow[]): Map<string, string> =>
  new Map(rows.filter((r) => r.quotation_id).map((r) => [r.quotation_id as string, r.code as string]));

/** Every ordering of a list, so "input order does not matter" is proved, not hoped. */
function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permutations(rest)) out.push([items[i], ...tail]);
  }
  return out;
}

describe("QUOTEMULTIRES-UI-01 — the defect the old structure had", () => {
  it("the old Map kept ONE reservation out of three; the new grouping keeps all three", () => {
    const rows = [
      row({ id: "a", code: "R-A" }),
      row({ id: "b", code: "R-B" }),
      row({ id: "c", code: "R-C" }),
    ];
    expect(lossyMap(rows).size, "one key, one value").toBe(1);
    expect([...lossyMap(rows).values()], "two of the three are simply gone").toEqual(["R-C"]);

    const kept = linkedReservationsFor(groupLinkedReservations(rows), Q1);
    expect(kept).toHaveLength(3);
    expect(codesOf(kept).sort()).toEqual(["R-A", "R-B", "R-C"]);
  });

  it("no reservation is silently overwritten: the output count equals the linked input count", () => {
    const rows = [
      row({ id: "a", code: "R-A" }), row({ id: "b", code: "R-B" }),
      row({ id: "c", code: "R-C", quotation_id: Q2 }),
      row({ id: "d", code: "R-D", quotation_id: null }),
    ];
    const grouped = groupLinkedReservations(rows);
    const total = [...grouped.values()].reduce((n, list) => n + list.length, 0);
    expect(total, "every row carrying a quotation_id survives").toBe(3);
  });
});

describe("QUOTEMULTIRES-UI-01 — cardinality", () => {
  it("zero linked reservations is an EMPTY LIST, never null or undefined", () => {
    const grouped = groupLinkedReservations([row({ quotation_id: Q2 })]);
    const none = linkedReservationsFor(grouped, Q1);
    expect(Array.isArray(none)).toBe(true);
    expect(none).toHaveLength(0);
    expect(none).not.toBeNull();
    expect(none).not.toBeUndefined();
  });

  it("one linked reservation appears exactly once", () => {
    const kept = linkedReservationsFor(groupLinkedReservations([row({ id: "a", code: "R-A" })]), Q1);
    expect(kept).toHaveLength(1);
    expect(codesOf(kept)).toEqual(["R-A"]);
  });

  it("two reservations on one quotation BOTH survive", () => {
    const kept = linkedReservationsFor(groupLinkedReservations([
      row({ id: "a", code: "R-A", created_at: "2026-08-01T10:00:00Z" }),
      row({ id: "b", code: "R-B", created_at: "2026-08-02T10:00:00Z" }),
    ]), Q1);
    expect(kept).toHaveLength(2);
    expect(codesOf(kept)).toEqual(["R-B", "R-A"]);
  });

  it("three reservations on one quotation ALL survive", () => {
    const kept = linkedReservationsFor(groupLinkedReservations([
      row({ id: "a", code: "R-A", created_at: "2026-08-01T10:00:00Z" }),
      row({ id: "b", code: "R-B", created_at: "2026-08-02T10:00:00Z" }),
      row({ id: "c", code: "R-C", created_at: "2026-08-03T10:00:00Z" }),
    ]), Q1);
    expect(kept).toHaveLength(3);
    expect(codesOf(kept)).toEqual(["R-C", "R-B", "R-A"]);
  });

  it("an empty, null or undefined input is an empty map, not a crash", () => {
    expect(groupLinkedReservations([]).size).toBe(0);
    expect(groupLinkedReservations(null).size).toBe(0);
    expect(groupLinkedReservations(undefined).size).toBe(0);
  });
});

describe("QUOTEMULTIRES-UI-01 — deterministic order", () => {
  const three = [
    row({ id: "a", code: "R-A", created_at: "2026-08-01T10:00:00Z" }),
    row({ id: "b", code: "R-B", created_at: "2026-08-03T10:00:00Z" }),
    row({ id: "c", code: "R-C", created_at: "2026-08-02T10:00:00Z" }),
  ];

  it("newest created reservation first", () => {
    expect(codesOf(linkedReservationsFor(groupLinkedReservations(three), Q1)))
      .toEqual(["R-B", "R-C", "R-A"]);
  });

  it("every one of the six input orders produces the same display order", () => {
    const orders = permutations(three).map((p) => codesOf(linkedReservationsFor(groupLinkedReservations(p), Q1)));
    expect(orders).toHaveLength(6);
    for (const seen of orders) expect(seen).toEqual(["R-B", "R-C", "R-A"]);
  });

  it("equal timestamps fall back to the code, A to Z", () => {
    const same = "2026-08-01T10:00:00Z";
    const kept = linkedReservationsFor(groupLinkedReservations([
      row({ id: "x", code: "R-9", created_at: same }),
      row({ id: "y", code: "R-1", created_at: same }),
    ]), Q1);
    expect(codesOf(kept)).toEqual(["R-1", "R-9"]);
  });

  it("equal timestamps AND equal codes fall back to the id, A to Z", () => {
    const same = "2026-08-01T10:00:00Z";
    const kept = linkedReservationsFor(groupLinkedReservations([
      row({ id: "b", code: "R-1", created_at: same }),
      row({ id: "a", code: "R-1", created_at: same }),
    ]), Q1);
    expect(idsOf(kept)).toEqual(["a", "b"]);
  });

  it("two spellings of ONE instant still order, and always the same way", () => {
    const rows = [
      row({ id: "x", code: "R-9", created_at: "2026-08-01T10:00:00Z" }),
      row({ id: "y", code: "R-1", created_at: "2026-08-01T10:00:00+00:00" }),
    ];
    expect(idsOf(linkedReservationsFor(groupLinkedReservations(rows), Q1))).toEqual(["x", "y"]);
    expect(idsOf(linkedReservationsFor(groupLinkedReservations([...rows].reverse()), Q1))).toEqual(["x", "y"]);
  });

  it("a row with an unreadable timestamp sorts LAST instead of jumping to the top", () => {
    const kept = linkedReservationsFor(groupLinkedReservations([
      row({ id: "bad", code: "R-BAD", created_at: "" }),
      row({ id: "ok", code: "R-OK", created_at: "2026-08-01T10:00:00Z" }),
    ]), Q1);
    expect(codesOf(kept)).toEqual(["R-OK", "R-BAD"]);
  });

  it("the comparator is TOTAL — only an identical row compares equal", () => {
    const base: LinkedReservation = { id: "a", code: "R-A", status: "option", created_at: "2026-08-01T10:00:00Z" };
    expect(compareLinkedReservations(base, { ...base })).toBe(0);
    for (const other of [{ ...base, id: "b" }, { ...base, code: "R-B" }, { ...base, created_at: "2026-08-02T10:00:00Z" }]) {
      expect(compareLinkedReservations(base, other), JSON.stringify(other)).not.toBe(0);
      expect(Math.sign(compareLinkedReservations(base, other)))
        .toBe(-Math.sign(compareLinkedReservations(other, base)));
    }
  });
});

describe("QUOTEMULTIRES-UI-01 — groups never cross", () => {
  it("a reservation is only ever in its own quotation's list", () => {
    const grouped = groupLinkedReservations([
      row({ id: "a", code: "R-A", quotation_id: Q1 }),
      row({ id: "b", code: "R-B", quotation_id: Q2 }),
      row({ id: "c", code: "R-C", quotation_id: Q2, created_at: "2026-08-05T10:00:00Z" }),
    ]);
    expect(codesOf(linkedReservationsFor(grouped, Q1))).toEqual(["R-A"]);
    expect(codesOf(linkedReservationsFor(grouped, Q2))).toEqual(["R-C", "R-B"]);
  });

  it("no two quotations share one array", () => {
    const grouped = groupLinkedReservations([
      row({ id: "a", quotation_id: Q1 }), row({ id: "b", quotation_id: Q2 }),
    ]);
    const first = grouped.get(Q1);
    const second = grouped.get(Q2);
    expect(first).not.toBe(second);
    first!.push({ id: "ghost", code: "R-GHOST", status: "option", created_at: "2026-08-09T10:00:00Z" });
    expect(codesOf(second!)).not.toContain("R-GHOST");
  });

  it("a reservation with no quotation_id is a DIRECT reservation and joins no group", () => {
    const grouped = groupLinkedReservations([
      row({ id: "a", quotation_id: null }),
      row({ id: "b", quotation_id: undefined }),
      row({ id: "c", quotation_id: "" }),
    ]);
    expect(grouped.size).toBe(0);
  });
});

describe("QUOTEMULTIRES-UI-01 — a cancelled reservation is still history", () => {
  it("a cancelled reservation stays in its quotation's list", () => {
    const kept = linkedReservationsFor(groupLinkedReservations([
      row({ id: "a", code: "R-A", status: "cancelled" }),
    ]), Q1);
    expect(kept).toHaveLength(1);
    expect(kept[0].status).toBe("cancelled");
  });

  it("no status is filtered out — every reservation status survives grouping", () => {
    const statuses = ["draft", "option", "confirmed", "in_operation", "completed", "cancelled", "archived"];
    const rows = statuses.map((status, i) => row({
      id: `r-${i}`, code: `R-${i}`, status, created_at: `2026-08-0${i + 1}T10:00:00Z`,
    }));
    const kept = linkedReservationsFor(groupLinkedReservations(rows), Q1);
    expect(kept).toHaveLength(statuses.length);
    expect(kept.map((r) => r.status).sort()).toEqual([...statuses].sort());
  });
});

describe("QUOTEMULTIRES-UI-01 — nothing raw reaches the screen", () => {
  it("missing fields become empty strings, never the words null or undefined", () => {
    const kept = linkedReservationsFor(groupLinkedReservations([
      { quotation_id: Q1, id: null, code: undefined, status: null, created_at: undefined },
    ]), Q1);
    expect(kept).toHaveLength(1);
    const asText = JSON.stringify(kept[0]);
    expect(asText).not.toContain("null");
    expect(asText).not.toContain("undefined");
    expect(kept[0]).toEqual({ id: "", code: "", status: "", created_at: "" });
  });

  it("a reservation with no code is still shown, under an authored label", () => {
    const label = linkedReservationLabel({ id: "a", code: "", status: "option", created_at: "" });
    expect(label).toBe(LINKED_RESERVATION_NO_CODE);
    expect(label).not.toMatch(/null|undefined/);
    expect(label).toMatch(/^[A-Za-z][A-Za-z ]*$/);
  });

  it("a whitespace-only code degrades the same way", () => {
    expect(linkedReservationLabel({ id: "a", code: "   ", status: "option", created_at: "" }))
      .toBe(LINKED_RESERVATION_NO_CODE);
  });

  it("a real code is printed as it stands", () => {
    expect(linkedReservationLabel({ id: "a", code: "R-260801-9F2C", status: "option", created_at: "" }))
      .toBe("R-260801-9F2C");
  });

  it("the id is never what the screen prints", () => {
    expect(linkedReservationLabel({ id: Q1, code: "R-A", status: "option", created_at: "" })).toBe("R-A");
  });
});

/* ── QUOTEMULTIRES-UI-02 ─────────────────────────────────────────────────────────────────────
   The code became a way IN to the reservation. Both rules for that are pure, so they are run. */

describe("QUOTEMULTIRES-UI-02 — the destination", () => {
  const res = (over: Partial<LinkedReservation> = {}): LinkedReservation =>
    ({ id: "3f1c9a7e-2b44", code: "R-260801-9F2C", status: "option", created_at: "2026-08-01T10:00:00Z", ...over });

  it("is built from the ID, not from the code", () => {
    expect(linkedReservationHref(res())).toBe("/reservations/3f1c9a7e-2b44");
    expect(linkedReservationHref(res())).not.toContain("R-260801");
  });

  it("changing only the code does not change where the link goes", () => {
    expect(linkedReservationHref(res({ code: "R-OTHER" }))).toBe(linkedReservationHref(res()));
  });

  it("is null when there is no id — a link to nowhere is worse than no link", () => {
    for (const id of ["", "   "]) expect(linkedReservationHref(res({ id })), JSON.stringify(id)).toBeNull();
  });

  it("never spells a broken path", () => {
    for (const id of ["", "   ", "undefined", "null"]) {
      const href = linkedReservationHref(res({ id }));
      expect(href === null || href === `/reservations/${id.trim()}`).toBe(true);
      if (href !== null) expect(href.split("/").filter(Boolean)).toHaveLength(2);
    }
    expect(linkedReservationHref(res({ id: "" }))).not.toBe("/reservations/undefined");
  });

  it("percent-encodes the id, so a value that is not a uuid cannot alter the path", () => {
    expect(linkedReservationHref(res({ id: "a/b" }))).toBe("/reservations/a%2Fb");
    expect(linkedReservationHref(res({ id: "x?y=1" }))).toBe("/reservations/x%3Fy%3D1");
    expect(linkedReservationHref(res({ id: "../admin" }))).toBe("/reservations/..%2Fadmin");
  });
});

describe("QUOTEMULTIRES-UI-02 — what a screen reader hears", () => {
  const res = (over: Partial<LinkedReservation> = {}): LinkedReservation =>
    ({ id: "id-1", code: "R-260801-9F2C", status: "option", created_at: "2026-08-01T10:00:00Z", ...over });

  it("names the reservation and the action, not just the code", () => {
    expect(linkedReservationAccessibleName(res())).toBe("Open reservation R-260801-9F2C");
  });

  it("uses the SAME authored fallback the screen prints when there is no code", () => {
    expect(linkedReservationAccessibleName(res({ code: "" })))
      .toBe(`Open reservation ${LINKED_RESERVATION_NO_CODE}`);
  });

  it("is never technical", () => {
    for (const code of ["", "   ", "R-A"]) {
      const name = linkedReservationAccessibleName(res({ code }));
      expect(name).not.toMatch(/null|undefined|href|uuid/i);
      expect(name.startsWith("Open reservation ")).toBe(true);
      expect(name.length).toBeGreaterThan("Open reservation ".length);
    }
  });

  it("two reservations get two different names", () => {
    expect(linkedReservationAccessibleName(res({ code: "R-A" })))
      .not.toBe(linkedReservationAccessibleName(res({ code: "R-B" })));
  });
});
