import { beforeEach, describe, expect, test } from 'vitest';
import { createResetLink } from '../src/server/auth';
import { buildApp } from '../src/server/app';
import { openDb } from '../src/server/db';
import { Client, PASSWORD, member, owner, setup, signUp } from './helpers';

let s: ReturnType<typeof setup>;
beforeEach(() => { s = setup(); });

describe('sign up and sign in', () => {
  test('signs up, out and back in, ignoring email case', async () => {
    const c = await signUp(s.app, 'ana');
    expect((await c.get('/me')).body).toMatchObject({ user: { name: 'ana', email: 'ana@example.com' }, household: null });
    await c.ok('post', '/logout');
    expect((await c.get('/me')).status).toBe(401);
    expect((await c.post('/login', { email: 'ANA@example.com ', password: PASSWORD })).status).toBe(200);
    expect((await c.get('/me')).status).toBe(200);
  });
  test('rejects a wrong password and an unknown email the same way', async () => {
    await signUp(s.app, 'ana');
    const c = new Client(s.app);
    const a = await c.post('/login', { email: 'ana@example.com', password: 'wrong password' });
    const b = await c.post('/login', { email: 'zed@example.com', password: 'wrong password' });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body).toEqual(b.body);
  });
  test('rejects duplicate emails and short passwords', async () => {
    await signUp(s.app, 'ana');
    const c = new Client(s.app);
    expect((await c.post('/signup', { name: 'x', email: 'Ana@example.com', password: PASSWORD })).status).toBe(409);
    expect((await c.post('/signup', { name: 'x', email: 'x@example.com', password: 'short' })).status).toBe(400);
  });
  test('stores neither passwords nor session tokens in the clear', async () => {
    const c = await signUp(s.app, 'ana');
    const token = c.cookie.replace('session=', '');
    const dump = JSON.stringify([s.db.prepare('SELECT * FROM users').all(), s.db.prepare('SELECT * FROM sessions').all()]);
    expect(dump).not.toContain(PASSWORD);
    expect(dump).not.toContain(token);
  });
  test('session cookies are HttpOnly and SameSite, and Secure when asked', async () => {
    const app = buildApp({ db: openDb(':memory:'), secureCookies: true });
    const { res } = await new Client(app).post('/signup', { name: 'a', email: 'a@example.com', password: PASSWORD });
    expect(res.headers['set-cookie']).toMatch(/HttpOnly/);
    expect(res.headers['set-cookie']).toMatch(/SameSite=Lax/);
    expect(res.headers['set-cookie']).toMatch(/Secure/);
  });
  test('sessions expire', async () => {
    const c = await owner(s.app);
    s.setDay('2027-03-01');
    expect((await c.get('/me')).status).toBe(401);
  });
  test('limits repeated sign-in attempts', async () => {
    const c = new Client(buildApp({ db: openDb(':memory:') }));
    let last = 0;
    for (let i = 0; i < 25; i++) last = (await c.post('/login', { email: 'a@example.com', password: 'nope nope' })).status;
    expect(last).toBe(429);
  });
  test('refuses writes from another site', async () => {
    const c = await owner(s.app);
    const write = (origin: string) => c.call('POST', '/recipes', {}, { origin, host: 'alfred.test' });
    expect((await write('https://evil.test')).status).toBe(403);
    expect((await write('null')).status).toBe(403);
    expect((await write('https://alfred.test')).status).toBe(400);
  });
});

test('forwarded headers count only behind a configured proxy', async () => {
  const headers = { origin: 'https://alfred.test', host: 'internal:3000', 'x-forwarded-host': 'alfred.test' };
  const attempt = async (proxies: number) =>
    (await new Client(buildApp({ db: openDb(':memory:'), proxies })).call('POST', '/login', { email: 'a', password: 'b' }, headers)).status;
  expect(await attempt(0)).toBe(403);
  expect(await attempt(1)).toBe(401);
});

