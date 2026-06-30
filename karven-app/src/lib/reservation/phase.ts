// Reservation phase rules — PURE, no DB. Tested in phase.test.ts.
// Decision: cost / selling-price lines are editable by ANY staff BEFORE the tour starts,
// but only by Finance/Master/Admin AFTER it starts (post-start corrections). Regular/Supervisor
// are blocked once the tour begins. Archived reservations are additionally hard-locked at the DB
// (migration 0037): even privileged roles cannot UPDATE/DELETE financial rows — only add
// adjustment/correction entries (which require a reason). See costActions.ts + 0037.

const PRIVILEGED = new Set(["master", "admin", "finance"]);

/** Has the tour started? = in operation / completed / archived, OR start date is today or past. */
export function tourStarted(status: string | null | undefined, startDate: string | null | undefined, today: string): boolean {
  if (status === "in_operation" || status === "completed" || status === "archived") return true;
  return !!startDate && startDate <= today;
}

/** May this role edit money (cost/price/commission) on the reservation right now? */
export function canEditMoney(role: string, status: string | null | undefined, startDate: string | null | undefined, today: string): boolean {
  if (!tourStarted(status, startDate, today)) return true; // anyone before start
  return PRIVILEGED.has(role);                             // Master/Admin only after start
}
