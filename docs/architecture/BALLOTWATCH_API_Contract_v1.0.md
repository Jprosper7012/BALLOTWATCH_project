# BallotWatch API Contract Specification

**Document:** API contract and integration reference  
**Version:** 1.0  
**Owner:** David - System Design and Architecture  
**Status:** Baseline derived from the supplied repository; production hardening required  
**Source reviewed:** `src/app/api/*/route.ts`, `src/lib/audit.ts`, `README.md`, and `package.json`  
**Base path:** `/api`  
**Runtime:** Next.js App Router route handlers  
**Data layer:** Drizzle ORM with PostgreSQL; some read operations use the repository's dataset helper

---

## 1. Purpose and scope

This document describes the HTTP API routes currently present in the BallotWatch repository. It records the methods, request fields, response shapes, status codes visible in the implementation, and integration considerations.

This is a code-derived contract for the current demonstration. It is not a claim that production authentication, validation, storage, offline synchronisation, or gateway integrations are complete. Where the code does not define a stable contract, this document marks the behaviour as implementation-dependent or recommends a future standard.

The application is an independent election-monitoring platform. Its simulated data and outputs must not be presented as official election declarations.

## 2. API conventions

| Item | Current behaviour |
|---|---|
| Base path | `/api` |
| Request format | JSON for POST/PATCH bodies where a body is read |
| Successful JSON response | Most JSON handlers use `{ "ok": true, ... }` |
| Error JSON response | Commonly `{ "ok": false, "error": "..." }` |
| Export response | CSV (`text/csv; charset=utf-8`) with UTF-8 BOM |
| Date/time | ISO-8601 strings are used in some responses; accepted date inputs are converted with JavaScript `Date` |
| Authentication | No identity-based authentication is implemented in these route handlers |
| Role context | `bw_role` cookie, set by `/api/session`; `currentRole()` defaults to `super_administrator` when absent |
| API versioning | No version prefix is present |
| Pagination | Not consistently implemented; report listing is capped at 30 |
| Validation | Primarily inline coercion and checks; no shared request-schema validator is visible in the reviewed handlers |

### 2.1 General error behaviour

Explicit status codes found in the route handlers include:

- `400 Bad Request` for invalid or missing values such as unknown role, missing `clientId`, unknown polling unit, invalid decision/status, or unknown export/report type.
- `403 Forbidden` for role checks that reject an operation.
- `404 Not Found` for a submission or incident that cannot be found.
- `500 Internal Server Error` for the health check when its database query fails.

Other database or runtime failures are not consistently translated into a documented JSON error response. Clients should not assume every failure follows the `{ ok: false, error }` shape until a central error handler is implemented.

## 3. Endpoint inventory

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Database connectivity check |
| POST | `/api/session` | Set demonstration role context |
| GET, POST | `/api/submissions` | Submission count and field-result submission |
| POST | `/api/verification` | Record a verification decision |
| POST, PATCH | `/api/incidents` | Create incident and update incident status |
| GET, POST | `/api/reports` | List generated reports and register a report record |
| GET | `/api/export` | Download a CSV dataset |
| POST | `/api/assistant` | Query controlled, read-only demonstration analytics |

## 4. Endpoint contracts

### 4.1 GET `/api/health`

**Purpose:** Checks whether the application can execute `select 1` against PostgreSQL.

**Request:** No body or query parameters.

**Success — HTTP 200**
```json
{ "ok": true }
```

**Failure — HTTP 500**
```json
{ "ok": false }
```

**Notes:** The failure response intentionally does not expose database error details.

### 4.2 POST `/api/session`

**Purpose:** Sets a demonstration role context in a cookie.

**Request JSON**
```json
{
  "role": "verification_officer"
}
```

Allowed role strings in the current handler:

- `super_administrator`
- `verification_officer`
- `data_analyst`
- `situation_room_manager`
- `field_agent`
- `auditor`

**Success — HTTP 200**
```json
{
  "ok": true,
  "role": "verification_officer"
}
```

**Invalid role — HTTP 400**
```json
{ "ok": false, "error": "Unknown role" }
```

**Cookie behaviour:** Sets `bw_role` for path `/`, with an eight-hour max age and `SameSite=Lax`.

**Important security limitation:** This endpoint accepts a role from the request body and does not authenticate the caller or prove that the caller is entitled to assume that role. The helper `currentRole()` also defaults to `super_administrator` if the cookie is absent. This is demonstration-only behaviour and must be replaced before production. A client must not treat this endpoint as secure login or authorization.

### 4.3 GET `/api/submissions`

**Purpose:** Returns the number of result-submission records.

**Request:** No body or query parameters.

**Success — HTTP 200**
```json
{
  "ok": true,
  "count": 12
}
```

