import { existsSync } from 'node:fs';
import { createResetLink } from './auth';
import { config } from './config';
import { openDb } from './db';

const [email, site = `http://localhost:${config.port}`] = process.argv.slice(2);
if (!email) {
  console.error('Usage: npm run reset-link -- <email> [https://your-site]');
  process.exit(1);
}
if (!existsSync(config.databasePath)) {
  console.error(`No database at ${config.databasePath}. Set DATABASE_PATH to the one the app uses.`);
  process.exit(1);
}
const token = createResetLink(openDb(config.databasePath), email, new Date());
if (!token) {
  console.error('No account has that email.');
  process.exit(1);
}
console.log(`Open within 24 hours: ${site.replace(/\/$/, '')}/reset/${token}`);
