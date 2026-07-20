// @vitest-environment happy-dom
// Word export no-print hardening — behavioural DOM tests (real DOM via happy-dom; the rest of the suite
// stays in the default "node" env). Proves internal `.no-print` content is excluded from the export payload
// while ordinary document content is preserved — incl. nested & multiple `.no-print` — without mutating source.
import { describe, it, expect } from "vitest";
import { innerHtmlWithoutNoPrint, stripNoPrint } from "./stripNoPrint";

const root = (html: string): HTMLElement => {
  const d = document.createElement("div");
  d.innerHTML = html;
  return d;
};

describe("innerHtmlWithoutNoPrint — .no-print excluded from the Word export payload", () => {
  it("removes a top-level .no-print element and keeps the rest", () => {
    const out = innerHtmlWithoutNoPrint(root(`<p>KEEP_ONE</p><div class="no-print">SECRET_INTERNAL</div><p>KEEP_TWO</p>`));
    expect(out).not.toContain("SECRET_INTERNAL");
    expect(out).toContain("KEEP_ONE");
    expect(out).toContain("KEEP_TWO");
  });
  it("preserves ordinary document content verbatim", () => {
    const out = innerHtmlWithoutNoPrint(root(`<section><h2>Day 1</h2><p>Baku</p></section>`));
    expect(out).toContain("<h2>Day 1</h2>");
    expect(out).toContain("Baku");
    expect(out).toContain("<section>");
  });
  it("removes a NESTED .no-print inside a kept element", () => {
    const out = innerHtmlWithoutNoPrint(root(`<section>VISIBLE<div class="no-print">INTERNAL_NESTED</div>TAIL</section>`));
    expect(out).not.toContain("INTERNAL_NESTED");
    expect(out).toContain("VISIBLE");
    expect(out).toContain("TAIL");
  });
  it("removes a .no-print nested inside another .no-print (both gone, no error)", () => {
    const out = innerHtmlWithoutNoPrint(root(`<div class="no-print">OUTER_NP<span class="no-print">INNER_NP</span></div><p>KEEP_X</p>`));
    expect(out).not.toContain("OUTER_NP");
    expect(out).not.toContain("INNER_NP");
    expect(out).toContain("KEEP_X");
  });
  it("removes MULTIPLE sibling .no-print elements", () => {
    const out = innerHtmlWithoutNoPrint(root(
      `<div class="no-print">AAA</div><p>KEEP_1</p><div class="no-print">BBB</div><p>KEEP_2</p><aside class="no-print">CCC</aside>`));
    expect(out).not.toContain("AAA");
    expect(out).not.toContain("BBB");
    expect(out).not.toContain("CCC");
    expect(out).toContain("KEEP_1");
    expect(out).toContain("KEEP_2");
  });
  it("matches .no-print among other utility classes (real-world className)", () => {
    const out = innerHtmlWithoutNoPrint(root(`<section class="mt-6 rounded-lg border bg-slate-50 p-3 text-xs no-print">READINESS_STATUS</section><p>DOC_BODY</p>`));
    expect(out).not.toContain("READINESS_STATUS");
    expect(out).toContain("DOC_BODY");
  });
  it("does NOT mutate the source element (operates on a clone)", () => {
    const el = root(`<div class="no-print">SECRET_INTERNAL</div><p>KEEP</p>`);
    innerHtmlWithoutNoPrint(el);
    expect(el.querySelector(".no-print")).not.toBeNull();
    expect(el.innerHTML).toContain("SECRET_INTERNAL");
  });
  it("no .no-print present => content returned unchanged", () => {
    const el = root(`<p>a</p><p>b</p>`);
    expect(innerHtmlWithoutNoPrint(el)).toBe(el.innerHTML);
  });
});

describe("stripNoPrint — in-place removal", () => {
  it("removes .no-print descendants from the node itself", () => {
    const el = root(`<div class="no-print">GONE</div><p>STAYS</p>`);
    stripNoPrint(el);
    expect(el.querySelector(".no-print")).toBeNull();
    expect(el.innerHTML).toContain("STAYS");
    expect(el.innerHTML).not.toContain("GONE");
  });
});
