# BallotWatch Mobile Application Architecture

**Document:** Mobile application architecture and implementation blueprint  
**Version:** 1.0  
**Owner:** David - System Design and Architecture  
**Status:** Proposed architecture for review; native mobile application not present in supplied repository  
**Backend integration:** Existing Next.js App Router API under `/api`  
**Related documents:** `BALLOTWATCH_ERD_v1.0.md`, `BALLOTWATCH_API_Contract_v1.0.md`, `BALLOTWATCH_System_Architecture_v1.0.md`

---

## 1. Purpose and scope

This document defines a proposed mobile architecture for BallotWatch field agents. The mobile application will support assigned polling-unit work, result capture, evidence attachment, incident reporting, secure local storage, and reliable synchronisation where network connectivity is intermittent.

The supplied repository contains a web application and API routes, but no native mobile application. All mobile components and endpoints described as proposed below require implementation and review.

## 2. Recommended architecture

**Recommended starting point:** React Native with Expo and TypeScript, subject to founder/team approval.

Reasons:
- The existing web application uses React and TypeScript, allowing the team to reuse language, types, validation concepts, and some domain logic.
- Expo provides a managed workflow for camera, location, secure storage and application builds.
- A single cross-platform codebase can target Android and iOS.
- A local SQLite database supports structured offline drafts and a durable synchronisation queue.

Do not assume that web UI components can be reused directly in React Native. Share only platform-independent packages such as API types, validation schemas, domain rules and formatting utilities.

**Alternative:** Native Android (Kotlin) may be preferable if the project becomes Android-only and requires extensive device-specific capabilities. Confirm the target devices, team skills, offline requirements and support model before locking the stack.

## 3. Logical mobile architecture

```mermaid
flowchart TB
    Agent["Field agent"]
    UI["React Native screens<br/>Login, assignment, capture, incidents"]
    Domain["Domain layer<br/>validation, vote totals, workflow rules"]
    Auth["Authentication and session manager"]
    Capture["Device capability adapters<br/>camera, GPS, connectivity"]
    Local[("Encrypted local store<br/>SQLite + secure key storage")]
    Sync["Sync engine<br/>outbox, retry, idempotency"]
    API["HTTPS API client"]
    Backend["BallotWatch Next.js API"]
    ServerDB[("PostgreSQL")]

    Agent --> UI
    UI --> Domain
    UI --> Auth
    UI --> Capture
    UI --> Local
    Domain --> Local
    Local --> Sync
    Auth --> API
    Sync --> API
    API --> Backend
    Backend --> ServerDB
```

## 4. Mobile application modules

| Module | Responsibility |
|---|---|
| Authentication | Sign in, refresh/revoke session, sign out, handle expiry |
| Assignment | Retrieve and display the agent's authorised election and polling-unit assignments |
| Result capture | Enter party vote figures, accreditation, rejected ballots and observations |
| Validation | Check required fields, numeric bounds, reconciliation and assignment scope |
| Evidence capture | Capture/select result-sheet images and record metadata |
| GPS capture | Request location permission and record coordinates, accuracy and capture time when available |
| Incident reporting | Capture incident category, severity, description, time and optional location/evidence |
| Local persistence | Save drafts and pending submissions across app restarts |
| Synchronisation | Upload queued submissions and evidence with retry and idempotency |
| Status and feedback | Show draft, queued, syncing, acknowledged, rejected and needs-attention states |
| Diagnostics | Capture app version, device/platform details and non-sensitive sync diagnostics |

## 5. Result submission workflow

1. The agent signs in using an identity verified by the backend.
2. The app retrieves only the agent's authorised election and polling-unit assignments.
3. The agent selects an assigned polling unit and enters the result figures.
4. The app performs local validation and clearly displays reconciliation differences; it does not alter figures silently.
5. The agent captures the result-sheet evidence and, where permitted, location metadata.
6. The app stores the draft and evidence references locally.
7. When the agent submits, the app creates a stable client-generated idempotency key and marks the record as queued.
8. The sync engine sends the submission to the backend when connectivity is available.
9. The server validates identity, assignment, payload and idempotency key, then returns a server reference and accepted status.
10. The app stores the acknowledgement and displays the server-side status.
11. A verification officer reviews the submission through the authorised review workflow. The mobile client must not approve its own submission.

## 6. Offline-first data and synchronisation design

### 6.1 Local record states

| State | Meaning |
|---|---|
| `draft` | Saved locally; not submitted |
| `queued` | Submitted by agent; waiting for network or sync worker |
| `syncing` | Upload request is in progress |
| `acknowledged` | Server has accepted the request and returned a reference |
| `needs_attention` | Server rejected the request or agent action is required |
| `verified` | Server reports a verification outcome; read-only to the field agent |

These are suggested client presentation states. The server remains authoritative for accepted and verification statuses.

### 6.2 Suggested local outbox fields

| Field | Purpose |
|---|---|
| `local_id` | Local primary key |
| `client_submission_id` | Stable UUID/idempotency key generated once per logical submission |
| `server_submission_id` | Server ID after acknowledgement; nullable before sync |
| `payload_json` | Validated submission payload |
| `evidence_local_uri` | Local protected file reference, if evidence exists |
| `state` | Local sync state |
| `attempt_count` | Number of upload attempts |
| `next_attempt_at` | Backoff scheduling |
| `last_error_code` | Safe machine-readable failure reason |
| `created_at`, `updated_at` | Local timestamps |

### 6.3 Synchronisation rules

