import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Db } from './db';
import type { User } from './http';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const DAY = 86_400_000;
export const SESSION_DAYS = 30;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const daysFrom = (now: Date, days: number) => new Date(now.getTime() + days * DAY).toISOString();

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(password, salt, 64)).toString('hex')}`;
}

const dummyHash = hashPassword('no such account');
/** Does the same work when there is no account, so timing doesn't reveal which emails exist. */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [salt, hash] = (stored ?? (await dummyHash)).split(':') as [string, string];
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(hash, 'hex')) && stored !== undefined;
}

export function createSession(db: Db, userId: number, now: Date): string {
  const token = newToken();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hashToken(token), userId, daysFrom(now, SESSION_DAYS));
  return token;
}

export function sessionUser(db: Db, token: string, now: Date): User | null {
  const row = db.prepare(`
    SELECT u.id, u.name, u.email, u.email_confirmed_at, u.is_owner, u.household_id, h.name AS household_name, h.time_zone
    FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN households h ON h.id = u.household_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(hashToken(token), now.toISOString()) as any;
  return row ? {
    id: row.id, name: row.name, email: row.email, emailConfirmed: row.email_confirmed_at !== null, isOwner: !!row.is_owner,
    householdId: row.household_id, householdName: row.household_name, timeZone: row.time_zone,
  } : null;
}

/** Emailed links also prove the address; ones handed over by a household owner don't. */
export function createResetToken(db: Db, userId: number, now: Date, emailed = false): string {
  const token = newToken();
  db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at, emailed) VALUES (?, ?, ?, ?)')
    .run(hashToken(token), userId, daysFrom(now, 1), Number(emailed));
  return token;
}

export function createConfirmationToken(db: Db, userId: number, now: Date): string {
  const token = newToken();
  db.prepare('INSERT INTO email_confirmations VALUES (?, ?, ?)').run(hashToken(token), userId, daysFrom(now, 1));
  return token;
}

/** Whether a link for this person was made in the last minute. Links last a day, so their expiry says when. */
export function madeRecently(db: Db, table: 'email_confirmations' | 'password_resets', userId: number, now: Date): boolean {
  const since = daysFrom(new Date(now.getTime() - 60_000), 1);
  return !!db.prepare(`SELECT 1 FROM ${table} WHERE user_id = ? AND expires_at > ?`).get(userId, since);
}

const UNCONFIRMED_DAYS = 7;
/** Frees addresses that were mistyped or never confirmed. */
export function removeUnconfirmed(db: Db, now: Date): void {
  db.prepare('DELETE FROM users WHERE email_confirmed_at IS NULL AND created_at <= ?').run(daysFrom(now, -UNCONFIRMED_DAYS));
}

/** Used by the server command. Returns null when no account has that email. */
export function createResetLink(db: Db, email: string, now: Date): string | null {
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizeEmail(email)) as { id: number } | undefined;
  return user ? createResetToken(db, user.id, now) : null;
}
