// SET-02 — what /settings TELLS the operator they may change here, and why the old sentence was
// dangerous rather than merely vague.
//
// THE DEFECT. /settings is correctly protected: the six tenant-configuration sections are gated
// in the page, disabled as a fieldset, their Save controls are absent, their server actions check
// the role and RLS restricts the tables to Admin and Master. The blackout calendar is different
// BY DESIGN — a Supervisor may edit it — and it has no Save button at all: every field commits
// when the operator leaves it, and the kind dropdown commits the moment it changes.
//
// The page-wide banner said, to every role that is not Admin or Master:
//     "Read-only — only Admin/Master can edit company settings."
// A Supervisor therefore read "read-only" at the top of a page that contains one section they can
// write, with no Save button to hesitate over. Tabbing out of an edited blackout date wrote to
// production. The screen was not lying about authorisation — it was lying about THIS PAGE, which
// is the only thing the operator can act on.
//
// THE CURE, and its limits. Authorisation is not touched: who may write what is decided in the
// page and re-decided in every server action, and this module can neither widen nor narrow it. It
// receives the two permissions the page has ALREADY computed and returns the one sentence that is
// true for them. Persistence is not touched either — the auto-save is deliberate and stays; the
// operator is simply told about it BEFORE they trip over it.
//
// PURE: no React, no database, no clock. Its sentences are pinned by an executed test.

/** The tenant-configuration sections of /settings, in the order the page shows them, as they read
 *  after "…can change the ". Named rather than summarised as "this page": the page ALSO contains
 *  the blackout calendar, and "this page" is exactly the over-broad claim being removed. */
export const SETTINGS_ADMIN_ONLY_SECTIONS =
  "company settings, brands, FX, quote and commercial defaults, and numbering";

/** The role phrase, held identical to the one the write refusals already use, so the banner and
 *  the refusal a Supervisor gets from a gated action cannot drift into two dialects. The test
 *  asserts this against SETTINGS_WRITE_SUBJECTS.saveSettings.who rather than trusting the copy. */
export const SETTINGS_ADMIN_ONLY_WHO = "an Admin or Master";

/** Shown to a Supervisor: everything above is theirs to read, the blackout calendar below is
 *  theirs to CHANGE, and it saves itself. The auto-save sentence is the point of this slice — it
 *  is what stands between "I was told the page is read-only" and a production write. */
export const SETTINGS_NOTICE_BLACKOUT_EDITOR =
  `Only ${SETTINGS_ADMIN_ONLY_WHO} can change the ${SETTINGS_ADMIN_ONLY_SECTIONS} — you can read them here, not change them. ` +
  "The blackout calendar at the bottom of this page IS yours to edit, and it saves on its own: " +
  "leaving a field you have changed saves it immediately, and choosing a different kind saves it immediately. " +
  "There is no Save button for the blackout calendar, and no undo.";

/** Shown to Finance and Regular: nothing here is theirs, INCLUDING the blackout calendar. The old
 *  sentence named only the company settings, which left the blackout section unaccounted for. */
export const SETTINGS_NOTICE_READ_ONLY =
  `Read-only — only ${SETTINGS_ADMIN_ONLY_WHO} can change the ${SETTINGS_ADMIN_ONLY_SECTIONS}, ` +
  "and the blackout calendar below is read-only for you as well. " +
  "Nothing on this page can be changed from your account.";

/** Every sentence this module can put on the screen. A new state must author its own. */
export const SETTINGS_PERMISSION_NOTICES: readonly string[] =
  [SETTINGS_NOTICE_BLACKOUT_EDITOR, SETTINGS_NOTICE_READ_ONLY] as const;

/** The two permissions the page has already computed. Booleans, not roles, on purpose: the role
 *  matrix stays in one place, and this module cannot become a second opinion about it. */
export interface SettingsPermissions {
  /** the six tenant-configuration sections — Admin and Master only */
  readonly canEdit: boolean;
  /** the blackout calendar — Admin, Master and Supervisor */
  readonly canEditBlackout: boolean;
}

/** The one sentence that is true for these permissions, or null when there is nothing to warn
 *  about. Total over all four combinations:
 *    · canEdit                       → null. An operator who may change everything must NOT be
 *                                      told any part of the page is read-only.
 *    · !canEdit && canEditBlackout   → the Supervisor notice, including the auto-save warning.
 *    · !canEdit && !canEditBlackout  → the whole page is read-only, blackout included.
 *  `canEdit && !canEditBlackout` cannot arise from the page's role lists (Admin and Master are in
 *  both), and is answered as null rather than left undefined: an unreachable branch that returns
 *  nothing is how a blank screen ships. */
export function settingsPermissionNotice(perm: SettingsPermissions): string | null {
  if (perm.canEdit) return null;
  return perm.canEditBlackout ? SETTINGS_NOTICE_BLACKOUT_EDITOR : SETTINGS_NOTICE_READ_ONLY;
}
