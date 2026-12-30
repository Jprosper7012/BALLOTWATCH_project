# Implementation plan

## Review

The App Router used a client-controlled role cookie and a privileged default. Mutation routes accepted actor fields and wrote audit records after the action. The users table already provides UUIDs and geographic assignments. Result submissions and reviews already have user ID columns.

## Design

Use Argon2id password hashes, encrypted TOTP secrets, single-use recovery codes and opaque database sessions. Enforce MFA on every login. Load current account status and role for each request. Apply a central permission policy and geographic or polling-unit assignment checks. Serialize security audit events in the same transaction as sensitive changes.

## Changes and sequence

1. Add the security tables and users.ward_id with migrations/001.sql. Keep existing submission and reviewer IDs.
2. Add shared validation, session lookup, MFA, authorization, scope and audit modules in auth-security.
3. Replace the session, submission, verification, incident, report, export and assistant API boundaries. Use src/proxy.ts for page access and src/lib/data.ts for scoped reads.
4. Connect the login page, root layout, navigation and existing forms to the server session. Remove role switching and client actor fields.
5. Add operator provisioning, account controls, audit verification, unit tests, live API tests and browser tests. Verify against a disposable PostgreSQL database.
