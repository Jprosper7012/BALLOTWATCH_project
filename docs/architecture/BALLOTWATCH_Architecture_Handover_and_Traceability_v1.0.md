# BallotWatch Architecture Handover and Traceability

**Version:** 1.0  
**Status:** Working handover — verify repository contents and team approvals before closure  
**Workstream:** David — System Design and Architecture

## 1. Purpose

This document consolidates the architecture workstream, explains the relationship between deliverables, identifies known implementation boundaries, and provides a handover checklist. It is not a claim that every proposed architecture component has been implemented.

## 2. Workstream scope

The workstream covers system architecture, data model/ERD, API contracts, mobile architecture, USSD/SMS architecture, technical reviews, security/deployment considerations, architecture decisions, and governance. It does not authorize changes to other contributors' implementation work.

## 3. Deliverable register

The following artifacts were prepared during this workstream. Verify the exact filenames in the repository before declaring the handover complete.

| Deliverable | Expected location | Purpose |
|---|---|---|
| System Architecture v1.0 | `docs/architecture/` | Components, boundaries, interactions, target structure |
| ERD v1.0 | `docs/architecture/` | Logical data entities and relationships |
| API Contract Specification v1.0 | `docs/architecture/` | Client/server endpoint and payload expectations |
| Mobile Architecture v1.0 | `docs/architecture/` | Proposed field/mobile client and offline behavior |
| USSD/SMS Architecture v1.0 | `docs/architecture/` | Proposed low-bandwidth channel and provider integration |
| Technical Architecture Review v1.0 | `docs/architecture/` | Current-state findings, risks, and remediation priorities |
| ADR set v1.0 | `docs/architecture/adr/` | Proposed architecture decisions awaiting approval |
| Deployment Architecture v1.0 | `docs/architecture/` | Proposed hosting, network, data, worker, and operations topology |
| Security Architecture v1.0 | `docs/architecture/` | Identity, authorization, data protection, evidence, monitoring |
| Data Governance and Privacy Architecture v1.0 | `docs/architecture/` | Data classification, lifecycle, privacy and accountability |
| Technical and Development Governance v1.0 | `docs/architecture/` | Change control, reviews, testing, release and documentation process |

Some artifacts include Mermaid `.mmd` diagrams alongside Markdown documents. Keep diagrams and their corresponding documents synchronized.

## 4. How the artifacts fit together

- The System Architecture describes the overall solution and trust boundaries.
- The ERD describes the logical data model; the actual Drizzle schema and migrations remain the implementation source of truth.
- The API Contract describes interfaces consumed by web/mobile/channel clients.
- Mobile and USSD/SMS documents describe proposed clients and integrations that require implementation and approval.
- Security and Data Governance define cross-cutting controls for every component and data flow.
- Deployment Architecture describes the target runtime and operational environment.
- ADRs capture the rationale and approval status of material choices.
- Technical Architecture Review records current-state gaps and recommended remediation.
- Technical Governance defines how the team should maintain and evolve these artifacts and the implementation.

## 5. Current implementation boundary

The repository review identified a Next.js application using TypeScript, Drizzle ORM, and PostgreSQL. The architecture documents describe both existing components and proposed future capabilities.

Do not represent the following as implemented unless separately verified:
- A production-grade native mobile application.
- Production USSD/SMS gateway integration.
- A production OCR service and evidence-processing pipeline.
- Private object storage and a durable background job platform.
- Complete production identity, MFA, and consistent server-side authorization.
- Full operational monitoring, tested disaster recovery, and approved retention governance.

The technical review previously identified security and integrity issues for verification and remediation, including demonstration role-selection behavior, permissive fallback privilege behavior, inconsistent route authorization, client-supplied actor identity, database relationship enforcement, transaction boundaries, and atomic idempotency. Recheck these against the current branch before treating them as current findings or resolved issues.

The README's simulated election seed data must remain clearly distinguished from official election information.

## 6. Decisions still requiring approval

The ADR set is intentionally marked Proposed. The team must approve or revise decisions covering:
- Authentication/identity provider and MFA.
- Mobile framework and device-management approach.
- Offline synchronization and conflict policy.
- Evidence storage, hashing, retention, and access.
- OCR provider and human verification process.
- USSD/SMS providers, consent, and callback security.
- Background job and messaging technology.
- Hosting, key management, backups, monitoring, and recovery objectives.
- Audit integrity, retention, and privacy governance.

Do not change ADR status to Accepted without an authorized team decision. Implementation status must be verified independently.

## 7. Handover and completion checklist

### Repository
- [ ] Confirm all expected documents and diagrams exist.
- [ ] Confirm the intended feature branch is active.
- [ ] Confirm no generated ZIP bundles or secrets were added to the repository.
- [ ] Confirm only David workstream files are included in the commit.
- [ ] Confirm all changes are committed and pushed.
- [ ] Open or update the pull request to the team's agreed target branch.

### Architecture consistency
- [ ] Check that diagrams match their Markdown explanations.
- [ ] Check that API contract and ERD terminology match the implementation.
- [ ] Confirm proposed features are labelled Proposed / Not yet implemented.
- [ ] Confirm technical review findings are either tracked or explicitly accepted.
- [ ] Confirm ADRs retain their correct approval status.

### Team review
- [ ] Architecture documents reviewed by relevant workstream owners.
- [ ] Security and privacy proposals reviewed by accountable reviewers.
- [ ] Data retention and disclosure rules approved by organizational/legal reviewers.
- [ ] Deployment and operational ownership agreed.
- [ ] Open risks assigned owners and target dates.
- [ ] Handover accepted by the project lead.

## 8. Suggested final pull-request summary

This pull request contributes the System Design and Architecture documentation for BallotWatch: system architecture, ERD, API contract, mobile and USSD/SMS architecture proposals, technical architecture review, ADRs, deployment and security architecture, data governance/privacy, and technical development governance. The documents distinguish current repository capabilities from proposed target-state components. ADRs remain Proposed pending authorized team approval. No implementation work owned by other contributors is included.

## 9. Closure statement

The architecture documentation workstream can be considered ready for team review when the repository checklist is complete. It should be considered formally closed only after the project lead and relevant reviewers accept the handover, outstanding decisions have owners, and risks are tracked. Documentation completion alone does not establish production readiness or security/compliance certification.
