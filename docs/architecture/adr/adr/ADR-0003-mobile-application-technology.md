# ADR-0003: Mobile application technology

- **Status:** Proposed — pending product and team approval
- **Date:** 2026-12-30
- **Decision owner:** Mobile lead / project technical lead

## Context
The repository currently contains a web application and API routes, not a native field mobile application. Field workflows may require camera capture, GPS observations, local persistence, and operation under unreliable connectivity.

## Decision
Evaluate **React Native with Expo and TypeScript** as the preferred mobile implementation, provided required device capabilities, security controls, offline behavior, and supported-device requirements pass a technical proof of concept. Treat this as a proposal, not an existing implementation.

## Alternatives considered
- **Progressive Web App:** easier reuse of web skills, but device and background/offline capabilities may constrain field workflows.
- **React Native with Expo:** shared TypeScript skills and native device access, subject to capability validation.
- **Native Android/iOS:** strongest platform-specific control, but higher delivery and maintenance cost.

## Consequences
- A proof of concept must validate camera, GPS, secure storage, offline database, background behavior, and supported Android devices.
- Mobile API contracts must be versioned and backward-compatible.
- The team must define app distribution, updates, device support, and lost-device response.

## Review questions
- Is Android-only support sufficient for the first release?
- What minimum OS versions and device specifications are required?
- Does the Expo managed workflow meet all security and device requirements?
