# BallotWatch Deployment and Infrastructure Architecture

**Version:** 1.0  
**Date:** 2026-12-30  
**Status:** Proposed — pending technical, security, operational, and budget approval  
**Scope:** Deployment topology, infrastructure responsibilities, security boundaries, operations, backup, and recovery.

## 1. Purpose

This document describes a proposed production deployment architecture for BallotWatch. It complements the System Architecture, Mobile Architecture, USSD/SMS Architecture, Technical Architecture Review, and Architecture Decision Records.

This is a target-state proposal, not a claim that the infrastructure has already been provisioned. The repository currently demonstrates a Next.js application, TypeScript, Drizzle ORM, and PostgreSQL integration. Production hosting, managed object storage, durable job infrastructure, and external gateway services must be selected and configured separately.

## 2. Architecture principles

- Keep the initial backend deployment as a modular monolith unless measured needs justify service extraction.
- Separate development, staging, and production environments and credentials.
- Keep PostgreSQL and evidence storage private; expose only required application entry points.
- Use managed services where they reduce operational burden and meet security, availability, residency, and cost requirements.
- Store secrets in a managed secret store, never in source control or client bundles.
- Make backups, monitoring, auditability, and recovery part of the initial production design.
- Treat mobile, USSD/SMS, OCR, and worker components as integrations or proposed services until implemented and tested.

## 3. Proposed logical deployment

```mermaid
flowchart TB
    U[Web users and administrators]
    M[Field mobile clients]
    G[USSD and SMS provider]
    EDGE[DNS / CDN / WAF / TLS]
    APP[Next.js application and API]
    AUTH[Authentication and authorization]
    DB[(Private PostgreSQL)]
    OBJ[(Private object storage)]
    Q[(Durable job queue)]
    WORK[Background workers]
    OCR[OCR provider or service]
    OBS[Logs / metrics / alerts]
    SEC[Secrets manager]
    BK[Encrypted backups]

    U --> EDGE
    M --> EDGE
    G --> EDGE
    EDGE --> APP
    APP --> AUTH
    APP --> DB
    APP --> OBJ
    APP --> Q
    Q --> WORK
    WORK --> DB
    WORK --> OBJ
    WORK --> OCR
    APP --> OBS
    WORK --> OBS
    APP -. credentials .-> SEC
    WORK -. credentials .-> SEC
    DB --> BK
    OBJ --> BK
```

## 4. Infrastructure components

| Component | Responsibility | Deployment guidance |
|---|---|---|
| DNS, CDN, WAF, TLS | Domain resolution, edge protection, HTTPS | Use managed edge services; restrict origins to trusted ingress |
| Next.js application | Web interface and API routes | Deploy as a container or supported managed Node.js application |
| Authentication | Identity, sessions/tokens, MFA, authorization | Use a reviewed identity provider or securely operated auth service |
| PostgreSQL | Transactional application data | Managed database preferred; private networking, encryption, automated backups |
| Object storage | Result sheets, photographs, incident evidence | Private buckets/containers, encryption, lifecycle and retention controls |
| Queue and workers | Notifications, OCR, exports, retryable work | Durable queue and separately monitored worker process |
| OCR integration | Assistive document extraction | Provider adapter; human verification before authoritative use |
| Observability | Logs, metrics, traces, alerts | Centralized, access-controlled, with sensitive-data redaction |
| Secrets manager | API keys, database credentials, signing keys | Managed secret store with rotation and least privilege |
| Backup storage | Recovery copies of database and evidence | Encrypted, access-separated, retention-managed backups |

Provider and region selection are intentionally left open pending cost, compliance, support, availability, and data-residency review.

## 5. Network and security boundaries

1. Public ingress should terminate TLS at a controlled edge layer.
2. Application instances should communicate with PostgreSQL and object storage over private networking or provider-restricted endpoints where available.
3. PostgreSQL must not be exposed directly to the public internet.
4. Workers should receive only the permissions required for their assigned jobs.
5. Object storage should deny public listing and anonymous reads. Evidence retrieval must be authorized by the application.
6. Provider callbacks must be authenticated or cryptographically verified where supported, validated, rate-limited, and processed idempotently.
7. Administrative access should use MFA, least privilege, and auditable access paths.
8. Production secrets and data must never be copied into development or staging without an approved sanitization process.

## 6. Environment strategy

