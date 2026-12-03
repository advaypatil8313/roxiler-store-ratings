# Roxiler Store Ratings

This repository is the foundation for the Roxiler Systems FullStack Intern Coding Challenge, a full-stack application for rating stores. Phase 0 establishes the toolchain, API liveness, and database connectivity. Phase 1 defines the database schema, migration, and development fixtures. Phase 2 adds authentication and reusable role authorization.

## Architecture

- Use private npm workspaces in `frontend/` and `backend/` with a shared lockfile. Target Node.js 24 LTS and npm 11.
- Use React, Vite, Tailwind CSS, JavaScript, and React Router for the web application.
- Use Express with JavaScript ES modules for the API. Keep app creation separate from the listening process so Supertest can test routes directly. `GET /api/health` reports process liveness as `{"status":"ok"}`.
- Use PostgreSQL through Prisma ORM 7 and its PostgreSQL driver adapter. Generate the Prisma client from `backend/prisma/schema.prisma`. Node.js runs the generated TypeScript through built-in type stripping. Run a separate `SELECT 1` check to verify database access.
- Keep a scoped npm override for Prisma's CLI configuration dependency on Effect until Prisma adopts a patched version for CVE-2026-121707.
- Use Zod for environment and request validation, bcrypt for password hashing, and JSON Web Tokens for signed browser sessions.
- Use Vitest and Supertest for backend tests, ESLint for code checks, and Prettier for formatting.

## Database schema

All three models use database-generated UUID primary keys and millisecond-precision `timestamptz` columns for creation and update times. PostgreSQL supplies creation times, and Prisma maintains update times.

| Model    | Fields and relationships                                                                                                                                                                                                                                    |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`   | `id`, `name` (20–60 characters), `email` (254 max), `passwordHash` (255 max), `address` (400 max), `role` (`ADMIN`, `USER`, or `STORE_OWNER`, default `USER`), `createdAt`, `updatedAt`.                                                                    |
| `Store`  | `id`, `name` (120 max), `email` (254 max), `address` (400 max), optional `ownerId` referencing `User`, `createdAt`, `updatedAt`. A user can own at most one store. Administrator authorization and owner-role validation belong to the assignment workflow. |
| `Rating` | `id`, `userId` referencing `User`, `storeId` referencing `Store`, `score` as a small integer from 1 to 5, `createdAt`, `updatedAt`. Each user can rate a store once.                                                                                        |

- A PostgreSQL trigger trims and lowercases user emails on insert or update before the unique index checks them. Normalize emails the same way before lookup.
- PostgreSQL clears `Store.ownerId` when the owner is deleted. Deleting a user or store cascades to its ratings, and changes to referenced keys cascade to the foreign keys.
- The unique indexes cover `User.email`, `Store.ownerId`, and `Rating(userId, storeId)`. Additional indexes cover `User.name`, `User(role, name)`, `Store.name`, and `Rating.storeId` for sorting, role filtering, and store-based rating queries.
- Compute store averages with Prisma `_avg.score` over current ratings. The result is `null` when a store has zero ratings.
- Keep migrations under `backend/prisma/migrations`. The initial migration owns the email trigger and PostgreSQL checks for the rating score and minimum trimmed user name length.

## Authentication API

| Endpoint                   | Request and success response                                                                                                                                            |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/signup`    | Takes `name`, `email`, `address`, and `password`. Returns HTTP 201 and `{ data: { user } }`. Call login to start a session. An optional role must be `USER`.            |
| `POST /api/auth/login`     | Takes `email` and `password` for any role. Returns HTTP 200 and `{ data: { user } }`, and sets the session cookie.                                                      |
| `GET /api/auth/me`         | Requires a valid session. Returns HTTP 200 and `{ data: { user } }`.                                                                                                    |
| `PATCH /api/auth/password` | Requires a valid session and takes `currentPassword` and `newPassword`. Returns HTTP 200 and `{ data: null }`, clears the cookie, and invalidates all earlier sessions. |
| `POST /api/auth/logout`    | Clears the browser cookie and returns HTTP 200 and `{ data: null }`, including when the cookie has already expired or been cleared.                                     |

The public user includes `id`, `name`, `email`, `address`, `role`, `createdAt`, and `updatedAt`. Errors use `{ error: { code, message, details? } }`. Validation failures return 400, invalid credentials and sessions return 401, disallowed origins and insufficient roles return 403, duplicate signup returns 409, and rate limits return 429. Password hashes and JWTs are excluded from the response body.

