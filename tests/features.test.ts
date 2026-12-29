import { beforeEach, describe, expect, test } from 'vitest';
import { Client, RECIPE, member, owner, setup } from './helpers';

let s: ReturnType<typeof setup>;
let c: Client;
beforeEach(async () => { s = setup(); c = await owner(s.app); }); // today is Monday 2027-01-04

const calendar = (from = '2027-01-01', to = '2027-01-31', who = c) => who.ok('get', `/calendar?from=${from}&to=${to}`);
const chores = async (from?: string, to?: string) =>
  (await calendar(from, to)).items.filter((i: any) => i.kind === 'chore').map((i: any) => [i.date, i.status]);
const weekly = { name: 'Bins', notes: '', date: '2027-01-04', recurring: true, every: 1, unit: 'week' };
const once = { name: 'Fix tap', notes: 'kitchen', date: '2027-01-06', recurring: false };

describe('chores', () => {
  test('a recurring chore fills the calendar ahead', async () => {
    await c.ok('post', '/chores', weekly);
    expect(await chores()).toEqual([['2027-01-04', 'due'], ['2027-01-11', 'projected'], ['2027-01-18', 'projected'], ['2027-01-25', 'projected']]);
    expect(await chores('2028-06-01', '2028-06-10')).toEqual([['2028-06-05', 'projected']]);
  });
  test('late completion counts the next date from the day it was done', async () => {
    const { id } = await c.ok('post', '/chores', weekly);
    s.setDay('2027-01-06');
    expect((await calendar()).overdue).toMatchObject([{ choreId: id, date: '2027-01-04', status: 'overdue' }]);
    await c.ok('post', `/chores/${id}/complete`, { dueDate: '2027-01-04' });
    expect(await chores('2027-01-01', '2027-01-20')).toEqual([['2027-01-06', 'done'], ['2027-01-13', 'due'], ['2027-01-20', 'projected']]);
    expect((await calendar()).overdue).toEqual([]);
  });
  test('early completion counts from the day it was done', async () => {
    const { id } = await c.ok('post', '/chores', { ...weekly, date: '2027-01-08' });
    await c.ok('post', `/chores/${id}/complete`, { dueDate: '2027-01-08' });
    expect((await chores())[1]).toEqual(['2027-01-11', 'due']);
  });
  test('a repeated click does not complete two occurrences', async () => {
    const { id } = await c.ok('post', '/chores', weekly);
    await c.ok('post', `/chores/${id}/complete`, { dueDate: '2027-01-04' });
    expect((await c.post(`/chores/${id}/complete`, { dueDate: '2027-01-04' })).status).toBe(409);
  });
  test('only the latest completion can be undone', async () => {
    const { id } = await c.ok('post', '/chores', weekly);
    await c.ok('post', `/chores/${id}/complete`, { dueDate: '2027-01-04' });
    s.setDay('2027-01-11');
    await c.ok('post', `/chores/${id}/complete`, { dueDate: '2027-01-11' });
    const done = (await calendar()).items.filter((i: any) => i.status === 'done');
    expect(done.map((i: any) => i.canUndo)).toEqual([false, true]);
    expect((await c.del(`/completions/${done[0].completionId}`)).status).toBe(409);
    await c.ok('del', `/completions/${done[1].completionId}`);
    expect((await chores())[1]).toEqual(['2027-01-11', 'due']);
  });
  test('a non-recurring chore appears once, and stays done', async () => {
    const { id } = await c.ok('post', '/chores', once);
    expect(await chores('2027-01-01', '2027-03-01')).toEqual([['2027-01-06', 'due']]);
    await c.ok('post', `/chores/${id}/complete`, { dueDate: '2027-01-06' });
    expect(await chores('2027-01-01', '2027-03-01')).toEqual([['2027-01-04', 'done']]);
  });
  test('editing changes what is ahead but not history', async () => {
    const { id } = await c.ok('post', '/chores', weekly);
    await c.ok('post', `/chores/${id}/complete`, { dueDate: '2027-01-04' });
    await c.ok('put', `/chores/${id}`, { ...weekly, name: 'Recycling', date: '2027-01-12', every: 10, unit: 'day' });
    const items = (await calendar()).items;
    expect(items.map((i: any) => [i.date, i.title])).toEqual([['2027-01-04', 'Bins'], ['2027-01-12', 'Recycling'], ['2027-01-22', 'Recycling']]);
  });
  test('editing a finished one-time chore does not reopen it', async () => {
    const { id } = await c.ok('post', '/chores', once);
    await c.ok('post', `/chores/${id}/complete`, { dueDate: '2027-01-06' });
    await c.ok('put', `/chores/${id}`, { ...once, notes: 'done well' });
    expect(await chores()).toEqual([['2027-01-04', 'done']]);
  });
  test('deleting removes it from the calendar', async () => {
    const { id } = await c.ok('post', '/chores', weekly);
    await c.ok('del', `/chores/${id}`);
    expect(await chores()).toEqual([]);
  });
  test.each([{ every: 0 }, { every: 1.5 }, { unit: 'hour' }, { every: undefined }, { date: '2027-02-30' }, { name: '  ' }])('rejects %j', async (bad) => {
    expect((await c.post('/chores', { ...weekly, ...bad })).status).toBe(400);
  });
});

