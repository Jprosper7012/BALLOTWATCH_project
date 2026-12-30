# ADR-0001: Application architecture style

- **Status:** Proposed
- **Date:** 2026-12-30
- **Decision owner:** Project technical lead / architecture reviewers

## Context
The current repository is a Next.js application using the App Router, TypeScript, Drizzle ORM, and PostgreSQL. There is no clear operational need in the repository to split the existing application into independently deployed services. The architecture must remain understandable and maintainable while supporting future integrations such as mobile clients, USSD/SMS, OCR, and reporting.

## Decision
Retain a **modular monolith** as the default backend architecture for the current project phase. Organize business capabilities into explicit modules with clear boundaries and service interfaces. Keep external integrations behind adapters. Reassess service extraction only when measured scale, team ownership, deployment independence, or reliability requirements justify it.

## Alternatives considered
- **Microservices now:** independent deployment and scaling, but adds network, observability, deployment, and data-consistency complexity.
- **Unstructured monolith:** simplest initially, but risks tight coupling and unclear ownership.
- **Modular monolith:** preserves one deployable backend while encouraging domain boundaries.

## Consequences
- The team must define module ownership and avoid direct cross-module database access where service interfaces are appropriate.
- A single deployment remains operationally simpler.
- Future extraction remains possible, but is not assumed or promised.
- Database transactions and module boundaries must be designed deliberately.

## Review questions
- Are there separate teams or deployment requirements that already justify independent services?
- Which domain modules and ownership boundaries should be formalized?
