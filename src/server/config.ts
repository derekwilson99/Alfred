import { resolve } from 'node:path';

export interface EmailSettings { host: string; port: number; user?: string; password?: string; from: string }

export function readConfig(env: Record<string, string | undefined>) {
  const get = (name: string) => env[name]?.trim() || undefined;
  const production = env.NODE_ENV === 'production';
  const proxies = Number(get('TRUST_PROXY') ?? 0);
  if (!Number.isInteger(proxies) || proxies < 0) throw new Error('TRUST_PROXY must be the number of proxies in front of the app, such as 1.');

  const site = get('APP_URL');
  if (site && !['http:', 'https:'].includes(URL.parse(site)?.protocol ?? '')) throw new Error('APP_URL must be a full address, such as https://alfred.example.com.');

  return {
    production,
    port: Number(get('PORT') ?? 3000),
    host: get('HOST') ?? (production ? '0.0.0.0' : '127.0.0.1'),
    databasePath: resolve(get('DATABASE_PATH') ?? 'data/alfred.db'),
    secureCookies: get('COOKIE_SECURE') ? get('COOKIE_SECURE') === 'true' : production,
    proxies,
    /** Where people open the app. Links in emails start with this. */
    appUrl: site?.replace(/\/+$/, '') ?? (production ? undefined : 'http://localhost:5173'),
    email: readEmail(get),
  };
}
export type Config = ReturnType<typeof readConfig>;

function readEmail(get: (name: string) => string | undefined): EmailSettings | null {
  const host = get('SMTP_HOST');
  const user = get('SMTP_USER');
  let password = get('SMTP_PASSWORD');
  if (!host) {
    if (user || password) throw new Error('Set SMTP_HOST to finish setting up email. For Gmail, it is smtp.gmail.com.');
    return null;
  }
  if (user && !password) throw new Error('Set SMTP_PASSWORD to finish setting up email. For Gmail, use an app password.');
  const from = get('EMAIL_FROM') ?? (user?.includes('@') ? `Alfred <${user}>` : undefined);
  if (!from) throw new Error('Set EMAIL_FROM to the address emails should come from.');
  // Google shows app passwords in groups of four; the spaces aren't part of them.
  if (host === 'smtp.gmail.com') password = password?.replace(/\s/g, '');
  return { host, port: Number(get('SMTP_PORT') ?? 465), ...(user && { user, password }), from };
}

/** Accounts can't be confirmed without email, so a live site must have it. */
export function requireEmail(config: Config): void {
  if (!config.production) return;
  const missing = [!config.email && 'SMTP_HOST, SMTP_USER and SMTP_PASSWORD', !config.appUrl && 'APP_URL'].filter(Boolean);
  if (missing.length) throw new Error(`Alfred needs email to confirm new accounts. Set ${missing.join(', and ')}. See "Set up email" in README.md.`);
}

/** Reads settings from the environment and, where not set there, from .env. */
export function loadConfig(): Config {
  try { process.loadEnvFile(); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  return readConfig(process.env);
}
