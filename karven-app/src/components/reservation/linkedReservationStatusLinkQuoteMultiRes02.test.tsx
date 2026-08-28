/**
 * QUOTEMULTIRES-UI-02 — a linked reservation is openable, and says what it actually is.
 *
 * THE DEFECT. QUOTEMULTIRES-UI-01 made the quotation pipeline show every reservation linked to a
 * quotation, but each was a bare emerald phrase. Emerald is this app's success colour, so a
 * CANCELLED reservation — which must stay in the quotation's history — read exactly like a live
 * booking, and there was no way to open it except to go to /reservations and hunt the code.
 *
 * These tests RENDER the component (react-dom/server, the repo's node-env component convention)
 * rather than reading claims off a source string, so the anchor, its destination, its accessible
 * name, its focus treatment and the status pill are all facts about real output.
 */
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LinkedReservationLink } from "./LinkedReservationLink";
import { RESERVATION_STATUSES, RESERVATION_LABEL } from "../../lib/quote/status";
import {
  RESERVATION_BADGE_CLASS, RESERVATION_STATUS_UNKNOWN_LABEL, RESERVATION_BADGE_UNKNOWN_CLASS,
} from "../../lib/reservation/statusBadge";
import { LINKED_RESERVATION_NO_CODE, type LinkedReservation } from "../../lib/quote/linkedReservations";

const ID = "3f1c9a7e-2b44-4a10-9d5e-6c8b0f2a1d33";
const linked = (over: Partial<LinkedReservation> = {}): LinkedReservation => ({
  id: ID, code: "R-260801-9F2C", status: "option", created_at: "2026-08-01T10:00:00Z", ...over,
});

const html = (over: Partial<LinkedReservation> = {}): string =>
  renderToStaticMarkup(<LinkedReservationLink linked={linked(over)} />);

