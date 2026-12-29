import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { sessionUser } from './auth';
import type { Db } from './db';
import { HttpError } from './http';
import { accountRoutes } from './routes/accounts';
import { calendarRoutes } from './routes/calendar';
import { choreRoutes } from './routes/chores';
import { groceryRoutes } from './routes/groceries';
import { mealRoutes } from './routes/meals';

export interface AppOptions {
  db: Db;
  now?: () => Date;
  secureCookies?: boolean;
  /** Number of reverse proxies in front of the app; their forwarded headers are trusted. */
  proxies?: number;
  rateLimit?: boolean;
  /** Folder with the built interface. */
  clientDir?: string;
}

export function buildApp({ db, now = () => new Date(), secureCookies = false, proxies = 0, rateLimit: limit = true, clientDir }: AppOptions) {
  const app = Fastify({ trustProxy: proxies > 0 && ((_address, hop) => hop < proxies), logger: process.env.NODE_ENV === 'production' && { level: 'warn' } });
  app.register(cookie);
  if (limit) app.register(rateLimit, { global: false });

  app.addHook('onRequest', async (_req, reply) => {
    reply.headers({
      'content-security-policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      'referrer-policy': 'no-referrer', // invite and reset links carry tokens in the address
      'x-content-type-options': 'nosniff',
    });
  });
  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) req.log.error(error);
    const message = status === 429 ? 'Too many attempts. Wait a minute and try again.'
      : error instanceof HttpError || status < 500 ? error.message : 'Something went wrong. Please try again.';
    reply.status(status).send({ error: message });
  });

  app.register(async (api) => {
    api.decorateRequest('user', null);
    api.decorateRequest('now');
    api.addHook('onRequest', async (req, reply) => {
      reply.header('cache-control', 'no-store');
      const { origin } = req.headers;
      if (!['GET', 'HEAD'].includes(req.method) && origin && URL.parse(origin)?.host !== req.host) {
        throw new HttpError(403, 'Request refused: it came from another site.');
      }
      req.now = now();
      req.user = req.cookies.session ? sessionUser(db, req.cookies.session, req.now) : null;
    });
    api.get('/health', () => ({ ok: true }));
    const context = { db, now };
    accountRoutes(api, context, secureCookies);
    choreRoutes(api, context);
    mealRoutes(api, context);
    groceryRoutes(api, context);
    calendarRoutes(api, context);
    api.setNotFoundHandler((_req, reply) => { reply.status(404).send({ error: 'Not found.' }); });
  }, { prefix: '/api' });

  if (clientDir) {
    app.register(fastifyStatic, { root: clientDir });
    // Page addresses such as /recipes/3 are handled by the interface.
    app.setNotFoundHandler((req, reply) => (req.method === 'GET' && !/^\/(api|assets)\//.test(req.url)
      ? reply.sendFile('index.html') : reply.status(404).send({ error: 'Not found.' })));
  }
  return app;
}