describe('households', () => {
  test('reports today in the household time zone', async () => {
    s.clock.now = new Date('2027-01-05T03:00:00Z');
    const c = await signUp(s.app, 'ana');
    await c.ok('post', '/households', { name: 'Home', timeZone: 'America/New_York' });
    expect((await c.get('/me')).body.household).toMatchObject({ name: 'Home', today: '2027-01-04', isOwner: true });
  });
  test('rejects an unknown time zone and a second household', async () => {
    const c = await signUp(s.app, 'ana');
    expect((await c.post('/households', { name: 'Home', timeZone: 'Mars/Base' })).status).toBe(400);
    await c.ok('post', '/households', { name: 'Home', timeZone: 'UTC' });
    expect((await c.post('/households', { name: 'Two', timeZone: 'UTC' })).status).toBe(409);
  });
  test('household features need a household', async () => {
    const c = await signUp(s.app, 'ana');
    expect((await c.get('/recipes')).status).toBe(403);
    expect((await new Client(s.app).get('/recipes')).status).toBe(401);
  });
  test('an invite link previews and joins the household', async () => {
    const ana = await owner(s.app);
    const { token } = await ana.ok('post', '/household/invites');
    expect((await new Client(s.app).get(`/invites/${token}`)).body).toEqual({ householdName: 'ana home' });
    const ben = await signUp(s.app, 'ben');
    await ben.ok('post', `/invites/${token}/accept`);
    const { members } = await ben.ok('get', '/household');
    expect(members.map((m: any) => [m.name, m.isOwner])).toEqual([['ana', true], ['ben', false]]);
    expect((await ben.post(`/invites/${token}/accept`)).status).toBe(409);
  });
  test('expired and revoked invites do not work', async () => {
    const ana = await owner(s.app);
    const one = await ana.ok('post', '/household/invites');
    await ana.ok('del', `/household/invites/${one.id}`);
    expect((await ana.get(`/invites/${one.token}`)).status).toBe(404);
    const two = await ana.ok('post', '/household/invites');
    const ben = await signUp(s.app, 'ben');
    s.setDay('2027-01-12');
    expect((await ben.post(`/invites/${two.token}/accept`)).status).toBe(404);
  });
  test('only the owner manages people, and cannot remove themselves', async () => {
    const ana = await owner(s.app);
    const ben = await member(s.app, ana);
    const { members } = await ana.ok('get', '/household');
    const [a, b] = members.map((m: any) => m.id);
    expect((await ben.post('/household/invites')).status).toBe(403);
    expect((await ben.del(`/household/members/${a}`)).status).toBe(403);
    expect((await ben.post(`/household/members/${a}/reset-link`)).status).toBe(403);
    expect((await ana.del(`/household/members/${a}`)).status).toBe(400);
    await ana.ok('del', `/household/members/${b}`);
    expect((await ben.get('/recipes')).status).toBe(403);
  });
});

describe('password resets', () => {
  const reset = (token: string, password = 'brand new pass') => new Client(s.app).post('/password-reset', { token, password });

  test('an owner link sets a new password once and signs the member out', async () => {
    const ana = await owner(s.app);
    const ben = await member(s.app, ana);
    const id = (await ana.ok('get', '/household')).members[1].id;
    const { token } = await ana.ok('post', `/household/members/${id}/reset-link`);
    expect((await reset(token, 'short')).status).toBe(400);
    expect((await reset(token)).status).toBe(200);
    expect((await ben.get('/me')).status).toBe(401);
    expect((await ben.post('/login', { email: 'ben@example.com', password: PASSWORD })).status).toBe(401);
    expect((await ben.post('/login', { email: 'ben@example.com', password: 'brand new pass' })).status).toBe(200);
    expect((await reset(token)).status).toBe(404);
  });
  test('removing a member cancels their reset links', async () => {
    const ana = await owner(s.app);
    await member(s.app, ana);
    const id = (await ana.ok('get', '/household')).members[1].id;
    const { token } = await ana.ok('post', `/household/members/${id}/reset-link`);
    await ana.ok('del', `/household/members/${id}`);
    expect((await reset(token)).status).toBe(404);
  });
  test('an owner cannot reset someone in another household', async () => {
    const ana = await owner(s.app);
    const zoe = await owner(s.app, 'zoe');
    const id = (await zoe.ok('get', '/household')).members[0].id;
    expect((await ana.post(`/household/members/${id}/reset-link`)).status).toBe(404);
    expect((await ana.del(`/household/members/${id}`)).status).toBe(404);
  });
  test('links expire after a day', async () => {
    await owner(s.app);
    const token = createResetLink(s.db, 'ana@example.com', s.clock.now)!;
    s.setDay('2027-01-06');
    expect((await reset(token)).status).toBe(404);
  });
  test('the server command covers owners and rejects unknown emails', async () => {
    await owner(s.app);
    expect((await reset(createResetLink(s.db, 'Ana@example.com', s.clock.now)!)).status).toBe(200);
    expect(createResetLink(s.db, 'none@example.com', s.clock.now)).toBeNull();
  });
});
