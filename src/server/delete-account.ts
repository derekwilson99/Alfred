import { createInterface } from 'node:readline/promises';
import { normalizeEmail } from './auth';
import { fail, openForCommand } from './command';

const email = process.argv[2];
if (!email) fail('Usage: npm run delete-account -- <email>');
const { db } = openForCommand();

const find = () => {
  const user = db.prepare(`SELECT u.id, u.name, u.email, u.is_owner, u.household_id, h.name AS household,
      (SELECT COUNT(*) FROM users WHERE household_id = u.household_id AND id <> u.id) AS others
    FROM users u LEFT JOIN households h ON h.id = u.household_id WHERE u.email = ?`).get(normalizeEmail(email)) as
    { id: number; name: string; email: string; is_owner: number; household_id: number | null; household: string | null; others: number } | undefined;
  if (!user) fail('No account has that email.');
  if (user.household_id !== null && user.is_owner && user.others) {
    fail(`${user.name} owns ${user.household}, which has other members. Remove them on the Household page first.`);
  }
  return user;
};

const user = find();
const takesHousehold = user.household_id !== null && user.others === 0;
console.log(`This deletes the account of ${user.name} (${user.email}).`);
if (takesHousehold) {
  const count = (table: string, one: string) => {
    const n = db.prepare(`SELECT COUNT(*) FROM ${table} WHERE household_id = ?`).pluck().get(user.household_id) as number;
    return `${n} ${one}${n === 1 ? '' : 's'}`;
  };
  console.log(`Nobody else is in ${user.household}, so it goes too, with ${count('chores', 'chore')}, ${count('meals', 'meal')}, ${count('recipes', 'recipe')} and its grocery list.`);
} else if (user.household) {
  console.log(`${user.household} and everything in it stay.`);
}

const prompt = createInterface({ input: process.stdin, output: process.stdout });
const answer = await prompt.question('This can\'t be undone. Delete? (yes/no) ');
prompt.close();
if (!/^y(es)?$/i.test(answer.trim())) {
  console.log('Nothing was deleted.');
  process.exit(0);
}

db.transaction(() => {
  // Someone may have joined, or left, while the question was waiting.
  const now = find();
  if ((now.household_id !== null && now.others === 0) !== takesHousehold || now.id !== user.id) fail('The household changed in the meantime. Nothing was deleted; run this again.');
  if (takesHousehold) db.prepare('DELETE FROM households WHERE id = ?').run(user.household_id);
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
}).immediate();
console.log('Deleted.');
