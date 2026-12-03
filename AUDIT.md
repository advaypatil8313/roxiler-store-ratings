# Phase 7 engineering audit

Reviewed the Express API, PostgreSQL schema and SQL migration, React workspaces, configuration, and test coverage. Phase 8 received the authoritative user-supplied assignment transcription and verified each entry against the implementation. See [ASSIGNMENT.md](ASSIGNMENT.md) and [REQUIREMENTS.md](REQUIREMENTS.md).

## Findings by severity

| Severity        | Finding                                                                                                                                                                                               | Disposition                                                                                                                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Critical / High | No findings at these severities in the reviewed application paths.                                                                                                                                    | The review covers the repository and the local runtime.                                                                                                                                          |
| Medium          | Logout clears the browser cookie but does not revoke a separately copied token. A copied administrator token can retain administrator access until its one-hour expiry or another invalidation event. | Confirmed and retained for this assessment.                                                                                                                                                      |
| Low             | Distinct malformed Unicode password strings could collapse to the same UTF-8 value before bcrypt.                                                                                                     | Backend and browser text validation reject malformed Unicode.                                                                                                                                    |
| Low             | A root `.env` with `NODE_ENV=development` caused the nominal frontend production build to include the React development runtime.                                                                      | The frontend production build sets its mode before Vite loads shared environment files.                                                                                                          |
| Low             | If a dataset shrank between requests, the pagination range could claim a row was visible on an empty page.                                                                                            | The table now distinguishes zero matches from an empty page with a nonzero total. Previous-page navigation remains available.                                                                    |
| Low             | Unfocused form borders measured 1.75:1 against white.                                                                                                                                                 | Updated the input boundary to 3.39:1 against white and 3.24:1 against the off-white canvas. [W3C non-text contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) |

## Security review

- The API reloads account and role from PostgreSQL on protected requests. The admin API requires `ADMIN`, self-service registration fixes the role to `USER`, and ratings derive the reviewer from the session. Owner queries bind the authenticated owner ID and never take a caller-selected store ID.
- SQL templates bind filter text, UUIDs, scores, and pagination inputs. Sort fragments come from fixed maps behind strict schemas. Names and addresses render as React text. Browser tests verify that content resembling markup is displayed literally.
- Credentialed CORS matches the configured frontend origin exactly. Unsafe methods reject missing or mismatched origins, including rating writes. Cookies are HttpOnly and SameSite=Lax, and production uses Secure. JWT verification checks the algorithm, issuer, audience, expiration, and current password revision.
- Bcrypt uses cost 12. New passwords are limited to 16 well-formed Unicode code points, or at most 64 UTF-8 bytes. Current-password and sign-in validation reject input longer than bcrypt's 72-byte limit. Authenticated password changes compare and replace the original hash atomically and invalidate all previous sessions. Existing hashes cannot reveal whether an account previously used malformed Unicode. Reset any known affected account.
- Login and signup rate limits are per connection IP and per process. They reset on restart and do not coordinate across instances. Behind a reverse proxy, the direct connection IP may represent multiple clients. Shared edge limits and an explicit trust model would be needed for that deployment.
- Password hashes and tokens are excluded from JSON responses. Reviewer email is included for the authorized owner as specified. Server error bodies and routine logs do not include credentials, tokens, stack traces, or raw request bodies. Demo seed credentials are intentionally public, and the seed rejects production mode.

### Logout decision

Browser logout behavior and replay of a previously copied token were both verified in the isolated environment. This is a **medium** residual risk because it can affect a privileged session, although it requires prior possession of the bearer token and the remaining validity window is at most one hour. Password changes, account deletion, and signing-key rotation invalidate earlier tokens. Durable per-token revocation would be appropriate if a deployed system requires server-side logout. An in-memory denylist would lose revocations on restart and across instances. An account-wide logout change would affect all devices. Neither change is justified for the documented browser logout behavior in this assessment.

## Database review

- Users, stores, and ratings are normalized. Foreign keys enforce ownership and rating relationships. Deleting an owner clears store ownership, and deleting a user or store cascades to its ratings. PostgreSQL enforces case-normalized account email uniqueness, one optional store per owner, one score per user-store pair, and the 1–5 score check.
- Unique and supporting B-tree indexes cover identity, relationships, user role/name, store name, and store-side ratings. Leading-wildcard case-insensitive searches can scan rows. No large-dataset or production load benchmark was performed.
- Rating upserts use the composite key and serialize writes per store. Count and average are computed from persisted scores, and aggregate sorting happens before pagination. Integration tests cover concurrent writes, score changes with the same count, empty ratings, and cross-owner isolation.
- Prisma deployed the checked-in migration on an empty isolated database. Migration status was current and the schema diff was empty. The first seed inserted 9 accounts, 5 stores, and 15 ratings. The second inserted zero rows. A full row fingerprint, including seeded hashes, stayed identical.

## Verification evidence

| Check             | Result                                                                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clean environment | Locked `npm ci`, fresh environment configuration, Prisma client generation and validation, migration deployment, seed, and connectivity passed in a temporary checkout against a separate PostgreSQL 17 container. |
| Backend           | 84 tests passed, including name, address and password boundaries, Unicode handling, duplicate email, access control, CSRF, JWT expiry, rating concurrency, and global sorting.                                     |
| Frontend          | 13 isolated browser tests and 2 live PostgreSQL browser tests passed. Added coverage for network retry, repeated submit prevention, late responses, literal rendering, and pages emptied by a data change.         |
| Checks            | Production build, ESLint, and Prettier passed. npm audit reported zero known advisories for the installed lockfile.                                                                                                |
| Data integrity    | Tests restored the isolated seed snapshot. The development database was excluded from audit migrations, seeds, and test writes.                                                                                    |

## Visual and accessibility notes

Inspected the actual administrator, normal-user, and owner dashboards at 1366 × 850 and 390 × 844 in Chrome. The restrained hierarchy, wrapping of long values, sticky row actions, keyboard dialogs, focus indication, and field-specific feedback were preserved. On phones, secondary table columns still require horizontal scrolling. The scroll hint is visible. Screenshots are under `frontend/test-results/phase7`. This was a targeted visual and keyboard review rather than a comprehensive accessibility certification.

The isolated production JavaScript bundle went from 605 kB to 373 kB after separating the build mode from the development API environment. The final bundle excluded the React development runtime and the isolated database and JWT secret values. A separate Git candidate-file scan found no configured development secret values and confirmed that environment files, generated clients, dependencies, builds, and screenshots are ignored. npm 11 emitted install-script notices for Prisma and bcrypt. Client generation and bcrypt tests passed with the installed dependencies.

## Submission readiness

The implementation passed the engineering checks and covers the authoritative transcription supplied in Phase 8. No functional gaps were confirmed in the final requirements review. The logout and deployment limitations above remain applicable. See [README.md](README.md) for the reproducible setup and [PROGRESS.md](PROGRESS.md) for the final verification and local submission status.
