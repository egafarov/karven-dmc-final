// GLOBAL ERROR BOUNDARY — guard.
//
// Rendered for real (react-dom/server), the same idiom appErrorBoundary.test.tsx uses, because
// what matters is what reaches the OPERATOR'S SCREEN, not what the source happens to mention.
// The error handed in carries a message, a digest and a stack made of sentinels no wording would
// ever contain by accident: if any appears in the HTML, the boundary leaks internals and this fails.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import GlobalError from "./global-error";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(HERE, "global-error.tsx"), "utf8");

/** global-error.tsx with comments stripped. The forbidden-reference scans must read CODE, not
 *  prose: the file documents "never print error.message" and "no next/link", and a guard that
 *  punishes a file for writing its own rule down teaches people to stop writing it down. */
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, "")
  .split(/\r?\n/)
  .filter((l) => !l.trim().startsWith("//"))
  .join("\n");

const MESSAGE = "SENTINEL_RAW_MESSAGE_relation_reservation_cost_does_not_exist";
const DIGEST = "SENTINEL_DIGEST_2718281828";
const STACK = "SENTINEL_STACK at Object.<anonymous> (/var/task/.next/server/chunks/9876.js:1:2)";

function html(): string {
  const err = Object.assign(new Error(MESSAGE), { digest: DIGEST, stack: STACK });
  return renderToStaticMarkup(<GlobalError error={err} reset={() => {}} />);
}

describe("global-error.tsx exists and is a client boundary", () => {
  it("is a client component — the first statement in the file", () => {
    expect(SRC.trimStart().startsWith('"use client";')).toBe(true);
  });

  it("supplies its own html and body — it REPLACES the root layout", () => {
    const out = html();
    expect(out).toContain("<html");
    expect(out).toContain("<body");
  });

  it("takes the error and reset props Next hands it", () => {
    expect(CODE).toMatch(/error/);
    expect(CODE).toMatch(/reset/);
    expect(html()).toContain("Reload KARVEN");
  });
});

describe("nothing technical reaches the operator", () => {
  it("prints no message, no digest, no stack", () => {
    const out = html();
    for (const secret of [MESSAGE, DIGEST, STACK, "SENTINEL"]) expect(out).not.toContain(secret);
  });

  it("prints no database or framework internals", () => {
    const out = html().toLowerCase();
    for (const leak of ["relation ", "column ", "pgrst", "supabase", "postgres", ".next/", "at object."])
      expect(out).not.toContain(leak);
  });

  it("sends the detail to the console and nowhere else", () => {
    expect(CODE).toContain("console.error");
  });
});

describe("it stays survivable — this renders when the shell is already broken", () => {
  it("imports nothing but react", () => {
    const imports = [...CODE.matchAll(/^\s*import[^;]*from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
    expect(imports).toEqual(["react"]);
  });

  it("uses no next/link — the escape must be a real document load", () => {
    expect(CODE).not.toMatch(/next\/link/);
    expect(html()).toContain('href="/dashboard"');
  });

  it("reads no data and no request state", () => {
    expect(CODE).not.toMatch(/createClient|supabase|cookies\(|headers\(|fetch\(/);
  });

  it("styles itself inline — globals.css belongs to the layout that just failed", () => {
    // Tailwind classes here would be a wall of unstyled text exactly when the operator needs
    // the screen to be readable, because the root layout never got to import the stylesheet.
    expect(CODE).not.toMatch(/className=/);
    expect(CODE).toMatch(/style=\{\{/);
  });

  it("renders nothing that differs between server and client", () => {
    expect(CODE).not.toMatch(/Date\.now\(|Math\.random\(|new Date\(|window\.|document\./);
  });
});

describe("it does not promise the data is safe", () => {
  it("tells the operator to go and check instead of reassuring them", () => {
    const out = html();
    expect(out).toContain("cannot tell you whether");
    expect(out).toContain("Open the record again and look before you enter it a second time.");
  });

  it("never claims nothing was lost", () => {
    const out = html().toLowerCase();
    for (const lie of ["nothing was lost", "your data is safe", "no data was lost", "don&#x27;t worry"])
      expect(out).not.toContain(lie);
  });
});

describe("the rest of the app is untouched", () => {
  const APP_DIR = HERE;

  it("leaves error.tsx in place — the two boundaries cover different failures", () => {
    const routeBoundary = readFileSync(resolve(HERE, "error.tsx"), "utf8");
    expect(routeBoundary.trimStart().startsWith('"use client";')).toBe(true);
    expect(routeBoundary).toContain("This screen could not be opened");
  });

  it("introduces no loading.tsx anywhere — no Suspense boundary comes with this", () => {
    const found: string[] = [];
    (function walk(dir: string) {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (/^loading\.(tsx|ts|jsx|js)$/.test(entry)) found.push(full);
      }
    })(APP_DIR);
    expect(found).toEqual([]);
  });

  it("adds no route, no page and no layout of its own", () => {
    // A global-error boundary that shipped a route would change what normal navigation does.
    expect(CODE).not.toMatch(/export const (dynamic|revalidate|metadata|generateMetadata)/);
    expect(CODE).not.toMatch(/redirect\(|notFound\(/);
  });
});
