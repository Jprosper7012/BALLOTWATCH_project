# Authentication and security

## Controls

Web sign-in uses password hashes, TOTP or single-use recovery codes and expiring server-side sessions. Cookies are HttpOnly and SameSite=Lax, with Secure and the host prefix in production. Authorization is checked on the server. Geographic roles are restricted to their assigned areas and field agents require active polling-unit assignments.

Review decisions require a separate authenticated reviewer. Security events form a SHA-256 chain serialized with a database advisory lock. An administrator with database write access can rewrite the chain, so retain independent checkpoints and protected backups.

## Provisioning

Follow the root README to initialize a disposable local database and apply the security migration. Set BW_SECURITY_KEY to 64 random hex characters and BW_APP_ORIGIN to the exact application origin. Use HTTPS in production.

~~~sh
node --env-file=.env.local auth-security/provision.mjs --create super_administrator
node --env-file=.env.local auth-security/verify-audit.mjs
~~~

The provisioning command prompts for a password in the terminal and prints a TOTP enrollment URI and recovery codes. Use a private terminal and store the codes securely. Scoped accounts and assignments must be created by trusted administration. For an existing account, omit --create to enroll credentials, or use --replace to replace them and revoke web sessions.

Operator controls include suspend, activate and revoke through auth-security/account.mjs. Use an explicit environment file and user UUID. These operations require trusted database access.

## Tests

~~~sh
npm run test:security
npm run test:browser
~~~

Browser tests require a running app and installed Playwright browsers. Login tests require dedicated test credentials. The live API test in auth-security/tests/live.mjs requires BW_LIVE_TEST=1, BW_SECURITY_KEY, BW_APP_ORIGIN, BW_TEST_ORIGIN and DATABASE_URL pointing to a disposable local database named bw_security_test. Initialize and migrate that database before starting the test app. The test creates synthetic records.

## Operational requirements

Apply rate limits at the edge, restrict application database privileges, protect encryption keys, test account recovery and backup restoration, and monitor audit checkpoints. Document retention, privacy and incident procedures before handling real election records. Rotate credentials previously committed to the repository and investigate their exposure.
