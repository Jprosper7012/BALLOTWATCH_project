# Authentication and security

## Architecture

All accounts require a password and TOTP or a single-use recovery code. Argon2id hashes passwords. AES-256-GCM protects TOTP secrets. Recovery codes are stored as HMAC digests. Random session tokens are stored as SHA-256 digests and expire after eight hours. Cookies are HttpOnly and SameSite=Lax, with Secure and the __Host- prefix in production.

The server loads the active user and role on each request. permissions are defined in permissions.ts. State, LGA and ward roles are restricted to their assigned areas. Field agents require active polling-unit assignments. Review checks the stored submitter ID and denies self-review or missing submitter IDs.

## Setup

1. Install Node 20.19 or newer and run `npm ci`.
2. Copy .env.example to .env.local. Set DATABASE_URL to your PostgreSQL database, BW_APP_ORIGIN to the exact application origin and BW_SECURITY_KEY to 32 random bytes encoded as 64 hexadecimal characters. Generate the key with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Store it securely and retain a protected backup.
3. Run `npx drizzle-kit push --config drizzle.config.ts` for a local database. For a managed database, review the schema changes before applying them. Apply auth-security/migrations/001.sql with psql against the same database.
4. In a private terminal, run `node --env-file=.env.local auth-security/provision.mjs --create super_administrator` to create a local administrator. Omit --create to provision an existing active account. The password prompt is visible in the terminal. The command displays an authenticator URI and recovery codes once. Enroll the URI and store the codes securely. Avoid shared or recorded terminals.
5. Run `npm run dev` and visit /login. Production requires HTTPS. Scoped accounts must first be created with the appropriate state, LGA and ward IDs through trusted administration. Field accounts also need active agent_assignments rows.

Existing demo accounts have no usable credentials until provisioned. Development can seed simulated data. Production does not seed it.

## Integration

- auth.ts and security.ts implement credential checks, TOTP challenges, session handling and audit writes.
- policy.ts, scope.ts, scoped-data.ts and guard.ts enforce validation, permissions and scope.
- The session API replaces role switching. The Next proxy gates pages and the root layout reads the session.
- Submission, review, incident and report routes derive actors from the session and write required audit events in the action transaction.
- Export and assistant routes require authorization. Sensitive exports have additional permissions.
- The app shell and forms use the authenticated role and omit client identity fields. The data loader filters scoped records.
- drizzle.config.ts reads DATABASE_URL instead of using the previous fixed connection string.

## Operator controls

Run `node --env-file=.env.local auth-security/account.mjs suspend USER_UUID` to suspend an account and revoke its sessions. Use `revoke USER_UUID` to revoke sessions or `activate USER_UUID` to reactivate an account. These operations write an audit event in the same transaction. Operator events identify the trusted CLI as operator. Restrict database access and retain individual operator logs.

Run `node --env-file=.env.local auth-security/verify-audit.mjs` to verify the SHA-256 chain. Events are serialized with a PostgreSQL transaction advisory lock. The audit page and export show security events. Historical demo audit rows remain separate. Database administrators can rewrite the chain, so retain independent checkpoints and protected backups.

## Tests and dependencies

@node-rs/argon2 provides password hashing, otplib provides TOTP, zod validates input, Vitest runs unit tests and Playwright runs browser tests.

- `npm run typecheck`
- `npm run test:security`
- `npm run lint`
- `npx next build --webpack`
- `npm run test:browser` after starting the app. Set BW_TEST_ORIGIN if needed. The full login test needs BW_TEST_EMAIL, BW_TEST_PASSWORD and BW_TEST_TOTP_SECRET for a dedicated test account. Without them it is skipped. Install Chromium with `npx playwright install chromium --no-shell` or set BW_BROWSER_CHANNEL=msedge to use installed Edge.
- For live API tests, prepare a disposable local database named bw_security_test and start the app with matching DATABASE_URL, BW_SECURITY_KEY and BW_APP_ORIGIN. Set BW_LIVE_TEST=1 and run `node auth-security/tests/live.mjs`. Set BW_RUN_BROWSER=1 to include browser tests. The test creates synthetic accounts and audit records.

## Verification results

Typecheck and 18 unit tests passed. Lint passed. The webpack production build passed. Live API tests passed against an isolated PostgreSQL 19 instance, including forged roles, MFA login, self-review denial, account suspension, session expiry and revocation. The audit verifier validated seven events.

Playwright browser tests were attempted. Edge failed to launch in the Windows sandbox and Chromium downloads failed with network errors. Run the browser suite on a machine with a working browser installation. The default Turbopack build also encountered a Windows junction permission error in this sandbox.

## Limitations

Provisioning is operator controlled. Self-service enrollment and automatic key rotation are unavailable. Recovery and credential replacement require a trusted operator. Rate limiting is per normalized email and needs edge-level abuse protection. Production requires restricted database privileges, protected audit checkpoints and backups.

The demonstration field queue uses browser localStorage. It is keyed by account but is unencrypted. Do not use it for sensitive production data. Real document upload and secure offline storage remain separate work.


## Credential replacement

Run `node --env-file=.env.local auth-security/provision.mjs --replace` for an existing active account to replace its password, authenticator and recovery codes. This revokes all existing sessions in the same transaction. The operator must securely verify the account holder before issuing replacement credentials.

## Integrated files

- src/app/api/session/route.ts handles password and factor challenges and sign-out.
- src/app/api/submissions/route.ts stores the authenticated submitter and checks assignments.
- src/app/api/verification/route.ts checks reviewer permission, geographic scope and separation of duties.
- src/app/api/incidents/route.ts and reports/route.ts record authenticated actors and audit changes.
- src/app/api/export/route.ts and assistant/route.ts authorize reads and validate inputs.
- src/proxy.ts gates pages, src/app/layout.tsx loads the principal, and src/app/login/page.tsx presents sign-in.
- src/components/app-shell.tsx and the field, incident, verification and report forms reflect permissions and omit identity claims.
- src/lib/data.ts filters scoped records. src/lib/audit.ts supplies the current role to existing pages.
- src/db/schema.ts adds the ward assignment. The security migration sets the MFA default to false and clears demo MFA flags without credentials.
- src/lib/seed.ts prevents production seeding. The audit and field pages display security events and assigned units.

The dependency versions in package-lock.json were installed alongside Next.js 16 and TypeScript 5.9. The Node runtime is required for PostgreSQL, Argon2 and encryption.

Live verification was repeated with geographic denial and TOTP replay checks. Provisioning and credential replacement were also exercised against the isolated database. The final live run also verified single-use recovery codes and auditor restrictions. The audit verifier validated 36 events after these checks.
