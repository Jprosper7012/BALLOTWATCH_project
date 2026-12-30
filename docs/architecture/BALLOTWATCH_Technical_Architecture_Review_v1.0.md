# BallotWatch Technical Architecture Review
**Version:** 1.0  
**Workstream:** System Design and Architecture  
**Owner:** David  
**Status:** Initial static review â€” for technical review and prioritisation  
**Review basis:** Supplied repository baseline, System Architecture v1.0, API Contract v1.0, and ERD v1.0

## 1. Executive summary

BallotWatch has a useful demonstration foundation built around Next.js, React, TypeScript, Drizzle ORM and PostgreSQL. The repository contains a broad election-monitoring domain model and working route-handler structure. However, the current implementation should not be treated as production-ready for a high-trust election-monitoring service.

The most urgent work is to establish a trustworthy identity and authorization boundary, protect sensitive data and exports, enforce data integrity, and make submission/verification workflows atomic and replay-safe. Evidence storage, OCR, mobile, USSD/SMS, durable background processing and production operations remain incomplete or planned integrations.

This review is based on static repository/document inspection. It is not a penetration test, runtime test, legal/privacy assessment, or review of a deployed production environment. Findings should be verified against the current branch before implementation.

## 2. Scope and method

### Reviewed areas
- Application and API architecture.
- Authentication, authorization and actor attribution.
- API validation, error handling and versioning.
- Database relationships, constraints and migration governance.
- Submission, evidence, verification and collation lifecycle.
- Auditability, exports, privacy and operational security.
- Offline synchronisation and future mobile/USSD/SMS integration.
- Testing, deployment and technical governance.

### Evidence classification
- **Observed:** explicitly described in the reviewed repository-derived architecture/API/ERD documents.
- **Risk:** a consequence that could arise if the observed design is used beyond its intended demonstration context.
- **Recommendation:** a target control or design change, not a claim that it is already implemented.

## 3. Findings and priority

| ID | Priority | Area | Finding | Required action |
|---|---|---|---|---|
| TAR-01 | Critical | Authentication | Demonstration session accepts a caller-selected role; missing role context defaults to `super_administrator`. | Replace with trusted identity authentication and signed/secure sessions; fail closed. |
| TAR-02 | Critical | Authorization | Access checks are inconsistent; some routes, including export and submission paths, have no visible identity-bound authorization. | Centralize server-side authorization and enforce role + election/geographic/assignment scope on every protected route. |
| TAR-03 | Critical | Data exposure | CSV export can include sensitive audit, GPS and agent data without a visible route-level role check. | Restrict datasets and fields by purpose, role and scope; audit every sensitive export. |
| TAR-04 | High | Actor attribution | Actor/agent/officer fields are accepted from client-supplied values in reviewed contracts/routes. | Derive actor identity from the authenticated principal; treat client identity fields as untrusted. |
| TAR-05 | High | Data integrity | ERD relationships are logical; the current Drizzle schema is reported not to declare foreign-key references for related tables. | Add reviewed FK constraints, deliberate delete rules, checks and unique constraints through versioned migrations. |
| TAR-06 | High | Transactions | Multi-table submission, verification and incident workflows do not show clear transaction boundaries. | Wrap related state, detail, audit and outbox writes in database transactions. |
| TAR-07 | High | Idempotency | Duplicate protection is not consistently enforced atomically for submissions/sync operations. | Use a unique idempotency key and atomic insert/conflict handling; return the original result for retries. |
| TAR-08 | High | Evidence | Production object storage and OCR services are not configured in the repository baseline. | Implement private object storage, upload validation, malware/content checks, metadata integrity and OCR adapter; keep human verification authoritative. |
| TAR-09 | High | Audit | Basic audit helper exists, but durable append-only integrity and atomic coupling to business changes need strengthening. | Write audit/outbox records in the same transaction; restrict mutation/deletion; monitor audit-write failures. |
| TAR-10 | High | Lifecycle/collation | Submission statuses and aggregation eligibility need one canonical state machine and explicit rules. | Define versioned lifecycle transitions and deterministic collation rules; retain input record IDs and rule version. |
| TAR-11 | Medium | Validation | Validation is mostly inline; shared schema validation and consistent limits are not evident. | Introduce shared request schemas, strict types/enums/ranges, payload limits and reject unknown fields. |
| TAR-12 | Medium | API contract | API is not versioned; error envelopes and pagination are inconsistent. | Agree API versioning before external clients; standardise errors, request IDs, pagination and OpenAPI documentation. |
| TAR-13 | Medium | Abuse protection | Rate limits, payload-size limits and abuse monitoring are not visible across externally reachable write routes. | Add edge and application rate limits, throttling, bot/abuse signals and alerting. |
| TAR-14 | Medium | Operations | Health endpoint is a basic database connectivity signal; production observability, backup and recovery controls are not established by the repository. | Add readiness/liveness separation, structured logs, metrics, alerts, backups, restore tests and runbooks. |
| TAR-15 | Medium | Migrations | Local setup uses schema push; production migration governance needs formalisation. | Use reviewed, versioned migrations with staging validation and tested recovery procedures. |
| TAR-16 | Medium | Integrations | Mobile, USSD/SMS, secure offline sync, queue worker and production notification provider are not implemented/configured in the reviewed baseline. | Treat as planned integrations; build only against approved provider and API contracts. |
| TAR-17 | Medium | Data classification | Seed/demo records include simulated election and operational data. | Make simulation labels persistent and prominent; prevent demo data from being mistaken for official or live results. |
| TAR-18 | Medium | Testing | Static documentation review does not establish runtime correctness, concurrency safety or security. | Add automated tests and a release gate covering auth, access scope, transactions, retries, migrations and data leakage. |

