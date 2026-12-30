# ADR-0006: OCR and document processing

- **Status:** Proposed
- **Date:** 2026-12-30
- **Decision owner:** Backend lead / product owner

## Context
OCR may assist with extracting values from photographed or scanned result documents. OCR output can be inaccurate and must not silently become an authoritative election result.

## Decision
Treat OCR as an assistive extraction service. Preserve the original evidence, store extracted fields with confidence and processing metadata, and require human review/verification before extracted values affect official aggregation or reporting. Keep the OCR engine behind an adapter so providers can be evaluated or replaced.

## Alternatives considered
- **Manual entry only:** transparent but potentially slower.
- **Automatic OCR acceptance:** rejected because recognition errors can alter results.
- **OCR with human verification:** recommended.

## Consequences
- Define confidence thresholds for review prioritization, not automatic acceptance.
- Store engine/version, processing time, confidence, and reviewer decisions.
- Provide a correction workflow that preserves the original OCR output and audit history.
- Test with representative document quality, layouts, languages, and image conditions.

## Review questions
- Which document formats and languages must be supported?
- Which OCR providers meet accuracy, privacy, cost, and hosting requirements?
