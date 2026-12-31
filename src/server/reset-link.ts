import { createResetLink } from './auth';
import { fail, openForCommand } from './command';

const [email, site] = process.argv.slice(2);
if (!email) fail('Usage: npm run reset-link -- <email> [https://your-site]');
const { config, db } = openForCommand();
const token = createResetLink(db, email, new Date());
if (!token) fail('No account has that email.');
console.log(`Open within 24 hours: ${(site ?? config.appUrl ?? `http://localhost:${config.port}`).replace(/\/$/, '')}/reset/${token}`);
