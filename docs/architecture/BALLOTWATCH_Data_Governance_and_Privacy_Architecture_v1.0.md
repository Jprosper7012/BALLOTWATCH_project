# BallotWatch Data Governance and Privacy Architecture

**Version:** 1.0  
**Status:** Proposed — pending team review and approval  
**Owner:** System Design and Architecture workstream  
**Scope:** BallotWatch election data, user and agent information, submissions, evidence, audit records, reports, and operational data.

## 1. Purpose and principles

This document defines proposed governance rules for collecting, using, accessing, sharing, retaining, archiving, and disposing of data in BallotWatch. It is a target-state proposal and does not certify that the current implementation or organization is compliant with any law or standard.

Principles:
- Purpose limitation and data minimization.
- Accuracy and traceability of election records.
- Least-privilege access and separation of duties.
- Confidentiality, integrity, and availability.
- Accountability for access, changes, exports, and deletion.
- Retention only for an approved operational, legal, or archival purpose.
- Privacy and security controls designed into each channel.

## 2. Data domains and classification

| Domain | Examples | Proposed classification | Core controls |
|---|---|---|---|
| Identity and access | User accounts, roles, session metadata | Confidential | Strong authentication, restricted access, secret protection |
| Election configuration | Elections, parties, candidates, locations | Internal; approved published subsets may be public | Change approval, versioning, validation |
| Result records | Submissions, entries, verification outcomes, aggregates | Restricted / election-sensitive | Scoped authorization, integrity checks, audit trail |
| Evidence | Result sheets, photos, OCR outputs, incident attachments | Restricted / highly sensitive | Private storage, encryption, hash, chain of custody |
| Personal data | Names, phone numbers, assignments, contact details | Confidential / personal | Purpose limitation, access control, retention schedule |
| Security and audit | Login events, role changes, exports, admin actions | Restricted | Append-only or tamper-evident controls, limited access |
| Operational data | Logs, metrics, queue metadata, backups | Internal to restricted depending on content | Redaction, access control, encryption, retention |

The data owner must approve classification and any public release. Public availability must never be inferred from the fact that a field is visible in a user interface or present in an API response.

## 3. Roles and accountability

- **Data owner:** approves purpose, classification, access rules, sharing, and retention for a data domain.
- **System owner:** ensures controls are implemented and maintained.
- **Data steward:** maintains definitions, quality rules, and approved lifecycle metadata.
- **Security administrator:** manages access controls and investigates security events; should not unilaterally alter election records.
- **Privacy lead / designated reviewer:** reviews personal-data processing, notices, requests, and privacy risks.
- **Field user:** collects only assigned data for an approved purpose and follows device/evidence procedures.
- **Auditor / reviewer:** receives read-only, scoped access where possible.

The organization must name accountable people for these roles before production use. Job titles do not automatically confer application privileges.

## 4. Collection and purpose limitation

For every collected field, document:
1. The operational purpose.
2. Whether it is required or optional.
3. The source and collection channel.
4. The data owner and permitted recipients.
5. Validation and quality rules.
6. Retention period and disposal trigger.

Do not collect identity, location, device, or contact information merely because a channel makes it technically available. GPS and device timestamps are supporting metadata, not independently conclusive proof of an event.

## 5. Access and permitted use

- Enforce authorization on the server for every read, write, export, and evidence download.
- Scope access by election, geography, assignment, and role where applicable.
- Separate submission, verification, approval, and administration responsibilities where operationally practical.
- Require a documented purpose and approval for bulk exports.
- Log access to restricted records and evidence.
- Use masked or minimized data in development, demonstrations, analytics, and support.
- Prohibit shared accounts and credentials.
- Review privileged and high-risk access periodically and revoke it promptly when no longer needed.

## 6. Data quality and integrity

- Define authoritative sources for election configuration and geographic reference data.
- Validate required fields, allowed values, totals, and state transitions.
- Preserve original submissions and evidence; corrections should create traceable amendments rather than silently overwrite history.
- Record actor, timestamp, reason, and before/after context for material changes.
- Use database transactions for related multi-record changes.
- Use idempotency keys and replay protection for retryable submissions and synchronization.
- Reconcile derived aggregates against source submissions and retain calculation/version metadata.
- Treat OCR output as machine-generated assistance until reviewed under an approved verification workflow.

