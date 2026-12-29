import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { config } from './config';
import { openDb } from './db';

const db = openDb(config.databasePath);
const app = buildApp({
  db, secureCookies: config.secureCookies, proxies: config.proxies,
  ...(config.production && { clientDir: fileURLToPath(new URL('../client', import.meta.url)) }),
});
await app.listen({ port: config.port, host: config.host });
console.log(`Alfred is running on port ${config.port} (database: ${config.databasePath})`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => { await app.close(); db.close(); process.exit(0); });
}
