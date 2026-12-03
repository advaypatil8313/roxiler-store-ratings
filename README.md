# Store Ratings

Users rate stores, owners see their ratings, and admins manage users and stores.

## Run locally

Use Node.js 24, npm 11+, and Docker Compose or local PostgreSQL.

```sh
npm ci
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

In PowerShell, use `Copy-Item .env.example .env`. Put the generated value in `JWT_SECRET`. Set `POSTGRES_PASSWORD` and match it in `DATABASE_URL`. If PostgreSQL is already running, set `DATABASE_URL` for that database and skip Docker Compose.

```sh
docker compose up -d --wait db
npm run db:generate
npm run db:migrate
npm run db:seed
```

Run `npm run dev:backend` and `npm run dev:frontend` in separate terminals. Open [localhost:5173](http://127.0.0.1:5173).

Demo accounts use `RoxilerDev!2026`: `admin@roxiler.example.test`, `aarav@roxiler.example.test`, and `raghav@roxiler.example.test`.
