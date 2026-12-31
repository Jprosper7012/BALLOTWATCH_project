# BallotWatch USSD/SMS Architecture
**Version:** 1.0  
**Workstream:** System Design and Architecture  
**Status:** Proposed architecture for review  
**Owner:** David's workstream

## 1. Purpose and scope

This document proposes an architecture for extending BallotWatch with USSD and SMS channels. The channels are intended to make selected workflows available to people using basic mobile phones or operating with limited or intermittent internet connectivity.

This is a design proposal, not a statement that a USSD gateway, SMS provider, or production messaging integration is currently deployed. The repository currently provides a Next.js application and API route structure; the telecom-facing adapters and operational integrations described here require implementation and provider configuration.

### In scope
- USSD sessions for guided submission of a limited set of election-related reports.
- SMS acknowledgements and status notifications.
- Integration with existing BallotWatch submission and incident workflows through authenticated backend services.
- Validation, abuse prevention, privacy, auditability, reliability, and operational monitoring.

### Out of scope for this version
- Selecting or contracting a telecom aggregator.
- Provider-specific API credentials, short codes, sender IDs, or commercial arrangements.
- Treating an SMS or USSD interaction as proof of a person's identity or eligibility to vote.
- Replacing the full web or proposed mobile application experience.
- Publishing sensitive incident details through SMS.

## 2. Design principles

1. **Channel-neutral business logic:** USSD, SMS, web, and mobile clients must use shared backend services and validation rules.
2. **Minimal data collection:** collect only the information needed to route and process a report.
3. **Explicit consent:** obtain and record consent before sending non-essential or recurring SMS notifications.
4. **No sensitive details in SMS:** messages should contain a neutral acknowledgement or reference code, not personal information or sensitive allegations.
5. **Idempotent processing:** repeated gateway callbacks or user retries must not create duplicate reports.
6. **Provider isolation:** provider-specific request formats must be contained in adapters.
7. **Human review:** automated channel intake must not independently determine the truth of an allegation or make enforcement decisions.
8. **Graceful degradation:** provide clear fallback instructions when a session expires, a message cannot be delivered, or the service is unavailable.

## 3. High-level architecture

The telecom provider or aggregator connects to a BallotWatch channel gateway. The gateway authenticates and validates inbound callbacks, normalizes provider-specific payloads, and forwards them to channel orchestration services. Those services invoke shared application services and persist data through the existing backend/data layer.

Outbound notifications are created by application events and placed on a durable queue. A worker sends them through the configured SMS provider, records provider message identifiers and delivery status, and retries eligible failures according to a bounded policy.

```mermaid
flowchart TB
    Citizen["Citizen / Field User"]
    USSD["USSD Network / Aggregator"]
    SMS["SMS Network / Aggregator"]
    Adapter["Telecom Channel Gateway<br/>Provider adapters + callback authentication"]
    USSDFlow["USSD Session Orchestrator"]
    SMSIn["Inbound SMS Handler<br/>(optional, controlled keywords)"]
    App["BallotWatch Application Services<br/>Validation â€¢ Authorization â€¢ Case workflow"]
    API["Existing Next.js API layer<br/>Hardened channel endpoints"]
    DB[("PostgreSQL Database")]
    Queue[("Durable Notification Queue")]
    Worker["SMS Notification Worker"]
    Provider["Configured SMS Provider"]
    Ops["Monitoring â€¢ Audit â€¢ Dead-letter review"]

    Citizen --> USSD
    Citizen --> SMS
    USSD <--> Adapter
    SMS --> Adapter
    Adapter --> USSDFlow
    Adapter --> SMSIn
    USSDFlow --> App
    SMSIn --> App
    App --> API
    API <--> DB
    App --> Queue
    Queue --> Worker
    Worker --> Provider
    Provider --> SMS
    Adapter --> Ops
    USSDFlow --> Ops
    SMSIn --> Ops
    Worker --> Ops
```

## 4. Channel responsibilities

### 4.1 USSD

USSD is suitable for short, menu-driven interactions. It is session-based and typically has strict time and character limits determined by the provider and network.

A proposed menu should remain short and should not attempt to reproduce the full web application. Example:

```text
Welcome to BallotWatch
1. Submit a report
2. Check report status
3. Help / safety information
0. Exit
```

A report flow may collect a category, broad location, optional polling-unit reference, and a short structured description. Avoid requesting passwords, national identity numbers, voter-card numbers, or other high-risk identifiers through an untrusted USSD channel.

The orchestrator should maintain a short-lived session state keyed by a provider session identifier and a server-generated correlation ID. Do not rely on the caller's phone number alone as a unique session key. Validate each state transition server-side and expire abandoned sessions.