- Signup trims names to the 20–60 character range, normalizes email, and requires a trimmed address up to 400 characters. New passwords require 8–16 characters, an uppercase letter, and a punctuation or symbol character. Bcrypt uses cost 12. The PostgreSQL unique index resolves concurrent signups.
- Sessions use HS256 JWTs with a one-hour lifetime, fixed issuer and audience, and an `HttpOnly`, `SameSite=Lax` cookie scoped to `/api`. Production cookies also use `Secure`. Serve the browser app and API on the same site when using these cookies.
- Authentication reloads the user from PostgreSQL on each protected request, and the role guard checks that current database role. Missing, invalid, expired, or revoked sessions return 401. An authenticated account whose role is outside the allowlist receives 403.
- Each session includes an opaque HMAC derived from the current bcrypt hash. Password changes atomically replace the original hash, and subsequent requests reject tokens bound to the previous one. Users must sign in again after a password change. Logout clears only the browser cookie. A copied token remains valid until expiration, a password change, account deletion, or signing-secret rotation.
- Credentialed CORS allows only `FRONTEND_ORIGIN`. Unsafe API methods require the same exact `Origin` header for CSRF protection. Cross-origin browser calls from the configured frontend must use `credentials: 'include'`.
- The API limits signup to 5 attempts and login to 10 attempts per client IP per 15 minutes. Counters are local to the server process and use the direct connection IP.

## Administrator API

All endpoints require an authenticated account with the current PostgreSQL role `ADMIN`. Missing or invalid sessions return 401, other roles return 403, and writes require the configured browser origin. Responses use the existing `{ data: ... }` and `{ error: ... }` envelopes.

| Endpoint                            | Request and success response                                                                                                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/admin/stats`              | Returns `{ totalUsers, totalStores, totalRatings }` from PostgreSQL. User counts include all roles.                                                                                                                                  |
| `POST /api/admin/users`             | Takes `name`, `email`, `address`, `password`, and a required `role` of `ADMIN`, `USER`, or `STORE_OWNER`. Returns HTTP 201 and `{ user }`.                                                                                           |
| `GET /api/admin/users`              | Returns `{ users, pagination }`. Each row includes `id`, `name`, `email`, `address`, and `role`.                                                                                                                                     |
| `GET /api/admin/users/:id`          | Returns `{ user }` with public details. For a store owner, `store` contains `id`, `name`, `email`, `address`, `ownerId`, and `averageRating`. An unassigned owner has `store: null`, and an unrated store has `averageRating: null`. |
| `POST /api/admin/stores`            | Takes `name`, `email`, `address`, and optional `ownerId` as a UUID or `null`. Returns HTTP 201 and `{ store }` with the store fields and ID.                                                                                         |
| `GET /api/admin/stores`             | Returns `{ stores, pagination }`. Each row includes `id`, `name`, `email`, `address`, `averageRating`, and `ratingCount`.                                                                                                            |
| `PATCH /api/admin/stores/:id/owner` | Takes `{ ownerId }`. A UUID assigns or replaces the owner. `null` clears the assignment. Returns `{ store }`.                                                                                                                        |

- Both lists accept `name`, `email`, and `address` as case-insensitive literal substring filters. The user list also accepts an exact `role`. Filters combine with AND.
- Both lists accept `sortBy` as `name`, `email`, or `address`. Users additionally support `role`, and stores support `averageRating`. Roles sort by label. `sortOrder` accepts `asc` or `desc`. The default is `name` ascending, and ID ascending breaks ties. Unrated stores sort last in both rating directions.
- `page` defaults to 1 and accepts 1–10,000. `pageSize` defaults to 20 and accepts 1–100. `pagination` includes `page`, `pageSize`, and the total filtered record count, including on empty pages.
- PostgreSQL computes rating averages and counts and sorts the full filtered result before pagination. List queries bind filter and pagination values and use fixed sort expressions.
- User creation reuses signup validation and hashing. Store creation uses the same profile rules for names, email, and address. Password hashes are excluded from responses. Invalid input or an ineligible owner role returns 400, missing records return 404, and duplicate user email or ownership returns 409.
- Store mutations validate and lock the proposed owner row in the same transaction as the write. The unique owner index resolves competing assignments.

## Normal user and store owner APIs

Normal user routes require the current PostgreSQL role `USER`. Owner routes require `STORE_OWNER` and resolve ownership from the signed session. Both use the existing response envelopes, role checks, and pagination conventions.

| Endpoint                          | Request and success response                                                                                                                                                                                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/user/stores`            | Returns `{ stores, pagination }`. Each row includes `id`, `name`, `address`, `averageRating`, `ratingCount`, and the caller's `submittedRating`. A missing average or personal score is `null`.                                                                   |
| `PUT /api/user/stores/:id/rating` | Takes `{ score }` as an integer from 1 through 5. Returns HTTP 200 and `{ rating, store }` for both a new and revised score. `rating` includes `id`, `storeId`, `score`, `createdAt`, and `updatedAt`. `store` includes `id`, `averageRating`, and `ratingCount`. |
| `GET /api/owner/dashboard`        | Returns `{ store }` with `id`, `name`, `email`, `address`, `averageRating`, and `ratingCount`. Unassigned owners receive `store: null`. An unrated store has a null average and a count of zero.                                                                  |
| `GET /api/owner/ratings`          | Returns `{ ratings, pagination }`. Each row includes the rating ID, reviewer name and email, score, and creation and update timestamps. Unassigned owners and owners of unrated stores receive an empty list with total zero.                                     |