The `count` value is the number of rows selected from `result_submissions`; this handler does not return the submission records themselves.

### 4.4 POST `/api/submissions`

**Purpose:** Accepts a field result submission, creates party result entries, optionally records document/OCR and GPS metadata, creates a sync-queue record, sends an in-app notification, and appends an audit event.

**Request JSON — fields read by the handler**
```json
{
  "clientId": "client-generated-unique-id",
  "pollingUnitId": "polling-unit-id",
  "agentId": "user-id",
  "agentName": "Field agent",
  "votes": {
    "APC": 120,
    "PDP": 95,
    "LP": 14,
    "NNPP": 8
  },
  "totalValidVotes": 237,
  "rejectedVotes": 3,
  "accreditation": 250,
  "documentAttached": true,
  "submittedAt": "2026-12-30T10:00:00.000Z",
  "observations": "Optional field observations",
  "source": "mobile",
  "capturedOffline": false,
  "latitude": 6.5244,
  "longitude": 3.3792,
  "accuracyM": 12,
  "deviceId": "MOB-FIELD-01"
}
```

Only `clientId` and a valid `pollingUnitId` are explicitly required by the current handler. The remaining fields are optional in the code and are defaulted or coerced. The example is illustrative, not a complete production validation schema.

**Validation and processing visible in code:**

- Missing `clientId` returns HTTP 400.
- Unknown `pollingUnitId` returns HTTP 400.
- The handler maps vote values for the four party keys `APC`, `PDP`, `LP`, and `NNPP`, rounding and clamping values to non-negative numbers.
- `totalValidVotes` defaults to the computed sum of those four party values.
- `rejectedVotes` defaults to zero; `accreditation` defaults to valid plus rejected votes.
- `documentAttached` controls whether document metadata and an OCR extraction record are created.
- GPS metadata is recorded only when both `latitude` and `longitude` are supplied.
- A client ID already found in `sync_queue` is treated as a duplicate.

**Success — HTTP 200, new submission**
```json
{
  "ok": true,
  "duplicate": false,
  "reference": "BW-SUB-123456",
  "id": "database-generated-id",
  "status": "awaiting_verification",
  "reconciles": true
}
```

`status` is `awaiting_verification` when `documentAttached` is truthy; otherwise it is `processing`. `reconciles` indicates whether the sum of the four party values equals the declared valid-vote total.

**Duplicate acknowledgement — HTTP 200**
```json
{
  "ok": true,
  "duplicate": true,
  "reference": "BW-SUB-123456",
  "message": "Client submission already acknowledged; duplicate prevented."
}
```

**Missing client ID — HTTP 400**
```json
{
  "ok": false,
  "error": "clientId required for idempotent sync"
}
```

**Unknown polling unit — HTTP 400**
```json
{
  "ok": false,
  "error": "Unknown polling unit"
}
```

**Integration and integrity limitations:**

- The duplicate check is a read-before-write check; the handler does not itself demonstrate an atomic database uniqueness guarantee or transaction covering the full submission workflow. Concurrent requests can therefore require stronger database-level idempotency.
- The handler accepts client-supplied actor/agent identifiers and values without a complete shared validation schema.
- The current implementation creates demonstration document metadata and a simulated OCR record; the README says real document storage and OCR remain to be completed or verified.
- The handler writes multiple related records but no encompassing transaction is visible in this route.
- The route does not authenticate that the caller is the assigned field agent.
- The four party keys are hard-coded in this route; confirm the election-specific party model before generalising.

### 4.5 POST `/api/verification`

**Purpose:** Records a human verification decision for a result submission and updates its status.

**Request JSON**
```json
{
  "submissionId": "submission-database-id",
  "decision": "approved",
  "reason": "Figures reconcile with the result sheet.",
  "officer": "Verification officer"
}
```

The handler accepts these decision strings: `approved`, `verified`, `disputed`, `rejected`, `awaiting_verification`.

The `submissionId` and a valid `decision` are required in practice. `reason` and `officer` have defaults in the handler.

**Allowed role strings checked by this handler:** `super_administrator`, `verification_officer`, `national_administrator`, `lga_coordinator`, `state_administrator`.

**Success — HTTP 200**
```json
{
  "ok": true,
  "status": "approved"
}
```

**Forbidden role — HTTP 403**
```json
{
  "ok": false,
  "error": "Role 'field agent' is not permitted to verify results. Separation of duties enforced."
}
```

**Invalid decision — HTTP 400**
```json
{ "ok": false, "error": "Invalid decision" }
```

**Unknown submission — HTTP 404**
```json
{ "ok": false, "error": "Submission not found" }
```