const anchors = (markup: string): string[] => markup.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
const attr = (el: string, name: string): string | null => {
  const m = new RegExp(`${name}="([^"]*)"`).exec(el);
  return m ? m[1] : null;
};
/** Everything a sighted operator actually reads: tags stripped, entities decoded. */
const visibleText = (markup: string): string =>
  markup.replace(/<[^>]*>/g, " ").replace(/&rarr;/g, "->").replace(/&#x27;|&quot;|&amp;/g, "")
    .replace(/\s+/g, " ").trim();

describe("QUOTEMULTIRES-UI-02 §A — the code is a real link", () => {
  it("1 · one linked reservation renders exactly one link and exactly one status", () => {
    const markup = html();
    expect(anchors(markup)).toHaveLength(1);
    expect(visibleText(markup)).toContain("R-260801-9F2C");
    expect(visibleText(markup)).toContain(RESERVATION_LABEL.option);
  });

  it("2 · the destination is built from the reservation ID, never the code", () => {
    expect(attr(anchors(html())[0], "href")).toBe(`/reservations/${ID}`);
    expect(attr(anchors(html())[0], "href")).not.toContain("R-260801");
  });

  it("2b · an id needing escaping cannot alter the path", () => {
    const href = attr(anchors(html({ id: "a/../b?x=1" }))[0], "href")!;
    expect(href).toBe("/reservations/a%2F..%2Fb%3Fx%3D1");
    expect(href.split("/").filter(Boolean)).toHaveLength(2);
  });

  it("3 · the accessible name names the reservation, not just 'link'", () => {
    expect(attr(anchors(html())[0], "aria-label")).toBe("Open reservation R-260801-9F2C");
  });

  it("4 · it is keyboard reachable: a real anchor with a real href, never taken out of tab order", () => {
    const a = anchors(html())[0];
    expect(a.startsWith("<a ")).toBe(true);
    expect(attr(a, "href")).toBeTruthy();
    expect(a).not.toContain("tabindex");
    expect(a, "a link is not a click handler on a span").not.toContain("onclick");
  });

  it("5 · it carries the house visible focus treatment, and the ring replaces the outline", () => {
    const cls = attr(anchors(html())[0], "class")!;
    expect(cls).toContain("focus-visible:ring-2");
    expect(cls).toContain("focus-visible:ring-[#16a9c7]");
    expect(cls).toContain("focus-visible:ring-offset-1");
    // outline-none is only ever safe BESIDE a ring. Never a bare `outline-none`.
    expect(cls).toContain("focus-visible:outline-none");
    expect(cls).not.toMatch(/(^|\s)outline-none(\s|$)/);
  });

  it("20 · nothing interactive is nested inside anything else interactive", () => {
    const markup = html();
    expect((markup.match(/<a\b/g) ?? []).length).toBe(1);
    expect(markup).not.toContain("<button");
    // The anchor's CHILDREN — its own open/close tags are not "nested inside" itself.
    const inside = anchors(markup)[0].replace(/^<a\b[^>]*>/, "").replace(/<\/a>$/, "");
    expect(inside, "the anchor contains no second control").not.toMatch(/<a\b|<button|<input|<select/);
    expect(inside).toBe("R-260801-9F2C");
  });
});

describe("QUOTEMULTIRES-UI-02 §B/D — every status renders its own established label and colour", () => {
  it("10 · all seven canonical statuses render the authored label and the cockpit's pill", () => {
    for (const status of RESERVATION_STATUSES) {
      const markup = html({ status });
      expect(visibleText(markup), status).toContain(RESERVATION_LABEL[status]);
      expect(markup, status).toContain(RESERVATION_BADGE_CLASS[status]);
    }
  });

  it("10b · no two statuses are shown identically", () => {
    const seen = RESERVATION_STATUSES.map((s) => `${RESERVATION_LABEL[s]}|${RESERVATION_BADGE_CLASS[s]}`);
    expect(new Set(seen).size).toBe(RESERVATION_STATUSES.length);
  });

  it("10c · the raw database token is never what the operator reads", () => {
    for (const status of RESERVATION_STATUSES) {
      if (RESERVATION_LABEL[status] === status) continue;
      expect(visibleText(html({ status })), status).not.toContain(status);
    }
  });

  it("11 · an unknown status degrades to authored words and a neutral pill", () => {
    const markup = html({ status: "teleported" });
    expect(visibleText(markup)).toContain(RESERVATION_STATUS_UNKNOWN_LABEL);
    expect(visibleText(markup), "the token itself never reaches the screen").not.toContain("teleported");
    expect(markup).toContain(RESERVATION_BADGE_UNKNOWN_CLASS);
    for (const s of RESERVATION_STATUSES) {
      expect(markup, `an unknown status must not borrow ${s}'s colour`).not.toContain(RESERVATION_BADGE_CLASS[s]);
    }
  });

  it("11b · an empty status is unknown too, not a blank pill", () => {
    expect(visibleText(html({ status: "" }))).toContain(RESERVATION_STATUS_UNKNOWN_LABEL);
  });
});

describe("QUOTEMULTIRES-UI-02 §C — a cancelled reservation is unmistakable", () => {
  const cancelled = () => html({ status: "cancelled" });

  it("6 · it says Cancelled, in words", () => {
    expect(visibleText(cancelled())).toContain("Cancelled");
    expect(RESERVATION_LABEL.cancelled).toBe("Cancelled");
  });

  it("7 · it wears the established cancelled treatment and NO success colour", () => {
    const markup = cancelled();
    expect(markup).toContain(RESERVATION_BADGE_CLASS.cancelled);
    expect(markup).toContain("bg-red-100");
    expect(markup, "emerald is this app's success colour").not.toContain("emerald");
  });

  it("7b · an ACTIVE reservation does not wear the cancelled treatment either — they differ", () => {
    expect(html({ status: "confirmed" })).not.toContain(RESERVATION_BADGE_CLASS.cancelled);
    expect(cancelled()).not.toBe(html({ status: "confirmed" }));
  });

  it("8 · it stays visible and stays openable — history is not hidden", () => {
    const markup = cancelled();
    expect(visibleText(markup)).toContain("R-260801-9F2C");
    expect(anchors(markup)).toHaveLength(1);
    expect(attr(anchors(markup)[0], "href")).toBe(`/reservations/${ID}`);
  });

  it("13 · an active and a cancelled reservation cannot be mistaken for each other", () => {
    const active = visibleText(html({ status: "confirmed", code: "R-A" }));
    const dead = visibleText(html({ status: "cancelled", code: "R-B" }));
    expect(active).toContain("Confirmed");
    expect(active).not.toContain("Cancelled");
    expect(dead).toContain("Cancelled");
    expect(dead).not.toContain("Confirmed");
  });
});

describe("QUOTEMULTIRES-UI-02 §E — two reservations keep their own everything", () => {
  it("12 · each renders its own link and its own status", () => {
    const rows: LinkedReservation[] = [
      { id: "id-one", code: "R-ONE", status: "confirmed", created_at: "2026-08-02T10:00:00Z" },
      { id: "id-two", code: "R-TWO", status: "cancelled", created_at: "2026-08-01T10:00:00Z" },
    ];
    const markup = renderToStaticMarkup(
      <>{rows.map((r) => <LinkedReservationLink key={r.id} linked={r} />)}</>,
    );
    const list = anchors(markup);
    expect(list).toHaveLength(2);
    expect(list.map((a) => attr(a, "href"))).toEqual(["/reservations/id-one", "/reservations/id-two"]);
    expect(list.map((a) => attr(a, "aria-label")))
      .toEqual(["Open reservation R-ONE", "Open reservation R-TWO"]);
    const text = visibleText(markup);
    expect(text).toContain("Confirmed");
    expect(text).toContain("Cancelled");
    expect(markup).toContain(RESERVATION_BADGE_CLASS.confirmed);
    expect(markup).toContain(RESERVATION_BADGE_CLASS.cancelled);
  });
});

describe("QUOTEMULTIRES-UI-02 §G — missing fields degrade, they do not break", () => {
  it("17 · a missing code falls back to authored words, and the link still works", () => {
    const markup = html({ code: "" });
    expect(visibleText(markup)).toContain(LINKED_RESERVATION_NO_CODE);
    expect(anchors(markup)).toHaveLength(1);
    expect(attr(anchors(markup)[0], "href")).toBe(`/reservations/${ID}`);
    expect(attr(anchors(markup)[0], "aria-label")).toBe(`Open reservation ${LINKED_RESERVATION_NO_CODE}`);
  });

  it("18 · a missing id produces NO link at all, never a broken one", () => {
    for (const id of ["", "   "]) {
      const markup = html({ id });
      expect(anchors(markup), `id=${JSON.stringify(id)}`).toHaveLength(0);
      expect(markup).not.toContain("href");
      expect(markup).not.toContain("/reservations/undefined");
      expect(markup).not.toContain("/reservations/null");
      expect(markup, "the reservation is still SHOWN").toContain("R-260801-9F2C");
    }
  });

  it("19 · nothing raw reaches the screen — no null, no undefined, no uuid", () => {
    const markup = html({ code: "", status: "", id: ID });
    const text = visibleText(markup);
    expect(text).not.toMatch(/\bnull\b|\bundefined\b/);
    expect(text, "the primary key is not something an operator reads").not.toContain(ID);
    expect(text).not.toMatch(/PGRST|42501|row-level security/i);
    // The id may appear ONCE, inside the href — that is a destination, not text.
    expect((markup.match(new RegExp(ID, "g")) ?? []).length).toBe(1);
  });
});

describe("QUOTEMULTIRES-UI-02 §21 — narrow widths stack instead of widening the table", () => {
  it("21 · the item wraps rather than forcing a minimum width", () => {
    const markup = html();
    expect(markup, "code and pill wrap onto a second line when the column is narrow")
      .toContain("flex flex-wrap items-center");
    expect(markup, "nothing in the item refuses to wrap").not.toContain("whitespace-nowrap");
    expect(markup, "a long code breaks instead of pushing the column wider").toContain("break-words");
    expect(markup, "no fixed or minimum width is imposed").not.toMatch(/\bw-\d|\bmin-w-/);
    // Measured at 768/390/360: the last column of a table inside `overflow-x-auto` is a clipping
    // box, and a long code reached within 1px of its right edge, cutting the ring off. 4px > 3px.
    expect(markup, "the focus ring needs room it cannot be clipped out of").toContain("pr-1");
  });

  it("21b · the arrow is decoration and is hidden from assistive technology", () => {
    expect(html()).toContain('aria-hidden="true"');
  });
});
