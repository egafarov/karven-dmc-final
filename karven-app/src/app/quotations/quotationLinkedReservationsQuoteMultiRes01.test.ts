/**
 * QUOTEMULTIRES-UI-01 — the quotation pipeline screen shows EVERY linked reservation.
 *
 * THE DEFECT. `app/quotations/page.tsx` reduced reservations into
 * `new Map([quotation_id, code])`. A Map keeps one value per key, so a second reservation on one
 * quotation replaced the first before anything rendered, and the row showed no sign of the loss.
 * The query carried no `.order()` either, so WHICH one survived was whatever order PostgREST
 * happened to return. `reservation_one_per_quotation` keeps that state out of the database today;
 * the multi-reservation model removes that index, so the read model is corrected first.
 *
 * WHAT THIS FILE PINS. The grouping and the ordering themselves are EXECUTED in
 * `src/lib/quote/linkedReservations.test.ts`. This file pins the two screens that consume them:
 * that the lossy construction is gone, that the page asks the database for a deterministic order
 * and for the columns the read model needs, that the list is rendered by mapping over ALL of it,
 * that nothing filters it, and — the part that must NOT change — that the convert affordance is
 * still gated by `canConvert` alone, so a won quotation cannot regain the button it lost.
 *
 * The guard reads CODE, never comments: this block is stripped before any assertion runs.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { canConvert, QUOTATION_STATUSES, RESERVATION_STATUSES } from "../../lib/quote/status";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");

const raw = (file: string): string => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
/** Line comments BEFORE block comments — the order this repo settled on. */
const code = (text: string): string => text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

const PAGE = () => code(raw(resolve(HERE, "page.tsx")));
const UI = () => code(raw(resolve(HERE, "QuotationsClient.tsx")));

/** The reservation query, from `from("reservation")` to the end of the Promise.all list. */
function reservationQuery(): string {
  const src = PAGE();
  const at = src.indexOf('supabase.from("reservation")');
  expect(at, "the reservations read is gone").toBeGreaterThan(-1);
  expect(src.indexOf('supabase.from("reservation")', at + 1), "it must be read once").toBe(-1);
  const end = src.indexOf("]);", at);
  expect(end, "the Promise.all never closes").toBeGreaterThan(at);
  return src.slice(at, end);
}

/** The `<td>` that carries the convert affordance. */
function resultCell(): string {
  const src = UI();
  const at = src.indexOf("{r.linked_reservations.length > 0 ? (");
  expect(at, "the result cell no longer branches on the linked list").toBeGreaterThan(-1);
  const open = src.lastIndexOf("<td>", at);
  const close = src.indexOf("</td>", at);
  expect(open).toBeGreaterThan(-1);
  expect(close).toBeGreaterThan(at);
  return src.slice(open, close + 5);
}

/** Every .ts/.tsx file under src, so a stale consumer cannot hide in a corner. */
function sourceFiles(): string[] {
  const out: string[] = [];
  (function walk(dir: string) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(p)) out.push(p);
    }
  })(SRC);
  return out;
}

describe("QUOTEMULTIRES-UI-01 — the guard reads code, and the code is still there", () => {
  it("comment stripping leaves both screens intact", () => {
    expect(PAGE()).toContain("export default async function QuotationsPage");
    expect(UI()).toContain("export default function QuotationsClient");
    expect(PAGE().length).toBeGreaterThan(1200);
    expect(UI().length).toBeGreaterThan(4000);
  });

  it("no URL can be eaten by the line-comment rule", () => {
    expect(raw(resolve(HERE, "page.tsx"))).not.toContain("://");
    expect(raw(resolve(HERE, "QuotationsClient.tsx"))).not.toContain("://");
  });
});

describe("QUOTEMULTIRES-UI-01 — the lossy structure is gone", () => {
  it("the page builds no Map of its own at all", () => {
    expect(PAGE(), "a single-value Map is exactly what lost the rows").not.toContain("new Map(");
  });

  it("grouping comes from the pure module, so a test can execute it", () => {
    expect(PAGE()).toContain('import { groupLinkedReservations, linkedReservationsFor } from "@/lib/quote/linkedReservations";');
    expect(PAGE()).toContain("const resByQuote = groupLinkedReservations(reservations);");
  });

  it("the row carries a LIST, and it is read through the helper that cannot answer null", () => {
    expect(PAGE()).toContain("linked_reservations: linkedReservationsFor(resByQuote, r.id as string)");
    expect(PAGE(), "the single-value field is gone").not.toContain("reservation_code");
    expect(PAGE(), "and it is not read back off the map by hand").not.toContain("resByQuote.get(");
  });

  it("nothing anywhere in src still speaks of the single reservation code", () => {
    // This guard names the dead field in its own prose, so it excludes itself.
    const self = resolve(HERE, "quotationLinkedReservationsQuoteMultiRes01.test.ts");
    const stale = sourceFiles()
      .filter((f) => f !== self && raw(f).includes("reservation_code"))
      .map((f) => relative(SRC, f).replace(/\\/g, "/"));
    expect(stale, "a half-migrated consumer would read undefined").toEqual([]);
  });
});

