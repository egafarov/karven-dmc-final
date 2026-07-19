// SLICE-01A — canonical PageHeader shell tests (node env, react-dom/server; no jsdom).
// Representative render coverage uses the exact prop shapes the five adopted pages pass.
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import PageHeader, { PageHeaderBreadcrumbs } from "./PageHeader";
import { withDashboard, type Breadcrumb } from "../../lib/nav/pageHeader";

const HERE = dirname(fileURLToPath(import.meta.url));
const COMPONENT_SRC = readFileSync(resolve(HERE, "PageHeader.tsx"), "utf8");
const anchors = (html: string): string[] => html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
const hrefOf = (a: string): string => (a.match(/href="([^"]*)"/) ?? ["", ""])[1];

describe("PageHeader — depth-1 (Reservations list)", () => {
  const html = renderToStaticMarkup(
    <PageHeader breadcrumbs={withDashboard({ label: "Reservations" })} title="Reservations" description="Operational cockpit" />,
  );
  it("renders the title in exactly one <h1>", () => {
    expect((html.match(/<h1\b/g) ?? []).length).toBe(1);
    expect(html).toContain("Reservations");
  });
  it("renders the description", () => expect(html).toContain("Operational cockpit"));
  it("labels the breadcrumb nav 'Breadcrumb'", () => expect(html).toContain('aria-label="Breadcrumb"'));
  it("Dashboard ancestor is the only link, pointing at /dashboard", () => {
    expect(anchors(html)).toHaveLength(1);
    expect(hrefOf(anchors(html)[0])).toBe("/dashboard");
  });
  it("the current page is inert text with aria-current=page (never a link)", () => {
    expect(html).toContain('aria-current="page"');
    expect(anchors(html).some((a) => a.includes("aria-current"))).toBe(false);
  });
});

describe("PageHeader — depth-2 (Reservation detail)", () => {
  const crumbs: Breadcrumb[] = [
    { label: "Dashboard", href: "/dashboard" },
    { label: "Reservations", href: "/reservations" },
    { label: "KAR-2026-011" },
  ];
  const html = renderToStaticMarkup(<PageHeader breadcrumbs={crumbs} title="A very long tour title that should be retained" />);
  it("renders both ancestors as links and the current code as text", () => {
    expect(anchors(html).map(hrefOf)).toEqual(["/dashboard", "/reservations"]);
    expect(html).toContain("KAR-2026-011");
  });
  it("retains the full (long) page title — never truncated away", () => {
    expect(html).toContain("A very long tour title that should be retained");
  });
  it("has exactly one aria-current", () => {
    expect((html.match(/aria-current="page"/g) ?? []).length).toBe(1);
  });
});

describe("PageHeader — actions, sectionNav, and root (no breadcrumbs)", () => {
  it("renders actions and the section-nav slot", () => {
    const html = renderToStaticMarkup(
      <PageHeader title="Quotation Pipeline" breadcrumbs={[]} actions={<a href="/quote">+ New quotation</a>} sectionNav={<div>SUBNAV</div>} />,
    );
    expect(html).toContain('href="/quote"');
    expect(html).toContain("SUBNAV");
  });
  it("omits the breadcrumb nav entirely on a root page", () => {
    const html = renderToStaticMarkup(<PageHeader title="Dashboard" breadcrumbs={[]} />);
    expect(html).not.toContain('aria-label="Breadcrumb"');
    expect(html).toContain("Dashboard");
  });
});

describe("PageHeader — purity & separation from the Itineraries sub-nav", () => {
  it("is not a client component and uses no router/pathname/state hooks", () => {
    expect(COMPONENT_SRC.includes('"use client"')).toBe(false);
    for (const t of ["usePathname", "useRouter", "useState", "useEffect", "router.push", "redirect("]) {
      expect(COMPONENT_SRC.includes(t), `PageHeader references ${t}`).toBe(false);
    }
  });
  it("never imports or duplicates the Itineraries sub-nav", () => {
    expect(COMPONENT_SRC.includes("ItinerariesNav")).toBe(false);
    expect(COMPONENT_SRC.includes('aria-label="Itineraries"')).toBe(false);
  });
  it("rendering is declarative (returns a string, no side effects)", () => {
    expect(typeof renderToStaticMarkup(<PageHeaderBreadcrumbs items={withDashboard({ label: "X" })} />)).toBe("string");
  });
});
