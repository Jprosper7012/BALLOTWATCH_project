# BallotWatch System Architecture Diagram

**Document:** System architecture diagram and component view  
**Version:** 1.0  
**Owner:** David - System Design and Architecture  
**Status:** Architecture baseline for team review  
**Project:** BallotWatch  
**Source basis:** Supplied repository README, package manifest, API route handlers, database schema, and existing System Architecture Document (SAD).

## 1. Purpose

This document provides a visual overview of the BallotWatch architecture. It separates current/implemented components from proposed/planned capabilities. The target design starts as a **modular monolith** around the existing Next.js application and PostgreSQL database; it does not assume every logical component must become a separately deployed microservice.

## 2. Current-state architecture

The repository confirms a browser-facing Next.js application, Next.js App Router route handlers, Drizzle ORM and PostgreSQL.

```mermaid
flowchart TB
    Browser["Web browser"]
    Next["Next.js application<br/>React UI + App Router API routes"]
    Drizzle["Drizzle ORM / data-access layer"]
    PG[("PostgreSQL database")]
    Browser -->|"HTTPS in deployed environments"| Next
    Next --> Drizzle
    Drizzle --> PG
```

**Current-state boundary:** the supplied repository does not contain a native mobile application, a USSD/SMS gateway integration, a production OCR service, or a configured production object-storage service. The current application includes demonstration implementations and simulated data; these must not be represented as production capabilities.

## 3. Proposed target logical architecture

```mermaid
flowchart TB
    subgraph Channels["USER AND FIELD CHANNELS"]
        Web["Web dashboard<br/>Situation room"]
        Mobile["Mobile field app<br/>(planned)"]
        USSD["USSD channel<br/>(planned)"]
        SMS["SMS channel<br/>(planned)"]
    end
    subgraph Edge["SECURE APPLICATION EDGE"]
        WAF["TLS / WAF / rate limits<br/>(deployment capability)"]
        API["Next.js API layer<br/>validation + orchestration"]
        Identity["Identity, sessions<br/>and server-side RBAC"]
        Provider["USSD/SMS provider adapter<br/>(planned)"]
    end
    subgraph App["BALLOTWATCH MODULAR APPLICATION"]
        Catalogue["Election and geography"]
        Assignment["Agent assignments"]
        Intake["Submission intake"]
        Evidence["Evidence metadata<br/>and upload handling"]
        OCR["OCR adapter / worker<br/>(planned)"]
        Review["Human verification"]
        Collation["Deterministic collation"]
        Incident["Incident management"]
        Reporting["Reports and read-only analytics"]
        Sync["Offline sync and idempotency"]
        Audit["Audit event service"]
        Notify["Notification service"]
    end
    subgraph Persistence["PERSISTENCE AND OPERATIONS"]
        DB[("PostgreSQL<br/>transactional records")]
        Object[("Private object storage<br/>(planned)")]
        Queue[("Durable queue / outbox<br/>(planned)")]
        Obs["Logs, metrics and alerts<br/>(planned hardening)"]
        Backup["Encrypted backup and recovery<br/>(deployment requirement)"]
    end
    Web --> WAF
    Mobile -.-> WAF
    USSD -.-> Provider
    SMS -.-> Provider
    Provider -.-> WAF
    WAF --> API
    API --> Identity
    API --> Catalogue
    API --> Assignment
    API --> Intake
    API --> Review
    API --> Incident
    API --> Reporting
    API --> Sync
    Intake --> Evidence
    Evidence -.-> Object
    Evidence -.-> Queue
    Queue -.-> OCR
    OCR -.-> Review
    Review --> Collation
    Catalogue --> DB
    Assignment --> DB
    Intake --> DB
    Evidence --> DB
    Review --> DB
    Collation --> DB
    Incident --> DB
    Reporting --> DB
    Sync --> DB
    Audit --> DB
    API --> Audit
    Notify -.-> Queue
    API -.-> Obs
    DB -.-> Backup
    Object -.-> Backup
```

**Diagram interpretation:** solid arrows show the intended primary request/data flow. Dashed arrows indicate planned integrations or capabilities not confirmed as implemented. Logical modules are boundaries inside the application and do not automatically imply separate microservices.

## 4. Result submission and verification flow