| Environment | Purpose | Data and access rules |
|---|---|---|
| Development | Local feature development | Synthetic or sanitized data; individual developer credentials |
| Staging | Integration and release validation | Non-production credentials; controlled test data; production-like configuration |
| Production | Live operational service | Real data; restricted access; monitored changes; formal backup and recovery controls |

Each environment should have separate database instances or isolated databases, storage buckets, credentials, encryption keys, and provider credentials. Production data must not be used for routine development.

## 7. Deployment and release process

Recommended release sequence:

1. Run formatting, linting, type checks, unit tests, and integration tests.
2. Build an immutable application artifact or container image.
3. Scan dependencies and the artifact for known vulnerabilities.
4. Apply database migrations through a controlled release step with a verified backup and rollback plan.
5. Deploy to staging and run smoke, authorization, and workflow tests.
6. Obtain release approval from the designated owner.
7. Deploy to production using a rolling or otherwise low-downtime strategy supported by the chosen platform.
8. Verify health checks, error rates, queue processing, and critical user journeys.
9. Retain the previous deployable artifact and document rollback steps.

Database migrations must be backward-compatible with the application version during rolling deployments. Destructive schema changes should use staged expand-and-contract migrations.

## 8. Backup and disaster recovery

The project must formally approve Recovery Point Objective (RPO) and Recovery Time Objective (RTO); do not assume values without operational agreement.

Minimum proposed controls:

- Automated, encrypted PostgreSQL backups with point-in-time recovery where supported.
- Versioning or equivalent recovery protection for evidence objects.
- Backup access separated from normal application credentials.
- Defined retention periods and documented deletion/legal-hold rules.
- Regular restore exercises in an isolated environment.
- A recovery runbook covering database, evidence, secrets/configuration, DNS, and application redeployment.
- Alerts for backup failures and missed recovery-point objectives.

A backup is not considered validated until a restore has been tested and recorded.

## 9. Monitoring and operational readiness

Monitor at minimum:

- Application availability, latency, HTTP error rates, and resource saturation.
- Database availability, connection usage, storage, slow queries, and backup status.
- Queue depth, oldest job age, retries, dead-letter volume, and worker health.
- Evidence upload/download failures and storage capacity.
- Authentication failures, privileged actions, authorization denials, and suspicious traffic.
- External provider callback failures and delivery telemetry.

Logs must be structured and access-controlled. Do not log passwords, access tokens, full evidence contents, or unnecessary personal data. Define alert ownership, escalation paths, and incident communications before production launch.

## 10. Availability and scaling

Start with a deployment footprint sized for the expected pilot and load-test results. Use horizontal application scaling only after validating session handling, shared state, database connection limits, and worker idempotency. Scale workers independently from web/API instances. Use database connection pooling where appropriate and test peak collation/reporting workloads.

Do not claim high availability solely because a provider offers multiple zones. Confirm the selected database, storage, queue, and application deployment actually use the required redundancy configuration.

## 11. Decisions still required

- Hosting platform and deployment region.
- Data residency, privacy, and applicable regulatory review.
- PostgreSQL service, high-availability mode, connection pooling, and migration process.
- Object storage provider, retention, and evidence lifecycle.
- Queue/worker technology and operational ownership.
- Identity provider, MFA policy, and privileged access model.
- RPO, RTO, backup retention, and disaster-recovery test frequency.
- Expected user volume, peak submission rate, and performance targets.
- Monitoring provider, on-call ownership, and incident response process.
- Cost ceiling and support model.

## 12. Acceptance checklist

- [ ] Hosting platform and region approved.
- [ ] Development, staging, and production are isolated.
- [ ] TLS, edge protections, and private data services configured.
- [ ] Authentication, MFA policy, and server-side authorization tested.
- [ ] Database migrations and rollback procedure tested.
- [ ] Evidence storage is private and access is audited.
- [ ] Durable jobs, retries, idempotency, and dead-letter handling tested.
- [ ] Encrypted backups configured and restore exercise completed.
- [ ] Monitoring, alerting, and incident runbooks assigned.
- [ ] RPO/RTO and retention policies approved.
- [ ] Security and load tests completed before production launch.

## 13. Relationship to other architecture records

This deployment proposal depends on the decisions in the ADR set, especially authentication and authorization, evidence storage, background jobs, and auditability/backups. If an ADR is rejected or changed, update this document through a reviewed revision. All proposed integrations remain subject to proof of concept and approval.
