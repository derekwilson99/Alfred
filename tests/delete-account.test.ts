import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { openDb } from '../src/server/db';
import { RECIPE, member, owner, register, testApp } from './helpers';

async function household() {
  const path = join(mkdtempSync(join(tmpdir(), 'alfred-')), 'test.db');
  const db = openDb(path);
  const { app } = testApp({ db, rateLimit: false });
  const ana = await owner(app);
  const { id: recipeId } = await ana.ok('post', '/recipes', RECIPE);
  const { id: mealId } = await ana.ok('post', '/meals', { type: 'home', date: '2027-01-05', slot: 'lunch', recipeId });
  await ana.ok('post', '/groceries', { mealId });
  await ana.ok('post', '/chores', { name: 'Bins', date: '2027-01-05', recurring: false });
  const run = (email: string, answer: string) => {
    const r = spawnSync('npx', ['tsx', 'src/server/delete-account.ts', email], { input: `${answer}\n`, encoding: 'utf8', env: { ...process.env, DATABASE_PATH: path } });
    return { code: r.status, output: r.stdout + r.stderr };
  };
  const count = (table: string) => db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get();
  return { app, db, ana, run, count };
}

test('deletes a sole member with their household, only after a yes', async () => {
  const { run, count } = await household();
  const no = run('ana@example.com', 'n');
  expect(no.output).toContain('ana home');
  expect(no.output).toContain('1 recipe');
  expect(count('users')).toBe(1);
  expect(run(' ANA@example.com', 'yes').code).toBe(0);
  for (const table of ['users', 'sessions', 'households', 'recipes', 'meals', 'chores', 'grocery_sources', 'grocery_items']) expect(count(table), table).toBe(0);
}, 20_000);

test('deletes a member but keeps the household and its history', async () => {
  const { app, ana, run, count, db } = await household();
  const ben = await member(app, ana);
  const choreId = db.prepare('SELECT id FROM chores').pluck().get();
  await ben.ok('post', `/chores/${choreId}/complete`, { dueDate: '2027-01-05' });
  expect(run('ben@example.com', 'y').code).toBe(0);
  expect([count('users'), count('households'), count('recipes'), count('chore_completions')]).toEqual([1, 1, 1, 1]);
}, 20_000);

test('refuses an owner with other members, and an unknown email', async () => {
  const { app, ana, run, count } = await household();
  await member(app, ana);
  const refused = run('ana@example.com', 'y');
  expect(refused.code).toBe(1);
  expect(refused.output).toContain('Remove them');
  expect(run('nobody@example.com', 'y').code).toBe(1);
  expect(count('users')).toBe(2);
}, 20_000);

test('deletes someone with no household', async () => {
  const { app, run, count } = await household();
  await register(app, 'cy');
  expect(run('cy@example.com', 'y').code).toBe(0);
  expect(count('users')).toBe(1);
}, 20_000);
