# GATE A REPORT — ADOP-WO-0002 Phase A (ADOP0001 Configuration Normalization)

| Field | Value |
| --- | --- |
| Gate | **A** — ADOP0001 configuration normalization (A01–A06) |
| Verdict | **PASS WITH BLOCKED** (draft — Production deployment and branch deletion pending) |
| Repository | `HyangDan2/ADOP0001` (public) |
| Directive | `HyangDan2/ADOP0001#15` ADOP-DIR-0001 / ORDER A · Work order `ADOP-WO-0002 Rev.00` Phase A |
| Base commit (before) | `main` `04dd2fc0808e199d5baa09b8b290a5dee25dd4a4` · `beta` `6430abafde25795ab9307077d3dd8b82ecf2cda5` |
| Consolidation commit | `1f162e3718e98957a934465c1a21e81cfee62e5c` (A03 squash of `beta`) |
| Retirement commit | `51d26cbbe98097cafde4166f0ec60317b79b0` (A04 beta channel retirement) |
| New upstream `main` | `51d26cbbe98097cafde4134166f0ec60317b79b0` |
| Date | 2026-12-15 (Asia/Seoul) |

## 1. A01 — Repository inventory

| Item | Observed value |
| --- | --- |
| Default branch | `main` |
| Remote branches | 22 (before consolidation) |
| Tags before work | `g0-baseline`, `cp02-contract-foundation` |
| Releases | none |
| Open PRs | #13 `docs/g1-cp01-interface-freeze` → `main` (docs only, review requested) |
| Workflows | 1 — `ADOP0001 quality gate` (`.github/workflows/deploy.yml`, id 425816898) |
| Pages environment | `github-pages`, custom branch policy; `build_type: workflow` |
| Live production | root, source SHA `04dd2fc…` recorded 2026-11-28 (`site-manifest.json`, `production-baseline.json`) |
| Live beta overlay | `/beta/`, source SHA `6430aba…` deployed 2026-12-01 |
| Branch protection | **not readable** — GitHub App lacks administration permission (HTTP 403). No push was rejected by a protection rule during this work. |
| Local worktrees | clean; no unpublished commits in the working copies used |

`main` was an ancestor of `beta` (`git merge-base` = `04dd2fc`), `beta` ahead 87 / behind 0:
a linear consolidation with no divergence.

## 2. A02 — Recovery protection

Permanent annotated tags, created before the squash merge, pushed and read back from the remote
(`git ls-remote --tags origin`):

