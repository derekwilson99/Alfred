import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from '../src/server/app';
import { openDb } from '../src/server/db';

export function setup() {
  const clock = { now: new Date('2027-01-04T12:00:00Z') };
  const db = openDb(':memory:');
  const app = buildApp({ db, now: () => clock.now, rateLimit: false });
  return { app, db, clock, setDay: (day: string) => { clock.now = new Date(`${day}T12:00:00Z`); } };
}

export class Client {
  cookie = '';
  constructor(private app: FastifyInstance) {}
  async call(method: string, url: string, body?: object, headers: Record<string, string> = {}) {
    const res = await this.app.inject({
      method: method as InjectOptions['method'] & string, url: `/api${url}`,
      headers: { ...headers, ...(this.cookie && { cookie: this.cookie }) }, ...(body && { payload: body }),
    } as InjectOptions);
    const set = res.cookies.find((c) => c.name === 'session');
    if (set) this.cookie = set.value ? `session=${set.value}` : '';
    return { status: res.statusCode, body: res.body ? res.json() : undefined, res };
  }
  get = (url: string) => this.call('GET', url);
  post = (url: string, body: object = {}) => this.call('POST', url, body);
  put = (url: string, body: object) => this.call('PUT', url, body);
  del = (url: string) => this.call('DELETE', url);
  async ok(method: 'get' | 'post' | 'put' | 'del', url: string, body?: object) {
    const r = await (this[method] as (u: string, b?: object) => ReturnType<Client['call']>)(url, body);
    if (r.status >= 300) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  }
}

export const PASSWORD = 'correct horse';
export async function signUp(app: FastifyInstance, name: string) {
  const c = new Client(app);
  await c.ok('post', '/signup', { name, email: `${name}@example.com`, password: PASSWORD });
  return c;
}
export async function owner(app: FastifyInstance, name = 'ana') {
  const c = await signUp(app, name);
  await c.ok('post', '/households', { name: `${name} home`, timeZone: 'UTC' });
  return c;
}
export async function member(app: FastifyInstance, by: Client, name = 'ben') {
  const { token } = await by.ok('post', '/household/invites');
  const c = await signUp(app, name);
  await c.ok('post', `/invites/${token}/accept`);
  return c;
}
export const RECIPE = {
  title: 'Soup',
  ingredients: [{ quantity: 2, unit: '', name: 'Onion' }, { quantity: 1, unit: 'tbsp', name: 'Oil' }, { quantity: null, unit: '', name: 'Salt' }],
  steps: ['Chop', 'Simmer'],
};
