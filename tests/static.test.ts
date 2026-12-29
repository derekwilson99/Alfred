import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { openDb } from '../src/server/db';

test('page addresses get the interface; unknown API and asset addresses get a 404', async () => {
  const clientDir = mkdtempSync(join(tmpdir(), 'alfred-client-'));
  writeFileSync(join(clientDir, 'index.html'), '<title>Alfred</title>');
  const app = buildApp({ db: openDb(':memory:'), clientDir });
  const get = async (url: string) => { const r = await app.inject(url); return [r.statusCode, r.body.includes('<title>')]; };
  expect(await get('/')).toEqual([200, true]);
  expect(await get('/recipes/3')).toEqual([200, true]);
  expect(await get('/api/none')).toEqual([404, false]);
  expect(await get('/assets/none.js')).toEqual([404, false]);
});