| Tag | Target | Purpose |
| --- | --- | --- |
| `archive/pre-consolidation-main-04dd2fc` | `04dd2fc…` | main before consolidation |
| `archive/pre-consolidation-beta-6430aba` | `6430aba…` | beta before consolidation |
| `archive/pre-consolidation-production-04dd2fc` | `04dd2fc…` | live Production source SHA at start |
| `archive/pre-consolidation-branch-phase3-ana-ui-data-0cf2a5c` | `0cf2a5c…` | squash-merged branch tip (PR #3) |
| `archive/pre-consolidation-branch-phase3-editor-perf-fd34e3e` | `fd34e3e…` | PR #4 |
| `archive/pre-consolidation-branch-phase4-qa-gate-fb60ac0` | `fb60ac0…` | PR #5 |
| `archive/pre-consolidation-branch-phase4-reset-fix-0cb473c` | `0cb473c…` | PR #6 |
| `archive/pre-consolidation-branch-phase4-reg11-include-9dc4765` | `9dc4765…` | PR #7 |
| `archive/pre-consolidation-branch-phase4-reg11-zig-a40472c` | `a40472c…` | PR #8 |
| `archive/pre-consolidation-branch-phase4-report-live-bfaee7e` | `bfaee7e…` | PR #9 |
| `archive/pre-consolidation-branch-fix-pc-dark-theme-77e5be1` | `77e5be1…` | PR #10 |
| `archive/pre-consolidation-branch-docs-amkt-pilot-v1-f329dd3` | `f329dd3…` | unmerged docs branch |

Pre-existing tags `g0-baseline` and `cp02-contract-foundation` were left untouched.

## 3. A03 — Squash merge and equivalence

- PR **#16** (`beta` → `main`) squash-merged → `main` = `1f162e3`.
- Snapshot recorded before the merge: `beta` tree `78da334857a04de9c609a51f0d8502e8fc556859`,
  `git ls-tree -r beta` = 390 entries, sha256 `b4e7aa0ea31d9476d75da546d07d1779d0a23a03a7d6f1330f1f1d15b19e4fc7`.
- After the merge: `main` tree `78da334857a04de9c609a51f0d8502e8fc556859` (**identical**),
  `git ls-tree -r main` = 390 entries, same sha256, `git diff beta main` empty → **zero feature loss**.
- Unmerged work inventory: every branch except `docs/amkt-pilot-v1` was already in `beta` or
  squash-merged through a merged PR. `docs/amkt-pilot-v1` (`f329dd3`) adds four documentation
  files (`AGENTS.md`, `docs/amkt/PROTOCOL.md`, `FRP_TEMPLATE.md`, `features/FRP-ADOP0001-001.md`)
  that are not product source and were never merged; it is preserved by tag and **not** deleted
  or merged without approval.

## 4. A04 — Beta channel retirement

Removed (commit `51d26cb`):

| Item | Before | After |
| --- | --- | --- |
| Build profile | `npm run build:beta` (`ADOP_CHANNEL=beta`), channel base `/ADOP0001/beta/` | single base `/ADOP0001/`, no channel define |
| Beta E2E | `playwright.beta.config.ts`, `tests/e2e/beta/beta-channel.spec.ts`, `test:e2e:beta` | removed; the production E2E suite no longer ignores a beta directory |
| Beta preview | `tools/release/preview-beta.mjs` | removed |
| Beta artifact | `dist-beta`, `.gitignore` entry, workflow `Build beta channel` step | removed from the build; workflow step proposed for removal (BLOCKED) |
| Beta UI | `BETA` badge, `[BETA]` title prefix, `.beta-badge` CSS, channel row label | removed; the status and about panels report the one published channel |
| Storage namespace | `adop0001.beta.*` / `adop0001-beta-*` derivation | removed; `storageKey`/`databaseName` return the frozen production names |
| Deployment assembly | two-channel overlay, `beta-deploy` / `beta-rollback` / `beta-remove`, per-channel touch checks | single published channel; `beta-*` actions refused by name |

**Beta data preservation (no data deleted):**

- Browser storage names are unchanged (`adop0001.*` keys, `adop0001-*`/`adop0001_*` databases), pinned
  by `tests/channel.test.ts`, so drafts, artifacts, project indexes, gateway settings and preferences
  written by the beta channel under its own namespace are not deleted, and every production name a
  visitor already had keeps working.
- The deployed `/beta/` overlay is preserved byte for byte: the assembler records its hashes as the
  retired channel, carries the files forward on every deployment and refuses to publish if those bytes
  would change. Nothing under `/beta/` is rewritten or removed by this work.
- The old two-channel `site-manifest.json` is read and upgraded in memory
  (`normalizeManifest`), so a capture keeps every deployed beta byte instead of dropping it.

Tests converted/kept as general regressions (`tests/release/site-assembly.test.ts`, 15 cases):
retired-overlay preservation across a deploy, refusal when those bytes are altered, refusal of
retired actions, refusal of a build that carries retired paths, baseline integrity refusal, empty-site
refusal, metadata exclusion, legacy-manifest migration with capture, discovery-path scoping,
capture + live verification of both the published and retired bytes, baseline accept/refuse
(missing/extra/changed/SHA/artifact hash), and rollback locks (unapproved, wrong SHA, changed
artifact, retired channel).

**BLOCKED — workflow change.** The workflow edit for the retired actions cannot be pushed with the
GitHub App token:

```
! [remote rejected] ... (refusing to allow a GitHub App to create or update workflow
  `.github/workflows/deploy.yml` without `workflows` permission)
```

The proposal is committed as `docs/gate-a/deploy.yml.proposed` with its patch
`docs/gate-a/A04_workflow_retirement.patch`; `.github/workflows/deploy.yml` and its documented copy
`docs/ci-workflow.yml` are unchanged. Until the workflow is updated, dispatching `beta-deploy`,
`beta-rollback` or `beta-remove` fails immediately with "the beta channel was retired" —
a safe failure, not a publish.

## 5. A06 — Production qualification

CI evidence for the new main `51d26cb` (run **49521649233**, `ADOP0001 quality gate`):

| Step | Result |
| --- | --- |
| TypeScript typecheck (`npx tsc --noEmit`) | success |
| Vitest unit/integration (1044 tests, 107 files) | success |
| Generated-code QA (`npm run qa:generated`) | success |
| Project language QA (`npm run qa:languages`) | success |
| Production build (`npm run build`) | success |
| Playwright E2E (chromium, production preview at `/ADOP0001/`) | success |
| Upload QA evidence | success |

Local verification on the same commit: `tsc --noEmit` clean, `vitest run` 1044/1044 pass,
`npm run build` produces the 11-file production artifact, and the deployment assembler was dry-run
against the real live site: capture of 23 files (11 production + 11 retired beta + manifest)
verified against the committed baseline at `--expect-sha 04dd22fc…`, assemble produced a
23-file candidate with the 11 published files of the new build and the retired overlay byte-identical.

**BLOCKED — Production deployment.** The pinned `production-deploy` path cannot run: its
`Pin and verify the deployment SHA` step executes `git rev-parse "refs/heads/main^{commit}"`, which
fails (`fatal: ambiguous argument`, exit 128) because the checkout is detached and the step's own
fetch maps branches to `refs/remotes/origin/*`. Run **49524066426** failed exactly there, before any
artifact was built or uploaded (`deploy` job skipped, live site unchanged). The fix is a workflow
change, which is blocked by the same `workflows` permission. Awaiting the owner's workflow update
(`docs/gate-a/deploy.yml.proposed`).

## 6. A05 — Branch cleanup

Held until the Production deployment and live verification complete (directive #15: delete only
after integration, Production and recoverability verification). `docs/amkt-pilot-v1` and
`docs/g1-cp01-interface-freeze` (open PR #13) are excluded from deletion by directive.

## 7. Evidence index

| Evidence | Location |
| --- | --- |
| Branch classification | `evidence/branch-classify.txt` (task workspace) |
| Recovery tag log + remote readback | `evidence/a02-tags.log` |
| Beta tree before / main tree after | `evidence/A03-beta-tree-before.txt`, `evidence/A03-main-tree-after.txt` |
| CI gate steps | `evidence/a06-gate-steps.txt` |
| Failed production deploy log | run `49524066426`, job `build` step 3 |
| Workflow proposal | `docs/gate-a/deploy.yml.proposed`, `docs/gate-a/A04_workflow_retirement.patch` |

## 8. Next action

1. Owner pushes `.github/workflows/deploy.yml` from `docs/gate-a/deploy.yml.proposed`.
2. `production-deploy` for `51d26cb` with `baseline_sha 04dd2fc…`, then live smoke on
   `https://hyangdan2.github.io/ADOP0001/` (deployed SHA, retired overlay unchanged).
3. Refresh `tools/release/production-baseline.json` for the new deployed SHA.
4. A05 branch cleanup, then final Gate A submission on issue #15.
