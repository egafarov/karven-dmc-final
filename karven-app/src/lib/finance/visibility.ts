// Finance visibility rules — PURE, no DB. Tested in visibility.test.ts.
// Profit / margin are sensitive: only Admin, Master and Finance may see them. Supervisor and
// Regular work operationally (itinerary, rooming, supplier costs) but NOT profit/margin.

const PROFIT_ROLES = new Set(["admin", "master", "finance"]);

/** May this role see profit / margin figures? */
export const canSeeProfit = (role: string | null | undefined): boolean => PROFIT_ROLES.has(role ?? "");

/** Only Admin sees consolidated cross-office financials; Master/Finance are scoped to their own
 *  office (+ sub-offices). (Display-level scoping; RLS still gates the rows that reach here.) */
export const canSeeAllOfficeFinance = (role: string | null | undefined): boolean => role === "admin";