**Notes:** An `approved` decision is stored on the submission as `approved`; the verification record stores `approved_for_aggregation`. The route updates the submission, inserts a verification record, creates a notification, and appends an audit event. No identity-backed officer authentication is visible; the `officer` field is request-supplied. The route does not visibly enforce that the submitting agent and reviewing officer are different authenticated users.

### 4.6 POST `/api/incidents`

**Purpose:** Creates an incident report, an initial incident-history entry, a notification, and an audit event.

**Request JSON — fields read by the handler**
```json
{
  "pollingUnitId": "optional-polling-unit-id",
  "category": "Violence or intimidation",
  "severity": "high",
  "description": "Description of the reported incident",
  "locationShared": true,
  "occurredAt": "2026-12-30T10:00:00.000Z",
  "actor": "Field agent",
  "capturedOffline": false
}
```

All fields are optional in the current handler and have defaults. `pollingUnitId` may be null.

**Success — HTTP 200**
```json
{
  "ok": true,
  "reference": "BW-INC-123456",
  "id": "database-generated-id"
}
```

The initial status is `reported`.

**Notes:** The current handler does not visibly validate category/severity against enumerations, authenticate the reporter, or enforce that the polling unit exists before inserting the incident.

### 4.7 PATCH `/api/incidents`

**Purpose:** Changes an incident's status and appends an incident-history entry.

**Request JSON**
```json
{
  "id": "incident-database-id",
  "status": "under_review",
  "actor": "Situation Room Operator",
  "note": "Investigation assigned."
}
```

Allowed status strings: `reported`, `acknowledged`, `under_review`, `resolved`.

**Success — HTTP 200**
```json
{
  "ok": true,
  "status": "under_review"
}
```

**Forbidden role — HTTP 403**
```json
{
  "ok": false,
  "error": "This role has read-only incident access."
}
```

**Invalid status — HTTP 400**
```json
{ "ok": false, "error": "Invalid status" }
```

**Unknown incident — HTTP 404**
```json
{ "ok": false, "error": "Incident not found" }
```

**Notes:** `field_agent` and `auditor` are rejected. Other roles are not checked against a positive allow-list in this route. The `actor` is request-supplied. Status transition rules are not enforced beyond checking membership in the allowed status list.

### 4.8 GET `/api/reports`

**Purpose:** Lists the 30 most recently generated report records.

**Request:** No body or query parameters.

**Success — HTTP 200**
```json
{
  "ok": true,
  "reports": [
    {
      "id": "report-id",
      "title": "Situation room export"
    }
  ]
}
```

The report object contains the columns returned by Drizzle for `generated_reports`; the exact shape follows the current database schema. The response is limited to 30 rows ordered by `generatedAt` descending.

### 4.9 POST `/api/reports`

**Purpose:** Registers a generated-report record and returns a download URL.

**Request JSON**
```json
{
  "type": "overview",
  "title": "Situation room export",
  "category": "Situation summary",
  "format": "CSV",
  "scope": "National",
  "generatedBy": "Situation Room Operator",
  "rowCount": 100
}
```

Allowed `type` values in the handler: `overview`, `results`, `polling-units`, `submissions`, `incidents`, `audit`, `agents`, `gps`, `coverage`.

Only `type` is required by the explicit validation. Other fields receive defaults.

**Success — HTTP 200**
```json
{
  "ok": true,
  "id": "generated-report-id",
  "download": "/api/export?type=overview"
}
```

**Unknown type — HTTP 400**
```json
{ "ok": false, "error": "Unknown report dataset" }
```

**Forbidden role — HTTP 403**
```json
{
  "ok": false,
  "error": "Report generation is not available for this role."
}
```

`auditor` and `field_agent` are blocked from report generation. This route registers metadata; the returned download endpoint generates the CSV when requested.

### 4.10 GET `/api/export`

**Purpose:** Generates a CSV export from the current demonstration dataset.

**Query parameter:** `type`; defaults to `overview`.

Supported values:

- `overview`
- `results`
- `polling-units`
- `submissions`
- `verification`
- `incidents`
- `audit`
- `agents`
- `gps`
- `coverage`
- `reports`

**Success — HTTP 200**

- Content-Type: `text/csv; charset=utf-8`
- Content-Disposition: attachment; filename `ballotwatch-{type}.csv`
- Body: CSV with a UTF-8 BOM and quoted/escaped cell values.

**Unknown type — HTTP 400**
```json
{ "ok": false, "error": "Unknown export type" }
```

**Important distinction:** The export handler currently reads from `getDataset()` and emits CSV. The README identifies CSV as the live demonstration format; PDF/XLSX/DOCX exports remain to be completed.

**Access-control concern:** No role check is visible in this route. Exports include sensitive categories such as audit details, agent information, and GPS observations. Production access controls and data minimisation are required before exposing these datasets.

### 4.11 POST `/api/assistant`

