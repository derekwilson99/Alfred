import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { addInterval, projectChore } from '../../shared/recurrence';
import { type CalendarItem, type CalendarResponse, type ChoreItem, SLOTS } from '../../shared/types';
import { type Context, date, parse, requireMember } from '../http';
import type { ChoreRow } from './chores';

const query = z.object({ from: date, to: date }).refine((q) => q.from <= q.to && q.to <= addInterval(q.from, 62, 'day'), 'Choose a range of up to 62 days');

export function calendarRoutes(app: FastifyInstance, { db }: Context) {
  app.get('/calendar', (req): CalendarResponse => {
    const { householdId, today } = requireMember(req);
    const { from, to } = parse(query, req.query);

    const chores = db.prepare('SELECT * FROM chores WHERE household_id = ? AND next_due IS NOT NULL ORDER BY next_due, id').all(householdId) as ChoreRow[];
    const toItem = (c: ChoreRow, day: string, status: ChoreItem['status']): ChoreItem => ({
      kind: 'chore', choreId: c.id, title: c.name, notes: c.notes, date: day, status,
      recurring: !!c.recurring, every: c.every, unit: c.unit,
    });
    const upcoming = chores.flatMap((c) => {
      const nextDue = c.next_due!;
      const dates = c.recurring
        ? projectChore({ nextDue, every: c.every!, unit: c.unit! }, today, from, to)
        : nextDue >= from && nextDue <= to ? [{ date: nextDue, projected: false }] : [];
      return dates.map((o) => toItem(c, o.date, o.projected ? 'projected' : o.date < today ? 'overdue' : 'due'));
    });

    const done = db.prepare(`
      SELECT cc.id, cc.name AS title, cc.due_date, cc.completed_date, u.name AS by_name, c.id AS chore_id, c.notes, c.recurring, c.every, c.unit,
        cc.id = (SELECT MAX(id) FROM chore_completions WHERE chore_id = c.id) AS latest
      FROM chore_completions cc JOIN chores c ON c.id = cc.chore_id LEFT JOIN users u ON u.id = cc.completed_by
      WHERE c.household_id = ? AND cc.completed_date BETWEEN ? AND ? ORDER BY cc.id`).all(householdId, from, to) as any[];

    const meals = db.prepare(`
      SELECT m.id, m.type, m.date, m.slot, m.recipe_id, COALESCE(r.title, m.restaurant) AS title, g.id IS NOT NULL AS added
      FROM meals m LEFT JOIN recipes r ON r.id = m.recipe_id LEFT JOIN grocery_sources g ON g.meal_id = m.id
      WHERE m.household_id = ? AND m.date BETWEEN ? AND ? ORDER BY m.id`).all(householdId, from, to) as any[];

    const items: CalendarItem[] = [
      ...meals.map((m) => ({
        kind: m.type, mealId: m.id, title: m.title, date: m.date, slot: m.slot, recipeId: m.recipe_id, onGroceryList: !!m.added,
      })).sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot)),
      ...upcoming,
      ...done.map((d): ChoreItem => ({
        kind: 'chore', choreId: d.chore_id, title: d.title, notes: d.notes, date: d.completed_date, status: 'done',
        recurring: !!d.recurring, every: d.every, unit: d.unit,
        completionId: d.id, canUndo: !!d.latest, dueDate: d.due_date, completedBy: d.by_name,
      })),
    ];
    // Stable sort: within a day, meals by slot, then open chores, then finished ones.
    items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

    return { today, items, overdue: chores.filter((c) => c.next_due! < today).map((c) => toItem(c, c.next_due!, 'overdue')) };
  });
}