## 4. Detailed technical assessment

### 4.1 Identity and authorization â€” critical

The demonstration role-selection endpoint is not an authentication mechanism. A role string supplied by a caller does not prove who the caller is or what permissions they hold. A missing role resolving to a super-administrator context is an unsafe default for any production environment.

**Target design**
- Integrate an approved identity provider or implement a reviewed credential/session service.
- Use secure, HttpOnly, SameSite cookies for browser sessions, with appropriate CSRF protection; use short-lived, revocable credentials for mobile clients.
- Derive user ID, role and permitted scope exclusively from a verified server-side principal.
- Enforce authorization in route/service boundaries, not only in the UI.
- Apply election, state/LGA, polling-unit and assignment scope checks to each operation.
- Fail closed on missing, expired, invalid or unverifiable identity.
- Add MFA for privileged roles according to the approved threat model.
- Record login, logout, failed authentication, privilege changes and session revocation events.

### 4.2 Sensitive exports and privacy â€” critical

The export route can produce datasets containing audit, GPS and agent information. A broad export endpoint is a high-impact data-exfiltration surface.

**Target design**
- Define an export permission matrix by role, dataset, field and geographic/election scope.
- Exclude direct identifiers and precise GPS unless essential for an approved purpose.
- Require a reason or ticket reference for especially sensitive exports where operationally appropriate.
- Record requester, scope, dataset, timestamp, row count and outcome in an audit event.
- Use short-lived, access-controlled download URLs if exports become asynchronous.
- Apply retention and deletion rules to generated files and temporary artifacts.
- Ensure CSV escaping and spreadsheet-formula injection protections for untrusted cell values.

### 4.3 Database integrity and migrations â€” high

The current model has 23 declared tables and useful identifiers/uniqueness constraints, but the reviewed ERD/SAD report that related columns do not yet have declared foreign-key references. Logical diagram lines do not enforce referential integrity.

**Target design**
- Add foreign keys for confirmed relationships and explicitly choose `RESTRICT`, `SET NULL` or carefully justified cascade behaviour.
- Add unique constraints for result-entry scope, active assignment scope and idempotency keys, after checking historical requirements.
- Add checks for non-negative vote counts, valid latitude/longitude, confidence ranges and allowed numeric values.
- Store timestamps consistently as timezone-aware UTC values.
- Preserve original submissions and use versioned corrections/superseding records rather than silent overwrites.
- Use versioned Drizzle migrations for shared/staging/production environments; do not use ad-hoc schema push as the production release mechanism.
- Test migrations against both an empty database and a representative previous schema.

