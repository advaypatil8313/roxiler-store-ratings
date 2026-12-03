# Store Ratings

Store Ratings is a role-based web application for rating registered stores on a scale of 1 to 5. It uses one sign-in flow and gives each role a separate workspace.

## Features by role

- **Administrator** — view user, store, and rating totals. Create accounts and stores, assign store owners, filter and sort listings, and inspect user details and owner ratings.
- **Normal user** — register, search the store directory, see personal and overall ratings, and submit or revise a score.
- **Store owner** — view the assigned store's average rating and reviewer list.

All roles can change their password and sign out.

## Stack and architecture

The npm monorepo contains a React 19, Vite 8, React Router 7, and Tailwind CSS 4 frontend in `frontend/`. The Express 5 API in `backend/` uses Prisma 7 with PostgreSQL 17. Zod validates inputs, bcrypt hashes passwords, and JWT sessions use HttpOnly cookies. Tests use Vitest, Supertest, and Playwright.

A user can own at most one store, and stores may remain unassigned. A rating belongs to one user and one store. PostgreSQL enforces one rating per user-store pair and scores from 1 through 5. The API computes store averages from current ratings.

## Local setup

Use Node.js 24, npm 11 or newer, and either Docker Compose or a PostgreSQL installation. Run commands from the repository root.

```sh
npm ci
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

In PowerShell use `Copy-Item .env.example .env` in place of `cp`. Put the generated value in `JWT_SECRET` in the ignored `.env`.

| Variable                                            | Local configuration                                                                                |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                      | PostgreSQL connection string. URL-encode the password if it contains reserved characters.          |
| `JWT_SECRET`                                        | Random signing secret of at least 32 bytes.                                                        |
| `FRONTEND_ORIGIN`                                   | Exact frontend origin, normally `http://127.0.0.1:5173`, without a trailing slash.                 |
| `VITE_API_URL`                                      | Browser-visible API origin, normally `http://127.0.0.1:3000`. Leave empty for same-origin hosting. |
| `HOST`, `PORT`                                      | API bind address and port. Defaults are `127.0.0.1` and `3000`.                                    |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Local Docker Compose database settings. Match the credentials and database in `DATABASE_URL`.      |

### PostgreSQL with Docker Compose

Set `POSTGRES_PASSWORD` to a local password and update the password in `DATABASE_URL`. Compose binds PostgreSQL to `127.0.0.1:5432`.

```sh
docker compose up -d --wait db
```

### Existing PostgreSQL installation

Point `DATABASE_URL` at an existing database and its owner, or create a dedicated role and database. For example, run `psql -U postgres -d postgres` and enter the following.

```sql
CREATE ROLE roxiler LOGIN;
\password roxiler
CREATE DATABASE roxiler_store_ratings OWNER roxiler;
\q
```

With those names, use `postgresql://roxiler:YOUR_URL_ENCODED_PASSWORD@127.0.0.1:5432/roxiler_store_ratings` as `DATABASE_URL`. The existing-server setup does not use the Compose variables.

### Migrate, seed, and start

```sh
npm run db:generate
npm run db:migrate
npm run db:seed
```

Run the two development servers in separate terminals.

```sh
npm run dev:backend
```

```sh
npm run dev:frontend
```

Open [Store Ratings](http://127.0.0.1:5173). The backend health route is available at [/api/health](http://127.0.0.1:3000/api/health).

### Development-only demo accounts

The demo accounts below use `RoxilerDev!2026`. The seed stores bcrypt hashes and is disabled in production.

| Role          | Demo email                    |
| ------------- | ----------------------------- |
| Administrator | `admin@roxiler.example.test`  |
| Normal user   | `aarav@roxiler.example.test`  |
| Store owner   | `raghav@roxiler.example.test` |

## Tests

```sh
npx playwright install chromium
npm test
npm run db:test
npm run test:frontend
npm run test:frontend:live
npm run lint
npm run format:check
npm run db:validate
npm audit
```

Database tests need a migrated PostgreSQL database. The live browser suite needs the seeded local database and starts both application servers, so leave ports 3000 and 5173 free.

## Production build

```sh
npm run build
npm start
```

Serve `frontend/dist/` from a static host with an `index.html` fallback for browser routes. For same-origin hosting, build with `VITE_API_URL` empty and forward `/api` to Express. Deploy the API with `NODE_ENV=production`, a production `DATABASE_URL`, a new signing secret, and the exact HTTPS `FRONTEND_ORIGIN`.

## Known limitations

- Logout clears the browser cookie. A separately copied session token can remain valid until expiry or another invalidation event. Changing the password invalidates earlier sessions.
- Request throttling is local to one API process and uses the connection IP.
- Wide tables scroll horizontally on small screens.

See [ASSIGNMENT.md](ASSIGNMENT.md), [REQUIREMENTS.md](REQUIREMENTS.md), and [AUDIT.md](AUDIT.md) for the supplied brief, implementation evidence, and security review.

## Screenshots

The screenshots use synthetic local demo data.

| Administrator dashboard                                                                               | Normal-user store directory                                                                                                        | Store owner dashboard                                                                                                     |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [![Administrator totals](docs/screenshots/admin-dashboard.png)](docs/screenshots/admin-dashboard.png) | [![Store directory with Rate and Edit rating actions](docs/screenshots/store-directory.png)](docs/screenshots/store-directory.png) | [![Store owner rating summary and reviewers](docs/screenshots/owner-dashboard.png)](docs/screenshots/owner-dashboard.png) |

[Login](docs/screenshots/login.png) · [User management](docs/screenshots/user-management.png)