**USSD interaction sequence**
1. Aggregator sends a signed/authenticated session callback.
2. Gateway validates provider identity, request timestamp, signature or shared-secret mechanism, and replay protection.
3. Orchestrator loads or creates the session state.
4. User input is validated against the current menu state.
5. On completion, the application service validates and stores the report.
6. The user receives a concise confirmation and non-sensitive reference code.
7. The session state is closed or allowed to expire.

### 4.2 SMS

SMS is best treated as an asynchronous notification channel. Initial scope should focus on:
- Receipt acknowledgement with a reference code.
- Status-change notification where the user has consented and the message is appropriate.
- Service notices and help instructions.
- Carefully controlled operational alerts to authorized recipients.

If inbound SMS keywords are later supported, they should use a small allow-list (for example, `HELP` and `STOP`) and should not accept unrestricted sensitive reports by free text without a defined moderation and verification process.

SMS delivery is not guaranteed. A provider acceptance response is not proof that a handset received or displayed the message. Track queued, submitted, delivered, failed, and unknown states separately where the provider exposes them.

## 5. Proposed service components

| Component | Responsibility |
|---|---|
| Telecom adapter | Provider-specific callback parsing, signature validation, response formatting, and provider error mapping. |
| USSD orchestrator | Session lifecycle, menu state, timeout handling, input validation, and response rendering. |
| Inbound SMS handler | Keyword allow-list, consent commands, and optional controlled inbound workflows. |
| Channel application service | Shared business rules, report validation, authorization, and calls to existing domain services. |
| Notification service | Message templates, consent checks, recipient selection, and enqueueing. |
| Notification worker | Queue consumption, provider submission, bounded retries, and delivery-status updates. |
| Audit and monitoring | Correlation IDs, security events, delivery metrics, and operational alerts. |

Provider-specific code must not be embedded in domain services. The adapter should translate provider payloads into a stable internal request model.

## 6. Proposed API boundary

