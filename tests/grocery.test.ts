import { describe, expect, test } from 'vitest';
import { combine, formatQuantity, parseQuantity } from '../src/shared/grocery';

let id = 0;
const row = (quantity: number | null, unit: string, name: string, checked = false) => ({ id: ++id, quantity, unit, name, checked });
const short = (rows: ReturnType<typeof row>[]) => combine(rows).map((l) => [l.quantity, l.unit, l.name]);

describe('combine', () => {
  test('adds quantities when name and unit match', () => {
    expect(short([row(2, '', 'Onions'), row(1, '', ' onions ')])).toEqual([[3, '', 'Onions']]);
  });
  test('treats unit spellings alike', () => {
    expect(short([row(1, 'tbsp', 'oil'), row(2, 'Tablespoons', 'oil')])).toEqual([[3, 'tbsp', 'oil']]);
  });
  test('distinguishes T from t', () => {
    expect(short([row(1, 'T', 'oil'), row(1, 't', 'oil')])).toEqual([[1, 'tbsp', 'oil'], [1, 'tsp', 'oil']]);
  });
  test('keeps different units apart', () => {
    expect(short([row(1, 'cup', 'flour'), row(200, 'g', 'flour')])).toHaveLength(2);
  });
  test('shows unquantified ingredients once', () => {
    expect(short([row(null, '', 'salt'), row(null, '', 'Salt')])).toEqual([[null, '', 'salt']]);
  });
  test('does not merge unchecked items into a checked line', () => {
    const lines = combine([row(2, '', 'onion', true), row(1, '', 'onion')]);
    expect(lines.map((l) => [l.quantity, l.checked])).toEqual([[1, false], [2, true]]);
  });
  test('keeps the ids behind each line', () => {
    const a = row(1, '', 'egg'), b = row(2, '', 'egg');
    expect(combine([a, b])[0]!.ids).toEqual([a.id, b.id]);
  });
});

test.each([['2', 2], ['1.5', 1.5], ['1/2', 0.5], ['1 1/2', 1.5], ['½', 0.5], ['1½', 1.5], ['', null]])('parseQuantity(%j)', (text, want) => {
  expect(parseQuantity(text)).toBe(want);
});
test.each(['abc', '1/0', '-1', '0', '1 2'])('parseQuantity rejects %j', (text) => {
  expect(parseQuantity(text)).toBeUndefined();
});
test.each([[3, '3'], [0.5, '1/2'], [1.5, '1 1/2'], [1 / 3 + 1 / 3 + 1 / 3, '1'], [0.1 + 0.2, '0.3'], [2 / 3, '2/3'], [null, '']])('formatQuantity(%j)', (n, want) => {
  expect(formatQuantity(n)).toBe(want);
});
