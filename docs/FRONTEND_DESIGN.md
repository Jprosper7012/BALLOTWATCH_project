# BallotWatch frontend design

The situation room helps election teams distinguish incoming reports from results approved for aggregation. Reporting coverage anchors the overview. Verification and incident metrics remain separate.

## Design tokens

| Role | Color |
| --- | --- |
| Canvas | #0b0a09 |
| Surface | #171615 |
| Text | #f5f2ef |
| Secondary text | #c3bcb6 |
| Action and selection | #ff7626 |
| Positive status | #65df9d |

Use the system sans-serif stack for interface text and tabular numerals for figures. Reserve monospace for identifiers.

## Layout

Election overview and selected election appear beside reporting coverage on wider screens. Export remains available beside the election context. Section navigation leads to verification metrics, reporting charts and incident details. On narrow screens, the coverage display stacks below the election context.

Align text and figures to the left. Keep tables horizontally scrollable and preserve quick navigation.

## Design review

A separate coverage KPI and a decorative hero repeated the same information. The overview now places the exact reporting count in the coverage display and uses the remaining cards for distinct measures. The segmented display uses the actual coverage percentage and includes text counts.
