# BallotWatch production standby

## Status

These files are for review. Do not apply the initialization SQL to an existing staging or production database. Creating or committing these files does not change a database.

## Files

- `0000_initial_schema.sql` is a full-schema initialization snapshot generated offline from `src/db/schema.ts` using Drizzle Kit. Compare it with the actual target schema before use and regenerate it after schema changes.
- This README records cutover checks.

## Before cutover

1. Run the required tests and review the current schema and migration history.
2. Confirm the intended database and environment. Take and verify a backup.
3. Prepare and review an incremental migration for an existing database or a current initializer for a new database. The mobile authentication migration alone is not a full initializer.
4. Test the migration and rollback or restore procedure on an isolated copy.
5. Set `DATABASE_URL` and other secrets through the hosting provider's secret settings. Never commit credentials.
6. Obtain the required release approvals and run the reviewed migration through the approved process.
7. Verify application health, permissions, audit records and representative workflows before opening access.

## Configuration

Use the environment-based `drizzle.config.ts`. Set the connection string for the intended branch in the server environment. Configure private object storage, MFA encryption keys and operational backups before release. A Git push does not perform a database migration.