- The normal-user list accepts literal case-insensitive `name` and `address` filters, combined with AND. It accepts `sortBy=name|address|averageRating` and `sortOrder=asc|desc`, with name ascending as the default. Ranges remain 1–10,000 for `page` and 1–100 for `pageSize`, defaulting to 1 and 20. PostgreSQL sorts the full filtered result before pagination. Unrated stores sort last in either direction, with ID as the tie breaker.
- Reviewers accept `sortBy=name|email|score|createdAt` and both sort directions. The default is newest submission first. Reviewer rows and counts come exclusively from the current owner's assigned store, and the endpoint accepts no caller-supplied store ID.
- Rating writes require the configured browser origin. Invalid IDs and scores return 400, and a missing store returns 404. The authenticated user ID is the only identity used for the write. A PostgreSQL upsert uses the existing user-store unique key. A per-store row lock serializes rating mutations so each response reports the aggregate after its own write and any preceding committed rating updates.

### Backend requirements review

The backend supplies shared authentication, administrator management and totals, user store search and rating submission or revision, and the owner dashboard and reviewer list. The role filter applies to user records. The completed browser pages use those endpoints. [Authoritative assignment transcription](ASSIGNMENT.md)

## Frontend design

- Use Inter typography, neutral surfaces, and a restrained accent color.
- Use compact layouts, clear hierarchy, and clean tables. Keep actions and status messages easy to find.
- Meet accessibility needs with semantic markup, keyboard navigation, visible focus, and sufficient contrast.
- Avoid gradients, glassmorphism, heavily rounded cards, decorative graphics, and generic dashboard styling.

## Frontend foundation

The browser application is named Store Ratings. Source code is organized into routes and pages, layouts, reusable controls, auth state, API services, and form hooks. The design uses an off-white canvas, white surfaces, slate text, subtle borders, muted blue focus and action states, and 5–6px radii. The font stack prefers locally available Inter and uses system sans-serif otherwise.

| Route                           | Access and purpose                                                                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `/login`                        | Shared sign-in for guests. Authenticated users go to their own workspace.                             |
| `/register`                     | Public normal-user registration. Successful registration pre-fills the email on the sign-in page.     |
| `/admin`                        | Administrator overview with live user, store, and rating totals.                                      |
| `/admin/users`, `/admin/stores` | Administrator user and store management.                                                              |
| `/user`                         | Normal-user store directory with personal ratings and rating forms.                                   |
| `/owner`                        | Assigned store summary and reviewer table.                                                            |
| `/account/password`             | Password change for any authenticated role. Success clears the client session and returns to sign-in. |

- The auth provider restores the session through `GET /api/auth/me` before rendering routed content. The API client uses credentialed requests and follows the backend envelopes. Protected-request 401 responses end the session; incorrect password responses stay on the form. The server role determines workspace navigation, and role mismatches redirect to the caller's allowed workspace.
- The frontend keeps session state in React memory. Credentials are submitted to the API, and the backend session cookie is HttpOnly. No credentials or JWTs are written to browser storage.
- The workspaces reuse button and field primitives, search and select controls, sortable headers, table containers, pagination, and star controls. Row actions and creation forms use native modal dialogs with keyboard dismissal and focus restoration.
- Set browser-visible `VITE_API_URL` in the root `.env` for a separate API origin and set backend `FRONTEND_ORIGIN` to the exact frontend origin. By default, development uses `http://127.0.0.1:3000` and production uses same-origin `/api`. Use static hosting with a fallback to `index.html` for browser routes. Keep signing secrets and database variables out of the `VITE_` environment namespace.

## Role-based dashboard frontend

