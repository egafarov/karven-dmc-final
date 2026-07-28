// Operational "today" — the calendar day the BUSINESS runs on, not the server's UTC day.
// S3e-4 seeds the app-wide time-zone hardening the owner ordered after S3e-1 (decision Q-b):
// every deadline/attention classifier must ask "what day is it in Baku?", because a hold that
// expires "28 Jul" must not flip to overdue at 20:01 UTC on the 27th — nor sit calm until
// 04:00 Baku on the 29th. ONE helper, used by EVERY `today` consumer, so the whole app turns
// the page at the same instant instead of one screen at a time.
// Azerbaijan has no DST (permanent UTC+4 since 2016); the IANA zone name keeps this correct
// even if the law ever changes. A tenant-configurable timezone is a future step — this
// constant is the seam where it will plug in.
// PURE — no DB, no React, no side effects. Tested in operationalDay.test.ts.

export const OPERATIONAL_TIME_ZONE = "Asia/Baku";

/** ISO "YYYY-MM-DD" of the current operational day in Asia/Baku. Pass `now` in tests. */
export function operationalToday(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD — the same shape every date column and comparator already uses.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: OPERATIONAL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}
