# Release readiness

## Verification performed

- Web TypeScript, ESLint, Vitest and the webpack production build were run locally.
- API integration ran against a disposable loopback PostgreSQL cluster. The test covered authentication, MFA replay, role restrictions, geographic denial, idempotent submission, evidence download, independent review, suspension and session revocation.
- The audit-chain verifier passed against the same isolated database.
- Chromium browser tests covered sign-in, sign-out and rejection of forged roles against a local production build.
- Mobile TypeScript passed in a separate workspace copy using the repository lockfile. Native device builds and device tests were not performed.
- The production dependency audit reported zero vulnerabilities at review time. The full development audit reported four moderate findings in the Drizzle Kit / esbuild toolchain. Review these before exposing development tooling to untrusted networks.

The GitHub Actions workflow includes web, mobile typecheck, PostgreSQL integration and browser checks. Its hosted execution still needs verification.

## Release blockers and decisions

- Rotate the credentials and security key previously committed in .env.example. Review access logs, repository history and any copies. Coordinate history remediation with repository owners.
- Validate real election geography, contest definitions, candidates and assignments against approved source data. The included seed is a limited simulation. Production seeding is disabled.
- Configure HTTPS, private Google Cloud Storage, least-privilege service identities and managed secrets. Test actual upload, download, retention, backup and restore against staging. Local evidence storage is for development.
- Review and apply versioned migrations to a staging copy of the target database. The initial SQL is for a new database only. Test recovery and rollback before cutover.
- Complete load testing and database query optimization. The current dashboard loader fetches broad datasets before applying application-level scope filters. Nationwide volumes require database-side filtering, pagination and measured capacity.
- Review remaining database constraints, lifecycle concurrency and operational monitoring with realistic data volumes. Arrange independent security and privacy assessments and verify applicable electoral requirements with qualified reviewers.
- Test SQLCipher, offline recovery, GPS, camera, signed uploads and session revocation on physical Android and iOS devices. Configure native build signing and distribution.
- Retain independent audit checkpoints and exercise incident response and disaster recovery. Database administrators can rewrite a hash chain without external checkpoints.

## Planned integrations

OCR and automatic document classification, geocoding, provider-backed push/SMS/email/USSD delivery, advanced export formats, device registration and full administrative data-management workflows are coming soon. The web field queue is memory-only in production and warns before navigation; use the mobile app for durable encrypted offline capture. Browser development storage is not suitable for sensitive records.

BallotWatch is an independent monitoring platform. Internal verification and collation do not constitute official electoral declarations.
