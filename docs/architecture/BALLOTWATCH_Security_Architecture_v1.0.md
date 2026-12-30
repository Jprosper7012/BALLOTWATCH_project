# BallotWatch Security Architecture

**Document version:** 1.0  
**Workstream:** System Design and Architecture  
**Status:** Proposed — pending team review and approval  
**Scope:** Security architecture for the BallotWatch web platform and proposed mobile, USSD/SMS, evidence-processing, and deployment components.

## 1. Purpose

This document defines the security controls required to protect BallotWatch identities, election data, result submissions, evidence, administrative functions, and operational infrastructure. It is an architecture proposal, not a statement that every control is currently implemented.

## 2. Security objectives

1. Ensure only authenticated and authorized people can access protected functions.
2. Enforce least privilege and election/assignment-level access boundaries.
3. Preserve the confidentiality, integrity, availability, and traceability of election information.
4. Protect evidence from unauthorized access, alteration, or premature deletion.
5. Make sensitive actions attributable to an authenticated actor.
6. Detect, respond to, and recover from security incidents.
7. Minimize collection and retention of personal data.

## 3. Current-state observations and boundaries

The inspected repository is a Next.js application using TypeScript, Drizzle ORM, and PostgreSQL. Earlier technical review identified areas requiring remediation or verification, including demonstration role selection, a permissive default administrator role path, inconsistent authorization checks, client-supplied actor identifiers, and sensitive export paths requiring stronger authorization review.

These are review findings to verify against the current branch before implementation. The repository does not establish that production identity management, MFA, managed secrets, private evidence storage, centralized security monitoring, or a complete incident-response process is already deployed.

## 4. Trust boundaries and architecture

The system should be divided into these trust zones:

- **Untrusted clients:** browsers, mobile devices, USSD handsets, and external provider callbacks.
- **Public edge:** DNS, TLS termination, web application firewall/rate limiting, and reverse proxy or managed ingress.
- **Application zone:** Next.js web application and API handlers. All authorization decisions must be enforced server-side.
- **Data zone:** PostgreSQL, private object/evidence storage, and backups.
- **Worker zone:** background jobs for notifications, OCR, exports, and synchronization processing.
- **External services:** identity provider, SMS/USSD provider, email provider, OCR service, and monitoring platform.

No client or external provider should be trusted merely because it can reach an endpoint. Integrations must authenticate requests and validate payloads.

## 5. Identity and authentication

### 5.1 Requirements

- Replace demonstration role selection with a production-grade identity flow.
- Use a trusted identity provider or a securely implemented authentication service.
- Require MFA for privileged roles; consider MFA or step-up authentication for sensitive actions.
- Use secure, HTTP-only, SameSite cookies for browser sessions where applicable.
- Rotate session identifiers after authentication and privilege changes.
- Apply idle and absolute session expiry; support server-side revocation.
- Protect password reset and account recovery against enumeration and abuse.
- Disable or lock accounts through controlled administrative processes.
- Never accept a role, user ID, agent ID, or officer identity from a client as proof of identity.

### 5.2 Session security

Session tokens must be unpredictable, short-lived where feasible, stored securely, and invalidated on logout, account disablement, credential reset, or suspected compromise. Production secrets must be generated and managed outside source control.

## 6. Authorization

Use deny-by-default, server-side role-based access control (RBAC), supplemented by attribute-based checks for election, state, LGA, ward, polling-unit, assignment, and record ownership.

Every protected API operation must:
1. Authenticate the request.
2. Resolve the actor from the trusted server-side session/token.
3. Check the required permission.
4. Check the actor's permitted election and geographic/assignment scope.
5. Validate the target record and its state transition.
6. Record security-relevant actions.

Sensitive exports, user/role administration, result verification, incident closure, and evidence access require explicit authorization policies. UI hiding is not an authorization control.

## 7. API and application security

- Validate request bodies, query parameters, path parameters, content types, and file metadata using shared schemas.
- Apply authorization to every API route, including exports and background-trigger endpoints.
- Use parameterized database access and safe ORM patterns.
- Apply rate limits to login, recovery, upload, submission, export, and public endpoints.
- Add CSRF protections where cookie-authenticated state-changing requests are used.
- Restrict CORS to approved origins; do not use wildcard origins with credentials.
- Set secure response headers, including content security policy, HSTS, and frame/content-type protections as appropriate.
- Avoid leaking stack traces, secrets, tokens, or personal data in API errors.
- Enforce request size and upload limits.
- Verify webhook signatures, timestamps, and replay protection for provider callbacks.
- Use idempotency keys for retryable submissions and provider callbacks.

## 8. Data protection and cryptography

- Enforce TLS for all network connections, including service-to-service and database connections.
- Use encryption at rest for databases, object storage, backups, and device storage.
- Keep encryption keys and application secrets in a managed secret/key service; separate keys from encrypted data.
- Define key rotation, access logging, and emergency revocation procedures.
- Minimize personal data in logs, analytics, exports, and notifications.
- Define data classification, retention, archival, and secure deletion rules.
- Avoid placing sensitive data in URLs, client logs, or analytics events.

## 9. Evidence and file security

