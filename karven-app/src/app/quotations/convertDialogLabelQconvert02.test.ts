/**
 * QCONVERT-02 — the quotation list's convert control OPENS A DIALOG; it does not convert.
 *
 * THE REPORT (2026-08-19). An operator pressed `Convert` on a draft quotation and described a
 * silent no-op: no reservation, no message. QCONVERT-01 discovery proved the code was doing
 * exactly what it was built to do. The row control only calls `openPick`; the write is a
 * second, deliberate press inside the modal. The screen was honest — the LABELS were not.
 * `Convert →` and `Confirm & convert →` promised the same thing, so a dialog that was missed
 * (scrolled past, covered, dismissed out of habit) left an operator sure the button was dead.
 *
 * WHAT THIS FILE PINS. Not "the button says the right words" — a rename alone would survive a
 * refactor that quietly moved the write back onto the row. It pins the PAIR as a two-step:
 *   the row control is named as an opener (trailing ellipsis = a dialog follows) and never
 *   carries the arrow, which on these two controls belongs to the one that writes; the
 *   committing control still reads `Confirm & convert →` and still says "Confirm"; the row
 *   control's only action is `openPick(r)`; `openPick` converts nothing; `convertToReservation`
 *   is called from exactly one place and that place is `confirmPick`; and the modal is still
 *   gated on `pickFor`, so a first press can do nothing except open it.
 *
 * The guard reads CODE, never comments — this block is stripped before any assertion runs, so
 * nothing written here can satisfy a pin the source itself does not satisfy.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = (): string =>
  readFileSync(resolve(HERE, "QuotationsClient.tsx"), "utf8").replace(/\r\n/g, "\n");

/** Line comments BEFORE block comments — the order this repo settled on after a path ending in
 *  a slash-star pair once swallowed hundreds of lines of real code. */
const CODE = (): string => RAW().replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

const ROW_ACTION = "onClick={() => openPick(r)}";
const MODAL_ACTION = "onClick={confirmPick}";
const CLOSE = "</button>";

/** The whole `<button …>…</button>` whose open tag carries `action`. */
function buttonWith(action: string): string {
  const src = CODE();
  const at = src.indexOf(action);
  expect(at, `no button carries ${action}`).toBeGreaterThan(-1);
  expect(src.indexOf(action, at + 1), `${action} is not unique`).toBe(-1);
  const open = src.lastIndexOf("<button", at);
  const close = src.indexOf(CLOSE, at);
  expect(open, "open tag missing").toBeGreaterThan(-1);
  expect(close, "close tag missing").toBeGreaterThan(at);
  return src.slice(open, close + CLOSE.length);
}

/** Children of a `<button>` element: everything after the `>` that closes its OPEN tag.
 *  Depth- and quote-aware, because `onClick={() => …}` contains both `>` and quotes. */
function childrenOf(el: string): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < el.length; i++) {
    const c = el[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
    if (c === "{") { depth++; continue; }
    if (c === "}") { depth--; continue; }
    if (c === ">" && depth === 0) return el.slice(i + 1, el.length - CLOSE.length);
  }
  throw new Error("button open tag never closed");
}

/** The `{ … }` body that follows `header`, brace-matched and quote-aware. */
function bodyAfter(header: string): { body: string; from: number; to: number } {
  const src = CODE();
  const at = src.indexOf(header);
  expect(at, `${header} not found`).toBeGreaterThan(-1);
  const from = at + header.length - 1;
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return { body: src.slice(from, i + 1), from, to: i }; }
  }
  throw new Error(`${header} body never closed`);
}

const quoted = (s: string): string[] => [...s.matchAll(/"([^"]*)"/g)].map((m) => m[1]);

const rowButton = () => buttonWith(ROW_ACTION);
const modalButton = () => buttonWith(MODAL_ACTION);
/** The label shown when the row is NOT mid-write; the bare ellipsis is this repo's busy mark. */
const rowIdleLabels = () => quoted(childrenOf(rowButton())).filter((s) => s !== "…");
const modalText = () => childrenOf(modalButton()).trim();

