// Reservation phase rules — PURE, no DB. Tested in phase.test.ts.
// Decision: cost / selling-price lines are editable by ANY staff BEFORE the tour starts,
// but only by Finance/Master/Admin AFTER it starts (post-start corrections). Regular/Supervisor
// are blocked once the tour begins. Archived reservations are additionally hard-locked at the DB
// (migration 0037): even privileged roles cannot UPDATE/DELETE financial rows — only add
// adjustment/correction entries (which require a reason). See costActions.ts + 0037.

const PRIVILEGED = new Set(["master", "admin", "finance"]);

/** Has the tour started? = in operation / completed / archived, OR start date is today or past.
 *  EXCEPTION (0074): a direct-reservation DRAFT is a setup state — backfilled (past-dated)
 *  drafts must stay editable by the person entering them, so 'draft' never counts as started.
 *  The DB twin lives in private.auth_can_edit_money (0074 replaces the 0055 body). */
export function tourStarted(status: string | null | undefined, startDate: string | null | undefined, today: string): boolean {
  if (status === "draft") return false; // setup phase — see 0074 backfill rule
  if (status === "in_operation" || status === "completed" || status === "archived") return true;
  return !!startDate && startDate <= today;
}

/** May this role edit money (cost/price/commission) on the reservation right now? */
export function canEditMoney(role: string, status: string | null | undefined, startDate: string | null | undefined, today: string): boolean {
  if (!tourStarted(status, startDate, today)) return true; // anyone before start
  return PRIVILEGED.has(role);                             // Master/Admin only after start
}
