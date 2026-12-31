# Alfred

A household management app: one shared calendar for chores and meals, recipes for what you cook at home, and a grocery list built from them.

- **Chores** are one-time, or repeat every so many days, weeks, months or years. Repeating chores fill the calendar ahead of time. The next date is counted from the day the chore is marked done.
- **Meals** are home cooked, with a recipe, or at a restaurant.
- **Recipes** hold ingredients and a procedure.
- **Groceries** collects ingredients from the meals and recipes you add, combining matching items.
- **Households** are private. The first person creates one and invites the others with a link.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or later.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. Your data is saved in `data/alfred.db`. Until you [set up email](#set-up-email), the link to confirm your account is printed in the terminal.

## Put it online

Alfred is one Node server and one SQLite file. Use a host that runs a long-lived process **with a persistent disk**; on hosts that wipe the disk at each deploy, you would lose your data. Run a single copy of the server.

First [set up email](#set-up-email), and set `APP_URL` in `.env` to the address people will use.

With Docker:

```bash
docker build -t alfred .
```

```bash
docker run -d --name alfred --restart unless-stopped --env-file .env -p 3000:3000 -v alfred-data:/data alfred
```

Without Docker:

```bash
npm ci && npm run build && npm start
```

Put it behind HTTPS (most hosts do this for you). In production, sign-in works only over HTTPS or on `localhost`, unless you set `COOKIE_SECURE=false`.

These go in `.env` or the environment:

| Setting | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` in production | Address to listen on |
| `DATABASE_PATH` | `data/alfred.db` (`/data/alfred.db` in Docker) | Where the data lives |
| `TRUST_PROXY` | `0` | Number of proxies in front of the app. Set to `1` behind a typical host or HTTPS proxy, so that sign-in limits apply per visitor. Leave at `0` if the app is reached directly. |
| `COOKIE_SECURE` | `true` in production | Set to `false` only for plain `http://` on a home network you trust |

Anyone who can open the site can create an account and their own household. They can't see yours without an invite.

## Set up email

Alfred emails a link to confirm each new account, and another when someone forgets their password. A new account can't be used until it's confirmed.

**Without email set up**, `npm run dev` prints the links in the terminal instead. In production, Alfred won't start until email is set up.

To send from a Gmail account:

1. In your [Google account](https://myaccount.google.com/security), turn on 2-Step Verification.
2. Create an [app password](https://myaccount.google.com/apppasswords). Google shows 16 letters; this is what Alfred uses, not your usual password.
3. In the Alfred folder, copy the example settings:

   ```bash
   cp .env.example .env
   ```

4. Open `.env` and fill in your Gmail address and the app password.
5. Restart Alfred. It should say "Email is set up". If something is wrong, it says what.

`.env` holds a password. Git ignores it; don't share it. Google may not offer app passwords on work, school or Advanced Protection accounts.

Any other email service works too, with its own SMTP settings:

| Setting | Default | Purpose |
| --- | --- | --- |
| `SMTP_HOST` | | Mail server, such as `smtp.gmail.com` |
| `SMTP_PORT` | `465` | Mail server port |
| `SMTP_USER`, `SMTP_PASSWORD` | | Sign-in for the mail server |
| `EMAIL_FROM` | `Alfred <SMTP_USER>` | Who emails come from |
| `APP_URL` | `http://localhost:5173` in development | Where people open Alfred. Links in emails start with this, so they only work where this address does: a `localhost` link opens only on the computer running Alfred. Required in production. |

## Forgotten passwords

People can use "Forgot your password?" on the sign-in page. The household owner can also create a reset link for a member on the Household page.

If email isn't working, make a link on the server:

```bash
npm run reset-link -- someone@example.com
```

In Docker:

```bash
docker exec alfred node dist/server/reset-link.js someone@example.com
```

## Delete an account

```bash
npm run delete-account -- someone@example.com
```

In Docker:

```bash
docker exec -it alfred node dist/server/delete-account.js someone@example.com
```

It says what will be deleted and asks first. If nobody else is in the person's household, the household and everything in it are deleted too.

## Back up

Copy the database with SQLite's own backup, which is safe while the app is running:

```bash
node -e "require('better-sqlite3')('data/alfred.db').backup('alfred-backup.db')"
```

To restore, stop the app, delete `alfred.db-wal` and `alfred.db-shm` if they exist, replace `alfred.db` with the backup, and start it again.

## Development

```bash
npm run typecheck && npm test
```

```bash
npx playwright install chromium && npm run e2e
```

- `src/shared`: date and grocery rules, used by both sides
- `src/server`: Fastify API and SQLite. To change the database, append to `MIGRATIONS` in `src/server/db.ts`.
- `src/client`: React interface
