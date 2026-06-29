// Reservation phase rules — PURE, no DB. Tested in phase.test.ts.
// Decision: cost / selling-price lines are editable by ANY staff BEFORE the tour starts,
// but only by Master/Admin AFTER it starts.

const PRIVILEGED = new Set(["master", "admin"]);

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
