# ADR-0002: Authentication and authorization

- **Status:** Proposed — security priority
- **Date:** 2026-12-30
- **Decision owner:** Project technical lead / security reviewer

## Context
The technical review identified demonstration-oriented role selection and fallback role behavior that must not be treated as production authentication. BallotWatch handles sensitive election operations and evidence; identity and permissions must be enforced by the server.

## Decision
Adopt a production identity provider or a securely implemented authentication service with server-validated sessions or tokens. Enforce role-based access control (RBAC) and resource/assignment scope on every protected server operation. Remove demo role switching and privileged fallback behavior from production configuration. Require stronger authentication, such as MFA, for privileged roles, subject to the project's threat model.

## Alternatives considered
- **Client-selected role or client-trusted identity:** rejected for production because callers can manipulate client input.
- **Custom authentication built without a mature security design:** increases implementation and maintenance risk.
- **Established identity provider or reviewed authentication implementation:** recommended, subject to hosting, cost, and integration review.

## Consequences
- Every protected API route and sensitive action needs an explicit authorization policy.
- Actor identity must be derived from the authenticated server-side principal, not trusted from request fields.
- Role and assignment changes need audit records and appropriate session/token revocation.
- Automated authorization tests are required, including negative tests.

## Review questions
- Which identity provider or authentication implementation will the project support?
- Which roles require MFA, and what are the account recovery and device/session revocation procedures?
