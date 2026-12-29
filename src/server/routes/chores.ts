import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type FrequencyUnit, addInterval } from '../../shared/recurrence';
import { type Context, HttpError, date, idParam, notFound, parse, requireMember, text } from '../http';

const common = { name: text(120), notes: z.string().trim().max(2000).default(''), date };
const choreBody = z.discriminatedUnion('recurring', [
  z.object({ ...common, recurring: z.literal(false) }),
  z.object({
    ...common, recurring: z.literal(true),
    every: z.number().int('Use a whole number').min(1, 'Must be at least 1').max(999),
    unit: z.enum(['day', 'week', 'month', 'year']),
  }),
]);
export interface ChoreRow {
  id: number; name: string; notes: string; recurring: number;
  every: number | null; unit: FrequencyUnit | null; next_due: string | null;
}

export function choreRoutes(app: FastifyInstance, { db }: Context) {
  const find = (id: number, householdId: number) => {
    const row = db.prepare('SELECT * FROM chores WHERE id = ? AND household_id = ?').get(id, householdId) as ChoreRow | undefined;
    if (!row) throw notFound('Chore');
    return row;
  };

  app.get('/chores/:id', (req) => {
    const c = find(idParam(req), requireMember(req).householdId);
    return { id: c.id, name: c.name, notes: c.notes, recurring: !!c.recurring, every: c.every, unit: c.unit, date: c.next_due };
  });

  app.post('/chores', (req) => {
    const me = requireMember(req);
    const b = parse(choreBody, req.body);
    const { lastInsertRowid } = db.prepare(`INSERT INTO chores (household_id, name, notes, recurring, every, unit, next_due)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(me.householdId, b.name, b.notes, Number(b.recurring), b.recurring ? b.every : null, b.recurring ? b.unit : null, b.date);
    return { id: Number(lastInsertRowid) };
  });

  app.put('/chores/:id', (req) => {
    const chore = find(idParam(req), requireMember(req).householdId);
    const b = parse(choreBody, req.body);
    if (b.recurring !== !!chore.recurring) throw new HttpError(400, 'A chore cannot switch between one-time and recurring.');
    // A finished one-time chore has no upcoming date to change.
    const nextDue = chore.next_due === null ? null : b.date;
    db.prepare('UPDATE chores SET name = ?, notes = ?, every = ?, unit = ?, next_due = ? WHERE id = ?')
      .run(b.name, b.notes, b.recurring ? b.every : null, b.recurring ? b.unit : null, nextDue, chore.id);
    return { ok: true };
  });

  app.delete('/chores/:id', (req) => {
    const chore = find(idParam(req), requireMember(req).householdId);
    db.prepare('DELETE FROM chores WHERE id = ?').run(chore.id);
    return { ok: true };
  });

  app.post('/chores/:id/complete', (req) => {
    const me = requireMember(req);
    const chore = find(idParam(req), me.householdId);
    const { dueDate } = parse(z.object({ dueDate: date }), req.body);
    if (chore.next_due !== dueDate) throw new HttpError(409, 'This chore has already changed. Refresh to see the latest.');
    const next = chore.recurring ? addInterval(me.today, chore.every!, chore.unit!) : null;
    db.transaction(() => {
      db.prepare('INSERT INTO chore_completions (chore_id, name, due_date, completed_date, completed_by) VALUES (?, ?, ?, ?, ?)')
        .run(chore.id, chore.name, dueDate, me.today, me.id);
      db.prepare('UPDATE chores SET next_due = ? WHERE id = ?').run(next, chore.id);
    })();
    return { nextDue: next };
  });

  app.delete('/completions/:id', (req) => {
    const me = requireMember(req);
    const completion = db.prepare(`SELECT cc.id, cc.chore_id, cc.due_date,
        cc.id = (SELECT MAX(id) FROM chore_completions WHERE chore_id = cc.chore_id) AS latest
      FROM chore_completions cc JOIN chores c ON c.id = cc.chore_id WHERE cc.id = ? AND c.household_id = ?`)
      .get(idParam(req), me.householdId) as { id: number; chore_id: number; due_date: string; latest: number } | undefined;
    if (!completion) throw notFound('Completion');
    if (!completion.latest) throw new HttpError(409, 'Only the most recent completion can be undone.');
    db.transaction(() => {
      db.prepare('DELETE FROM chore_completions WHERE id = ?').run(completion.id);
      db.prepare('UPDATE chores SET next_due = ? WHERE id = ?').run(completion.due_date, completion.chore_id);
    })();
    return { ok: true };
  });
}
