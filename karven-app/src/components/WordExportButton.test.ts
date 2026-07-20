// Word export no-print hardening — source-pin: the button serializes via innerHtmlWithoutNoPrint (which
// strips internal `.no-print`), never raw `el.innerHTML`. The behavioural DOM proof (excluded/nested/
// multiple/no-mutation) lives in lib/export/stripNoPrint.test.ts. Node env; no DOM needed here.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(resolve(HERE, "WordExportButton.tsx"), "utf8");

describe("WordExportButton excludes .no-print from the Word payload", () => {
  it("imports and serializes via innerHtmlWithoutNoPrint", () => {
    expect(src).toContain('from "@/lib/export/stripNoPrint"');
    expect(src).toContain("innerHtmlWithoutNoPrint(el)");
  });
  it("does NOT serialize raw el.innerHTML into the payload", () => {
    expect(src).not.toMatch(/\$\{\s*el\.innerHTML\s*\}/);
  });
});
