import { describe, expect, test } from 'vitest';
import { addInterval, isDate, projectChore, todayIn } from '../src/shared/recurrence';

describe('addInterval', () => {
  test.each([
    ['2026-12-30', 3, 'day', '2027-01-02'],
    ['2026-12-30', 2, 'week', '2027-01-13'],
    ['2026-11-15', 3, 'month', '2027-02-15'],
    ['2026-03-01', 2, 'year', '2028-03-01'],
  ] as const)('%s + %i %s = %s', (from, n, unit, want) => {
    expect(addInterval(from, n, unit)).toBe(want);
  });
  test('clamps month ends', () => {
    expect(addInterval('2026-01-31', 1, 'month')).toBe('2026-02-28');
    expect(addInterval('2028-01-31', 1, 'month')).toBe('2028-02-29');
  });
  test('clamps Feb 29 in a non-leap year', () => {
    expect(addInterval('2028-02-29', 1, 'year')).toBe('2029-02-28');
  });
});

describe('projectChore', () => {
  const chore = (nextDue: string, every: number, unit: 'day' | 'week' | 'month' | 'year') => ({ nextDue, every, unit });

  test('fills the range from the next due date', () => {
    expect(projectChore(chore('2027-01-04', 1, 'week'), '2027-01-04', '2027-01-01', '2027-01-31')).toEqual([
      { date: '2027-01-04', projected: false },
      { date: '2027-01-11', projected: true },
      { date: '2027-01-18', projected: true },
      { date: '2027-01-25', projected: true },
    ]);
  });
  test('month-end projections return to the original day', () => {
    const dates = projectChore(chore('2027-01-31', 1, 'month'), '2027-01-01', '2027-01-01', '2027-04-30').map((o) => o.date);
    expect(dates).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });
  test('an overdue chore stays put and later dates assume completion today', () => {
    expect(projectChore(chore('2027-01-04', 1, 'week'), '2027-01-06', '2027-01-01', '2027-01-20')).toEqual([
      { date: '2027-01-04', projected: false },
      { date: '2027-01-13', projected: true },
      { date: '2027-01-20', projected: true },
    ]);
  });
  test('works for ranges far in the future', () => {
    expect(projectChore(chore('2027-01-01', 1, 'day'), '2027-01-01', '2199-05-01', '2199-05-02').map((o) => o.date)).toEqual(['2199-05-01', '2199-05-02']);
    expect(projectChore(chore('2027-01-31', 5, 'month'), '2027-01-01', '2127-01-01', '2127-01-31').map((o) => o.date)).toEqual(['2127-01-31']);
  });
  test('returns nothing before the next due date', () => {
    expect(projectChore(chore('2027-03-01', 1, 'year'), '2027-01-01', '2027-01-01', '2027-02-28')).toEqual([]);
  });
});

test('isDate accepts only real calendar dates', () => {
  expect(isDate('2028-02-29')).toBe(true);
  for (const bad of ['2027-02-29', '2027-13-01', '2027-1-1', 'x', '3000-01-01', '9999-12-31']) expect(isDate(bad)).toBe(false);
});

test('todayIn uses the time zone', () => {
  const now = new Date('2027-01-01T03:00:00Z');
  expect(todayIn('America/New_York', now)).toBe('2026-12-31');
  expect(todayIn('Asia/Tokyo', now)).toBe('2027-01-01');
});
