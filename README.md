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

Open http://localhost:5173. Your data is saved in `data/alfred.db`.

## Put it online

Alfred is one Node server and one SQLite file. Use a host that runs a long-lived process **with a persistent disk**; on hosts that wipe the disk at each deploy, you would lose your data. Run a single copy of the server.

With Docker:

```bash
docker build -t alfred .
```

```bash
docker run -d --name alfred --restart unless-stopped -p 3000:3000 -v alfred-data:/data alfred
```

Without Docker:

```bash
npm ci && npm run build && npm start
```

Put it behind HTTPS (most hosts do this for you). In production, sign-in works only over HTTPS or on `localhost`, unless you set `COOKIE_SECURE=false`.

| Setting | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` in production | Address to listen on |
| `DATABASE_PATH` | `data/alfred.db` (`/data/alfred.db` in Docker) | Where the data lives |
| `TRUST_PROXY` | `0` | Number of proxies in front of the app. Set to `1` behind a typical host or HTTPS proxy, so that sign-in limits apply per visitor. Leave at `0` if the app is reached directly. |
| `COOKIE_SECURE` | `true` in production | Set to `false` only for plain `http://` on a home network you trust |

Anyone who can open the site can create an account and their own household. They can't see yours without an invite.

## Forgotten passwords

Alfred doesn't send email. The household owner can create a reset link for a member on the Household page. For an owner, run this on the server:

```bash
npm run reset-link -- owner@example.com https://your-site.example
```

In Docker:

```bash
docker exec alfred node dist/server/reset-link.js owner@example.com https://your-site.example
```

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
