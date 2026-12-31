import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { isDate, todayIn } from '../shared/recurrence';
import type { Db } from './db';
import type { Mailer } from './mail';

export class HttpError extends Error {
  constructor(public statusCode: number, message: string) { super(message); }
}
export const notFound = (what: string) => new HttpError(404, `${what} not found.`);

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  const path = issue.path.join('.');
  throw new HttpError(400, path ? `${path}: ${issue.message}` : issue.message);
}

export const text = (max: number) => z.string().trim().min(1, 'Required').max(max);
export const date = z.string().refine(isDate, { error: 'Enter a valid date', abort: true });
export const id = z.number().int().positive();
export const idParam = (req: FastifyRequest) => parse(z.object({ id: z.coerce.number().int().positive() }), req.params).id;

export interface Context { db: Db; mailer: Mailer; appUrl: string }
export interface User {
  id: number; name: string; email: string; emailConfirmed: boolean; isOwner: boolean;
  householdId: number | null; householdName: string | null; timeZone: string | null;
}
export interface Member extends User { householdId: number; today: string }

declare module 'fastify' {
  interface FastifyRequest { user: User | null; now: Date }
}

export function requireUser(req: FastifyRequest): User {
  if (!req.user) throw new HttpError(401, 'Please sign in.');
  return req.user;
}
export function requireConfirmed(req: FastifyRequest): User {
  const user = requireUser(req);
  if (!user.emailConfirmed) throw new HttpError(403, 'Confirm your email address first.');
  return user;
}
/** The signed-in person's household is the only source of household ids in queries. */
export function requireMember(req: FastifyRequest): Member {
  const user = requireConfirmed(req);
  if (user.householdId === null) throw new HttpError(403, 'Create or join a household first.');
  return { ...user, householdId: user.householdId, today: todayIn(user.timeZone!, req.now) };
}
export function requireOwner(req: FastifyRequest): Member {
  const member = requireMember(req);
  if (!member.isOwner) throw new HttpError(403, 'Only the household owner can do that.');
  return member;
}
