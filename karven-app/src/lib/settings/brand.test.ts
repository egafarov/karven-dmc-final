import { describe, it, expect } from "vitest";
import { brandFromRow, DEFAULT_BRAND, isValidStampUrl, shouldRenderStamp } from "./brand";

describe("P1-A4.1 — brandFromRow stamp mapping", () => {
  it("maps stamp_url/show_stamp; null/missing → '' / false (old rows safe)", () => {
    expect(brandFromRow({ name: "B", stamp_url: "https://x/s.png", show_stamp: true })).toMatchObject({ stamp: "https://x/s.png", showStamp: true });
    expect(brandFromRow({ name: "B", stamp_url: null, show_stamp: null })).toMatchObject({ stamp: "", showStamp: false });
    expect(brandFromRow({ name: "B" })).toMatchObject({ stamp: "", showStamp: false }); // legacy row without 0052 columns
    expect(brandFromRow({ name: "B", show_stamp: false, stamp_url: "/stamps/b.png" })).toMatchObject({ stamp: "/stamps/b.png", showStamp: false });
  });
  it("DEFAULT_BRAND never stamps (legacy tenant_settings fallback)", () => {
    expect(DEFAULT_BRAND.stamp).toBe("");
    expect(DEFAULT_BRAND.showStamp).toBe(false);
    expect(shouldRenderStamp(DEFAULT_BRAND)).toBe(false);
  });
});

describe("P1-A4.1 — isValidStampUrl (owner Q1 rule)", () => {
  it("accepts https/http URLs and root-relative paths", () => {
    expect(isValidStampUrl("https://cdn.example.com/stamp.png")).toBe(true);
    expect(isValidStampUrl("http://cdn.example.com/stamp.png")).toBe(true);
    expect(isValidStampUrl("/stamps/micetravel.png")).toBe(true);
    expect(isValidStampUrl("  https://x/s.png  ")).toBe(true); // trims
  });
  it("rejects protocol-relative, javascript:, data:, ftp:, plain text, empty", () => {
    expect(isValidStampUrl("//evil.example.com/s.png")).toBe(false);
    expect(isValidStampUrl("javascript:alert(1)")).toBe(false);
    expect(isValidStampUrl("data:image/png;base64,AAAA")).toBe(false);
    expect(isValidStampUrl("ftp://host/s.png")).toBe(false);
    expect(isValidStampUrl("stamp.png")).toBe(false);
    expect(isValidStampUrl("")).toBe(false);
    expect(isValidStampUrl("   ")).toBe(false);
  });
});

describe("P1-A4.1 — shouldRenderStamp (Q6 fail-safe; NOT wired into documents yet)", () => {
  it("true only when enabled AND a usable URL is set", () => {
    expect(shouldRenderStamp({ stamp: "https://x/s.png", showStamp: true })).toBe(true);
    expect(shouldRenderStamp({ stamp: "/stamps/s.png", showStamp: true })).toBe(true);
  });
  it("false when disabled, empty, or invalid URL (enabled+empty prints nothing — Q6)", () => {
    expect(shouldRenderStamp({ stamp: "https://x/s.png", showStamp: false })).toBe(false);
    expect(shouldRenderStamp({ stamp: "", showStamp: true })).toBe(false);
    expect(shouldRenderStamp({ stamp: "javascript:alert(1)", showStamp: true })).toBe(false);
    expect(shouldRenderStamp({ stamp: "//evil/s.png", showStamp: true })).toBe(false);
  });
});
