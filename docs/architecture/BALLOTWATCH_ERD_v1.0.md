# BallotWatch - Database Entity Relationship Model (ERD)

**Document:** Database ERD and data-model review  
**Version:** 1.0  
**Owner:** David - System Design and Architecture
**Status:** Proposed design baseline; review required before migration  
**Source reviewed:** `src/db/schema.ts` in the supplied repository archive

## 1. Purpose and modelling note

This document records the database structure currently declared in the repository and proposes the logical relationships that should govern it. It is an architectural design artifact, not a database migration.

The current Drizzle schema declares **23 tables**. The relationship lines below are inferred from matching identifier columns and the domain model. The current schema does not declare Drizzle `references()` foreign-key constraints, so these relationships are **not currently enforced by the database**. Confirm the intended optionality and delete/update behaviour with the founder and implementation owners before applying migrations.

## 2. Entity relationship diagram

The Mermaid ER diagram shows the intended logical relationships. `||--o{` means one parent can have many child rows; `o|--o{` indicates an optional parent reference on the child side. Tables without a line are standalone, polymorphic, or need a separate design decision.

```mermaid
erDiagram
    ROLES ||--o{ USERS : assigns
    STATES o|--o{ USERS : scopes
    LGAS o|--o{ USERS : scopes

    STATES ||--o{ LGAS : contains
    LGAS ||--o{ WARDS : contains
    STATES ||--o{ POLLING_UNITS : contains
    LGAS ||--o{ POLLING_UNITS : contains
    WARDS ||--o{ POLLING_UNITS : contains

    ELECTIONS ||--o{ CANDIDATES : includes
    PARTIES ||--o{ CANDIDATES : fields
    USERS ||--o{ AGENT_ASSIGNMENTS : receives
    POLLING_UNITS ||--o{ AGENT_ASSIGNMENTS : assigned_to
    ELECTIONS ||--o{ AGENT_ASSIGNMENTS : for

    ELECTIONS ||--o{ RESULT_SUBMISSIONS : receives
    POLLING_UNITS ||--o{ RESULT_SUBMISSIONS : records_at
    USERS o|--o{ RESULT_SUBMISSIONS : submits
    RESULT_SUBMISSIONS ||--o{ RESULT_ENTRIES : contains
    PARTIES ||--o{ RESULT_ENTRIES : receives_votes
    RESULT_SUBMISSIONS ||--o{ RESULT_DOCUMENTS : attaches
    RESULT_DOCUMENTS o|--o{ OCR_EXTRACTIONS : processed_into
    RESULT_SUBMISSIONS ||--o{ OCR_EXTRACTIONS : extracted_for
    RESULT_SUBMISSIONS ||--o{ VERIFICATION_RECORDS : reviewed_by
    USERS o|--o{ VERIFICATION_RECORDS : officer
    RESULT_SUBMISSIONS o|--o{ GPS_OBSERVATIONS : located_by

    POLLING_UNITS o|--o{ INCIDENT_REPORTS : reported_at
    USERS o|--o{ INCIDENT_REPORTS : reports
    INCIDENT_REPORTS ||--o{ INCIDENT_UPDATES : has_history

    ELECTIONS ||--o{ AGGREGATION_SNAPSHOTS : summarizes
```

## 3. Current entities and key identifiers

| Table | Primary key | Important relationship fields | Purpose |
|---|---|---|---|
| `roles` | `id` | — | Role definitions and permission lists |
| `users` | `id` | `role_id`, `state_id`, `lga_id` | User identity and operational scope |
| `elections` | `id` | — | Election events |
| `parties` | `id` | — | Political parties |
| `candidates` | `id` | `election_id`, `party_id` | Candidates by election and party |
| `states` | `id` | — | State-level geography |
| `lgas` | `id` | `state_id` | Local government areas |
| `wards` | `id` | `lga_id` | Electoral wards |
| `polling_units` | `id` | `state_id`, `lga_id`, `ward_id` | Polling locations |
| `agent_assignments` | `id` | `user_id`, `polling_unit_id`, `election_id` | Assigns agents to polling units for an election |
| `result_submissions` | `id` | `election_id`, `polling_unit_id`, `agent_id` | Submitted polling-unit result record |
| `result_entries` | `id` | `submission_id`, `party_id` | Vote totals by party within a submission |
| `result_documents` | `id` | `submission_id` | Uploaded result-sheet metadata and storage path |
| `ocr_extractions` | `id` | `document_id`, `submission_id` | OCR output and confidence |
| `verification_records` | `id` | `submission_id`, `officer_id` | Verification decisions and history |
| `gps_observations` | `id` | `submission_id` | GPS observations associated with a submission |
| `incident_reports` | `id` | `polling_unit_id`, `agent_id` | Field incident reports |
| `incident_updates` | `id` | `incident_id` | Incident status/history updates |
| `notifications` | `id` | `recipient` (text) | In-app or other channel notifications |
| `sync_queue` | `id` | `client_id` (unique) | Offline synchronisation queue/payload records |
| `audit_logs` | `id` | `entity_type`, `entity_id` (polymorphic text) | Audit events |
| `aggregation_snapshots` | `id` | `election_id`, `area_id` | Stored aggregation results by geography level |
| `generated_reports` | `id` | `generated_by` (text) | Generated report metadata |
| `settings` | `key` | — | Key/value application settings |

## 4. Relationship and integrity recommendations

The following are proposed constraints. They are not present as enforced foreign keys in the inspected schema.