## 7. Retention, archival, and disposal

The organization must approve a retention schedule before production. Do not invent a single universal retention period: different categories may have different statutory, electoral, operational, contractual, or dispute-related requirements.

For each category, the schedule must specify:
- Retention trigger and duration.
- Legal or operational basis.
- Data owner and approving authority.
- Archive format, integrity protection, and retrieval process.
- Hold/suspension process for litigation, investigation, audit, or election dispute.
- Secure deletion method and evidence of disposal.

Deletion must propagate to replicas, exports, caches, and backups according to a documented lifecycle. Backup expiry must be defined; a deleted record may remain in a protected backup until that backup expires, subject to approved policy and applicable obligations.

## 8. Sharing, disclosure, and publication

- Approve each external disclosure and document recipient, purpose, fields, and transfer method.
- Use secure, authenticated transfer channels.
- Share the minimum necessary fields.
- Publish only approved datasets with direct and indirect identifiers assessed.
- Keep disclosure records for restricted or personal data.
- Do not expose evidence files, personal contact details, session data, or internal security metadata through public endpoints.
- Apply aggregation or de-identification where appropriate, while assessing re-identification risk.

## 9. Data subject requests and privacy incidents

Establish a documented intake and response process for applicable access, correction, objection, restriction, or deletion requests. Verify identity proportionately, route requests to the privacy lead, preserve records subject to lawful holds, and record decisions and completion.

For suspected loss, disclosure, alteration, or unauthorized access:
1. Report promptly through the designated incident channel.
2. Preserve relevant logs and evidence.
3. Contain access or affected integrations.
4. Assess data categories, affected people, and likely impact.
5. Escalate to accountable security/privacy leadership.
6. Meet any applicable notification obligations.
7. Document remediation and lessons learned.

Applicable legal obligations and notification timelines must be confirmed by qualified organizational/legal reviewers; this document does not provide a compliance determination.

## 10. Channel-specific governance

### Web application and APIs
Use server-side authorization, data minimization, secure error handling, and audit logging. Do not trust client-supplied actor identifiers.

### Mobile and offline
Minimize data stored on devices, encrypt local records, use platform secure storage, define device enrollment and revocation, and synchronize through authenticated, scoped, idempotent operations. Define shared-device and lost-device procedures.

### USSD and SMS
Treat phone numbers as contact identifiers rather than strong identity proof. Obtain and record required consent, provide opt-out where appropriate, avoid sensitive result details in message bodies, and define provider retention and callback controls.

### Evidence and OCR
Keep original evidence private and immutable. Record hashes and provenance. Restrict OCR outputs to authorized reviewers and preserve the distinction between source evidence, machine extraction, and verified result data.

## 11. Governance register and required decisions

Before production, approve:
- Data owners and stewards for each domain.
- Classification labels and permitted handling rules.
- Field-level purpose and necessity inventory.
- Retention and archival schedule, including legal holds.
- Publication and external-sharing approval process.
- Data subject request and privacy incident owners.
- Backup expiry and secure deletion process.
- Provider data-processing terms and cross-border transfer review where relevant.

## 12. Acceptance checklist

- [ ] Data inventory and purpose register approved.
- [ ] Data owners and stewards named.
- [ ] Classification and access matrix approved.
- [ ] Retention and disposal schedule approved.
- [ ] Public data and export rules approved.
- [ ] Evidence chain-of-custody controls verified.
- [ ] Mobile/offline and USSD/SMS privacy controls reviewed before activation.
- [ ] Privacy incident and request procedures tested.
- [ ] Applicable legal requirements reviewed by qualified personnel.

## 13. Status and limitations

All controls in this document are proposed unless independently verified in the codebase and deployment. It is not a legal opinion, privacy impact assessment, or certification of compliance. The organization must validate applicable Nigerian and other relevant data-protection and electoral requirements with qualified reviewers.