describe("QUOTEMULTIRES-UI-01 — the query asks for order and for the columns the list needs", () => {
  it("it selects the id, the code, the status and the timestamp", () => {
    expect(reservationQuery()).toContain('.select("id,quotation_id,code,status,created_at")');
  });

  it("the order is ASKED FOR, three keys deep, newest first", () => {
    const q = reservationQuery();
    expect(q).toContain('.order("created_at", { ascending: false })');
    expect(q).toContain('.order("code", { ascending: true })');
    expect(q).toContain('.order("id", { ascending: true })');
    expect((q.match(/\.order\(/g) ?? []).length, "incidental row order is not an order").toBe(3);
  });

  it("the query filters nothing — a cancelled reservation is still history", () => {
    const q = reservationQuery();
    for (const bad of ['.eq("status"', '.neq("status"', '.in("status"', ".not(", ".filter("]) {
      expect(q, `the reservations read must not carry ${bad}`).not.toContain(bad);
    }
    expect(q, "and it must not exclude cancelled by name").not.toContain("cancelled");
  });
});

describe("QUOTEMULTIRES-UI-01 — the screen renders all of them", () => {
  it("the row type is a list, not a single nullable code", () => {
    expect(UI()).toContain("linked_reservations: LinkedReservation[];");
    // QUOTEMULTIRES-UI-02 moved the ITEM into its own component, so the screen imports the type
    // and the component instead of the label rule. Pinned by MEANING now, not by one import line:
    // the shape still comes from the pure module, and it is still that module's `LinkedReservation`.
    expect(UI()).toMatch(/import \{[^}]*type LinkedReservation[^}]*\} from "@\/lib\/quote\/linkedReservations";/);
    expect(UI()).not.toContain("reservation_code");
  });

  it("the cell maps over the WHOLE list, with a key per reservation", () => {
    const cell = resultCell();
    expect(cell).toContain("{r.linked_reservations.map((res) => (");
    expect(cell).toContain("key={res.id}");
    // UI-02: the whole reservation — its code, its link and its status — is one component, and
    // the map hands it the WHOLE row. The label rule is still executed; it moved one file down,
    // where `linkedReservationStatusLinkQuoteMultiRes02.test.tsx` renders it.
    expect(cell).toContain("<LinkedReservationLink key={res.id} linked={res} />");
    expect(UI()).toContain('import LinkedReservationLink from "@/components/reservation/LinkedReservationLink";');
  });

  it("it never takes just one of them", () => {
    const ui = UI();
    for (const bad of ["linked_reservations[0]", ".linked_reservations.at(", ".slice(0, 1)", ".find(", ".pop()", ".shift()"]) {
      expect(ui, `the screen must not reduce the list with ${bad}`).not.toContain(bad);
    }
    expect((ui.match(/linked_reservations\.map\(/g) ?? []).length, "one map, over the whole list").toBe(1);
  });

  it("it never filters them either — cancelled reservations stay on screen", () => {
    const ui = UI();
    expect(ui).not.toContain("linked_reservations.filter");
    expect(ui, "no status is singled out on this screen").not.toContain('res.status ===');
    expect(ui).not.toContain("cancelled");
  });

  it("the label comes from the pure rule, so an empty code degrades to authored words", () => {
    const cell = resultCell();
    expect(cell, "a raw code would print an empty arrow").not.toContain("{res.code}");
    // The id has exactly one job on this screen — React's key. It is never printed.
    expect((cell.match(/res\.id/g) ?? []).length, "the id is used once, as a key").toBe(1);
    expect(cell).toContain("key={res.id}");
    expect(cell).not.toMatch(/null|undefined/);
  });

  it("the branch is a LENGTH check, so zero linked reservations is still the empty state", () => {
    expect(resultCell()).toContain("{r.linked_reservations.length > 0 ? (");
  });
});

describe("QUOTEMULTIRES-UI-01 — conversion is untouched", () => {
  it("the convert affordance is still gated by canConvert, and by nothing else", () => {
    const cell = resultCell();
    expect(cell).toContain(") : canConvert(r.status) ? (");
    expect((cell.match(/canConvert\(/g) ?? []).length, "one gate, not two").toBe(1);
    expect(cell, "no status may buy its way back to the button").not.toContain("|| r.status");
  });

  it("the button still only OPENS the dialog", () => {
    const cell = resultCell();
    expect(cell).toContain("onClick={() => openPick(r)}");
    expect(cell).not.toContain("convertToReservation");
    expect((UI().match(/convertToReservation\(/g) ?? []).length, "one door to the write").toBe(1);
  });

  it("the fallback text for a non-convertible quotation is unchanged", () => {
    expect(resultCell()).toContain('{r.status === "lost" ? "lost" : "—"}');
  });

  it("the cell names exactly one status by hand, and it is not `won`", () => {
    const named = [...resultCell().matchAll(/r\.status === "([a-z_]+)"/g)].map((m) => m[1]);
    expect(named, "every other status is decided by canConvert alone").toEqual(["lost"]);
  });

  it("a won quotation is not convertible, and that rule did not move", () => {
    expect(canConvert("won")).toBe(false);
    expect(canConvert("lost")).toBe(false);
    for (const s of QUOTATION_STATUSES.filter((x) => x !== "won" && x !== "lost")) {
      expect(canConvert(s), s).toBe(true);
    }
  });

  it("this slice touched no conversion module", () => {
    const actions = code(raw(resolve(SRC, "app", "quote", "actions.ts")));
    expect(actions).not.toContain("linked_reservations");
    expect(actions).not.toContain("groupLinkedReservations");
    expect(actions, "the one-per-quotation guard is still the server's").toContain('kind: "already_converted"');
  });

  it("`cancelled` is still a real reservation status, so hiding one would be a decision", () => {
    expect([...RESERVATION_STATUSES]).toContain("cancelled");
  });
});
