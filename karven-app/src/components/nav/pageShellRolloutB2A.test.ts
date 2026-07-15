// SLICE-01B2A — canonical page-shell rollout across the next tranche of surfaces
// (Offices, Users, Settings, Pricing, and the Partner-detail view).
// Source-pin (these pages use hooks, so no react-dom/server render): each adopts the shared
// PageHeader (breadcrumb Dashboard -> section), drops its ad-hoc header strip / logo, and
// preserves every action + permission gate. Mirrors the SLICE-01B1 source-assertion convention.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, "../../app");
const read = (rel: string) => readFileSync(resolve(APP, rel), "utf8");
const countOf = (s: string, sub: string) => s.split(sub).length - 1;

// Each row: [name, relPath, sectionCrumb, exactTitle]. The four single-crumb surfaces: one
// Dashboard -> section breadcrumb (section crumb href-less), logo/back-link dropped, next/link
// no longer used in the file, and the exact page title carried into the PageHeader.
const MIGRATED: ReadonlyArray<readonly [string, string, string, string]> = [
  ["offices", "offices/OfficesClient.tsx", "Offices", "Offices"],
  ["users", "users/UsersClient.tsx", "Users", "Users & roles"],
  ["settings", "settings/SettingsClient.tsx", "Settings", "Settings — brand & requisites"],
  ["pricing", "pricing/page.tsx", "Pricing", "Pricing Engine"],
];

describe("SLICE-01B2A — page-shell rollout across the remaining normal surfaces", () => {
  for (const [name, rel, crumb, title] of MIGRATED) {
    describe(name, () => {
      const src = read(rel);
      it("imports the shared PageHeader", () => {
        expect(src).toContain('import PageHeader from "@/components/nav/PageHeader"');
      });
      it("renders exactly one PageHeader with Dashboard + its href-less section crumb", () => {
        expect(countOf(src, "<PageHeader")).toBe(1);
        expect(src).toContain('{ label: "Dashboard", href: "/dashboard" }');
        // exact-literal (closing brace right after the label) pins the current crumb as href-LESS
        expect(src).toContain(`{ label: "${crumb}" }`);
      });
      it("keeps its exact page title in the PageHeader", () => {
        expect(src).toContain(`title="${title}"`);
      });
      it("no longer renders an ad-hoc <h1> header (title moved into PageHeader)", () => {
        expect(src).not.toContain("<h1");
      });
      it("no longer renders a per-page karven-logo header", () => {
        expect(src).not.toContain("karven-logo");
      });
      it("no longer imports next/link (the header was its only use)", () => {
        expect(src).not.toContain('import Link from "next/link"');
      });
    });
  }

  // Action preservation — assert the action lives INSIDE actions={ … }, not merely that the
  // (pre-existing) label/handler string appears somewhere in the file.
  it("Offices preserves its admin-gated '+ New office' action inside the actions slot", () => {
    const src = read("offices/OfficesClient.tsx");
    expect(src).toMatch(/actions=\{isAdmin && !current && !creating &&[\s\S]*?<button[\s\S]*?\+ New office<\/button>/);
  });

  it("Pricing preserves its 'Reset to demo' action + demo-clone handler inside the actions slot", () => {
    const src = read("pricing/page.tsx");
    expect(src).toMatch(/actions=\{\s*<button[\s\S]*?setInput\(structuredClone\(DEMO_INPUT\)\)[\s\S]*?Reset to demo[\s\S]*?<\/button>/);
  });

  // Action-less headers.
  it("Users renders an action-less PageHeader", () => {
    expect(read("users/UsersClient.tsx")).not.toContain("actions=");
  });

  it("Settings renders a single action-less page header + keeps its sub-managers", () => {
    const src = read("settings/SettingsClient.tsx");
    expect(countOf(src, "<PageHeader")).toBe(1);
    expect(src).not.toContain("actions=");
    expect(src).not.toContain("<h1");
  });

  // Partner detail — the one dynamic, three-level breadcrumb in this tranche.
  describe("partners/[id] (detail)", () => {
    const src = read("partners/[id]/PartnerDetailClient.tsx");
    it("imports the shared PageHeader", () => {
      expect(src).toContain('import PageHeader from "@/components/nav/PageHeader"');
    });
    it("renders a Dashboard -> Partners(link) -> {name}(current) breadcrumb", () => {
      expect(countOf(src, "<PageHeader")).toBe(1);
      expect(src).toContain('{ label: "Dashboard", href: "/dashboard" }');
      expect(src).toContain('{ label: "Partners", href: "/partners" }');
      // current crumb is dynamic + href-less -> renders inert with aria-current
      expect(src).toContain("{ label: form.name }");
    });
    it("keeps the partner name + mono {p.code} as the header title fragment", () => {
      expect(src).toContain("title={<>{form.name}");
      expect(src).toContain('<span className="font-mono text-sm text-slate-400">{p.code}</span>');
    });
    it("keeps next/link (still used elsewhere in the detail view)", () => {
      expect(src).toContain('import Link from "next/link"');
    });
    it("drops the ad-hoc logo + <h1> header (title moved into PageHeader)", () => {
      expect(src).not.toContain("karven-logo");
      expect(src).not.toContain("<h1");
    });
  });
});
