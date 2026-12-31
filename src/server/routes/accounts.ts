import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { todayIn } from '../../shared/recurrence';
import {
  SESSION_DAYS, createConfirmationToken, createResetToken, createSession, daysFrom, hashPassword, hashToken, madeRecently,
  newToken, normalizeEmail, removeUnconfirmed, verifyPassword,
} from '../auth';
import { type Context, HttpError, type User, idParam, notFound, parse, requireConfirmed, requireOwner, requireMember, requireUser, text } from '../http';
import { confirmationEmail, resetEmail } from '../mail';

const password = z.string().min(8, 'Use at least 8 characters').max(200);
// Carried through the emailed link, so that confirming leads back to the invite.
const invite = z.string().regex(/^[\w-]{1,100}$/, 'Not a valid invite').optional();
const signupBody = z.object({ invite, name: text(80), email: z.string().trim().max(254).pipe(z.email('Enter a valid email')), password });
const loginBody = z.object({ email: z.string().max(254), password: z.string().max(200) });
const householdBody = z.object({
  name: text(80),
  timeZone: z.string().max(100).refine((tz) => { try { todayIn(tz); return true; } catch { return false; } }, 'Unknown time zone'),
});
const tokenParam = z.object({ token: z.string().max(100) });

export function accountRoutes(app: FastifyInstance, { db, mailer, appUrl }: Context, secureCookies: boolean) {
  // Guessing passwords or tokens is what this limit slows down.
  const limited = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  const cookie = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: secureCookies };
  const startSession = (reply: FastifyReply, userId: number, now: Date) =>
    reply.setCookie('session', createSession(db, userId, now), { ...cookie, maxAge: SESSION_DAYS * 86_400 });
  const describe = (user: User, now: Date) => ({
    user: {
      id: user.id, name: user.name, email: user.email, emailConfirmed: user.emailConfirmed,
      ...(!user.emailConfirmed && {
        confirmationSent: !!db.prepare('SELECT 1 FROM email_confirmations WHERE user_id = ? AND expires_at > ?').get(user.id, now.toISOString()),
        linksArePrinted: !!mailer.printsOnly,
      }),
    },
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
  const sendConfirmation = async (userId: number, email: string, now: Date, inviteToken?: string) => {
    const token = createConfirmationToken(db, userId, now);
    try {
      await mailer.send(confirmationEmail(email, `${appUrl}/confirm/${token}${inviteToken ? `?invite=${inviteToken}` : ''}`));
    } catch (e) {
      // Without this, the person would have to wait a minute to retry an email that never went.
      db.prepare('DELETE FROM email_confirmations WHERE token_hash = ?').run(hashToken(token));
      throw e;
    }
  };
  const memberOrThrow = (userId: number, householdId: number) => {
    if (!db.prepare('SELECT 1 FROM users WHERE id = ? AND household_id = ?').get(userId, householdId)) throw notFound('Member');
  };

  const confirmAddress = (userId: number, now: Date) => {
    db.prepare('UPDATE users SET email_confirmed_at = COALESCE(email_confirmed_at, ?) WHERE id = ?').run(now.toISOString(), userId);
    db.prepare('DELETE FROM email_confirmations WHERE user_id = ?').run(userId);
  };

  app.get('/me', (req) => describe(requireUser(req), req.now));

  app.post('/signup', limited, async (req, reply) => {
    const body = parse(signupBody, req.body);
    const hash = await hashPassword(body.password);
    const email = normalizeEmail(body.email);
    removeUnconfirmed(db, req.now);
    const { changes, lastInsertRowid } = db.prepare(`INSERT INTO users (name, email, password_hash, created_at)
      VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING`).run(body.name, email, hash, req.now.toISOString());
    if (!changes) throw new HttpError(409, 'That email already has an account. Sign in instead.');
    // The account exists either way; the next page says if the email didn't go and offers to resend it.
    await sendConfirmation(Number(lastInsertRowid), email, req.now, body.invite).catch((e) => console.error('Could not send a confirmation email:', e));
    startSession(reply, Number(lastInsertRowid), req.now);
    return { ok: true };
  });

  const requireUnconfirmed = (user: User) => {
    if (user.emailConfirmed) throw new HttpError(409, 'Your email address is already confirmed.');
    return user;
  };

  app.post('/email-confirmation', limited, async (req) => {
    const user = requireUnconfirmed(requireUser(req));
    const body = parse(z.object({ invite }), req.body);
    if (madeRecently(db, 'email_confirmations', user.id, req.now)) throw new HttpError(429, 'We sent one less than a minute ago. Give it a moment, then try again.');
    await sendConfirmation(user.id, user.email, req.now, body.invite).catch((e) => {
      console.error('Could not send a confirmation email:', e);
      throw new HttpError(502, 'We couldn’t send the email. Try again in a little while.');
    });
    return { ok: true };
  });

  // Doesn't sign anyone in: whoever opens the link may not be the person who created the account.
  app.post('/email-confirmation/confirm', limited, (req) => {
    const { token } = parse(tokenParam, req.body);
    db.transaction(() => {
      const row = db.prepare('SELECT user_id FROM email_confirmations WHERE token_hash = ? AND expires_at > ?')
        .get(hashToken(token), req.now.toISOString()) as { user_id: number } | undefined;
      if (!row) throw new HttpError(404, 'This link has expired or already been used.');
      confirmAddress(row.user_id, req.now);
    })();
    return { ok: true };
  });

  app.delete('/me/unconfirmed', (req, reply) => {
    const user = requireUnconfirmed(requireUser(req));
    db.prepare('DELETE FROM users WHERE id = ? AND email_confirmed_at IS NULL').run(user.id);
    reply.clearCookie('session', cookie).send({ ok: true });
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

  app.post('/password-reset/request', limited, (req) => {
    const email = normalizeEmail(parse(z.object({ email: z.string().max(254) }), req.body).email);
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: number } | undefined;
    if (user && !madeRecently(db, 'password_resets', user.id, req.now)) {
      const token = createResetToken(db, user.id, req.now, true);
      // Not awaited: a slower answer would reveal that the account exists.
      mailer.send(resetEmail(email, `${appUrl}/reset/${token}`)).catch((e) => {
        console.error('Could not send a password reset email:', e);
        db.prepare('DELETE FROM password_resets WHERE token_hash = ?').run(hashToken(token));
      });
    }
    return { ok: true, linksArePrinted: !!mailer.printsOnly };
  });

  app.post('/password-reset', limited, async (req) => {
    const body = parse(z.object({ token: z.string().max(100), password }), req.body);
    const hash = await hashPassword(body.password);
    db.transaction(() => {
      const row = db.prepare('SELECT user_id, emailed FROM password_resets WHERE token_hash = ? AND expires_at > ?')
        .get(hashToken(body.token), req.now.toISOString()) as { user_id: number; emailed: number } | undefined;
      if (!row) throw new HttpError(404, 'This reset link has expired or already been used.');
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, row.user_id);
      if (row.emailed) confirmAddress(row.user_id, req.now);
      db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(row.user_id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
    })();
    return { ok: true };
  });

  app.post('/households', (req) => {
    const user = requireConfirmed(req);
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
    const user = requireConfirmed(req);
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