The following are logical endpoint contracts for implementation planning. They are not claims that these endpoints already exist.

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/channels/ussd/callback` | POST | Receive USSD gateway callbacks. |
| `/api/channels/sms/inbound` | POST | Receive provider inbound SMS callbacks, if enabled. |
| `/api/channels/sms/status` | POST | Receive delivery-status callbacks. |
| `/api/channels/notifications` | Internal | Enqueue an approved notification from an application event. |
| `/api/channels/health` | GET | Report channel adapter and queue health without exposing secrets. |

### API requirements
- Authenticate provider callbacks using the strongest mechanism supported by the provider (for example, HMAC signatures, mutual TLS, or a securely managed shared secret).
- Validate timestamps and reject stale or replayed requests.
- Apply schema validation, request-size limits, content-type checks, and rate limits.
- Use an idempotency key derived from a trusted provider message/session identifier plus event type.
- Return provider-compatible responses quickly; move slow work to background processing where the protocol permits.
- Never expose internal stack traces, database details, or secrets in callback responses.
- Keep channel endpoints separate from public user-facing endpoints and apply least-privilege service authorization.

## 7. Data model additions (proposed)

These entities are conceptual additions and require review against the existing ERD before implementation.

| Entity | Important fields | Purpose |
|---|---|---|
| `channel_sessions` | `id`, `provider`, `provider_session_id`, `channel`, `state`, `expires_at`, `created_at` | Tracks short-lived USSD state. |
| `channel_events` | `id`, `provider`, `provider_event_id`, `event_type`, `idempotency_key`, `processed_at`, `status` | Deduplicates and audits inbound callbacks. |
| `notification_consents` | `id`, `phone_number_hash_or_encrypted`, `purpose`, `status`, `captured_at`, `revoked_at`, `source` | Records purpose-specific consent and revocation. |
| `notification_messages` | `id`, `recipient_reference`, `template_key`, `related_record_id`, `status`, `provider_message_id`, `attempt_count`, `created_at` | Tracks outbound messages and delivery lifecycle. |
| `notification_attempts` | `id`, `notification_id`, `provider_response_code`, `attempted_at`, `outcome` | Records each provider submission attempt. |

Phone numbers are personal data. Store them encrypted or in a protected form appropriate to the deployment, restrict access, and avoid logging full numbers. A keyed hash may support lookup or deduplication, but cannot replace encrypted storage where the number must be used for delivery.

## 8. Security, privacy, and abuse controls

- **Provider authentication:** verify callback signatures or equivalent credentials; rotate secrets and store them in a secret manager.
- **Replay protection:** validate timestamps/nonces where available and enforce unique provider event identifiers.
- **Rate limiting:** apply per-provider, per-number, per-session, and network-level controls with abuse monitoring.
- **Input handling:** enforce length limits, normalize text safely, reject unexpected fields, and prevent injection into logs or templates.
- **Authorization:** channel intake must use narrowly scoped service identities; user-submitted data must not grant administrative permissions.
- **Identity limitations:** caller ID and SMS possession are weak signals and must not be treated as strong authentication or proof of voter eligibility.
- **Consent:** record purpose, time, source, and status; support opt-out (such as `STOP`) where applicable; suppress further non-essential messages after opt-out.
- **Data minimization:** do not request or transmit passwords, authentication codes, full identity documents, or unnecessary personal identifiers.
- **Sensitive content:** SMS must not contain detailed allegations, witness identities, or sensitive case status.
- **Retention:** define retention periods for session payloads, raw provider callbacks, phone numbers, and delivery logs; delete or anonymize data when no longer needed.
- **Audit:** log actor/service, action, timestamp, correlation ID, and outcome while redacting secrets and personal data.
- **Operational security:** protect dashboards and dead-letter queues with role-based access and audit all access.

## 9. Reliability and failure handling

| Failure | Expected handling |
|---|---|
| USSD session expires | Return a short expiry message where possible; discard temporary state after its retention window. User can restart. |
| Duplicate callback | Detect idempotency key and return the prior result without creating a second report. |
| Invalid provider signature | Reject request, record a security event, and alert on repeated failures. |
| Backend unavailable | Return a provider-compatible temporary failure; do not falsely confirm report creation. Retry only when protocol semantics make it safe. |
| SMS provider timeout | Mark outcome unknown; reconcile by provider message ID or status callback before retrying to avoid duplicate messages. |
| SMS delivery failure | Apply bounded retry for retryable errors; classify permanent failures and stop. |
| Queue backlog | Alert on queue age/depth; scale workers and preserve message ordering where required. |
| Poison message | Move to a dead-letter queue after bounded attempts and require authorized review. |
| Provider outage | Circuit-break outbound requests, retain queued notifications, and display channel health to operators. |

All retries must be bounded, observable, and safe against duplicate side effects. Use exponential backoff with jitter for retryable failures. Do not retry permanent validation or authorization failures.

## 10. Monitoring and operations

Minimum operational metrics:
- USSD callback volume, successful completion rate, average session duration, timeout rate, and provider error rate.
- SMS queue depth and oldest-message age.
- Submission success/failure counts by provider response class.
- Delivery success, failure, and unknown rates where delivery receipts are available.
- Duplicate callback rate, rejected signature count, rate-limit events, and dead-letter count.

Logs should use correlation IDs and provider event IDs, not raw message content or full phone numbers. Alert on sustained provider errors, queue-age thresholds, abnormal callback volume, repeated authentication failures, and dead-letter growth.

Operations must document provider escalation contacts, credential rotation, short-code ownership, service maintenance windows, and incident response procedures.

## 11. Testing and acceptance criteria

Before production activation, test:
- Valid and invalid provider signatures, stale timestamps, and replayed callbacks.
- Every USSD menu path, invalid input, back/exit behavior, and session timeout.
- Duplicate USSD callbacks and duplicate inbound SMS events.
- Concurrent sessions from the same number and different numbers.
- Database/API outage during a session and recovery behavior.
- SMS consent, opt-out, template rendering, delivery receipts, and provider timeouts.
- Queue retries, dead-letter handling, and provider outage recovery.
- PII redaction in logs, authorization boundaries, rate limits, and penetration-test findings.
- Accessibility and usability with representative basic phones and low-literacy testing.

**Release gate:** no production launch until provider security review, privacy/retention review, load testing, end-to-end testing, operational runbooks, and a monitored pilot are complete.

## 12. Decisions required before implementation

1. Select a licensed telecom aggregator/provider and confirm coverage, callback security, delivery receipts, throughput, USSD session limits, and data-processing terms.
2. Approve the initial USSD use cases and menu wording with election operations and safeguarding stakeholders.
3. Decide whether inbound SMS is enabled in the first release or whether SMS is outbound-only.
4. Approve consent wording, opt-out behavior, retention periods, and privacy notices.
5. Confirm whether phone numbers are stored encrypted, tokenized, or via a managed contact service.
6. Define escalation ownership and service-level objectives for queue processing and provider outages.
7. Review the proposed entities and endpoints against the current ERD and API contract before implementation.

## 13. Relationship to the current repository

The current project is a Next.js application with API routes and a PostgreSQL/Drizzle data layer. Existing submission and incident workflows may provide reusable domain capabilities, but they must be reviewed and hardened before channel exposure.

This proposal does not assert that:
- a USSD gateway or short code is configured;
- an SMS provider is connected;
- the proposed `/api/channels/*` endpoints exist;
- consent, notification queues, delivery receipts, or telecom audit tables are implemented;
- caller phone numbers provide verified identity.

Implementation should extend the existing application through dedicated channel adapters and shared domain services rather than creating a separate, competing business-logic stack.

---
**Document control:** BallotWatch USSD/SMS Architecture v1.0 â€” proposed design, subject to technical, operational, privacy, and provider review.