| Child column | Parent key | Recommended rule |
|---|---|---|
| `users.role_id` | `roles.id` | Required FK; restrict deletion of an in-use role |
| `users.state_id` | `states.id` | Nullable FK; validate scope consistency with `lga_id` |
| `users.lga_id` | `lgas.id` | Nullable FK; ensure the LGA belongs to the selected state |
| `lgas.state_id` | `states.id` | Required FK; restrict deletion while referenced |
| `wards.lga_id` | `lgas.id` | Required FK |
| `polling_units.state_id` | `states.id` | Required FK |
| `polling_units.lga_id` | `lgas.id` | Required FK |
| `polling_units.ward_id` | `wards.id` | Required FK; enforce geographic consistency across all three IDs |
| `candidates.election_id` | `elections.id` | Required FK |
| `candidates.party_id` | `parties.id` | Required FK |
| `agent_assignments.user_id` | `users.id` | Required FK |
| `agent_assignments.polling_unit_id` | `polling_units.id` | Required FK |
| `agent_assignments.election_id` | `elections.id` | Required FK |
| `result_submissions.election_id` | `elections.id` | Required FK |
| `result_submissions.polling_unit_id` | `polling_units.id` | Required FK |
| `result_submissions.agent_id` | `users.id` | Nullable FK for non-agent channels; otherwise require it by source type |
| `result_entries.submission_id` | `result_submissions.id` | Required FK; cascade only if policy permits hard deletion (prefer retention) |
| `result_entries.party_id` | `parties.id` | Required FK |
| `result_documents.submission_id` | `result_submissions.id` | Required FK; preserve document metadata and object retention policy |
| `ocr_extractions.document_id` | `result_documents.id` | Nullable FK |
| `ocr_extractions.submission_id` | `result_submissions.id` | Required FK |
| `verification_records.submission_id` | `result_submissions.id` | Required FK; preserve verification history |
| `verification_records.officer_id` | `users.id` | Nullable FK only if system/service decisions are allowed; otherwise required |
| `gps_observations.submission_id` | `result_submissions.id` | Nullable FK for standalone/device observations if supported |
| `incident_reports.polling_unit_id` | `polling_units.id` | Nullable FK for incidents not tied to a known polling unit |
| `incident_reports.agent_id` | `users.id` | Nullable FK for anonymous/external reporting if supported |
| `incident_updates.incident_id` | `incident_reports.id` | Required FK; retain update history |
| `aggregation_snapshots.election_id` | `elections.id` | Required FK |

## 5. Important design decisions still required

1. **Candidate and party uniqueness:** decide whether `(election_id, party_id, position)` or another combination must be unique. A candidate may need a party affiliation history if the product scope requires it.
2. **Assignment uniqueness:** consider a unique constraint on `(user_id, polling_unit_id, election_id)` to prevent duplicate active assignments, with a defined policy for reassignment/history.
3. **Result entry uniqueness:** add a unique constraint on `(submission_id, party_id)` unless multiple lines per party are an explicit requirement.
4. **Submission idempotency:** define a stable idempotency key and enforce uniqueness in the server-side persistence flow. `sync_queue.client_id` is unique, but the schema does not yet formally link a queue item to the resulting submission.
5. **Election-specific parties/candidates:** ensure result entries only reference parties/candidates valid for the relevant election. A simple FK to `parties` cannot enforce this cross-table rule alone.
6. **Geographic consistency:** prevent a polling unit's `state_id`, `lga_id`, and `ward_id` from referring to different geographic branches. Consider composite keys or controlled validation.
7. **Audit actor and entity references:** `audit_logs.entity_type/entity_id` is polymorphic and cannot use a conventional FK to every entity. Define an append-only audit service and retention/tamper-evidence controls. Consider a nullable `actor_user_id` FK while retaining an actor snapshot for historical readability.
8. **Notifications and reports:** `notifications.recipient` and `generated_reports.generated_by` are text fields. Decide whether they should reference users, roles, groups, or external recipients, and model delivery attempts separately if required.
9. **Aggregation scope:** `aggregation_snapshots.area_id` is polymorphic across geography levels. Define how `level` determines the referenced geography table and validate it. Consider a typed scope model or separate nullable geography keys with a check constraint.
10. **Sync queue lifecycle:** `synced_at` currently defaults to `now()` even though the status can represent pending work. It should be nullable until successful sync, with retry/error metadata and a clear relationship to the created submission.
11. **Data types and checks:** use a date type for `election_date` if it is a calendar date; add non-negative checks for vote counts, registered voters, file sizes and attempts; validate latitude/longitude bounds and controlled status values.
12. **Deletion and retention:** election evidence, submitted results, verification decisions, incident history and audit records should generally be retained/soft-deleted under a documented retention policy rather than cascaded away.

## 6. Suggested implementation sequence

1. Confirm the logical relationships and nullable cases with the founder and relevant backend owners.
2. Add Drizzle `references()` definitions and supporting indexes in a reviewed migration.
3. Clean and validate existing data before enabling constraints; identify orphaned IDs first.
4. Add unique/check constraints for assignments, result entries and numeric/geographic validity.
5. Add integration tests for referential integrity, deletion behaviour and cross-election validation.
6. Update API contracts and this ERD whenever the schema changes.

## 7. Scope boundary

This document defines the data model and database architecture. It does not implement authentication, result collation, OCR, mobile clients, USSD/SMS gateways, or application business logic. Those remain implementation or integration tasks assigned elsewhere. David's responsibility is to review the design, agree the constraints and review migrations for architectural consistency.

