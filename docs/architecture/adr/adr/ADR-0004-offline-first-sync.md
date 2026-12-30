# ADR-0004: Offline-first field data and synchronization

- **Status:** Proposed
- **Date:** 2026-12-30
- **Decision owner:** Mobile lead / backend lead

## Context
Field reporting may occur where connectivity is intermittent. The mobile architecture proposal includes local persistence and a synchronization outbox. Duplicate submissions and conflicting updates could affect the integrity of election records.

## Decision
Design field capture around durable local records and an explicit synchronization outbox. Assign each client-created operation a stable idempotency identifier. The server must enforce idempotency atomically, validate the authenticated actor and assignment scope, and return a durable outcome. Define conflict rules per data type rather than relying on last-write-wins for election results or evidence.

## Alternatives considered
- **Online-only submission:** simpler but unreliable in low-connectivity environments.
- **Blind retry without idempotency:** risks duplicate records.
- **Offline outbox with server-enforced idempotency:** recommended.

## Consequences
- Local data requires encryption, access controls, retention limits, and a secure deletion strategy.
- The API must persist and enforce idempotency keys within the same transaction as the associated operation.
- The UI must distinguish queued, syncing, accepted, rejected, and conflict states.
- Retry policies need bounded exponential backoff and observability.

## Review questions
- Which record types may be edited after submission?
- What is the authoritative conflict-resolution process for result data?
- How long may unsynchronized records remain on a device?
