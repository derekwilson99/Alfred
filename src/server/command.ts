import { existsSync } from 'node:fs';
import { type Config, loadConfig } from './config';
import { type Db, openDb } from './db';

export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Opens the app's existing database for a server command. */
export function openForCommand(): { config: Config; db: Db } {
  const config = loadConfig();
  if (!existsSync(config.databasePath)) fail(`No database at ${config.databasePath}. Run this in the Alfred folder, or set DATABASE_PATH to the one the app uses.`);
  return { config, db: openDb(config.databasePath) };
}
