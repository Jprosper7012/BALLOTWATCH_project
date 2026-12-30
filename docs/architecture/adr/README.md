# BallotWatch Architecture Decision Records

**Status:** Initial proposal set — all decisions are pending review and approval.

## Purpose
Architecture Decision Records (ADRs) capture significant technical decisions, their context, alternatives, consequences, and approval status. These records complement the System Architecture, API Contract, Mobile Architecture, USSD/SMS Architecture, and Technical Architecture Review.

## Status convention
- **Proposed:** recommended for review; not yet approved.
- **Accepted:** formally approved by the project team.
- **Superseded:** replaced by a later ADR.
- **Rejected:** considered and not selected.

Do not mark an ADR as Accepted until the responsible project stakeholders approve it.

## Decision records
1. [ADR-0001 — Application architecture style](ADR-0001-application-architecture-style.md)
2. [ADR-0002 — Authentication and authorization](ADR-0002-authentication-and-authorization.md)
3. [ADR-0003 — Mobile application technology](ADR-0003-mobile-application-technology.md)
4. [ADR-0004 — Offline-first field data and synchronization](ADR-0004-offline-first-sync.md)
5. [ADR-0005 — Evidence storage and integrity](ADR-0005-evidence-storage-and-integrity.md)
6. [ADR-0006 — OCR and document processing](ADR-0006-ocr-document-processing.md)
7. [ADR-0007 — USSD and SMS integration](ADR-0007-ussd-sms-integration.md)
8. [ADR-0008 — Background jobs and messaging](ADR-0008-background-jobs-and-messaging.md)
9. [ADR-0009 — Auditability, backups, and operational controls](ADR-0009-auditability-backups-operations.md)

## Approval workflow
For each ADR, reviewers should record the decision date, approver(s), and any conditions. If a decision changes, create a new ADR that supersedes the old one rather than silently rewriting the historical rationale.
