import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type Context, HttpError, date, id, idParam, notFound, parse, requireMember, text } from '../http';

const recipeBody = z.object({
  title: text(120),
  ingredients: z.array(z.object({
    quantity: z.number().positive().max(1_000_000).nullable(),
    unit: z.string().trim().max(30).default(''),
    name: text(120),
  })).min(1, 'Add at least one ingredient').max(200),
  steps: z.array(text(4000)).min(1, 'Add at least one step').max(200),
});
const slot = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
const mealBody = z.discriminatedUnion('type', [
  z.object({ type: z.literal('home'), date, slot, recipeId: id }),
  z.object({ type: z.literal('restaurant'), date, slot, restaurant: text(120) }),
]);
const shortDate = (d: string) => new Date(`${d}T00:00:00Z`)
  .toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });

export function mealRoutes(app: FastifyInstance, { db }: Context) {
  const findRecipe = (recipeId: number, householdId: number) => {
    const row = db.prepare('SELECT id, title FROM recipes WHERE id = ? AND household_id = ?').get(recipeId, householdId);
    if (!row) throw notFound('Recipe');
    return row as { id: number; title: string };
  };
  const findMeal = (mealId: number, householdId: number) => {
    const row = db.prepare('SELECT id, recipe_id FROM meals WHERE id = ? AND household_id = ?').get(mealId, householdId);
    if (!row) throw notFound('Meal');
    return row as { id: number; recipe_id: number | null };
  };
  const writeDetails = (recipeId: number, body: z.output<typeof recipeBody>) => {
    db.prepare('DELETE FROM recipe_ingredients WHERE recipe_id = ?').run(recipeId);
    db.prepare('DELETE FROM recipe_steps WHERE recipe_id = ?').run(recipeId);
    const ingredient = db.prepare('INSERT INTO recipe_ingredients (recipe_id, position, quantity, unit, name) VALUES (?, ?, ?, ?, ?)');
    body.ingredients.forEach((x, i) => ingredient.run(recipeId, i, x.quantity, x.unit, x.name));
    const step = db.prepare('INSERT INTO recipe_steps (recipe_id, position, text) VALUES (?, ?, ?)');
    body.steps.forEach((x, i) => step.run(recipeId, i, x));
  };

  app.get('/recipes', (req) => db.prepare(`SELECT r.id, r.title,
      (SELECT COUNT(*) FROM recipe_ingredients WHERE recipe_id = r.id) AS ingredientCount
    FROM recipes r WHERE household_id = ? ORDER BY title COLLATE NOCASE, id`).all(requireMember(req).householdId));

  app.get('/recipes/:id', (req) => {
    const recipe = findRecipe(idParam(req), requireMember(req).householdId);
    const ingredients = db.prepare('SELECT quantity, unit, name FROM recipe_ingredients WHERE recipe_id = ? ORDER BY position').all(recipe.id);
    const steps = db.prepare('SELECT text FROM recipe_steps WHERE recipe_id = ? ORDER BY position').pluck().all(recipe.id);
    return { ...recipe, ingredients, steps };
  });

  app.post('/recipes', (req) => {
    const me = requireMember(req);
    const body = parse(recipeBody, req.body);
    return db.transaction(() => {
      const recipeId = Number(db.prepare('INSERT INTO recipes (household_id, title) VALUES (?, ?)').run(me.householdId, body.title).lastInsertRowid);
      writeDetails(recipeId, body);
      return { id: recipeId };
    })();
  });

  app.put('/recipes/:id', (req) => {
    const recipe = findRecipe(idParam(req), requireMember(req).householdId);
    const body = parse(recipeBody, req.body);
    db.transaction(() => {
      db.prepare('UPDATE recipes SET title = ? WHERE id = ?').run(body.title, recipe.id);
      writeDetails(recipe.id, body);
    })();
    return { ok: true };
  });

  app.delete('/recipes/:id', (req) => {
    const recipe = findRecipe(idParam(req), requireMember(req).householdId);
    const dates = db.prepare('SELECT DISTINCT date FROM meals WHERE recipe_id = ? ORDER BY date DESC').pluck().all(recipe.id) as string[];
    if (dates.length) {
      const more = dates.length > 5 ? ` and ${dates.length - 5} more` : '';
      throw new HttpError(409, `This recipe is on the calendar (${dates.slice(0, 5).map(shortDate).join('; ')}${more}). Remove those meals first.`);
    }
    db.prepare('DELETE FROM recipes WHERE id = ?').run(recipe.id);
    return { ok: true };
  });

  app.post('/meals', (req) => {
    const me = requireMember(req);
    const b = parse(mealBody, req.body);
    if (b.type === 'home') findRecipe(b.recipeId, me.householdId);
    const { lastInsertRowid } = db.prepare('INSERT INTO meals (household_id, type, date, slot, recipe_id, restaurant) VALUES (?, ?, ?, ?, ?, ?)')
      .run(me.householdId, b.type, b.date, b.slot, b.type === 'home' ? b.recipeId : null, b.type === 'restaurant' ? b.restaurant : null);
    return { id: Number(lastInsertRowid) };
  });

  app.put('/meals/:id', (req) => {
    const me = requireMember(req);
    const meal = findMeal(idParam(req), me.householdId);
    const b = parse(mealBody, req.body);
    const recipeId = b.type === 'home' ? findRecipe(b.recipeId, me.householdId).id : null;
    db.transaction(() => {
      db.prepare('UPDATE meals SET type = ?, date = ?, slot = ?, recipe_id = ?, restaurant = ? WHERE id = ?')
        .run(b.type, b.date, b.slot, recipeId, b.type === 'restaurant' ? b.restaurant : null, meal.id);
      if (recipeId !== meal.recipe_id) {
        // The list holds the old recipe's ingredients, so this meal no longer counts as added.
        db.prepare('UPDATE grocery_sources SET meal_id = NULL WHERE meal_id = ?').run(meal.id);
      } else {
        db.prepare('UPDATE grocery_sources SET date = ? WHERE meal_id = ?').run(b.date, meal.id);
      }
    })();
    return { ok: true };
  });

  app.delete('/meals/:id', (req) => {
    const meal = findMeal(idParam(req), requireMember(req).householdId);
    db.prepare('DELETE FROM meals WHERE id = ?').run(meal.id);
    return { ok: true };
  });
}