- Store evidence in private object storage; never rely on public bucket/object URLs.
- Authorize every evidence read and download.
- Use short-lived signed URLs only after server-side authorization, with narrow scope and expiry.
- Validate file type using content inspection, not filename or client MIME type alone.
- Enforce file size limits and malware scanning/quarantine before processing.
- Compute a cryptographic hash at ingestion and retain it with immutable metadata.
- Preserve uploader identity from the authenticated session, timestamp, related submission, and chain-of-custody events.
- Keep original evidence immutable; store derived/OCR artifacts separately.
- Restrict OCR and document-processing workers to least-privilege access.

## 10. Mobile, offline, and USSD/SMS controls

### Mobile and offline operation
- Store tokens in platform secure storage and encrypt sensitive local records.
- Minimize offline data and define device enrollment, loss reporting, revocation, and remote-wipe policy where supported.
- Bind sync records to server-issued identities and assignment scope.
- Use unique idempotency keys, replay protection, conflict handling, and server-side validation.
- Do not treat GPS coordinates or device time as independently trusted proof.

### USSD and SMS
- Treat phone numbers and provider metadata as identifiers, not sufficient authentication.
- Use short-lived session state, PIN/OTP controls where appropriate, throttling, and abuse monitoring.
- Verify provider callbacks cryptographically where supported.
- Avoid sending sensitive result details or credentials over SMS.
- Define consent, opt-out, message retention, and SIM-swap/account-recovery risks.

## 11. Audit logging and monitoring

Record security-relevant events such as authentication successes/failures, account and role changes, authorization denials, result submission/verification, evidence access, exports, configuration changes, and administrative actions.

Audit records should include actor, action, target, timestamp, outcome, correlation ID, and relevant context while avoiding secrets and unnecessary personal data. Restrict audit-log modification and deletion; consider append-only or tamper-evident storage. Synchronize system clocks and monitor privileged activity, unusual exports, repeated failures, and integrity anomalies.

## 12. Infrastructure and operational security

- Separate development, staging, and production environments and credentials.
- Apply least-privilege service identities and network segmentation.
- Patch operating systems, runtimes, dependencies, and container images.
- Scan dependencies and build artifacts; protect CI/CD secrets and deployment permissions.
- Require code review and protected-branch checks for production changes.
- Back up databases and evidence separately, encrypt backups, and test restoration.
- Define recovery point objective (RPO), recovery time objective (RTO), and incident escalation ownership.
- Centralize application, infrastructure, and security logs with controlled access and retention.

## 13. Threats and principal mitigations

| Threat | Principal controls |
|---|---|
| Privilege escalation or forged role | Trusted identity, server-side deny-by-default authorization, automated access tests |
| Unauthorized result/evidence access | Election/assignment scope checks, private storage, short-lived authorized access |
| Tampering or replay of submissions | Hashes, immutable originals, idempotency, replay protection, audit trail |
| Credential theft or session abuse | MFA, secure cookies/token storage, expiry, revocation, rate limits |
| Malicious uploads | Content inspection, size limits, malware scanning, quarantine |
| Provider callback spoofing | Signature verification, timestamp validation, replay protection |
| Data loss or service outage | Encrypted backups, tested restore, monitoring, documented recovery objectives |
| Insider misuse | Least privilege, separation of duties, privileged-action logging, periodic access review |

## 14. Security verification and acceptance criteria

Before production release, verify at minimum:

- Unauthenticated requests cannot access protected endpoints.
- Users cannot assign themselves roles or impersonate another actor.
- Cross-election and cross-assignment access attempts are denied.
- Exports and evidence downloads enforce authorization.
- Invalid, oversized, or malicious uploads are rejected or quarantined.
- Replayed submissions and callbacks do not create duplicate effects.
- Session expiry, logout, revocation, and account disablement work.
- Secrets do not appear in source control, logs, client bundles, or error responses.
- Backup restoration and incident escalation procedures are tested.
- Dependency, static-analysis, and dynamic security checks are included in release gates.

## 15. Implementation priorities

**Phase 1 — Release blockers:** remove demo role selection and permissive fallback privileges; implement trusted authentication; centralize server-side authorization; protect exports and evidence; stop trusting client-supplied actor identity.

**Phase 2 — Data and API hardening:** validation, rate limits, CSRF/CORS/security headers, idempotency, secure upload pipeline, secrets management, and audit controls.

**Phase 3 — Operational resilience:** monitoring, alerting, encrypted backups, restore tests, incident response, access reviews, and security testing automation.

**Phase 4 — Channel-specific controls:** mobile device security, offline sync protections, and USSD/SMS provider security before those channels are enabled in production.

## 16. Decisions requiring team approval

The team must select and approve the identity provider/authentication approach, MFA policy, key-management service, evidence-storage platform, malware-scanning approach, audit-log immutability strategy, retention schedule, monitoring/SIEM platform, and incident-response ownership. These decisions must be recorded in the relevant ADRs.

## 17. Status and limitations

This document is a proposed target-state security architecture. It does not certify the current application as secure, establish regulatory compliance, or claim that proposed controls are implemented. A focused security assessment and verification against the current code and deployment configuration are required before production use.