### 4.4 Transactional workflows and idempotency â€” high

Submission, verification and incident workflows may write multiple related records. Without a transaction, partial failure can leave records in inconsistent states. A client-side duplicate check alone is not sufficient under concurrent requests.

**Target design**
- Use one database transaction for each business operation that changes related rows.
- Include the audit event and transactional outbox record in the same transaction.
- Enforce a unique idempotency key at database level.
- Return the prior stored response when a client repeats an already-processed key.
- Use expected-state/version checks for concurrent verification decisions.
- Add concurrency tests for simultaneous submission, retry and review actions.

### 4.5 Evidence and verification â€” high

Evidence records, OCR extractions and human verification must remain separate. OCR output is machine-generated and must not silently overwrite the original field submission or approve a result.

**Target design**
- Store original evidence in private object storage, not public web paths.
- Validate file size, type, content signature and upload ownership; scan files before processing.
- Keep cryptographic hashes, uploader identity, capture metadata and storage object version.
- Store OCR engine/version, raw extraction, confidence and processing outcome.
- Route discrepancies and low-confidence extraction to human review.
- Preserve reviewer identity, decision, reason, timestamp and previous state.
- Make all result screens distinguish submitted values, OCR suggestions, human decisions and aggregates.

### 4.6 Collation and trust classification â€” high

Election-monitoring data must not imply official certification. Different channels provide different levels of provenance and evidence.

**Target design**
- Define a versioned and deterministic collation policy.
- Include only records that meet explicit eligibility and approval rules.
- Retain source submission IDs, rule version and calculation timestamp for each snapshot.
- Never infer missing values or silently resolve disputed submissions.
- Label outputs as BallotWatch monitoring observations, not official election declarations.
- Preserve source-channel classification (web, mobile, USSD, SMS) and evidence level.

### 4.7 API and integration readiness â€” medium/high

The current API has no version prefix, validation is largely inline, and response/error patterns are not fully uniform. External mobile and telecom clients should not be coupled to an unstable demonstration contract.

**Target design**
- Approve a versioning strategy (for example `/api/v1`) before third-party/mobile rollout.
- Publish OpenAPI 3.x contracts from reviewed schemas.
- Standardise success/error envelopes with machine-readable codes and request IDs.
- Apply cursor pagination and bounded page sizes to list endpoints.
- Set maximum request sizes and field/array lengths.
- Use provider adapters for USSD/SMS and storage/OCR integrations; keep provider-specific payloads out of domain logic.
- Require callback authentication, replay protection and idempotency for telecom integrations.

## 5. Recommended target request lifecycle

```mermaid
flowchart TD
    Request["Incoming request"]
    Authenticate["Authenticate trusted identity / provider"]
    Scope["Authorize role + election/geographic/assignment scope"]
    Validate["Validate schema, size, state and idempotency key"]
    Transaction["Database transaction"]
    Domain["Apply domain state change"]
    Audit["Write audit + outbox event"]
    Commit["Commit transaction"]
    Worker["Background worker / provider adapter"]
    Result["Return safe response with request ID"]

    Request --> Authenticate
    Authenticate --> Scope
    Scope --> Validate
    Validate --> Transaction
    Transaction --> Domain
    Domain --> Audit
    Audit --> Commit
    Commit --> Worker
    Commit --> Result
```

For a rejected request, return a safe, stable error response and do not partially change business state. Asynchronous work should be driven from a durable outbox/queue rather than an untracked in-process background promise.

## 6. Prioritised remediation roadmap

### Phase 0 â€” immediate production blockers
1. Remove caller-selected role as a security boundary.
2. Remove default super-administrator privilege; fail closed.
3. Implement trusted identity and server-side authorization on every protected route.
4. Restrict sensitive export endpoints and add export audit events.
5. Stop trusting client-supplied actor/agent/officer identity fields.
6. Confirm demo/simulated data cannot be confused with live election information.

**Exit gate:** authentication and authorization tests pass for every API route, including negative tests for unauthenticated and out-of-scope users.