- The administrator overview reads the dashboard totals. Users and stores use server-side filters, sorting, and pagination. User creation and store creation share the assignment validation rules. User details show assigned store information for owners. The owner picker searches a five-account page of `STORE_OWNER` records and checks only that page for assignments. Owners assigned elsewhere are disabled, and the API still resolves ownership conflicts when a selection becomes stale.
- The normal-user directory shows the overall rating, rating count, and the signed-in user's score. Users select a score with a keyboard-operable radio group and confirm the write in a dialog. After a successful write, the current filtered page reloads with recalculated ratings. One submission may be pending at a time.
- The store owner dashboard shows the assigned name, address, average, count, and a server-sorted reviewer table with submission and update timestamps. It distinguishes an unassigned owner from an assigned store with zero ratings.
- List requests are credentialed and abort when filters, sorting, pagination, or routes change. The previous result remains visible during same-page refreshes. Compact tables wrap long fields, scroll horizontally on phones, and keep row actions visible.
- Empty paginated results distinguish a missing page from a zero-result search. All shared profile and password forms reject malformed Unicode before submitting.

### Assignment coverage

The local requirements recorded in this document were used for the Phase 6 review. Shared sign-in, logout, normal-user registration, and password changes are available in the browser. Administrator counts, account and store creation, filtering, details, and owner management are connected to the admin API. Normal users can search stores, view both ratings, and submit or revise scores. Store owners can read their store's average and reviewer list. Sorting and pagination are available on the key listing fields. No functional gaps were identified against these recorded requirements.

## Local development

1. Run `npm ci` from the repository root.
2. Copy `.env.example` to `.env`. For Compose, replace the example password in `POSTGRES_PASSWORD` and `DATABASE_URL`. URL-encode special characters in the URL password. For an existing PostgreSQL server, set `DATABASE_URL` to that server instead.
3. If you need a local database, run `docker compose up -d --wait db`. Compose publishes port 5432 on loopback and preserves data in a named volume.
4. Run `npm run db:migrate` to apply the checked-in migrations, then run `npm run db:generate`, `npm run db:validate`, and `npm run db:check`.
5. Run `npm run db:seed` if you want the development fixtures. Re-running the seed fills missing fixtures without overwriting existing rows. The seed is disabled when `NODE_ENV=production`.
6. Set `FRONTEND_ORIGIN` to the exact browser origin and `JWT_SECRET` to a random signing secret of at least 32 bytes. Use an HTTPS frontend origin with `NODE_ENV=production`.
7. Run `npm run dev:frontend` and `npm run dev:backend` in separate terminals. Open the frontend at `http://127.0.0.1:5173/` and the API health endpoint at `http://127.0.0.1:3000/api/health`.

Run `npm test` for the API smoke test and `npm run db:test` for PostgreSQL schema, auth, and role-specific API integration tests. Database tests use `TEST_DATABASE_URL` when set and otherwise use `DATABASE_URL`. Point either at a migrated local database. Tests roll back fixture transactions or remove their own uniquely scoped fixtures when independent transactions are needed.

Run `npm run test:frontend` for Playwright auth and routing tests. Install Chromium with `npx playwright install chromium` or set `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome. The repeatable frontend suite mocks API responses. Live integration checks exercise the real backend separately.

Run `npm run test:frontend:live` with the local migrated, seeded PostgreSQL database. Playwright starts the API and Vite, creates uniquely scoped fixtures through the UI or API, removes those fixtures afterward, checks the development data snapshot, and captures dashboard screenshots under `frontend/test-results/phase6`.

Run `npm run build` for production frontend assets and `npm start` for the API without file watching. Keep credentials in ignored local files or deployment secrets. Set `HOST` and `PORT` explicitly when deploying the API to a platform that requires a particular bind address or port.

The frontend build selects production mode independently of the API's shared `NODE_ENV` setting. A development API environment can be used for local testing without bundling the React development runtime.

### Development-only login fixtures

All nine fixture accounts use the public demo password `RoxilerDev!2026`, stored as individual bcrypt hashes with cost 12. Use these credentials with the login endpoint against the development database.

| Role          | Email addresses                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Administrator | `admin@roxiler.example.test`                                                                                                                           |
| Users         | `aarav@roxiler.example.test`, `meera@roxiler.example.test`, `kabir@roxiler.example.test`, `ishita@roxiler.example.test`, `vivaan@roxiler.example.test` |
| Store owners  | `raghav@roxiler.example.test`, `nandini@roxiler.example.test`, `devendra@roxiler.example.test`                                                         |

## Independent review

[AUDIT.md](AUDIT.md) records the isolated build and database verification, confirmed findings, and remaining limitations. Phase 8 received the authoritative user-supplied transcription in [ASSIGNMENT.md](ASSIGNMENT.md). [REQUIREMENTS.md](REQUIREMENTS.md) maps that transcription to implementation and test evidence.