- Never generate a new idempotency key when retrying the same logical submission.
- Use an atomic server-side uniqueness constraint for the idempotency key, scoped to the authenticated agent or tenant as designed.
- The server should return the original acknowledgement for a duplicate key with the same payload; conflicting payload reuse should return a conflict response.
- Retry transient network errors with exponential backoff and jitter. Do not endlessly retry permanent validation or authorisation failures.
- Upload evidence using a resumable or retryable upload protocol; verify file size, type and integrity on the server.
- Do not delete local pending data until the server acknowledgement and evidence-upload completion are safely recorded.
- Provide a visible manual retry and support reference for records in `needs_attention`.
- Handle app termination and device restart without losing queued records.
- Do not assume the device clock is accurate; store device capture time and server receipt time separately.

## 7. Security and privacy requirements

1. **Identity-backed authentication:** use a trusted backend-issued session or token. The current demonstration `/api/session` role-selection endpoint is not suitable for mobile production authentication.
2. **Authorisation:** derive the agent identity, role and polling-unit scope on the server. Do not trust `agentId`, role, or assignment identifiers supplied by the client without server-side checks.
3. **Secure token storage:** store refresh credentials in platform secure storage (Keychain/Keystore-backed); avoid plain preferences or unencrypted files.
4. **Local data protection:** encrypt sensitive local records and evidence at rest where supported; protect encryption keys using OS secure storage.
5. **Device loss:** support session revocation, remote credential invalidation and short-lived access tokens. Define what happens to queued submissions on a lost device.
6. **Evidence protection:** avoid public file URLs; use private object storage and short-lived authorised upload/download access.
7. **Least privilege:** request camera and location permissions only when the feature is used. Explain why each permission is needed.
8. **Transport security:** use HTTPS and validate certificates; consider certificate pinning only with an operational certificate-rotation plan.
9. **Data minimisation:** collect only necessary device and location data. Do not collect continuous background location unless separately justified and approved.
10. **Auditability:** retain authenticated actor identity, server receipt time, submission reference and meaningful state transitions in server-side audit records.
11. **App integrity:** define minimum supported OS versions, secure build/release signing, dependency scanning and a process for urgent security updates.
12. **Shared-device policy:** define agent sign-out, local data isolation, and whether multiple agents may use one device.

## 8. Proposed mobile-to-backend API requirements

The existing API contract documents the current web API. The following capabilities are required for a production mobile client and may require new or revised endpoints:

| Capability | Proposed API operation | Notes |
|---|---|---|
| Sign in | `POST /api/auth/login` | Proposed; identity provider and token/session model to be selected |
| Refresh session | `POST /api/auth/refresh` | Proposed; rotate refresh credentials |
| Sign out/revoke | `POST /api/auth/logout` | Proposed |
| Fetch assignments | `GET /api/mobile/assignments` | Proposed; server scopes to authenticated agent |
| Fetch reference data | `GET /api/mobile/reference-data` | Proposed; versioned and cacheable |
| Submit result | `POST /api/submissions` | Existing route; extend with authenticated principal, robust idempotency and validation |
| Upload evidence | `POST /api/evidence` or signed upload flow | Proposed; private storage and file integrity validation |
| Sync status | `GET /api/mobile/sync-status` | Proposed; reconcile pending client IDs with server acknowledgements |
| Create incident | `POST /api/incidents` | Existing route; add authentication, assignment/scope checks and validation |

These proposed routes are not currently asserted to exist. The existing `/api/submissions` and `/api/incidents` handlers require hardening before they are considered safe mobile production interfaces.

## 9. Failure and recovery scenarios

| Scenario | Expected mobile behaviour |
|---|---|
| No network before submission | Save draft locally; show offline indicator |
| Network drops during submit | Keep same idempotency key; retry safely |
| Server accepts but response is lost | Retry same key; server returns original acknowledgement |
| Invalid figures or missing required data | Show field-level validation; do not queue as ready to submit |
| Assignment revoked | Server rejects request; mark `needs_attention`; refresh assignments |
| Session expires | Pause sync, renew session securely or request sign-in; do not discard queue |
| Evidence upload fails | Keep protected local evidence; retry upload without creating a duplicate submission |
| Device restarts | Restore local draft and outbox state |
| Duplicate key with different payload | Surface conflict; preserve both audit context and user-visible error; never silently overwrite |
| Device lost | Revoke session; follow approved local-data and incident-response policy |

## 10. Testing strategy

- Unit tests for vote calculations, validation, state transitions and retry policy.
- API contract tests for authentication, assignment scope, idempotency and error handling.
- Integration tests for local database persistence and upload queue recovery.
- Device tests on supported Android/iOS versions and representative low-cost devices.
- Network tests for airplane mode, intermittent connectivity, slow upload, timeout and duplicate request scenarios.
- Security tests for token storage, local data exposure, role escalation and unauthorised polling-unit access.
- Usability tests with field agents for legibility, low-light capture, accessibility and clear sync status.
- End-to-end tests from assigned polling unit through server acknowledgement and officer verification.

## 11. Decisions requiring team approval

Before implementation, confirm:

1. Android-only or Android and iOS support.
2. React Native/Expo versus native Android.
3. Supported device and OS versions.
4. Authentication provider and session/token lifecycle.
5. Offline retention duration and lost-device policy.
6. Evidence image quality, size limits and upload approach.
7. Location capture policy and consent/notice.
8. Expected number of field agents and peak synchronisation volume.
9. Mobile release ownership, app signing and update distribution.
10. Whether field devices are organisation-managed or personally owned.

## 12. Scope and ownership

This document is the proposed mobile architecture baseline. It does not deliver a working mobile app, implement new endpoints, select a vendor, or approve collection of personal/location data.

**Owner:** David - System Design and Architecture  
**Reviewers:** Founder, backend/API owner, mobile implementation owner, security/privacy reviewer and testing lead.

**Document control:** Update this blueprint when the mobile stack, identity model, offline protocol or approved field workflow changes.
