import { resolve } from 'node:path';

const production = process.env.NODE_ENV === 'production';
const proxies = Number(process.env.TRUST_PROXY ?? 0);
if (!Number.isInteger(proxies) || proxies < 0) throw new Error('TRUST_PROXY must be the number of proxies in front of the app, such as 1.');

export const config = {
  production,
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? (production ? '0.0.0.0' : '127.0.0.1'),
  databasePath: resolve(process.env.DATABASE_PATH ?? 'data/alfred.db'),
  secureCookies: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : production,
  proxies,
};
