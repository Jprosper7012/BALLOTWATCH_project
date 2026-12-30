# ADR-0008: Background jobs and messaging

- **Status:** Proposed
- **Date:** 2026-12-30
- **Decision owner:** Backend lead / operations lead

## Context
Notifications, OCR, exports, and external gateway callbacks may require work that should not block user-facing requests. The repository review did not establish a production durable queue/worker platform.

## Decision
Use a durable background-job mechanism for asynchronous and retryable work. Select the implementation after evaluating the deployment environment and operational skills. Use an outbox pattern for critical database-to-message handoffs so a committed business change is not lost between the database and a queue.

## Alternatives considered
- **Synchronous processing in API requests:** simple but increases latency and couples availability.
- **In-memory fire-and-forget tasks:** rejected for critical work because process restarts can lose jobs.
- **Durable queue plus workers and outbox:** recommended.

## Consequences
- Define retry, dead-letter, deduplication, ordering, and replay policies.
- Jobs must be idempotent and observable.
- Avoid logging secrets or sensitive payloads.
- Operations must monitor queue depth, age, failure rate, and worker health.

## Review questions
- Which queue technology fits the chosen hosting platform?
- Which workflows require strict ordering or delivery guarantees?
