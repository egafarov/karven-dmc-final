// ROOT ERROR BOUNDARY — guard.
//
// Rendered for real (react-dom/server, node env, the idiom the rest of the repo uses) rather than
// scanned as text, because the thing that matters is what reaches the OPERATOR'S SCREEN, not what
// the source happens to mention. The error handed in below therefore carries a message, a digest
// and a stack made of sentinels no wording would ever contain by accident: if any of them appears
// in the HTML, the boundary is leaking internals and this fails.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import AppError from "./error";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(resolve(HERE, "error.tsx"), "utf8");

/** error.tsx with its comments removed.
 *
 *  The forbidden-reference scans below have to read CODE, not prose. The first version of this
 *  test failed on the boundary's own documentation — the comment explaining "never print
 *  error.message" contains the string `error.message`, and the one explaining "no next/link"
 *  contains `next/link`. A guard that punishes a file for describing its own rule is a guard that
 *  teaches people to stop writing the rule down. */
const CODE = SRC.replace(/\/\*[\s\S]*?\*\//g, "")
  .split(/\r?\n/)
  .filter((l) => !l.trim().startsWith("//"))
  .join("\n");

const MESSAGE = "SENTINEL_RAW_MESSAGE_relation_reservation_cost_does_not_exist";
const DIGEST = "SENTINEL_DIGEST_3141592653";
const STACK = "SENTINEL_STACK at Object.<anonymous> (/var/task/.next/server/chunks/1234.js:5:6)";

function html(): string {
  const err = Object.assign(new Error(MESSAGE), { digest: DIGEST, stack: STACK });
  return renderToStaticMarkup(<AppError error={err} reset={() => {}} />);
}

describe("root error boundary — nothing technical reaches the operator", () => {
  it("leaks neither the message, the digest, nor the stack", () => {
    const out = html();
    for (const secret of [MESSAGE, DIGEST, STACK])
      expect(out, `the boundary rendered an internal: ${secret.slice(0, 40)}`).not.toContain(secret);
    // and not a fragment of them either — a truncated stack is still a stack
    for (const fragment of ["SENTINEL", "/var/task", ".next/server", "relation "])
      expect(out, `fragment leaked: ${fragment}`).not.toContain(fragment);
  });

  it("never reads the technical fields in the first place", () => {
    // Belt to the render test's braces. If nobody ever writes `error.message` into the tree, no
    // future refactor can accidentally print it.
    for (const forbidden of ["error.message", "error.digest", "error.stack", "{error}"])
      expect(CODE, `error.tsx must not reference ${forbidden}`).not.toContain(forbidden);
  });

  it("sends the detail to the console instead, so it is not simply lost", () => {
    expect(SRC).toContain("console.error(");
  });
});

describe("root error boundary — the operator can act", () => {
  it("offers a real button wired to reset()", () => {
    const out = html();
    expect(out, "a real <button> — not a div with a click handler").toMatch(/<button\b/);
    expect(out).toContain('type="button"');
    // renderToStaticMarkup drops handlers, so the wiring itself is pinned at the source. Named
    // here so the pairing is obvious rather than looking like a gap.
    expect(SRC, "the button must call reset()").toContain("onClick={() => reset()}");
  });

  it("names the button for what it does to the SCREEN, not to a save", () => {
    // "Try again" alone reads as "retry my save" — exactly the wrong thing to imply on a page that
    // cannot know whether a save landed.
    const out = html();
    expect(out).toContain("Reload this screen");
    expect(out).not.toContain(">Try again<");
  });

  it("offers a second way out that does not depend on the client router", () => {
    const out = html();
    expect(out).toContain('href="/dashboard"');
    expect(out, "a plain anchor — a full document load is the reliable escape").toMatch(
      /<a[^>]+href="\/dashboard"/,
    );
  });
});

describe("root error boundary — accessible", () => {
  it("has exactly one heading, and it says what happened in plain words", () => {
    const out = html();
    expect((out.match(/<h1\b/g) ?? []).length).toBe(1);
    expect(out).toContain("This screen could not be opened");
  });

  it("moves focus to the heading, which is therefore focusable", () => {
    // Swapping the page for this one is otherwise silent to a screen reader: no navigation
    // happened and nothing takes focus, so the user is left on a page that changed under them.
    expect(html()).toContain('tabindex="-1"');
    expect(SRC).toContain("headingRef.current?.focus()");
  });

  it("gives every interactive control a visible keyboard focus ring", () => {
    const out = html();
    const controls = out.match(/<(?:button|a)\b[^>]*>/g) ?? [];
    expect(controls.length, "expected the button and the dashboard link").toBe(2);
    for (const c of controls)
      expect(c, `no focus-visible ring on: ${c.slice(0, 60)}`).toContain("focus-visible:ring");
  });

  it("carries no ARIA that would fight the focus move", () => {
    // role="alert" on the container plus a focus move makes some screen readers announce twice.
    // The focus move is the one mechanism here, deliberately.
    expect(html()).not.toContain('role="alert"');
  });
});

describe("root error boundary — it cannot take itself down", () => {
  it("imports nothing but React", () => {
    // This component runs precisely when something else has already broken. Every extra import is
    // another thing that can fail and leave the operator back at a bare browser error page.
    const imports = [...CODE.matchAll(/^\s*import\s[^\n]*?from\s+["']([^"']+)["']/gm)].map(
      (m) => m[1],
    );
    expect(imports).toEqual(["react"]);
    for (const forbidden of ["@/components", "@/lib", "next/link", "supabase"])
      expect(CODE, `error.tsx must not import ${forbidden}`).not.toContain(forbidden);
  });

  it("is a client component, as the boundary contract requires", () => {
    expect(SRC.trimStart().startsWith('"use client"')).toBe(true);
  });

  it("does not promise the operator that their data is safe", () => {
    // A failed render says NOTHING about whether a save committed — the same discipline as
    // lib/ui/saveOutcome.ts. Reassurance here would be a guess, and on a money screen the wrong
    // guess is a duplicate row.
    const out = html();
    for (const lie of ["nothing was lost", "nothing was saved", "your work is safe", "no data was"])
      expect(out.toLowerCase(), `the boundary must not promise: ${lie}`).not.toContain(lie);
    expect(out, "it must send the operator to check instead").toContain(
      "cannot tell you whether it was saved",
    );
  });
});

describe("root error boundary — scope", () => {
  it("adds no loading boundary, which is what PR #87 had to remove", () => {
    // Route-level loading.tsx caused the direct fresh-load inertness that #87 fixed by deleting
    // them. This slice must not quietly reintroduce one under a different name.
    //
    // `global-error.tsx` was listed here too while it was genuinely out of scope for PR #89. It
    // has since been added deliberately, as its own slice, with its own guard in
    // globalErrorBoundary.test.tsx — so the file is no longer forbidden, only unowned by THIS
    // test. `loading.tsx` stays forbidden: that one is a Suspense boundary, and the reason it is
    // banned is measured, not stylistic (see routeLoadingBoundaryGuard.test.ts).
    const app = resolve(HERE);
    for (const f of ["loading.tsx"])
      expect(
        (() => {
          try {
            readFileSync(resolve(app, f), "utf8");
            return true;
          } catch {
            return false;
          }
        })(),
        `src/app/${f} is out of scope for this slice`,
      ).toBe(false);
  });
});
