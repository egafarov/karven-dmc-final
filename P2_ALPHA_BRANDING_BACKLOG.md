# P2 — Alpha Branding Backlog

**Date:** 8 July 2026 · Risk tier: **GREEN — backlog note only, nothing implemented** · Session: Fable (`claude-fable-5`, no model switch)

---

## 1. Conflict check

No conflict. This note only records a future branding-polish task; nothing is implemented, no assets/code/favicon files are touched, production/staging/Supabase untouched. Consistent with the Alpha Manual QA Protocol: functional Alpha QA findings take priority over branding polish.

## 2. Backlog item

**Replace browser tab favicon with Karven “K”.**

## 3. Scope

- **Primary target: the browser tab favicon only** — the small icon at the top of the browser tab, next to the page title, near the tab close “X”.
- Desired asset: the **“K” mark from the official Karven logo** (brandbook chevron-K; `karven-app/public/karven-icon.png` is the known candidate source asset).
- Check **small-size readability** at 16×16 and 32×32.
- Check **visibility on dark and light browser tab themes** if relevant.
- Check whether the current favicon is **also reused by manifest / apple-touch / icon files** (Next.js app icons), so the replacement stays consistent where those share the same file.

## 4. Explicit non-scope

- Do NOT redesign the sidebar logo.
- Do NOT redesign the app header (KARVEN lockup stays as is).
- Do NOT redesign the loading screen.
- Do NOT change document/PDF logos (tenant brands / MICE&Travel white-label untouched).
- Do NOT change brand assets.
- **Do NOT implement now.**

## 5. Priority

- Later **Alpha/Beta branding polish**.
- **Lower priority than functional Alpha QA bugs.**
- Implement only **after** the owner's manual Alpha QA issues are collected (Word file) and prioritized into the roadmap.

## 6. Future implementation notes (for the eventual code slice)

1. Locate current favicon/icon files (`karven-app/src/app/` icon conventions and/or `public/` favicon files).
2. Locate the Next.js metadata/icon configuration (App Router `icons` metadata or file-based `icon.png`/`favicon.ico`).
3. Replace **only** favicon/browser-tab-related assets.
4. Use a **simplified K** if the full logo mark is unreadable at 16×16 / 32×32.
5. Verify in a real browser tab after deploy (light + dark tab bar).
6. Avoid touching unrelated app UI, tenant document branding, or the login/header lockups.

---
*Backlog recorded only. No favicon/assets/UI/code changes; no production/staging/Supabase/SQL. HARD STOP semantics per order.*
