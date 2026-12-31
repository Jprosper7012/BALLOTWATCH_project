# BallotWatch

BallotWatch is an independent election monitoring, results management and situation-room platform. Submitted and internally verified observations do not constitute official INEC declarations.

## Components

- Next.js web application and PostgreSQL/Drizzle API
- React Native/Expo field application in mobile/
- Role-based access, geographic restrictions, MFA, audit events and review workflows
- Polling-unit submissions, incidents, evidence and collation, with CSV reporting

The bundled development seed is simulated, requires BW_SEED_DEMO=1 and is disabled in production. Configure real electoral geography, contests, assignments and accounts through a reviewed data-loading process before a pilot. The sample data is not a complete Nigerian electoral register.

## Local development

Use Node.js 22 or newer, npm and PostgreSQL. Create a disposable local database first.

~~~sh
npm ci
cp .env.example .env.local
~~~

Set DATABASE_URL to the local database, BW_APP_ORIGIN to the exact local origin, and BW_SECURITY_KEY to 32 random bytes encoded as 64 hexadecimal characters. Generate a key with the following command and keep it outside version control.

~~~sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
~~~

Set MOBILE_MFA_ENCRYPTION_KEY and GCS_BUCKET only when configuring the mobile authentication and private object-storage integrations. See mobile/README.md for device setup. Do not reuse production secrets locally.

For a fresh disposable development database, initialize the application schema and apply the security and mobile additions to the same reviewed target.

~~~sh
npx drizzle-kit push --config drizzle.config.ts
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f auth-security/migrations/001.sql
node --env-file=.env.local scripts/migrate-mobile-auth.mjs --confirm
node --env-file=.env.local auth-security/provision.mjs --create super_administrator
npm run dev
~~~

The psql command requires DATABASE_URL in the shell environment. Alternatively apply the SQL file using your local database client. Provisioning displays credentials and recovery information in the terminal. Use a private terminal and store recovery codes securely. Open /login.

## Checks

~~~sh
npm run typecheck
npm run lint
npm run test:security
npm run build
~~~

Browser tests require a running instance and Playwright browsers. See auth-security/README.md for isolated live tests. Mobile checks are in mobile/README.md. CI runs web checks and mobile typechecking.

## Deployment

Review production-standby/README.md before any database changes. Do not run development schema push against production. Prepare and review versioned migrations for the actual target schema, test restoration and use separate least-privilege application and migration identities. Configure HTTPS, exact origins, private storage, managed secrets, monitoring, backups and independent audit checkpoints. Rotate any credentials previously committed to the repository and review access logs and repository history.

## Feature status

- Evidence storage uses a private Google Cloud Storage bucket in production. Local storage is for development only.
- OCR, automatic document classification, provider-backed notifications, USSD/SMS, advanced exports, full constituency configuration and production geocoding are coming soon or require integration work.
- The mobile app requires a native build with SQLCipher support. Device testing, store signing and field connectivity tests remain release gates.
- Legal and privacy review, security testing, load testing and disaster recovery exercises are required before production use. Internal verification never constitutes an official declaration.
