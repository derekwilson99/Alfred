import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { removeUnconfirmed } from './auth';
import { type Config, loadConfig, requireEmail } from './config';
import { openDb } from './db';
import { printingMailer, smtpMailer } from './mail';

let config: Config;
try { config = loadConfig(); requireEmail(config); } catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

const db = openDb(config.databasePath);
const smtp = config.email && smtpMailer(config.email);
const app = buildApp({
  db, mailer: smtp ?? printingMailer, appUrl: config.appUrl!, secureCookies: config.secureCookies, proxies: config.proxies,
  ...(config.production && { clientDir: fileURLToPath(new URL('../client', import.meta.url)) }),
});
await app.listen({ port: config.port, host: config.host });
console.log(`Alfred is running on port ${config.port} (database: ${config.databasePath})`);

const cleanUp = () => removeUnconfirmed(db, new Date());
cleanUp();
setInterval(cleanUp, 86_400_000).unref();

if (smtp) {
  void smtp.check().then((problem) => {
    if (problem) console.error(`EMAIL ISN'T WORKING: ${problem} New accounts can't be confirmed until this is fixed.`);
    else console.log(`Email is set up. Links in emails start with ${config.appUrl}`);
  });
} else {
  console.log('Email isn\'t set up, so confirmation and reset links will be printed here. See "Set up email" in README.md.');
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => { await app.close(); db.close(); process.exit(0); });
}