```mermaid
sequenceDiagram
    actor Agent as Field agent
    participant Client as Web / future mobile client
    participant API as BallotWatch API
    participant DB as PostgreSQL
    participant Store as Private evidence storage (planned)
    participant OCR as OCR worker (planned)
    actor Officer as Verification officer
    participant Collation as Collation module
    Agent->>Client: Enter result and capture evidence
    Client->>API: Submit payload + stable idempotency key
    API->>API: Authenticate, validate assignment and payload
    API->>DB: Persist submission and result entries
    API-->>Client: Acknowledge with reference and status
    opt Evidence file supplied
        Client->>API: Upload evidence
        API->>Store: Store private evidence object
        API->>DB: Save evidence metadata
        Store-->>OCR: Queue extraction job (planned)
        OCR->>DB: Save OCR extraction separately (planned)
    end
    Officer->>API: Open review queue
    API->>DB: Load submission, evidence and OCR result
    API-->>Officer: Present evidence for human review
    Officer->>API: Approve, dispute or reject with reason
    API->>DB: Save decision and audit event
    API->>Collation: Notify eligible approved record
    Collation->>DB: Save reproducible aggregate snapshot
```

This is a proposed target workflow. The current repository implements a simplified submission and verification path, but production authentication, private evidence storage, asynchronous OCR, fully atomic writes, and robust idempotency still require work.

## 5. Deployment view (provider-neutral target)

```mermaid
flowchart TB
    Internet["Internet / mobile networks"]
    Edge["CDN / WAF / TLS termination"]
    App["Next.js application instances"]
    Worker["Background worker"]
    DB[("Managed PostgreSQL<br/>private network")]
    Storage[("Private object storage")]
    Queue[("Durable queue")]
    Secrets["Managed secrets"]
    Monitor["Central logs / metrics / alerts"]
    Backup["Encrypted backup vault"]
    Internet --> Edge --> App
    App --> DB
    App --> Storage
    App --> Queue
    Queue --> Worker
    Worker --> DB
    Worker --> Storage
    App --> Secrets
    Worker --> Secrets
    App --> Monitor
    Worker --> Monitor
    DB --> Backup
    Storage --> Backup
```

This is provider-neutral, not a description of a deployed production environment. Hosting region, cloud provider, storage, queue technology, monitoring vendor, data residency and recovery targets remain decisions for the founder and architecture owner.

## 6. Architecture decisions and guardrails

1. **Start with a modular monolith.** Keep domain boundaries clear inside the current Next.js application. Extract a separate worker or service only when there is a concrete operational reason.
2. **Authenticate and authorise on the server.** A caller-selected role or hidden UI control is not proof of identity or permission. Replace demonstration role-selection/default-super-administrator behaviour before production.
3. **Preserve evidence and provenance.** Submitted values, source documents, OCR output, human decisions and aggregate results are distinct records.
4. **Human verification remains authoritative.** OCR may assist review; it must not approve or certify a result.
5. **Make submission sync safe.** Use a stable client idempotency key, a database uniqueness constraint, and an atomic write/acknowledgement strategy.
6. **Use transactions and durable audit.** Business state changes and audit/outbox records should be atomic. Audit failures must not be silently discarded for security-critical actions.
7. **Classify channel trust.** Web, mobile, USSD and SMS sources must be labelled. USSD/SMS observations without document or GPS evidence must not be treated as equivalent to evidence-backed submissions.
8. **Label monitored data accurately.** BallotWatch outputs are independent monitoring observations, not official INEC declarations or certification.

## 7. Implementation status summary

| Component | Status in supplied repository | Architecture treatment |
|---|---|---|
| Web UI | Present | Existing channel |
| Next.js API routes | Present | Existing application/API layer |
| Drizzle ORM | Present | Existing data-access layer |
| PostgreSQL schema | Present | Existing persistence |
| Role/session handling | Demonstration implementation | Replace with real identity and fail-closed RBAC |
| Result submission and verification | Basic routes present | Harden transactions, identity, state machine and idempotency |
| Audit logging | Basic helper present | Strengthen durability and integrity |
| Native mobile app | Not present | Planned channel |
| USSD/SMS gateway | Not present | Planned provider integration |
| Production object storage/OCR | Not configured | Planned evidence pipeline |
| Durable queue/background worker | Not configured | Proposed for asynchronous tasks |
| Production deployment/monitoring | Not established by repository | Provider-neutral target |

## 8. Review and approval

**Owner:** David - System Design and Architecture  
**Reviewers:** Founder, backend and frontend implementation owners, mobile/integration owners, and testing lead.

Before production implementation, confirm the identity provider, mobile stack, evidence storage, OCR provider, USSD/SMS provider, hosting region, backup strategy, data-retention policy and operational recovery targets.

**Document control:** Version 1.0 is an initial architecture baseline for review. Update it when approved decisions or implementation status materially change.
