// P1-B1 — role capability matrix.
// Single source for the /users matrix card. Every row mirrors the ACTUAL rule in
// code; capabilities.test.ts asserts equality against the live helpers/guards so
// this table can never silently drift from enforcement. Roles are global; office
// visibility is separate and enforced server-side by RLS (HANDOFF §8).
//
// ROLE-USERS-01 — this header used to say DISPLAY ONLY. That is no longer true of ONE row.
// `manage_users` is now READ by lib/users/manageAccess.ts, which decides who may open the Team
// screen at all, so the matrix an operator is shown and the door they meet cannot disagree.
// Every other row remains a description of a rule that lives elsewhere. Renaming or removing
// `manage_users` closes that door for everyone — fail-closed by design — and fails a pin that
// says so out loud.

export const ALL_ROLES = ["admin", "master", "supervisor", "regular", "finance"] as const;
export type Role = (typeof ALL_ROLES)[number];

export interface Capability {
  key: string;
  label: string;
  roles: Role[];       // roles with the capability
  note?: string;
}

export const CAPABILITIES: Capability[] = [
  { key: "own_office_records", label: "See own-office records (quotes, reservations, documents)", roles: ["admin", "master", "supervisor", "regular", "finance"], note: "office scope enforced by RLS" },
  { key: "all_office_finance", label: "Consolidated cross-office finance view", roles: ["admin"], note: "canSeeAllOfficeFinance" },
  { key: "see_profit", label: "See profit / P&L / margin", roles: ["admin", "master", "finance"], note: "canSeeProfit" },
  { key: "reports_finance", label: "Reports: finance columns + by-office export", roles: ["admin", "master", "finance"], note: "same canSeeProfit gate (P0-3)" },
  { key: "reports_operational", label: "Reports: operational (revenue / AR) + CSV export", roles: ["admin", "master", "supervisor", "regular", "finance"] },
  { key: "edit_money_post_start", label: "Edit costs/prices after tour start (corrections)", roles: ["admin", "master", "finance"], note: "canEditMoney; anyone before start" },
  { key: "activity_log", label: "Reservation activity log (audit trail)", roles: ["admin", "master", "finance"] },
  { key: "delete_any_note", label: "Delete any reservation note", roles: ["admin", "master"] },
  { key: "quotes_reservations", label: "Create/edit quotations, reservations & documents", roles: ["admin", "master", "supervisor", "regular", "finance"], note: "own office" },
  { key: "supplier_costs_ops", label: "Supplier cost lines & operations (own office)", roles: ["admin", "master", "supervisor", "regular", "finance"], note: "P&L stays hidden per the rows above" },
  { key: "blackout_edit", label: "Blackout calendar edit", roles: ["admin", "master", "supervisor"] },
  { key: "settings_company", label: "Settings: company, brands, defaults, numbering", roles: ["admin", "master"] },
  { key: "manage_users", label: "Manage users (create, roles, offices, deactivate)", roles: ["admin", "master"] },
];

export const roleHas = (cap: Capability, role: Role): boolean => cap.roles.includes(role);
