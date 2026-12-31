> Historical project notes. Use README.md and docs/RELEASE_READINESS.md for current setup and release status.

# BallotWatch

BallotWatch is an independent election results monitoring, collation and situation-room platform. It does **not** declare official INEC results or replace official result certification.

## Current status

- The Next.js web demonstration runs with PostgreSQL and Drizzle ORM.
- The current demonstration includes field result/incident forms, an offline queue, verification workflow, collation explorer, CSV reports, notifications and audit screens.
- The current dataset is simulated and must not be treated as official election results.
- Backend correction/supersession and offline-sync work is complete.
- The Neon staging database has been initialized with the complete schema and simulated seed data; the corrections integration test passed 37/37 with temporary-data cleanup.
- Production database migration/cutover has not been performed. Production standby files are for review only and must not be applied until separately approved.
- Production authentication/MFA, real document storage and OCR, production hardening/verification of offline synchronization, the native mobile app, the USSD/SMS gateway, PDF/XLSX/DOCX exports and production deployment remain to be completed or verified.

## Technology stack

- **Website:** Next.js, React, TypeScript and Tailwind CSS.
- **Backend:** existing Next.js API routes, Drizzle ORM and PostgreSQL/Neon.
- **Mobile app:** to be created. David should confirm the stack; React Native/Expo is a recommended option.
- **USSD/SMS:** gateway/provider and short code to be selected by the founder and David.

Any change to the approved stack must be agreed by David and the founder.

## Local setup

### Prerequisites

- Node.js 20 or newer
- npm
- PostgreSQL 14 or newer for a local database, or access to a Neon database branch

### 1. Install app dependencies

```bash
npm ci
```

### 2. Configure the database connection

Create a local environment file:

```bash
cp .env.example .env.local
```

On Windows Command Prompt:

```bat
copy .env.example .env.local
```

Set `DATABASE_URL` in `.env.local` to the database you intend to use. For Neon staging, use the staging branch connection string. Never commit `.env.local` or real credentials.

The app and `drizzle.config.ts` read `DATABASE_URL`. The older `drizzle.config.json` contains a localhost URL and must not be used for Neon.

### 3. Create or update database tables

For local or staging initialization only, after verifying the target database:

```bash
npx drizzle-kit push --config drizzle.config.ts
```

For production, do not run this command blindly. Use a separately reviewed schema initialization/migration with backup and rollback planning.

### 4. Start BallotWatch

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The first visit may take longer while simulated demonstration records are inserted.

## Production database plan (planned, not applied)

- Use an isolated Neon PostgreSQL project with separate `production` and `staging` branches.
- Staging has been initialized and tested; production has not been migrated or cut over.
- At cutover, set the production branch `DATABASE_URL` in the hosting provider's secret/environment settings.
- Review a complete schema initialization/migration before production; do not rely on the additive correction SQL alone.
- Complete backup and rollback planning before applying production changes.
- The hosting provider decision remains pending team approval; Railway was only a recommendation, not a final decision.
- Git pushes and database migrations are separate operations. Pushing files does not apply them to a database.

## Production standby files

The following files are prepared for review only and have not been applied:

- `production-standby/0000_initial_schema.sql` — complete schema SQL generated from the current `src/db/schema.ts`; review it against production before use.
- `production-standby/README.md` — production preparation, backup, rollback and verification checklist.

## Remaining work

### Website

- Complete server-side authentication, RBAC, MFA, session expiry and role enforcement.
- Enforce separation of duties so a submitting agent cannot approve their own result.
- Implement real result-sheet upload, secure document storage and OCR extraction with confidence scores.
- Keep submitted, AI-extracted, verified and aggregated records separate.
- Verify deterministic collation and arithmetic validation, including reconciliation and over-voting checks.
- Verify secure production offline synchronisation, duplicate prevention and conflict handling.
- Complete the audit trail and verify tamper-evident behaviour.
- Complete notifications and the controlled, read-only AI assistant.
- Complete required report formats; CSV is currently the live demonstration format.
- Harden input validation, rate limiting, encryption, backups and privacy controls.

### Mobile app version

- Create the mobile project and confirm the stack with David.
- Implement login/session management and polling-unit assignments.
- Implement offline result forms, EC8A camera capture and document upload.
- Implement GPS capture, incident reporting and secure local storage.
- Implement background synchronisation with unique client IDs, retry and duplicate prevention.
- Test Android/iOS behaviour, permissions, offline/online transitions and lost-device session expiry.

### USSD/SMS

- Select the gateway/provider and USSD short code.
- Implement USSD menus for PIN login, assignment/status, simplified fallback result entry, incident reporting and status enquiry.
- Implement SMS acknowledgements, notifications and a strict keyword format for incident reports.
- Apply server-side validation, rate limiting, duplicate prevention and audit logging.
- Tag USSD/SMS submissions as **no document, no GPS — lower trust**; never treat them as equivalent to a verified result sheet.

## Correction and supersession policy

BallotWatch preserves every original result submission. A correction is a new linked record; it must never overwrite or silently edit the original submission or its figures.

1. **Submission and linkage.** A registered and authenticated field agent or observer may submit a correction or correction request. Agency and other-agency monitors have field-agent/observer status only when they are registered, authenticated, and assigned or scoped to the relevant polling units. Every correction or correction request must link to the original submission.
2. **Pending corrections.** While review is pending, the correction or correction request is excluded from collation. The current approved original continues to be used for aggregation.
3. **Review and approval.** An authorized verification reviewer must approve the correction before it can become current for aggregation. The submitter cannot approve their own submission. RATECH technical support or supervisory oversight does not automatically grant approval permission.
4. **Supersession.** On approval, the original is marked `superseded` as metadata only. Its original submission and figures remain unchanged and retained, and the correction becomes the current approved record.
5. **Collation.** Approved-only, deterministic collation includes exactly one explicitly current approved record for each original result. Pending corrections, superseded records and ambiguous duplicates do not add votes. Ambiguous duplicates are withheld and flagged for review rather than silently double-counted.
6. **History.** Corrections, correction requests, decisions and supersession retain an append-only linked history containing the reason, evidence, submitting actor, reviewer, decisions and timestamps. Verification history is append-only; no linked record or audit history is deleted or rewritten.

Collation must preserve:

- `Registered ≥ Accredited ≥ Votes Cast = Valid + Rejected`
- `Valid = Σ candidate votes`
- deterministic approved-only aggregation
- original-result immutability and append-only verification history
- missing-versus-zero handling: a missing value remains missing and is never silently treated as zero; zero is used only when explicitly reported.

**Implementation status:** Backend correction/supersession and offline-sync work is complete. Staging schema initialization and the corrections integration test (37/37) have passed. Production migration, production authentication/RBAC/MFA, and deployment remain separate release steps.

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
