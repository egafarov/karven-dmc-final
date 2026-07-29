// Option / waiting-confirmation release-deadline logic — PURE, no DB. Tested.
// A reservation held on "option" must be confirmed or released by a deadline; warn
// `warnDays` before it. Only meaningful while status === 'option'.

export type OptionState = "none" | "ok" | "due_soon" | "overdue";

const dayUTC = (iso: string) => new Date(iso + "T00:00:00Z").getTime();
const DAY = 86400000;

export interface OptionRelease { state: OptionState; daysLeft: number | null }

/** The countdown ARITHMETIC alone, with NO status gate — "how far away is this date".
 *  Split out for S3e-4b: a confirmed or in-operation tour still has a real hotel release
 *  date, and its caller (holdAlerts) decides which statuses deserve a running clock. The
 *  option gate stays exactly where it always was — in optionReleaseStatus below — so this
 *  extraction changes no existing behaviour. */
export function releaseCountdown(
  releaseDate: string | null | undefined,
  today: string,
  warnDays = 4,
): OptionRelease {
  if (!releaseDate) return { state: "none", daysLeft: null };
  const daysLeft = Math.floor((dayUTC(releaseDate) - dayUTC(today)) / DAY);
  if (daysLeft < 0) return { state: "overdue", daysLeft };
  if (daysLeft <= warnDays) return { state: "due_soon", daysLeft };
  return { state: "ok", daysLeft };
}

export function optionReleaseStatus(
  status: string,
  releaseDate: string | null | undefined,
  today: string,
  warnDays = 4,
): OptionRelease {
  if (status !== "option") return { state: "none", daysLeft: null };
  return releaseCountdown(releaseDate, today, warnDays);
}
