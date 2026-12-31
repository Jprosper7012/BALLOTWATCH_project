# BallotWatch

BallotWatch is an independent election results monitoring, collation and situation-room platform. It does **not** declare official INEC results or replace official result certification.

## Current status

- The Next.js web demonstration runs locally with PostgreSQL and Drizzle ORM.
- The current demonstration includes field result/incident forms, an offline queue, verification workflow, collation explorer, CSV reports, notifications and audit screens.
- The current dataset is simulated.
- The React Native mobile app and mobile-specific sign-in/upload APIs are implemented but not yet production verified. The web demo, OCR, USSD/SMS gateway, additional report formats and production deployment still need work.
- Authentication and MFA are integrated as documented in auth-security/README.md. Real document storage and OCR, secure production offline synchronisation, the native mobile app, the USSD/SMS gateway, PDF/XLSX/DOCX exports and production deployment are still to be completed or verified.

## Technology stack

- **Website:** Next.js, React, TypeScript and Tailwind CSS.
- **Backend:** existing Next.js API routes, Drizzle ORM and PostgreSQL.
- **Mobile app:** React Native with Expo; builds target Android and iPhone.
- **USSD/SMS:** gateway/provider and short code to be selected by the founder and David.

Any change to the approved stack must be agreed by David and the founder.

## Local setup

### Prerequisites

- Node.js 20 or newer
- npm
- PostgreSQL 14 or newer

### 1. Install app dependencies

```bash
npm ci
```

### 2. Create the local database

Connect to PostgreSQL:

```bash
psql -U postgres
```

Then run:

```sql
CREATE DATABASE app_db;
```

Exit with `\q`. Skip this step if `app_db` already exists.

Configure DATABASE_URL in .env.local for your local database. See auth-security/README.md for session key, MFA provisioning and security migration setup.

### 3. Configure the app

```bash
cp .env.example .env.local
```

On Windows Command Prompt:

```bat
copy .env.example .env.local
```

### 4. Create the database tables

```bash
npx drizzle-kit push --config drizzle.config.ts
```

### 5. Start BallotWatch

```bash
npm run dev
```

Apply auth-security/migrations/001.sql and provision an account as described in auth-security/README.md before signing in at http://localhost:3000/login. Development may seed simulated records on first access.

## Remaining work

### Website

- Configure production secrets, HTTPS, database privileges and independent audit checkpoints as described in auth-security/README.md.
- Verify separation-of-duties behavior in staging with provisioned accounts.
- Implement real result-sheet upload, secure document storage and OCR extraction with confidence scores.
- Keep submitted, AI-extracted, verified and aggregated records separate.
- Verify deterministic collation and arithmetic validation, including reconciliation and over-voting checks.
- Complete secure offline synchronisation, duplicate prevention and conflict handling.
- Complete the audit trail and verify tamper-evident behaviour.
- Complete notifications and the controlled, read-only AI assistant.
- Complete required report formats; CSV is currently the live demonstration format.
- Harden input validation, rate limiting, encryption, backups and privacy controls.

### Mobile app version

- App source is in `mobile/`; see `mobile/README.md` for local setup and server configuration.
- Apply `drizzle/0001_mobile_auth.sql` before provisioning field-agent accounts.
- Configure production HTTPS hosting, Google Cloud Storage access, EAS environment variables and store signing credentials.
- Run Android/iOS device checks for permissions, offline recovery, upload, duplicate prevention and session expiry before release.

### USSD/SMS

- Select the gateway/provider and USSD short code.
- Implement USSD menus for PIN login, assignment/status, simplified fallback result entry, incident reporting and status enquiry.
- Implement SMS acknowledgements, notifications and a strict keyword format for incident reports.
- Apply server-side validation, rate limiting, duplicate prevention and audit logging.
- Tag USSD/SMS submissions as **no document, no GPS — lower trust**; never treat them as equivalent to a verified result sheet.

## Role assignments

### Father — Founder

