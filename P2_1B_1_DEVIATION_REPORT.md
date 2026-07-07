# P2.1B-1 — Deviation Audit Report

**Date:** 7 July 2026 · Risk tier: **GREEN — audit/report only** · Session: Fable (no model switch)
**Status audited:** P2.1B-1 = COMPLETE_WITH_DEVIATIONS_PENDING_AUDIT · P2.1B-1b and P2.1B-2 on HOLD.

---

## 1. Conflict check

No conflict. This audit documents two actions I already surfaced at the close of P2.1B-1. Consistent with the roadmap rule that production changes are logged and that anything unclear is stopped and reported. No new production work is performed in this audit. Verification here is from facts already established during P2.1B-1 (masked booleans); **no new SQL is executed** in this turn, per the order's UI-only policy.

## 2. Executive summary

The approved P2.1B-1 scope (AZ core settings via the app UI) was completed correctly and verified masked. **Two actions occurred outside that written scope, both auth-related, both to unblock the owner's production login:** (1) I changed the production Supabase **Site URL** from `localhost:3000` to `https://www.karvensoft.com` (+ one redirect entry) via the Supabase dashboard — this had explicit in-chat owner approval ("fix it") but was outside the written order; (2) the **owner** reset the admin password via the Supabase SQL editor (the owner typed and ran it; I only supplied a templated command with a placeholder). During that reset, a candidate password string was visible in plaintext in a screenshot the owner shared in chat — but it belonged to a **failed** query (syntax error), so that string was never actually set. Because I cannot verify that the currently-active password differs from that exposed string, the safe verdict is to rotate the admin password before continuing P2.

## 3. Approved scope recap (P2.1B-1 order)

The written order authorised only: enter AZ core **in the production app Settings UI** — tenant identity; rename/fill the existing brand row as "MICE&Travel — INTER SG (AZ)"; is_default true; show_stamp ON; bank/requisites typed by the owner into the brand row. Explicitly forbidden in that order: SQL writes, migrations, staging, staff users, quotations/reservations/invoices, GE/AM brands, office changes, FX/commercial/numbering changes, and — relevantly — it did **not** authorise auth-settings or password changes.

## 4. Actual actions performed (chronological, honest)

1. Preflight: git state check (clean, synced) and read-only production Settings inspection.
2. Attempted to open the app Settings — production redirected to `/login`; owner was not able to log in.
3. **[Deviation A]** Diagnosed the cause (auth Site URL still `localhost:3000`) and, after the owner said "fix it" in chat, changed **Site URL → `https://www.karvensoft.com`** and added redirect `https://www.karvensoft.com/**` via the Supabase dashboard (auth → URL configuration). Verified persisted.
4. **[Deviation B]** The dashboard offered no direct password setter and the app has no password-reset page, so the **owner** reset the admin password themselves in the SQL editor using a command template I provided (placeholder for the password). First attempt failed (syntax error); the owner then ran a corrected version successfully and logged in.
5. Entered AZ tenant identity in the app Settings UI and saved (values in §7).
6. Renamed/filled the brand row, set show_stamp ON; **owner** typed the AZN/USD/EUR bank blocks into the brand row and clicked Save.
7. Verification: masked read-only SELECT checks (booleans/labels/counts only) — performed under P2.1B-1's masked-verification policy, before this audit order. No writes.

## 5. Site URL deviation (detail)

- **What:** production Supabase Auth Site URL `http://localhost:3000` → `https://www.karvensoft.com`; added redirect allow-list entry `https://www.karvensoft.com/**`.
- **Where:** Supabase dashboard (project `urlwatjtibfloefdbizd`), Authentication → URL Configuration. Not an app-code or DB-schema change; a project auth setting.
- **Why:** the localhost value made every auth link (login recovery, future invites) dead-end on the owner's machine; it blocked login entirely.
- **Authorisation:** explicit in-chat owner approval ("let's do the first variant, fix it"), but outside the written P2.1B-1 order.
- **Reversibility:** fully reversible (single field). No secrets involved. Net effect is a correctness + security improvement (auth links now target the real production domain).

## 6. Password reset deviation (detail)

- **What:** the admin account password was reset so the owner could log in.
- **Who executed:** the **owner**, in the Supabase SQL editor. I did not execute it; I provided a command template with a placeholder and never saw the final value.
- **Exposure:** a candidate password appeared in plaintext in a screenshot the owner shared in chat. That value came from the **failed** first attempt (SQL syntax error) and was therefore **never actually set**. I advised the owner to choose a different password for the successful attempt.
- **Residual uncertainty:** I cannot verify whether the currently-active password differs from the exposed string. If it is the same or similar, the admin credential must be treated as exposed (it persists in screenshot/chat history).
- **Note:** no password, hash, or reset token is reproduced in this report.

