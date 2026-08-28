/**
 * QUOTEMULTIRES-UI-02 — the quotation pipeline's side of the change.
 *
 * The ITEM (link, accessible name, focus ring, status pill, fallbacks) is RENDERED and asserted in
 * `src/components/reservation/linkedReservationStatusLinkQuoteMultiRes02.test.tsx`. What this file
 * guards is the screen: that the item is the thing the cell renders, that UI-01's cardinality and
 * ordering survived untouched, that the Convert affordance did not move a millimetre, and that the
 * neighbouring gates shipped in PR #201 and PR #203 were not disturbed.
 *
 * The guard reads CODE, never comments — this block is stripped before any assertion runs.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { canConvert, QUOTATION_STATUSES } from "../../lib/quote/status";
import {
  groupLinkedReservations, linkedReservationsFor,
} from "../../lib/quote/linkedReservations";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (file: string): string => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const code = (text: string): string => text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

const UI = () => code(raw(resolve(HERE, "QuotationsClient.tsx")));
const PAGE = () => code(raw(resolve(HERE, "page.tsx")));
const ITEM = () => code(raw(resolve(SRC, "components", "reservation", "LinkedReservationLink.tsx")));

function resultCell(): string {
  const src = UI();
  const at = src.indexOf("{r.linked_reservations.length > 0 ? (");
  expect(at, "the result cell has moved").toBeGreaterThan(-1);
  const open = src.lastIndexOf("<td>", at);
  const close = src.indexOf("</td>", at);
  return src.slice(open, close + 5);
}

describe("QUOTEMULTIRES-UI-02 — the cell renders the item, and only the item", () => {
  it("the whole reservation is one component, handed the whole row", () => {
    const cell = resultCell();
    expect(cell).toContain("<LinkedReservationLink key={res.id} linked={res} />");
    expect(UI()).toContain('import LinkedReservationLink from "@/components/reservation/LinkedReservationLink";');
  });

  it("the screen no longer paints a reservation in the success colour", () => {
    expect(resultCell(), "emerald on this row now means the Convert button, never a reservation")
      .not.toContain("text-emerald-700");
  });

  it("the screen decides nothing about a reservation itself", () => {
    const ui = UI();
    for (const bad of ["res.status", "res.code", "reservationStatusLabel", "reservationBadgeClass",
      "linkedReservationHref", "cancelled"]) {
      expect(ui, `the pipeline screen must not reason about ${bad} — the item owns that`)
        .not.toContain(bad);
    }
    expect((resultCell().match(/res\.id/g) ?? []).length, "res.id is the key, nothing else").toBe(1);
  });
});

describe("QUOTEMULTIRES-UI-02 — the item owns the link and the status", () => {
  it("it is a real Next link, with no click handler standing in for one", () => {
    const item = ITEM();
    expect(item).toContain('import Link from "next/link";');
    expect(item).toContain("<Link");
    expect(item).toContain("href={href}");
    expect(item, "a link is not an onClick").not.toContain("onClick");
    expect(item, "and the row itself gains no click target").not.toContain("onRowClick");
  });

  it("the destination and the accessible name come from the pure module", () => {
    const item = ITEM();
    expect(item).toContain("linkedReservationHref(linked)");
    expect(item).toContain("aria-label={linkedReservationAccessibleName(linked)}");
    expect(item, "the href is never assembled by hand here").not.toContain("`/reservations/");
  });

  it("the status label and colour come from the shared reservation vocabulary", () => {
    const item = ITEM();
    expect(item).toContain("reservationBadgeClass(linked.status)");
    expect(item).toContain("reservationStatusLabel(linked.status)");
    expect(item, "no status is spelled out here — that is how a second taxonomy starts")
      .not.toMatch(/"(draft|option|confirmed|in_operation|completed|cancelled|archived)"/);
    expect(item, "and no colour is chosen by hand either").not.toMatch(/bg-(red|emerald|amber|sky|violet|zinc)-\d/);
  });

  it("no id means no link — the fallback is a span, not a dead anchor", () => {
    const item = ITEM();
    expect(item).toContain("{href ? (");
    expect(item).toContain("<span className=\"break-words text-xs font-semibold text-slate-600\">{label}</span>");
  });
});

describe("QUOTEMULTIRES-UI-02 — UI-01 survived intact", () => {
  it("14 · the grouping and the total order are untouched and still executed", () => {
    const rows = [
      { id: "a", quotation_id: "Q", code: "R-A", status: "cancelled", created_at: "2026-08-01T10:00:00Z" },
      { id: "b", quotation_id: "Q", code: "R-B", status: "confirmed", created_at: "2026-08-03T10:00:00Z" },
      { id: "c", quotation_id: "Q", code: "R-C", status: "option", created_at: "2026-08-02T10:00:00Z" },
    ];
    const seen = linkedReservationsFor(groupLinkedReservations(rows), "Q").map((r) => r.code);
    expect(seen).toEqual(["R-B", "R-C", "R-A"]);
    expect(linkedReservationsFor(groupLinkedReservations([...rows].reverse()), "Q").map((r) => r.code))
      .toEqual(["R-B", "R-C", "R-A"]);
  });

  it("14b · a cancelled reservation is still in the list, in its place", () => {
    const rows = [{ id: "a", quotation_id: "Q", code: "R-A", status: "cancelled", created_at: "2026-08-01T10:00:00Z" }];
    expect(linkedReservationsFor(groupLinkedReservations(rows), "Q")).toHaveLength(1);
  });

  it("the page still groups, still orders, and still ships a list", () => {
    expect(PAGE()).toContain("const resByQuote = groupLinkedReservations(reservations);");
    // Pinned up to the NEXT field, so nothing can be chained onto the list on the way out
    // (`.slice(0, 1)` still "contains" the call on its own).
    expect(PAGE()).toContain("linked_reservations: linkedReservationsFor(resByQuote, r.id as string), stay_options:");
    expect(PAGE()).toContain('.select("id,quotation_id,code,status,created_at")');
    expect((reservationQuery().match(/\.order\(/g) ?? []).length).toBe(3);
    expect(PAGE(), "the read model is unchanged by this slice").not.toContain("new Map(");
  });

  it("the cell still maps over the WHOLE list, once", () => {
    expect(resultCell()).toContain("{r.linked_reservations.map((res) => (");
    expect((UI().match(/linked_reservations\.map\(/g) ?? []).length).toBe(1);
    for (const bad of ["linked_reservations[0]", ".linked_reservations.at(", "linked_reservations.filter"]) {
      expect(UI(), bad).not.toContain(bad);
    }
  });
});

function reservationQuery(): string {
  const src = PAGE();
  const at = src.indexOf('supabase.from("reservation")');
  return src.slice(at, src.indexOf("]);", at));
}

describe("QUOTEMULTIRES-UI-02 — conversion did not move", () => {
  it("15 · zero linked reservations still falls through to the Convert affordance", () => {
    const cell = resultCell();
    expect(cell).toContain("{r.linked_reservations.length > 0 ? (");
    expect(cell).toContain(") : canConvert(r.status) ? (");
    expect(cell).toContain("onClick={() => openPick(r)}");
  });

  it("16 · won and lost are still not convertible, and canConvert is still the only gate", () => {
    expect(canConvert("won")).toBe(false);
    expect(canConvert("lost")).toBe(false);
    for (const s of QUOTATION_STATUSES.filter((x) => x !== "won" && x !== "lost")) expect(canConvert(s), s).toBe(true);
    const cell = resultCell();
    expect((cell.match(/canConvert\(/g) ?? []).length, "one gate, not two").toBe(1);
    expect(cell).not.toContain("|| r.status");
    const named = [...cell.matchAll(/r\.status === "([a-z_]+)"/g)].map((m) => m[1]);
    expect(named, "only `lost` is named by hand").toEqual(["lost"]);
  });

  it("16b · nothing about a RESERVATION's status can reach the Convert decision", () => {
    const cell = resultCell();
    expect(cell, "the Convert branch reads the QUOTATION, never a reservation").not.toContain("res.status");
    expect(cell).not.toContain("linked.status");
  });

  it("no additional-reservation action was added — that is a later slice", () => {
    const ui = UI();
    for (const bad of ["Create additional reservation", "Add reservation", "+ Reservation", "New reservation"]) {
      expect(ui, `the screen must not offer "${bad}" yet`).not.toContain(bad);
    }
    expect((ui.match(/convertToReservation\(/g) ?? []).length, "one door to the write").toBe(1);
  });
});

describe("QUOTEMULTIRES-UI-02 — the neighbouring gates were not touched", () => {
  it("23 · the unpriced-night send/convert gate (PR #201) is still where it was", () => {
    const actions = code(raw(resolve(SRC, "app", "quote", "actions.ts")));
    expect(actions, "this slice added nothing to the conversion action").not.toContain("LinkedReservationLink");
    expect(actions).not.toContain("reservationBadgeClass");
    expect(actions).toContain('kind: "already_converted"');
  });

  it("23b · the Sales Itinerary gate (PR #203) is still where it was", () => {
    const doc = code(raw(resolve(SRC, "app", "quotations", "[id]", "sales-itinerary", "page.tsx")));
    expect(doc).not.toContain("LinkedReservationLink");
    expect(doc).not.toContain("reservationBadgeClass");
  });

  it("23c · the cockpit was not edited by this slice", () => {
    const cockpit = code(raw(resolve(SRC, "app", "reservations", "ReservationsClient.tsx")));
    expect(cockpit).toContain("const badge = (s: ReservationStatus) => ({");
    expect(cockpit, "pointing it at the shared module is its own slice")
      .not.toContain("reservationBadgeClass");
  });

  it("no permission, query or role rule was widened", () => {
    const page = PAGE();
    expect(page, "still the ordinary user client").toContain('from "@/lib/supabase/server"');
    expect(page).not.toContain("service_role");
    expect(page).not.toContain("SERVICE_ROLE");
    expect(page, "no new table is read for this").not.toMatch(/from\("(profile|office|tenant)"\)/);
    expect(ITEM(), "the item reads nothing and writes nothing").not.toContain("supabase");
  });
});
