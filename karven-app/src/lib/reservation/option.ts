// Option / waiting-confirmation release-deadline logic — PURE, no DB. Tested.
// A reservation held on "option" must be confirmed or released by a deadline; warn
// `warnDays` before it. Only meaningful while status === 'option'.

export type OptionState = "none" | "ok" | "due_soon" | "overdue";

const dayUTC = (iso: string) => new Date(iso + "T00:00:00Z").getTime();
const DAY = 86400000;

export interface OptionRelease { state: OptionState; daysLeft: number | null }

export function optionReleaseStatus(
  status: string,
  releaseDate: string | null | undefined,
  today: string,
  warnDays = 4,
): OptionRelease {
  if (status !== "option" || !releaseDate) return { state: "none", daysLeft: null };
  const daysLeft = Math.floor((dayUTC(releaseDate) - dayUTC(today)) / DAY);
  if (daysLeft < 0) return { state: "overdue", daysLeft };
  if (daysLeft <= warnDays) return { state: "due_soon", daysLeft };
  return { state: "ok", daysLeft };
}
