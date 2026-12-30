# ADR-0005: Evidence storage and integrity

- **Status:** Proposed
- **Date:** 2026-12-30
- **Decision owner:** Backend lead / security reviewer

## Context
Result documents, photographs, and incident evidence require controlled access and reliable association with submissions. The repository review did not establish a complete production evidence-storage lifecycle.

## Decision
Use private object storage for binary evidence, with database metadata and references stored in PostgreSQL. Require server-side authorization for upload and retrieval, integrity hashes (for example SHA-256), content-type and size validation, malware scanning where appropriate, and auditable access events. Do not expose permanent public object URLs.

## Alternatives considered
- **Store binary files directly in relational database:** possible for small volumes, but can complicate database growth and backup operations.
- **Public or permanently accessible file URLs:** rejected for sensitive evidence.
- **Private object storage plus metadata:** recommended, subject to provider and residency review.

## Consequences
- Define retention, legal hold, deletion, backup, and disaster-recovery policies.
- Use short-lived signed access where appropriate, issued only after authorization.
- Record upload actor, timestamp, hash, file size, media type, and related business record.
- Test evidence retrieval after backup restoration.

## Review questions
- Which storage provider and deployment region satisfy cost, availability, and data-residency requirements?
- What are the evidence retention and deletion rules?