**Purpose:** Returns a read-only analytics answer based on the demonstration dataset. It selects a response path by matching terms in the question.

**Request JSON**
```json
{
  "question": "What is the reporting status across all LGAs?"
}
```

**Success — HTTP 200**
```json
{
  "ok": true,
  "answer": "Reporting status across ...",
  "metrics": [
    { "label": "Coverage", "value": "..." }
  ],
  "table": {
    "headers": ["LGA", "State", "Polling units"],
    "rows": []
  },
  "queries": ["polling_units.aggregate_by_lga"],
  "note": "Derived from controlled read-only queries ...",
  "generatedAt": "2026-12-30T10:00:00.000Z"
}
```

`metrics` and `table` are included only for response paths that populate them. `queries` and `note` are part of the `Answer` type. The handler does not modify records.

**Notes:** The current implementation is deterministic keyword routing over predefined analytics branches; it is not a general-purpose natural-language query engine. The response explicitly describes the dataset as simulated and says estimates are not certified outcomes.

## 5. Cross-cutting security and reliability review

The following are findings from the reviewed code, not claims of completed controls:

1. **Authentication is not production-ready.** The role cookie is selected by a public POST request. There is no verified user identity or signed, identity-bound session in these handlers.
2. **Default privilege is unsafe.** `currentRole()` returns `super_administrator` when the role cookie is missing. Production behaviour should fail closed.
3. **Authorization is inconsistent.** Some handlers check a role, some block selected roles, and others have no visible role check. `/api/export`, `/api/submissions`, `/api/assistant`, `/api/session`, and incident creation have no visible identity-based access control.
4. **Actor fields are client-supplied.** Fields such as `officer`, `actor`, `generatedBy`, `agentName`, and `agentId` are not bound to a verified principal by the reviewed route code.
5. **Validation is incomplete.** Use shared schemas for types, ranges, enum values, date validity, required fields, and maximum string/array sizes.
6. **Multi-record writes need transactions.** Submission, verification, and incident flows write to multiple tables; transaction boundaries are not visible in the route handlers.
7. **Idempotency needs database enforcement.** Use a unique constraint on the client-generated idempotency key and an atomic insert/conflict strategy.
8. **Sensitive exports need authorization and audit.** Restrict GPS, personal, incident, and audit data to approved roles and scopes.
9. **Rate limiting and abuse controls are not visible.** Add rate limits, payload-size limits, and monitoring to externally reachable write routes.
10. **Stable error contracts are needed.** Standardise error codes, validation details, correlation IDs, and server-side logging without leaking secrets.
11. **No API versioning is present.** Agree a versioning strategy before external mobile or USSD/SMS clients depend on the API.
12. **Production integrations are not represented by these routes.** The README says the native mobile app, USSD/SMS gateway, production document storage/OCR, and secure production offline synchronisation remain to be implemented or verified.

## 6. Recommended production contract standards

These are recommendations for the next implementation phase, not current behaviour:

- Use authenticated sessions or bearer tokens issued by a trusted identity provider; never accept a caller-selected role as proof of identity.
- Derive actor identity, role, and scope from the authenticated server-side principal.
- Fail closed when authentication or role context is missing.
- Apply a shared request-validation layer and publish an OpenAPI 3.x document.
- Use consistent response envelopes and stable machine-readable error codes.
- Use database transactions for related writes.
- Enforce idempotency with a unique database key and atomic conflict handling.
- Add pagination and filtering to collection endpoints.
- Add request correlation IDs, rate limits, payload limits, and security logging.
- Restrict export fields and datasets by role, geography, and purpose.
- Keep original submissions, OCR output, verification decisions, and aggregated results distinct and traceable.
- Version the API before mobile and USSD/SMS clients are released.

## 7. Suggested implementation order

1. Implement identity-backed authentication, server-side RBAC, scope checks, and fail-closed defaults.
2. Add shared validation schemas and standard error handling.
3. Harden submission creation with transactions, unique idempotency keys, and conflict handling.
4. Harden verification and incident status transitions, including authenticated actor identity and separation of duties.
5. Apply access controls and audit logging to reports, exports, assistant queries, and sensitive data.
6. Add pagination, API versioning, OpenAPI documentation, and automated contract tests.
7. Integrate the mobile client and later the selected USSD/SMS gateway against the approved contract.

## 8. Scope boundary and ownership

This document covers the existing web API routes only. It does not define the future native mobile API, USSD/SMS provider protocol, external OCR provider contract, production identity provider, or deployment network topology. Those integrations require separate decisions and contracts.

**Owner:** David - System Design and Architecture  
**Reviewers:** Founder, backend implementation owners, frontend integration owners, and testing/integration lead  
**Change control:** API changes should be made on a feature branch, reviewed, tested, and merged through the repository pull-request workflow described in `README.md`.