### Phase 1 â€” data correctness and workflow integrity
1. Add confirmed foreign keys, checks and unique constraints.
2. Introduce versioned database migrations.
3. Add transactions for submission, verification and incident workflows.
4. Enforce idempotency atomically.
5. Standardise state transitions and concurrency controls.
6. Make audit and outbox writes durable and transactionally consistent.

**Exit gate:** migration tests, transaction rollback tests, duplicate/replay tests and concurrent decision tests pass.

### Phase 2 â€” evidence, API and operational readiness
1. Implement private evidence storage and secure upload handling.
2. Add OCR adapter with human-review safeguards.
3. Standardise API errors, validation, pagination and versioning.
4. Add rate limiting, structured logs, metrics and alerting.
5. Implement backup/restore testing and incident runbooks.
6. Establish staging and production environment separation.

**Exit gate:** security review, privacy review, load tests, backup restoration test and operational readiness review pass.

### Phase 3 â€” additional channels and scale
1. Implement mobile client against stable versioned APIs.
2. Implement offline sync with durable idempotency and conflict handling.
3. Select and integrate USSD/SMS provider through authenticated adapters.
4. Add queue workers and provider delivery reconciliation.
5. Conduct controlled pilot and review operational evidence before wider launch.

**Exit gate:** provider sandbox tests, end-to-end channel tests, field usability pilot and formal release approval pass.

## 7. Suggested test matrix

| Test category | Minimum test cases |
|---|---|
| Authentication | Unauthenticated request, expired session, revoked session, invalid signature, MFA for privileged access. |
| Authorization | Every role against every protected route; cross-election and cross-geography access attempts; assignment mismatch. |
| Export privacy | Denied datasets, field redaction, scope filtering, export audit, CSV formula injection. |
| Validation | Missing fields, unknown fields, invalid enums, negative counts, malformed dates, oversized body and arrays. |
| Transactions | Failure between related writes; verify complete rollback and no orphaned records. |
| Idempotency | Same key sequentially and concurrently; ensure exactly one business record and stable replay response. |
| Concurrency | Two reviewers acting on the same record; stale expected-state/version rejection. |
| Evidence | Invalid file type, spoofed content type, oversize upload, unauthorized download, duplicate upload and hash mismatch. |
| Audit | Audit failure handling, immutable history, actor attribution and sensitive-field redaction. |
| Migrations | Empty database, previous-version upgrade, rollback/recovery plan and seed-data isolation. |
| Integrations | Provider signature failure, replay, timeout, duplicate callback, queue retry and provider outage. |
| Operations | Health/readiness, backup restoration, queue backlog alert, database saturation and incident runbook exercise. |

## 8. Decisions required from the founder and architecture owner

The repository cannot settle these decisions:
1. Identity provider, credential/session model and MFA requirements.
2. Hosting provider/region, data residency and production network controls.
3. Object storage provider, encryption/key management and retention periods.
4. OCR provider and human-review policy.
5. Mobile stack approval and device-loss/revocation policy.
6. USSD/SMS provider, short code, callback security and consent wording.
7. Availability, recovery point objective (RPO), recovery time objective (RTO), backup retention and support hours.
8. Final rules for corrections, disputes, reopening verification and aggregation eligibility.

Record each approved decision as an Architecture Decision Record (ADR) with context, options, decision, consequences, owner, date and status.

## 9. Architecture review conclusion

**Overall assessment: suitable as a demonstration foundation; not yet ready for production election-monitoring operations.**

The architecture should remain a modular monolith on the existing Next.js/PostgreSQL foundation while the core trust and data lifecycle is hardened. Do not introduce microservices solely for architectural appearance. First deliver trusted identity, scoped authorization, integrity constraints, transactional workflows, durable audit, private evidence handling and reliable operations. Mobile and USSD/SMS should follow stable contracts and approved provider decisions.

## 10. Review limitations and sign-off

This is a static review of the supplied repository-derived documentation and architecture artifacts. It does not establish runtime behaviour or prove that every finding remains unchanged on the latest branch. Before implementation, verify each item against the current code, tests, database state and deployment configuration.

**Prepared by:** David â€” System Design and Architecture workstream  
**Version:** 1.0  
**Approval:** Pending review by implementation owners, testing lead and founder.