describe('recipes and meals', () => {
  test('keeps ingredients and steps in order', async () => {
    const { id } = await c.ok('post', '/recipes', RECIPE);
    expect(await c.ok('get', `/recipes/${id}`)).toEqual({ id, ...RECIPE });
    const changed = { title: 'Stew', ingredients: [RECIPE.ingredients[1]], steps: ['Stir', 'Chop', 'Eat'] };
    await c.ok('put', `/recipes/${id}`, changed);
    expect(await c.ok('get', `/recipes/${id}`)).toEqual({ id, ...changed });
    expect((await c.ok('get', '/recipes')).map((r: any) => r.title)).toEqual(['Stew']);
  });
  test('a recipe needs ingredients and steps', async () => {
    expect((await c.post('/recipes', { ...RECIPE, ingredients: [] })).status).toBe(400);
    expect((await c.post('/recipes', { ...RECIPE, steps: [] })).status).toBe(400);
  });
  test('schedules home cooked and restaurant meals', async () => {
    const { id } = await c.ok('post', '/recipes', RECIPE);
    await c.ok('post', '/meals', { type: 'restaurant', date: '2027-01-05', slot: 'dinner', restaurant: 'Luigi' });
    await c.ok('post', '/meals', { type: 'home', date: '2027-01-05', slot: 'lunch', recipeId: id });
    expect((await calendar()).items).toMatchObject([
      { kind: 'home', slot: 'lunch', title: 'Soup', recipeId: id, onGroceryList: false },
      { kind: 'restaurant', slot: 'dinner', title: 'Luigi' },
    ]);
  });
  test('moves and deletes a meal', async () => {
    const meal = { type: 'restaurant', date: '2027-01-05', slot: 'dinner', restaurant: 'Luigi' };
    const { id } = await c.ok('post', '/meals', meal);
    await c.ok('put', `/meals/${id}`, { ...meal, date: '2027-01-07' });
    expect((await calendar()).items[0].date).toBe('2027-01-07');
    await c.ok('del', `/meals/${id}`);
    expect((await calendar()).items).toEqual([]);
  });
  test('a scheduled recipe cannot be deleted, and the dates are given', async () => {
    const { id } = await c.ok('post', '/recipes', RECIPE);
    const meal = await c.ok('post', '/meals', { type: 'home', date: '2027-01-05', slot: 'lunch', recipeId: id });
    const r = await c.del(`/recipes/${id}`);
    expect(r.status).toBe(409);
    expect(r.body.error).toContain('Jan 5, 2027');
    await c.ok('del', `/meals/${meal.id}`);
    await c.ok('del', `/recipes/${id}`);
  });
});

