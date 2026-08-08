// PCL-01 — THE PARTNER CATALOGUE IS COMMERCIALLY SENSITIVE. Pure, import-free.
//
// THE DEFECT, observed live. A Finance user opened /partners and read the whole B2B directory —
// names, tiers, credit, and `Commission %` — because `partner_select` since 0053/0066 is
//
//     tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id)
//
// with no role term at all. `partner_write` was worse: it calls `auth_can_manage_office`, whose
// 0066 body grants EVERY role its own office, so Finance, Supervisor and Regular could also
// create and edit partner rows. Nothing in the application stopped them either — `/partners`
// and `/partners/[id]` had no role gate, only an auth check.
//
// THE OWNER RULE THIS MODULE ENCODES. The catalogue — the list, the profile, the contacts, the
// payment terms, markup, commission, credit and internal notes — belongs to Admin and Master.
// Admin is tenant-global; Master is its own office subtree. Finance, Supervisor and Regular do
// not browse it at all.
//
// WHAT IS *NOT* TAKEN AWAY. The contextual company NAME. `reservation.partner_name` (0009),
// `quotation.partner_name` (0009) and `invoice.partner_name` (0013) are real denormalised
// columns, not joins, so reservations, invoices, payments, receivables and reports keep showing
// who the booking is for without reading the catalogue at all. Finance keeps issuing invoices
// and recording payments; the invoice PREFIX comes from `private.next_partner_invoice_number`
// (0060), a SECURITY DEFINER function that reads the partner inside the database where no
// caller's policy applies.
//
// THE ASYMMETRY THIS CREATES, STATED PLAINLY. A role that may not read the catalogue may not
// LINK to it either — `partner_id` is attached only by Admin/Master. Supervisor and Regular
// author quotations and direct reservations against a free-text company name, which is the
// model `quotation.partner_name` has always supported. See PARTNER_FREE_TEXT_NOTE for what that
// means downstream, and say it on the screen rather than discovering it at invoice time.
//
// PURE: no React, no DOM, no database client, no server runtime.

/** The two roles that own the catalogue. Office scope is a SEPARATE question, decided by the
 *  database (`private.auth_can_see_office` / `auth_can_manage_office`) — Admin global, Master
 *  its subtree. This list never widens that; it only removes the other three roles. */
export const PARTNER_CATALOGUE_ROLES = ["admin", "master"] as const;
export type PartnerCatalogueRole = (typeof PARTNER_CATALOGUE_ROLES)[number];

/**
 * May this role open, browse or manage the partner catalogue?
 *
 * Deny by default: anything that is not exactly one of the two listed strings is refused,
 * including `null`, `undefined`, an unknown future role, and a role with different casing.
 * A role that cannot be recognised is not a role that may read commercial terms.
 */
export function canUsePartnerCatalogue(role: unknown): boolean {
  return (PARTNER_CATALOGUE_ROLES as readonly string[]).includes(
    typeof role === "string" ? role : "",
  );
}

/** May this role attach a `partner_id` to a quotation or a reservation? Identical to catalogue
 *  access, and deliberately expressed as its own function: linking IS reading — a caller that
 *  can attach an id it cannot see would be choosing from a directory the policy hides. */
export function canLinkPartner(role: unknown): boolean {
  return canUsePartnerCatalogue(role);
}

/** Drop every catalogue entry from a navigation list for a role that may not open it. Generic
 *  over the item shape so the Dashboard tile list keeps its own type; matching is on `href`
 *  PREFIX, so `/partners` and `/partners/<id>` both go. */
export function filterPartnerNav<T extends { href: string }>(items: readonly T[], role: unknown): T[] {
  if (canUsePartnerCatalogue(role)) return [...items];
  return items.filter((i) => !isPartnerCatalogueHref(i.href));
}

/** Is this href inside the partner catalogue? `/partners` and anything under it — but NOT a
 *  route that merely starts with the same letters (`/partnerships`), which is why the test is
 *  exact-or-followed-by-a-slash rather than `startsWith`. */
export function isPartnerCatalogueHref(href: unknown): boolean {
  const h = typeof href === "string" ? href.split("?")[0].split("#")[0] : "";
  return h === "/partners" || h.startsWith("/partners/");
}

/* ── AUTHORED REFUSALS ───────────────────────────────────────────────────────────────────────
 * Every sentence below is written for an operator. None of them names a table, a column, a
 * policy, a constraint or a role-check location: a refusal that explains the mechanism tells an
 * attacker where to push and tells an honest colleague nothing they can act on. */

/** The heading on the access-denied panel for /partners and /partners/[id]. */
export const PARTNER_CATALOGUE_DENIED_TITLE = "Partners";

/** The body of that panel. Says WHO to ask, because the reader cannot fix this themselves. */
export const PARTNER_CATALOGUE_DENIED =
  "The partner directory is limited to Admin and Master users. You can still see the company name on the reservations, invoices, payments and reports you work with. If you need a partner added or changed, ask your Admin or office Master.";

/** Refusal returned by every partner write action to a role that may not manage the catalogue.
 *  Returned BEFORE any database call, so "nothing was changed" is a fact, not a hope. */
export const PARTNER_CATALOGUE_WRITE_DENIED =
  "You may not create or change partner records. Ask your Admin or office Master.";

/** Refusal when a non-Admin/Master request carries a `partner_id`. Separate from the write
 *  refusal because this one is about ATTACHING, and the honest instruction differs: type the
 *  company name instead.
 *
 *  IT PROMISES NOTHING. An earlier draft ended "— an Admin or Master can link the partner record
 *  later", which describes an action KARVEN cannot perform: no code path anywhere sets
 *  `reservation.partner_id` or `quotation.partner_id` after the row is created. A refusal that
 *  offers a remedy that does not exist is worse than a bare refusal, because the reader stops
 *  looking for a real one. */
export const PARTNER_LINK_DENIED =
  "You may not link a partner record to this booking. Type the company name instead.";

/** Shown ON the quotation and direct-reservation create screens for Supervisor/Regular, next to
 *  the free-text company field. It exists so the invoice-time consequence is learned at the
 *  moment the booking is created, not weeks later by Finance.
 *
 *  Same rule as above: it states the CONSEQUENCE and names an action the reader can actually
 *  take — ask before the booking is invoiced — rather than implying someone can convert this
 *  booking to a partner-numbered one afterwards. Today nobody can. */
export const PARTNER_FREE_TEXT_NOTE =
  "Company name is recorded as free text. Without a linked partner record this booking is invoiced under an internal number instead of a partner number like WGN-2706-03, and an internal number cannot be marked as sent. Check with your Admin before it is invoiced.";

/** The label above that free-text field. */
export const PARTNER_FREE_TEXT_LABEL = "Company / partner name";
