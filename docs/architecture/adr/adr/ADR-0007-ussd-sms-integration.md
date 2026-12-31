# ADR-0007: USSD and SMS integration

- **Status:** Proposed — provider selection pending
- **Date:** 2026-12-30
- **Decision owner:** Integration lead / product owner

## Context
The USSD/SMS architecture is a proposed extension; no production gateway integration has been confirmed in the repository. Provider coverage, delivery guarantees, session constraints, cost, and regulatory requirements vary.

## Decision
Integrate USSD and SMS through provider adapters behind an internal application interface. Keep provider credentials in a managed secret store, validate callbacks, authenticate provider requests where supported, and make inbound processing idempotent. Do not put sensitive election evidence or unnecessary personal data in SMS messages.

## Alternatives considered
- **Direct provider calls throughout business logic:** rejected due to provider lock-in and inconsistent error handling.
- **Single adapter boundary with provider-specific implementations:** recommended.
- **Multiple providers from day one:** defer until coverage and resilience requirements justify the added complexity.

## Consequences
- Run a provider evaluation covering Nigerian network coverage, short-code availability, throughput, delivery receipts, USSD session limits, support, cost, and compliance.
- Define consent, opt-out, message templates, rate limits, and abuse controls.
- Treat delivery receipts as delivery telemetry, not proof that a user read or acted on a message.
- Maintain fallback and incident procedures for provider outages.

## Review questions
- Which provider(s), short code, and sender IDs are available and approved?
- Which user journeys are suitable for USSD versus SMS?
