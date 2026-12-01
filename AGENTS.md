# AGENTS.md — Aomatsukan (ADOP0001)

## AMKT pilot
This repository adopts Artifact-Mediated Knowledge Transfer (AMKT) v1.0 as a documentation-layer pilot. Read [the protocol](docs/amkt/PROTOCOL.md) and [FRP template](docs/amkt/FRP_TEMPLATE.md) when preparing or consuming feature references.
FRPs are specification, code example and test contract packages, not full handoffs or source synchronization.

## Agent workflow
- Inspect existing contracts, changed files and direct dependencies first. Reuse existing components and valid evidence; avoid duplicate analysis, full-repo scans and unnecessary repeated QA.
- On completed transferable feature work, include one compact FRP under docs/amkt/features/ using a stable feature ID and incrementing revision. For small fixes, update the affected FRP delta rather than creating redundant documents. No FRP required for purely internal or non-transferable changes.
- Keep normative requirements and informative examples separate. Pin references to exact implementation commits; distinguish reported source evidence from independent target conformance. Preserve limitations.
- Use only authorized public references and synthetic or approved fixtures. No secret or private environment data, no automatic cross-boundary sync. Follow applicable policy and license; no FRP overrides local governance.
- Preserve security, authentication, data integrity, and core interface tests. Major architecture changes, main merges, releases, production deployment, irreversible actions and new costs require explicit applicable approval. Do not run live calls solely to create reference evidence.
- Report Progress, Completed, Test Result, Blocker, Next Action. For pilot measurements, report actual token telemetry or NOT MEASURED; no estimated savings presented as measured.

## Project invariants
- Preserve the six tool registry, Japanese application UI and English generated artifacts.
- Workspace project identity, revision and index revision must remain consistent; do not concatenate unrelated source languages into a single-file parser.
- Preserve deterministic local tool and per-document DOCX/MD contracts, Hybrid consent/request identity, artifact validation/export guards, and Beta/Production isolation.
- Refer to docs/WO_UAT_04_WORKSPACE_AI_INTEGRATION.md, docs/PROMPT_SECURITY_POLICY.md and docs/RELEASE_MANAGEMENT_POLICY.md. Existing release approval gates remain authoritative.

## Pilot reference
[FRP-ADOP0001-001](docs/amkt/features/FRP-ADOP0001-001.md).
