import { type FrequencyUnit, addInterval } from '../shared/recurrence';

const show = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
export const longDate = (d: string) => show(d, { weekday: 'long', month: 'long', day: 'numeric' });
export const shortDate = (d: string) => show(d, { weekday: 'short', month: 'short', day: 'numeric' });
export const weekday = (d: string) => show(d, { weekday: 'short' });
export const monthTitle = (month: string) => show(`${month}-01`, { month: 'long', year: 'numeric' });
export const dayOfMonth = (d: string) => Number(d.slice(8));

export const shiftMonth = (month: string, by: number) => addInterval(`${month}-01`, by, 'month').slice(0, 7);

const range = (from: string, to: string) => {
  const days: string[] = [];
  for (let d = from; d <= to; d = addInterval(d, 1, 'day')) days.push(d);
  return days;
};
export const monthDays = (month: string) => range(`${month}-01`, addInterval(`${shiftMonth(month, 1)}-01`, -1, 'day'));
/** Whole weeks, Sunday first, covering the month. */
export function monthGrid(month: string): string[][] {
  const days = monthDays(month);
  const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
  const all = range(addInterval(days[0]!, -dow(days[0]!), 'day'), addInterval(days.at(-1)!, 6 - dow(days.at(-1)!), 'day'));
  return Array.from({ length: all.length / 7 }, (_, i) => all.slice(i * 7, i * 7 + 7));
}

export const frequency = (every: number, unit: FrequencyUnit) => (every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`);