- Own the repository, scope, priorities and final requirements.
- Provide repository access and approve architectural or stack changes.
- Resolve conflicting priorities and approve the final deployment.
- Ensure the project remains an independent monitoring tool and does not present simulated figures as official results.

### David — System Design and Architecture

- Produce the architecture diagram, data model, API contracts and integration design.
- Confirm the mobile app and USSD/SMS architecture.
- Review database migrations, environment configuration, security design and deployment topology.
- Review other team members' pull requests and approve architectural changes.
- Maintain the branch, review and release process.

### Christain — Backend 1

- Implement authentication, RBAC, MFA, sessions and role-based permissions.
- Implement separation of duties and server-side authorisation checks.
- Implement shared validation, secure configuration and audit foundations.
- Write authentication, authorisation and security tests.

### Daniel — Backend 2

- Implement the result lifecycle, verification decisions and deterministic collation.
- Implement arithmetic validation, over-voting checks and aggregation rules.
- Implement idempotent offline synchronisation, duplicate prevention and conflict handling.
- Preserve submitted, AI-extracted, verified and aggregated records separately.
- Write result, collation, validation and synchronisation tests.

### Miracle — Backend 3

- Implement document storage/OCR integration, GPS handling and incident integrations.
- Implement report generation, notifications and controlled assistant integrations.
- Implement the USSD/SMS gateway, menu workflows, validation and audit events.
- Prepare environment/deployment configuration with David.
- Write integration tests for external gateways and backend services.

### Prosper — Frontend 1

- Build the web administration and situation-room interfaces.
- Connect verification, submissions, results, reports, notifications, audit and settings screens to the backend APIs.
- Implement role-aware UI states and clear verified/pending/disputed/estimated labels.
- Test responsive layout, accessibility and frontend API integration.

### Stephen — Frontend 2

- Build the mobile app version with the stack approved by David.
- Implement field forms, camera capture, GPS, incident reporting and offline queue UI.
- Connect the mobile app to the backend APIs and handle synchronisation states.
- Test mobile permissions, offline/online transitions and duplicate submissions.

### Sir Tobi — General Testing and Integration

- Create the test plan and test cases for web, mobile, USSD/SMS and backend integrations.
- Run API, end-to-end, security, validation, offline-sync and duplicate-prevention tests.
- Maintain the bug list and verify fixes.
- Run staging smoke tests and produce the final integration/release checklist.

## Branch and collaboration workflow

1. The founder provides the repository to the team.
2. Each person pulls the latest `main` branch.
3. Each person creates a feature branch, for example:
   - `feature/david-architecture`
   - `feature/christain-auth`
   - `feature/daniel-results-collation`
   - `feature/miracle-integrations-ussd`
   - `feature/prosper-web-frontend`
   - `feature/stephen-mobile-app`
   - `feature/sirtobi-integration-tests`
4. Commit and push the feature branch; do not push directly to `main`.
5. Open a pull request and request review from David.
6. Sir Tobi runs the required integration tests before merging.
7. Merge approved work into `main` and pull the latest changes before starting new work.

## Definition of done and deployment

A task is complete only when it includes:

- Working code on the assigned feature branch.
- Required tests and a passing pull request.
- Updated documentation where needed.
- No secrets, passwords or real personal data committed to the repository.
- Successful integration testing by Sir Tobi.

Deployment order:

1. Merge approved feature branches into `main`.
2. Deploy to staging and run full web/mobile/USSD integration tests.
3. Resolve critical bugs and repeat the tests.
4. David approves the release architecture and Sir Tobi approves the test results.
5. The founder gives final approval for production deployment.

## Security and governance

- Use `.env.example` for configuration examples; never commit real credentials.
- Keep demonstration data clearly labelled as simulated.
- Protect personal data, locations, documents and incident reports according to applicable privacy requirements.
- AI output must assist verification but must never automatically become a verified result.
- BallotWatch must remain clearly identified as an independent monitoring platform, not an official INEC system.