describe('groceries', () => {
  let recipeId: number, mealId: number;
  beforeEach(async () => {
    recipeId = (await c.ok('post', '/recipes', RECIPE)).id;
    mealId = (await c.ok('post', '/meals', { type: 'home', date: '2027-01-05', slot: 'lunch', recipeId })).id;
  });
  const lines = async () => (await c.ok('get', '/groceries')).lines.map((l: any) => [l.name, l.quantity, l.checked]);

  test('adds a meal once and marks it as added', async () => {
    await c.ok('post', '/groceries', { mealId });
    expect((await c.post('/groceries', { mealId })).status).toBe(409);
    expect((await calendar()).items[0].onGroceryList).toBe(true);
    expect(await lines()).toEqual([['Oil', 1, false], ['Onion', 2, false], ['Salt', null, false]]);
  });
  test('combines ingredients across meals', async () => {
    const other = await c.ok('post', '/recipes', { title: 'Salad', ingredients: [{ quantity: 1, unit: '', name: 'onion' }], steps: ['Toss'] });
    await c.ok('post', '/groceries', { mealId });
    await c.ok('post', '/groceries', { recipeId: other.id });
    expect((await lines())[1]).toEqual(['Onion', 3, false]);
  });
  test('checks off a line, keeps new items separate, and clears checked ones', async () => {
    await c.ok('post', '/groceries', { mealId });
    const onion = (await c.ok('get', '/groceries')).lines[1];
    await c.ok('post', '/groceries/check', { ids: onion.ids, checked: true });
    await c.ok('post', '/groceries', { recipeId });
    expect((await lines()).filter((l: any) => l[0] === 'Onion')).toEqual([['Onion', 2, false], ['Onion', 2, true]]);
    await c.ok('post', '/groceries/clear-checked');
    expect((await lines()).filter((l: any) => l[0] === 'Onion')).toEqual([['Onion', 2, false]]);
  });
  test('a meal can be added again once all its items are cleared', async () => {
    await c.ok('post', '/groceries', { mealId });
    const ids = (await c.ok('get', '/groceries')).lines.flatMap((l: any) => l.ids);
    await c.ok('post', '/groceries/check', { ids, checked: true });
    await c.ok('post', '/groceries/clear-checked');
    expect((await c.ok('get', '/groceries')).sources).toEqual([]);
    await c.ok('post', '/groceries', { mealId });
  });
  test('removes one meal\'s ingredients', async () => {
    await c.ok('post', '/groceries', { mealId });
    await c.ok('post', '/groceries', { recipeId });
    const { sources } = await c.ok('get', '/groceries');
    expect(sources).toMatchObject([{ title: 'Soup', date: '2027-01-05' }, { title: 'Soup', date: null }]);
    await c.ok('del', `/groceries/sources/${sources[0].id}`);
    expect((await lines())[1]).toEqual(['Onion', 2, false]);
    expect((await calendar()).items[0].onGroceryList).toBe(false);
  });
  test('recipe edits and meal deletion leave the list alone', async () => {
    await c.ok('post', '/groceries', { mealId });
    await c.ok('put', `/recipes/${recipeId}`, { ...RECIPE, ingredients: [{ quantity: 9, unit: '', name: 'Leek' }] });
    await c.ok('del', `/meals/${mealId}`);
    expect(await lines()).toHaveLength(3);
  });
  test('changing a meal\'s recipe lets the new one be added', async () => {
    await c.ok('post', '/groceries', { mealId });
    const other = await c.ok('post', '/recipes', { ...RECIPE, title: 'Pie' });
    await c.ok('put', `/meals/${mealId}`, { type: 'home', date: '2027-01-05', slot: 'lunch', recipeId: other.id });
    expect((await calendar()).items[0].onGroceryList).toBe(false);
    await c.ok('post', '/groceries', { mealId });
  });
  test('restaurant meals cannot be added', async () => {
    const m = await c.ok('post', '/meals', { type: 'restaurant', date: '2027-01-05', slot: 'dinner', restaurant: 'Luigi' });
    expect((await c.post('/groceries', { mealId: m.id })).status).toBe(400);
  });
});

test('members share everything; other households see and change nothing', async () => {
  const recipeId = (await c.ok('post', '/recipes', RECIPE)).id;
  const mealBody = { type: 'home', date: '2027-01-05', slot: 'lunch', recipeId };
  const mealId = (await c.ok('post', '/meals', mealBody)).id;
  const choreId = (await c.ok('post', '/chores', weekly)).id;
  await c.ok('post', `/chores/${choreId}/complete`, { dueDate: '2027-01-04' });
  await c.ok('post', '/groceries', { mealId });
  const before = [await calendar(), await c.ok('get', '/groceries')];
  const completionId = before[0].items.find((i: any) => i.status === 'done').completionId;
  const ben = await member(s.app, c);
  expect([await calendar(undefined, undefined, ben), await ben.ok('get', '/groceries')]).toEqual(before);

  const zoe = await owner(s.app, 'zoe');
  expect((await calendar(undefined, undefined, zoe)).items).toEqual([]);
  expect(await zoe.ok('get', '/recipes')).toEqual([]);
  const restaurant = { type: 'restaurant', date: '2027-01-05', slot: 'lunch', restaurant: 'X' };
  const denied = [
    zoe.get(`/recipes/${recipeId}`), zoe.put(`/recipes/${recipeId}`, RECIPE), zoe.del(`/recipes/${recipeId}`),
    zoe.get(`/chores/${choreId}`), zoe.put(`/chores/${choreId}`, weekly), zoe.del(`/chores/${choreId}`),
    zoe.post(`/chores/${choreId}/complete`, { dueDate: '2027-01-11' }), zoe.del(`/completions/${completionId}`),
    zoe.post('/meals', mealBody), zoe.put(`/meals/${mealId}`, restaurant), zoe.del(`/meals/${mealId}`),
    zoe.post('/groceries', { mealId }), zoe.post('/groceries', { recipeId }), zoe.del(`/groceries/sources/${before[1].sources[0].id}`),
  ];
  expect((await Promise.all(denied)).map((r) => r.status)).toEqual(denied.map(() => 404));
  await zoe.post('/groceries/check', { ids: before[1].lines[0].ids, checked: true });
  await zoe.post('/groceries/clear-checked');
  expect([await calendar(), await c.ok('get', '/groceries')]).toEqual(before);
});

test('calendar rejects bad or very long ranges', async () => {
  for (const q of ['from=x&to=y', 'from=2027-01-01&to=2030-01-01', 'from=2027-02-01&to=2027-01-01', '']) {
    expect((await c.get(`/calendar?${q}`)).status).toBe(400);
  }
});

test('health check needs no sign-in', async () => {
  expect((await new Client(s.app).get('/health')).body).toEqual({ ok: true });
});
