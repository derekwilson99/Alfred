import { beforeEach, describe, expect, test } from 'vitest';
import { removeUnconfirmed } from '../src/server/auth';
import { Client, PASSWORD, linkIn, owner, register, setup, signUp, tokenIn } from './helpers';

let s: ReturnType<typeof setup>;
beforeEach(() => { s = setup(); });
const later = (seconds: number) => { s.clock.now = new Date(s.clock.now.getTime() + seconds * 1000); };
const confirm = (token: string) => new Client(s.app).post('/email-confirmation/confirm', { token });
const home = { name: 'Home', timeZone: 'UTC' };
const settle = () => new Promise((r) => setTimeout(r, 20)); // reset emails are sent in the background

describe('confirming an email address', () => {
  test('signing up emails a link to the app\'s own address', async () => {
    const c = new Client(s.app);
    await c.call('POST', '/signup', { name: 'Ana', email: 'ana@example.com', password: PASSWORD }, { host: 'evil.test' });
    expect(s.outbox).toHaveLength(1);
    expect(s.outbox[0]!.to).toBe('ana@example.com');
    expect(linkIn(s.outbox[0])).toMatch(/^https:\/\/alfred\.test\/confirm\/[\w-]{43}$/);
    expect(s.outbox[0]!.html).toContain(linkIn(s.outbox[0]));
  });
  test('the email leaves out the name, so sign-up can\'t be used to send strangers a message', async () => {
    await new Client(s.app).ok('post', '/signup', { name: 'Win at spam.test', email: 'x@example.com', password: PASSWORD });
    expect(JSON.stringify(s.outbox)).not.toContain('spam.test');
  });
  test('nothing works until it is confirmed', async () => {
    const ana = await owner(s.app);
    const { token } = await ana.ok('post', '/household/invites');
    const ben = await register(s.app, 'ben');
    expect((await ben.get('/me')).body.user).toMatchObject({ emailConfirmed: false, confirmationSent: true });
    expect((await ben.post('/households', home)).status).toBe(403);
    expect((await ben.post(`/invites/${token}/accept`)).status).toBe(403);
    expect((await ben.get('/recipes')).status).toBe(403);
    expect((await confirm(tokenIn(s.outbox.at(-1)))).status).toBe(200); // from another device
    expect((await ben.get('/me')).body.user.emailConfirmed).toBe(true);
    await ben.ok('post', `/invites/${token}/accept`);
  });
  test('confirming does not sign in whoever opened the link', async () => {
    await register(s.app, 'ana');
    const other = new Client(s.app);
    await other.ok('post', '/email-confirmation/confirm', { token: tokenIn(s.outbox[0]) });
    expect((await other.get('/me')).status).toBe(401);
  });
  test('links work once and last a day', async () => {
    await register(s.app, 'ana');
    await register(s.app, 'ben');
    expect((await confirm(tokenIn(s.outbox[0]))).status).toBe(200);
    expect((await confirm(tokenIn(s.outbox[0]))).status).toBe(404);
    later(86_401);
    expect((await confirm(tokenIn(s.outbox[1]))).status).toBe(404);
  });
  test('sends again at most once a minute, and either link works', async () => {
    const c = await register(s.app, 'ana');
    const early = await c.post('/email-confirmation');
    expect(early.status).toBe(429);
    expect(early.body.error).toContain('minute');
    later(61);
    await c.ok('post', '/email-confirmation');
    expect(s.outbox).toHaveLength(2);
    expect((await confirm(tokenIn(s.outbox[0]))).status).toBe(200);
    expect((await c.post('/email-confirmation')).status).toBe(409);
  });
  test('an invite is carried through the link', async () => {
    const c = await register(s.app, 'ana', { invite: 'abc_-1' });
    expect(linkIn(s.outbox[0])).toMatch(/\?invite=abc_-1$/);
    later(61);
    await c.ok('post', '/email-confirmation', { invite: 'xyz' });
    expect(linkIn(s.outbox[1])).toMatch(/\?invite=xyz$/);
    expect((await c.post('/email-confirmation', { invite: 'a b/../c' })).status).toBe(400);
  });
  test('a failed email is reported and can be retried at once', async () => {
    s.mail.broken = true;
    const c = await register(s.app, 'ana');
    expect((await c.get('/me')).body.user.confirmationSent).toBe(false);
    expect((await c.post('/email-confirmation')).status).toBe(502);
    s.mail.broken = false;
    await c.ok('post', '/email-confirmation');
    expect((await c.get('/me')).body.user.confirmationSent).toBe(true);
  });
  test('an unconfirmed person can start over with another address', async () => {
    const c = await register(s.app, 'ana');
    await c.ok('del', '/me/unconfirmed');
    expect((await c.get('/me')).status).toBe(401);
    await register(s.app, 'ana');
    const ben = await signUp(s.app, 'ben');
    expect((await ben.del('/me/unconfirmed')).status).toBe(409);
  });
  test('unconfirmed accounts are removed after 7 days', async () => {
    await register(s.app, 'ana');
    await signUp(s.app, 'ben');
    later(6 * 86_400);
    removeUnconfirmed(s.db, s.clock.now);
    expect(s.db.prepare('SELECT name FROM users ORDER BY id').pluck().all()).toEqual(['ana', 'ben']);
    later(86_401);
    await register(s.app, 'ana'); // the address is free again
    expect(s.db.prepare('SELECT name FROM users ORDER BY id').pluck().all()).toEqual(['ben', 'ana']);
  });
});

describe('forgotten passwords', () => {
  const request = async (email: string) => { const r = await new Client(s.app).post('/password-reset/request', { email }); await settle(); return r; };

  test('emails a reset link without revealing whether the account exists', async () => {
    await signUp(s.app, 'ana');
    s.outbox.length = 0;
    const known = await request(' ANA@example.com');
    const unknown = await request('nobody@example.com');
    expect([known.status, known.body]).toEqual([unknown.status, unknown.body]);
    expect(s.outbox.map((m) => m.to)).toEqual(['ana@example.com']);
    expect(linkIn(s.outbox[0])).toMatch(/^https:\/\/alfred\.test\/reset\/[\w-]{43}$/);
    await new Client(s.app).ok('post', '/password-reset', { token: tokenIn(s.outbox[0]), password: 'brand new pass' });
    await new Client(s.app).ok('post', '/login', { email: 'ana@example.com', password: 'brand new pass' });
  });
  test('also confirms the address, since the link reached it', async () => {
    const c = await register(s.app, 'ana');
    await request('ana@example.com');
    await c.ok('post', '/password-reset', { token: tokenIn(s.outbox.at(-1)), password: 'brand new pass' });
    await c.ok('post', '/login', { email: 'ana@example.com', password: 'brand new pass' });
    expect((await c.get('/me')).body.user.emailConfirmed).toBe(true);
  });
  test('sends at most one a minute, but retries after a failure', async () => {
    await signUp(s.app, 'ana');
    s.outbox.length = 0;
    s.mail.broken = true;
    expect((await request('ana@example.com')).status).toBe(200);
    s.mail.broken = false;
    await request('ana@example.com');
    await request('ana@example.com');
    expect(s.outbox).toHaveLength(1);
    later(61);
    await request('ana@example.com');
    expect(s.outbox).toHaveLength(2);
  });
});
