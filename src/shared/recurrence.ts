export type FrequencyUnit = 'day' | 'week' | 'month' | 'year';
export interface Recurrence { nextDue: string; every: number; unit: FrequencyUnit }
export interface Occurrence { date: string; projected: boolean }

const DAY_MS = 86_400_000;
const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const format = (y: number, m: number, d: number) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
const parts = (date: string) => date.split('-').map(Number) as [number, number, number];
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const toDayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

/** Dates stop at 2999: projection compares them as text, which needs four-digit years throughout. */
export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = parts(value);
  return y >= 1900 && y < 3000 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

/** Today's date (YYYY-MM-DD) in an IANA time zone. */
export function todayIn(timeZone: string, now = new Date()): string {
  const p = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const get = (type: string) => Number(p.find((x) => x.type === type)!.value);
  return format(get('year'), get('month'), get('day'));
}

/** Adds calendar time; month and year steps clamp to the end of a shorter month. */
export function addInterval(date: string, count: number, unit: FrequencyUnit): string {
  if (unit === 'day' || unit === 'week') {
    const days = count * (unit === 'week' ? 7 : 1);
    return new Date((toDayNumber(date) + days) * DAY_MS).toISOString().slice(0, 10);
  }
  const [y, m, d] = parts(date);
  const months = y * 12 + (m - 1) + count * (unit === 'year' ? 12 : 1);
  const year = Math.floor(months / 12);
  const month = (months % 12) + 1;
  return format(year, month, Math.min(d, daysInMonth(year, month)));
}

/** A step count guaranteed not to overshoot the first occurrence on or after `from`. */
function stepsBefore(base: string, from: string, every: number, unit: FrequencyUnit): number {
  let elapsed: number;
  if (unit === 'day' || unit === 'week') {
    elapsed = (toDayNumber(from) - toDayNumber(base)) / (unit === 'week' ? 7 : 1);
  } else {
    const [y1, m1] = parts(base);
    const [y2, m2] = parts(from);
    elapsed = ((y2 - y1) * 12 + m2 - m1) / (unit === 'year' ? 12 : 1);
  }
  return Math.max(1, Math.floor(elapsed / every) - 1);
}

/**
 * Occurrences in [from, to]. The first is the actual next due date; the rest are
 * projections, which assume an overdue chore gets completed today.
 */
export function projectChore(chore: Recurrence, today: string, from: string, to: string): Occurrence[] {
  const { nextDue, every, unit } = chore;
  const result: Occurrence[] = [];
  if (nextDue >= from && nextDue <= to) result.push({ date: nextDue, projected: false });
  const base = nextDue < today ? today : nextDue;
  // Always step from the base date, so clamped months don't shift later ones.
  for (let k = stepsBefore(base, from, every, unit); ; k++) {
    const date = addInterval(base, k * every, unit);
    if (date > to) return result;
    if (date >= from) result.push({ date, projected: true });
  }
}