describe("QCONVERT-02 — the guard reads code, and the code is still there", () => {
  it("comment stripping leaves the screen intact", () => {
    const c = CODE();
    expect(c).toContain("export default function QuotationsClient");
    expect(c).toContain(ROW_ACTION);
    expect(c).toContain(MODAL_ACTION);
    expect(c.length).toBeGreaterThan(4000);
  });

  it("no URL can be eaten by the line-comment rule", () => {
    expect(RAW()).not.toContain("://");
  });

  it("the two convert controls are two different elements", () => {
    expect(rowButton()).not.toBe(modalButton());
    expect(rowButton()).not.toContain(MODAL_ACTION);
    expect(modalButton()).not.toContain(ROW_ACTION);
  });
});

describe("QCONVERT-02 — the row control is named as a dialog opener", () => {
  it("its idle label is `Convert…`", () => {
    expect(rowIdleLabels()).toEqual(["Convert…"]);
  });

  it("the label ends in the ellipsis that means a dialog follows", () => {
    const [label] = rowIdleLabels();
    expect(label.endsWith("…")).toBe(true);
    expect(label.slice(0, -1).trim().length).toBeGreaterThan(0);
  });

  it("it never carries the arrow, which belongs to the control that writes", () => {
    expect(childrenOf(rowButton())).not.toContain("→");
    expect(rowIdleLabels()).not.toContain("Convert →");
  });

  it("it is authored product English, not technical text", () => {
    const [label] = rowIdleLabels();
    expect(label).toMatch(/^[A-Za-z][A-Za-z ]*…$/);
  });
});

describe("QCONVERT-02 — the committing control is unchanged and still says Confirm", () => {
  it("it still reads `Confirm & convert →`", () => {
    expect(modalText()).toBe("Confirm &amp; convert →");
  });

  it("it keeps the arrow and the word the opener must not borrow", () => {
    expect(modalText()).toContain("→");
    expect(modalText()).toContain("Confirm");
    expect(rowIdleLabels()[0]).not.toContain("Confirm");
  });

  it("the two labels cannot be mistaken for each other", () => {
    expect(modalText()).not.toBe(rowIdleLabels()[0]);
  });

  it("it carries no technical text either", () => {
    expect(modalText()).not.toMatch(/[_{}()[\]<>]/);
    expect(modalText()).not.toMatch(/digest|Error|null|undefined|convertToReservation/);
  });
});

describe("QCONVERT-02 — conversion stays two-step", () => {
  it("the row control's only action is to open the picker", () => {
    const m = /onClick=\{\(\) => ([^}]*)\}/.exec(rowButton());
    expect(m, "row control has no arrow-function onClick").not.toBeNull();
    expect(m![1].trim()).toBe("openPick(r)");
  });

  it("`openPick` opens the modal and converts nothing", () => {
    const { body } = bodyAfter("const openPick = (r: Row) => {");
    expect(body).toContain("setPickFor(r)");
    expect(body).not.toContain("convertToReservation");
    expect(body).not.toContain("run(");
    expect(body).not.toContain("confirmPick");
  });

  it("the modal only exists while a row is picked", () => {
    expect(CODE()).toContain("{pickFor && (");
  });
});

describe("QCONVERT-02 — the write has exactly one door", () => {
  it("`convertToReservation` is called from one place only", () => {
    expect(CODE().split("convertToReservation(").length - 1).toBe(1);
  });

  it("that place is `confirmPick`, never the row", () => {
    const at = CODE().indexOf("convertToReservation(");
    const { from, to } = bodyAfter("const confirmPick = () => {");
    expect(at).toBeGreaterThan(from);
    expect(at).toBeLessThan(to);
    expect(rowButton()).not.toContain("convertToReservation");
  });

  it("`confirmPick` is wired to exactly one control", () => {
    expect(CODE().split(MODAL_ACTION).length - 1).toBe(1);
  });
});
