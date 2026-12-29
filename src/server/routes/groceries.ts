import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type GroceryRow, combine } from '../../shared/grocery';
import { type Context, HttpError, id, idParam, notFound, parse, requireMember } from '../http';

const addBody = z.union([z.strictObject({ mealId: id }), z.strictObject({ recipeId: id })], 'Choose a meal or a recipe');
const checkBody = z.object({ ids: z.array(id).min(1).max(1000), checked: z.boolean() });

export function groceryRoutes(app: FastifyInstance, { db }: Context) {
  const mine = 'source_id IN (SELECT id FROM grocery_sources WHERE household_id = ?)';

  app.get('/groceries', (req) => {
    const { householdId } = requireMember(req);
    const rows = db.prepare(`SELECT id, quantity, unit, name, checked FROM grocery_items WHERE ${mine} ORDER BY id`).all(householdId) as any[];
    return {
      lines: combine(rows.map((r): GroceryRow => ({ ...r, checked: !!r.checked }))),
      sources: db.prepare('SELECT id, title, date FROM grocery_sources WHERE household_id = ? ORDER BY id').all(householdId),
    };
  });

  app.post('/groceries', (req) => {
    const { householdId } = requireMember(req);
    const body = parse(addBody, req.body);
    let source: { recipeId: number; title: string; mealId: number | null; date: string | null };
    if ('mealId' in body) {
      const meal = db.prepare(`SELECT m.id, m.date, m.recipe_id, r.title FROM meals m LEFT JOIN recipes r ON r.id = m.recipe_id
        WHERE m.id = ? AND m.household_id = ?`).get(body.mealId, householdId) as any;
      if (!meal) throw notFound('Meal');
      if (meal.recipe_id === null) throw new HttpError(400, 'Restaurant meals have no ingredients.');
      if (db.prepare('SELECT 1 FROM grocery_sources WHERE meal_id = ?').get(meal.id)) throw new HttpError(409, 'That meal is already on the grocery list.');
      source = { recipeId: meal.recipe_id, title: meal.title, mealId: meal.id, date: meal.date };
    } else {
      const recipe = db.prepare('SELECT id, title FROM recipes WHERE id = ? AND household_id = ?').get(body.recipeId, householdId) as any;
      if (!recipe) throw notFound('Recipe');
      source = { recipeId: recipe.id, title: recipe.title, mealId: null, date: null };
    }
    db.transaction(() => {
      const { lastInsertRowid } = db.prepare('INSERT INTO grocery_sources (household_id, meal_id, title, date) VALUES (?, ?, ?, ?)')
        .run(householdId, source.mealId, source.title, source.date);
      db.prepare(`INSERT INTO grocery_items (source_id, quantity, unit, name)
        SELECT ?, quantity, unit, name FROM recipe_ingredients WHERE recipe_id = ? ORDER BY position`).run(lastInsertRowid, source.recipeId);
    })();
    return { ok: true };
  });

  app.post('/groceries/check', (req) => {
    const { householdId } = requireMember(req);
    const { ids, checked } = parse(checkBody, req.body);
    const update = db.prepare(`UPDATE grocery_items SET checked = ? WHERE id = ? AND ${mine}`);
    db.transaction(() => ids.forEach((itemId) => update.run(Number(checked), itemId, householdId)))();
    return { ok: true };
  });

  app.post('/groceries/clear-checked', (req) => {
    const { householdId } = requireMember(req);
    db.transaction(() => {
      db.prepare(`DELETE FROM grocery_items WHERE checked = 1 AND ${mine}`).run(householdId);
      db.prepare('DELETE FROM grocery_sources WHERE household_id = ? AND id NOT IN (SELECT source_id FROM grocery_items)').run(householdId);
    })();
    return { ok: true };
  });

  app.delete('/groceries/sources/:id', (req) => {
    const { changes } = db.prepare('DELETE FROM grocery_sources WHERE id = ? AND household_id = ?').run(idParam(req), requireMember(req).householdId);
    if (!changes) throw notFound('Meal');
    return { ok: true };
  });
}
