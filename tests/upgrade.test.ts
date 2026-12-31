import Database from 'better-sqlite3';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { openDb } from '../src/server/db';
import { SCHEMA } from '../src/server/schema';

test('a database from before email confirmation keeps its data, with accounts confirmed', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'alfred-')), 'old.db');
  const old = new Database(path);
  old.exec(SCHEMA);
  old.exec(`INSERT INTO households VALUES (1, 'Home', 'UTC', '2026-01-01');
    INSERT INTO users VALUES (1, 1, 1, 'Ana', 'ana@example.com', 'x:y', '2026-01-01');
    INSERT INTO password_resets VALUES ('hash', 1, '2027-01-01');
    INSERT INTO recipes VALUES (1, 1, 'Soup')`);
  old.pragma('user_version = 1');
  old.close();

  for (let i = 0; i < 2; i++) { // opening again changes nothing
    const db = openDb(path);
    expect(db.prepare('SELECT name, email_confirmed_at FROM users').all()).toEqual([{ name: 'Ana', email_confirmed_at: '2026-01-01' }]);
    expect(db.prepare('SELECT title FROM recipes').pluck().all()).toEqual(['Soup']);
    expect(db.prepare('SELECT emailed FROM password_resets').pluck().all()).toEqual([0]);
    db.close();
  }
});