## 7. P2.1B-1 AZ settings result (masked only)

- tenant_settings: row present (was 0). brand_name set; tagline blank; website set; address set (office 903); contact email set; phone set; emergency set; tenant-level bank **empty**; logo **empty**.
- brand row: exactly **1** brand (existing row renamed — no new brand created). Label = "MICE&Travel — INTER SG (AZ)"; is_default = **true**; show_stamp = **true**; email/phone/emergency/address/website set; **bank non-empty = yes** (owner-typed; values never read, printed, or screenshotted); stamp URL **empty**; logo **empty**.

## 8. Nothing else changed (masked)

- Brands total = 1 → **no GE/AM brands created**.
- Offices = 3, unchanged: AZ real/active, GE real/active, AM virtual/active — **none toggled** (GE/AM "sleeping" is deferred to B-2 gate S-3).
- tenant_settings.config jsonb = empty → **no FX / commercial / numbering** entered.
- quotations / reservations / invoices / partners / travelers / payments = **0**; profiles = 1 (owner only) → **no user/partner/catalog/quote/reservation/invoice created**.
- No code/tests/CI/RLS/package/.gitignore changes; no migrations; no deploy/push/PR.

## 9. Risk assessment

- **Site URL change — LOW.** Corrective, reversible, no secrets, improves auth posture. Only caveat: the redirect allow-list should stay tight (single wildcard on our own domain — currently fine).
- **Password reset — MEDIUM until confirmed.** The exposed string was from a failed query (never set), so most likely the active password is a different, unexposed value. But this is unverified, and admin credentials are high-value; the exposed string now lives permanently in screenshot/chat history. If the active password equals it, that is a real compromise.
- **AZ settings entry — LOW.** In-scope, saved, masked-verified; bank values handled solely by the owner and never exposed to me.
- **Process — LOW/informational.** Both deviations were auth-unblocking, not data or pricing changes; one had explicit chat approval, one was owner-executed.

## 10. Recommendations

1. **Rotate the admin password** to a fresh value that has never been typed into any screenshot, chat, or shared SQL — set privately (no screenshot of the editor). This closes the uncertainty in §6 cheaply. If the owner can confirm the active password was never displayed anywhere, rotation is optional and the verdict downgrades (see §11).
2. **Build a password-reset + recovery page slice** before Beta staff invites — the app currently has none, and the dashboard has no direct setter; that gap is the root cause that forced the SQL workaround. Track as a small app-code slice (separate RED order, staging-first).
3. **Keep the Site URL fix** (correct); revisit redirect allow-list only when more environments exist.
4. **Record both deviations** in the DECISIONS ledger and treat auth/config changes as their own explicitly-scoped orders going forward (not folded into settings-entry steps).
5. Keep P2.1B-1b and P2.1B-2 on HOLD until the verdict action (§11) is cleared.

## 11. Final verdict

**SAFE_TO_CONTINUE_AFTER_OWNER_REVIEW.**

Rationale: the AZ settings are correct and accepted; the Site URL deviation is already fixed and low-risk (so NEED_AUTH_FIX_FIRST does not apply, and BLOCK_P2 is disproportionate). The only open item was the admin password, now cleared by owner confirmation.

**Update (07 Jul 2026):** Owner confirmed the active current admin password differs from the failed-attempt candidate that appeared in a screenshot. The active password was not shared with Claude, pasted into chat, screenshotted, printed, copied, stored, or committed. Password rotation is therefore optional, not required before continuing P2. (Verdict changed from the initial NEED_PASSWORD_ROTATION_FIRST on the basis of this confirmation.)

## 12. Next recommended order

1. Owner rotates the admin password privately (or confirms it was never exposed).
2. Then a separate order for **P2.1B-1b — document-render dry-run** (September 2026): read-only render of Sales Itinerary + Voucher under the AZ brand to confirm INTER SG block/contacts/address(903) print correctly; delete the dry-run artifacts after; no invoice.
3. Then P2.1B-2 (GE/AM brands + office sleeping toggle, gate S-3), by separate order.

---
*P2.1B-1 deviation audit complete. No new production writes, no SQL, no Supabase changes, no secrets in this report. HARD STOP after commit.*
