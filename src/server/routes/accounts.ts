import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { todayIn } from '../../shared/recurrence';
import { SESSION_DAYS, createResetToken, createSession, daysFrom, hashPassword, hashToken, newToken, normalizeEmail, verifyPassword } from '../auth';
import { type Context, HttpError, type User, idParam, notFound, parse, requireOwner, requireMember, requireUser, text } from '../http';

const password = z.string().min(8, 'Use at least 8 characters').max(200);
const signupBody = z.object({ name: text(80), email: z.string().trim().max(254).pipe(z.email('Enter a valid email')), password });
const loginBody = z.object({ email: z.string().max(254), password: z.string().max(200) });
const householdBody = z.object({
  name: text(80),
  timeZone: z.string().max(100).refine((tz) => { try { todayIn(tz); return true; } catch { return false; } }, 'Unknown time zone'),
});
const tokenParam = z.object({ token: z.string().max(100) });

export function accountRoutes(app: FastifyInstance, { db }: Context, secureCookies: boolean) {
  // Guessing passwords or tokens is what this limit slows down.
  const limited = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  const cookie = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: secureCookies };
  const startSession = (reply: FastifyReply, userId: number, now: Date) =>
    reply.setCookie('session', createSession(db, userId, now), { ...cookie, maxAge: SESSION_DAYS * 86_400 });
  const describe = (user: User, now: Date) => ({
    user: { id: user.id, name: user.name, email: user.email },
    household: user.householdId === null ? null
      : { name: user.householdName, isOwner: user.isOwner, today: todayIn(user.timeZone!, now) },
  });
  const findInvite = (token: string, now: Date) => {
    const row = db.prepare(`SELECT i.household_id, h.name FROM invites i JOIN households h ON h.id = i.household_id
      WHERE i.token_hash = ? AND i.expires_at > ?`).get(hashToken(token), now.toISOString());
    if (!row) throw new HttpError(404, 'This invite link has expired or been revoked. Ask for a new one.');
    return row as { household_id: number; name: string };
  };
  const requireNoHousehold = (user: User) => {
    if (user.householdId !== null) throw new HttpError(409, 'You already belong to a household.');
  };
  const memberOrThrow = (userId: number, householdId: number) => {
    if (!db.prepare('SELECT 1 FROM users WHERE id = ? AND household_id = ?').get(userId, householdId)) throw notFound('Member');
  };

  app.get('/me', (req) => describe(requireUser(req), req.now));

  app.post('/signup', limited, async (req, reply) => {
    const body = parse(signupBody, req.body);
    const hash = await hashPassword(body.password);
    const { changes, lastInsertRowid } = db.prepare(`INSERT INTO users (name, email, password_hash, created_at)
      VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING`).run(body.name, normalizeEmail(body.email), hash, req.now.toISOString());
    if (!changes) throw new HttpError(409, 'That email already has an account. Sign in instead.');
    startSession(reply, Number(lastInsertRowid), req.now);
    return { ok: true };
  });

  app.post('/login', limited, async (req, reply) => {
    const body = parse(loginBody, req.body);
    const user = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(normalizeEmail(body.email)) as any;
    if (!(await verifyPassword(body.password, user?.password_hash))) throw new HttpError(401, 'Wrong email or password.');
    startSession(reply, user.id, req.now);
    return { ok: true };
  });

  app.post('/logout', (req, reply) => {
    if (req.cookies.session) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(req.cookies.session));
    reply.clearCookie('session', cookie).send({ ok: true });
  });

  app.post('/password-reset', limited, async (req) => {
    const body = parse(z.object({ token: z.string().max(100), password }), req.body);
    const hash = await hashPassword(body.password);
    db.transaction(() => {
      const row = db.prepare('SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > ?')
        .get(hashToken(body.token), req.now.toISOString()) as { user_id: number } | undefined;
      if (!row) throw new HttpError(404, 'This reset link has expired or already been used.');
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, row.user_id);
      db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(row.user_id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
    })();
    return { ok: true };
  });

  app.post('/households', (req) => {
    const user = requireUser(req);
    requireNoHousehold(user);
    const body = parse(householdBody, req.body);
    db.transaction(() => {
      const { lastInsertRowid } = db.prepare('INSERT INTO households (name, time_zone, created_at) VALUES (?, ?, ?)')
        .run(body.name, body.timeZone, req.now.toISOString());
      db.prepare('UPDATE users SET household_id = ?, is_owner = 1 WHERE id = ?').run(lastInsertRowid, user.id);
    })();
    return { ok: true };
  });

  app.get('/invites/:token', limited, (req) => ({ householdName: findInvite(parse(tokenParam, req.params).token, req.now).name }));

  app.post('/invites/:token/accept', limited, (req) => {
    const user = requireUser(req);
    requireNoHousehold(user);
    const invite = findInvite(parse(tokenParam, req.params).token, req.now);
    db.prepare('UPDATE users SET household_id = ?, is_owner = 0 WHERE id = ?').run(invite.household_id, user.id);
    return { ok: true };
  });

  app.get('/household', (req) => {
    const me = requireMember(req);
    const members = db.prepare('SELECT id, name, email, is_owner FROM users WHERE household_id = ? ORDER BY is_owner DESC, name, id').all(me.householdId) as any[];
    const invites = me.isOwner
      ? db.prepare('SELECT id, expires_at AS expiresAt FROM invites WHERE household_id = ? AND expires_at > ? ORDER BY expires_at').all(me.householdId, req.now.toISOString())
      : [];
    return {
      name: me.householdName, timeZone: me.timeZone, invites,
      members: members.map(({ is_owner, ...m }) => ({ ...m, isOwner: !!is_owner })),
    };
  });

  app.post('/household/invites', (req) => {
    const me = requireOwner(req);
    const token = newToken();
    const expiresAt = daysFrom(req.now, 7);
    const { lastInsertRowid } = db.prepare('INSERT INTO invites (household_id, token_hash, expires_at) VALUES (?, ?, ?)')
      .run(me.householdId, hashToken(token), expiresAt);
    return { id: Number(lastInsertRowid), token, expiresAt };
  });

  app.delete('/household/invites/:id', (req) => {
    const me = requireOwner(req);
    const { changes } = db.prepare('DELETE FROM invites WHERE id = ? AND household_id = ?').run(idParam(req), me.householdId);
    if (!changes) throw notFound('Invite');
    return { ok: true };
  });

  app.delete('/household/members/:id', (req) => {
    const me = requireOwner(req);
    const userId = idParam(req);
    if (userId === me.id) throw new HttpError(400, 'The owner cannot be removed.');
    memberOrThrow(userId, me.householdId);
    db.transaction(() => {
      db.prepare('UPDATE users SET household_id = NULL WHERE id = ?').run(userId);
      // Otherwise a former owner could reset the password after the person joins another household.
      db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(userId);
    })();
    return { ok: true };
  });

  app.post('/household/members/:id/reset-link', (req) => {
    const me = requireOwner(req);
    const userId = idParam(req);
    memberOrThrow(userId, me.householdId);
    return { token: createResetToken(db, userId, req.now) };
  });
}
