export interface GroceryRow { id: number; quantity: number | null; unit: string; name: string; checked: boolean }
export interface GroceryLine { key: string; ids: number[]; quantity: number | null; unit: string; name: string; checked: boolean }

const UNITS: Record<string, string[]> = {
  tsp: ['teaspoon', 'teaspoons', 'tsps'],
  tbsp: ['tablespoon', 'tablespoons', 'tbsps', 'tbs', 'tbl'],
  cup: ['cups', 'c'],
  'fl oz': ['fluid ounce', 'fluid ounces'],
  pint: ['pints', 'pt', 'pts'],
  quart: ['quarts', 'qt', 'qts'],
  gallon: ['gallons', 'gal'],
  ml: ['milliliter', 'milliliters', 'millilitre', 'millilitres', 'mls'],
  l: ['liter', 'liters', 'litre', 'litres'],
  g: ['gram', 'grams', 'gm', 'gms'],
  kg: ['kilogram', 'kilograms', 'kgs', 'kilo', 'kilos'],
  oz: ['ounce', 'ounces'],
  lb: ['pound', 'pounds', 'lbs'],
  can: ['cans'], clove: ['cloves'], slice: ['slices'], package: ['packages', 'pkg', 'pkgs'],
  bunch: ['bunches'], pinch: ['pinches'], stick: ['sticks'], jar: ['jars'], bag: ['bags'],
};
const ALIASES = new Map(Object.entries(UNITS).flatMap(([unit, names]) => [unit, ...names].map((n) => [n, unit] as const)));

const squash = (text: string) => text.trim().replace(/\s+/g, ' ');

export function normalizeUnit(unit: string): string {
  const text = squash(unit).replace(/\.$/, '');
  if (text === 'T') return 'tbsp';
  if (text === 't') return 'tsp';
  const lower = text.toLowerCase();
  return ALIASES.get(lower) ?? lower;
}

/** Combines rows with the same name, unit and checked state; unchecked lines come first. */
export function combine(rows: GroceryRow[]): GroceryLine[] {
  const lines = new Map<string, GroceryLine>();
  for (const row of rows) {
    const unit = normalizeUnit(row.unit);
    const key = JSON.stringify([squash(row.name).toLowerCase(), unit, row.quantity === null, row.checked]);
    const line = lines.get(key);
    if (line) {
      line.ids.push(row.id);
      if (row.quantity !== null) line.quantity = (line.quantity ?? 0) + row.quantity;
    } else {
      lines.set(key, { key, ids: [row.id], quantity: row.quantity, unit, name: squash(row.name), checked: row.checked });
    }
  }
  return [...lines.values()].sort((a, b) => Number(a.checked) - Number(b.checked)
    || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

const FRACTIONS: [string, number, number][] = [
  ['½', 1, 2], ['⅓', 1, 3], ['⅔', 2, 3], ['¼', 1, 4], ['¾', 3, 4], ['⅛', 1, 8], ['⅜', 3, 8], ['⅝', 5, 8], ['⅞', 7, 8],
];

/** Parses "2", "1.5", "1 1/2" or "1½". Empty gives null; anything unusable gives undefined. */
export function parseQuantity(text: string): number | null | undefined {
  let t = text.trim();
  if (!t) return null;
  for (const [symbol, n, d] of FRACTIONS) t = t.replace(symbol, ` ${n}/${d}`);
  const m = /^(?:(\d+(?:\.\d+)?|\.\d+)|(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+))$/.exec(t.trim());
  if (!m) return undefined;
  const value = m[1] !== undefined ? Number(m[1]) : Number(m[2] ?? 0) + Number(m[3]) / Number(m[4]);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export function formatQuantity(quantity: number | null): string {
  if (quantity === null) return '';
  const whole = Math.floor(quantity + 0.001);
  const rest = quantity - whole;
  if (Math.abs(rest) < 0.001) return String(whole);
  const fraction = FRACTIONS.find(([, n, d]) => Math.abs(rest - n / d) < 0.004);
  if (fraction) return `${whole ? `${whole} ` : ''}${fraction[1]}/${fraction[2]}`;
  return String(Number(quantity.toFixed(2)) || Number(quantity.toPrecision(2)));
}
