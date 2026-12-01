/**
 * Day boundaries in Nepal time (UTC+5:45, no DST). The server runs in UTC, so
 * date-fns startOfDay() would split the office day at 5:45 am local time.
 */
const OFFSET_MS = (5 * 60 + 45) * 60 * 1000;

/** Today's date in Nepal as YYYY-MM-DD. */
export function nepalToday(now = new Date()): string {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** [start, end) of a Nepal calendar day as UTC instants; invalid input falls back to today. */
export function nepalDayRange(date?: string | null): { date: string; start: Date; end: Date } {
  const d = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : nepalToday();
  const start = new Date(new Date(`${d}T00:00:00Z`).getTime() - OFFSET_MS);
  if (isNaN(start.getTime())) return nepalDayRange(null);
  return { date: d, start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

/** Start and inclusive end (…23:59:59.999 Nepal time) of the Nepal day containing `now` — drop-in for date-fns startOfDay/endOfDay. */
export function nepalDayBounds(now = new Date()): { todayStart: Date; todayEnd: Date } {
  const { start, end } = nepalDayRange(nepalToday(now));
  return { todayStart: start, todayEnd: new Date(end.getTime() - 1) };
}
