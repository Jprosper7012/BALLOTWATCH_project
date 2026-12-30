# ADR-0009: Auditability, backups, and operational controls

- **Status:** Proposed — required before production
- **Date:** 2026-12-30
- **Decision owner:** Project technical lead / operations lead

## Context
BallotWatch requires trustworthy records of sensitive actions and recoverability in the event of operational failure. The technical review identified areas requiring stronger audit, backup, monitoring, and operational definition.

## Decision
Define a centralized operational baseline before production: append-oriented audit events for sensitive actions; restricted access to audit data; encrypted backups; documented recovery objectives; environment separation; managed secrets; structured logs and metrics; alerting; and tested incident-response procedures. The team must choose retention and recovery objectives based on legal, operational, and budget requirements.

## Alternatives considered
- **Application logs alone:** insufficient as a durable business audit trail.
- **Periodic backups without restore tests:** cannot demonstrate recoverability.
- **Defined audit and recovery controls with routine tests:** recommended.

## Consequences
- Audit events should capture actor, action, target, timestamp, outcome, and relevant correlation identifiers without unnecessarily copying sensitive data.
- Privileged users must not be able to silently alter audit history.
- Backups need encryption, access separation, retention, and restore testing.
- Define RPO/RTO, monitoring ownership, escalation, and incident communications.

## Review questions
- What are the required RPO, RTO, audit retention, and evidence retention periods?
- Who owns production monitoring, incident response, and restore testing?
