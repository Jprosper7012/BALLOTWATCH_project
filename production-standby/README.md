# BallotWatch production standby files

## Status

**Prepared for review only. Do not apply these files to staging or production yet.**

These files are standby artifacts for a later, separately approved production cutover. Creating or pushing them to Git does not modify a database. A database changes only when a migration, schema command, or SQL script is executed with a connection string.

## Files

- `0000_initial_schema.sql` — complete PostgreSQL schema SQL generated from the current `src/db/schema.ts` using Drizzle Kit 0.31.10.
- `README.md` — this production preparation and cutover checklist.

The SQL file is a full schema initialization artifact, not the already-applied additive correction migration. Review it against the actual production schema before any use.

## Before production cutover

1. Confirm frontend/backend integration is complete and the required test suites pass.
2. Confirm the production Neon branch and database are the intended target.
3. Review the complete schema initialization/migration against the current production schema.
4. Do not use only `BallotWatch-correction-supersession.sql` to initialize a fresh production database; that additive migration was already applied and is not a complete initializer.
5. Take a verified production backup.
6. Document and test the rollback procedure.
7. Set the production `DATABASE_URL` in the hosting provider's secret/environment settings. Never commit `.env.local` or real credentials.
8. Obtain the required architecture, testing, and founder approvals.

## Environment configuration

At the approved cutover, set the production branch connection string as `DATABASE_URL` in the hosting environment or secret manager.

- Use the production Neon branch connection string for production.
- Use the staging Neon branch connection string only for staging work.
- Use the environment-based `drizzle.config.ts`, not the hard-coded localhost `drizzle.config.json`, for Neon.
- Do not paste or commit real connection strings.

## Execution and verification — later, only after approval

1. Reconfirm the target host and database before executing anything.
2. Apply the reviewed schema initialization/migration using the approved database process.
3. Verify tables, indexes, seed/configuration needs, and application health.
4. Run the approved smoke tests and integration checks.
5. If anything fails, follow the documented rollback plan.

## Important production checks

- The root layout calls `ensureSeeded()`. On an empty production database, simulated demonstration data could be inserted unless seeding is disabled or explicitly controlled for production.
- Production authentication, RBAC, MFA, real document storage/OCR, and deployment remain separate release work.
- A Git push is not a production database migration or production cutover.
