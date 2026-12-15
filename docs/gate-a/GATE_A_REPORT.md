# GATE A REPORT — ADOP-WO-0002 Phase A (ADOP0001 Configuration Normalization)

| Field | Value |
| --- | --- |
| Gate | **A** — ADOP0001 configuration normalization (A01–A06) |
| Verdict | **PASS** |
| Repository | `HyangDan2/ADOP0001` (public) |
| Directive | `HyangDan2/ADOP0001#15` — ADOP-DIR-0001 / ORDER A · Work order `ADOP-WO-0002 Rev.00` Phase A |
| Base (before) | `main` `04dd2fc0808e199d5baa09b8b290a5dee25dd4a4` · `beta` `6430abafde25795ab9307077d3dd8b82ecf2cda5` |
| Consolidation (A03) | `1f162e3718e98957a934465c1a21e81cfee62e5c` |
| Beta retirement (A04) | `51d26cbbe98097cafde4134166f0ec60317b79b0` |
| Workflow fix (owner-applied) | `3160794` (`.github/workflows/deploy.yml`) |
| **Deployed production source** | **`d89f9f29d5209444bd1675ea6031de11af958328`** |
| Deployment run | **49529353525** (`production-deploy`, deploy job success, 2026-12-15T11:28:42Z) |
| Live site | https://hyangdan2.github.io/ADOP0001/ (`/beta/` overlay preserved) |
| Executed | 2026-12-15 (Asia/Seoul) |

## Verdict summary

| Area | Result |
| --- | --- |
| A01 inventory | DONE |
| A02 recovery tags | DONE — 12 tags pushed and read back |
| A03 squash merge | DONE — tree identical to `beta`, zero feature loss |
| A04 beta retirement | DONE (workflow part resolved by owner: `3160794`) |
| A05 branch cleanup | DONE — 19 deleted, 3 kept (`main` + 2 directed holds) |
| A06 production qualification | DONE — gate green, production deployed, live verified |
| Blocked | none outstanding. One permission block (workflow push) was resolved by the owner; branch-protection read stays unverified (HTTP 403, administration scope) |

## 1. A01 — Repository inventory (re-checked at start)

| Item | Observed |
| --- | --- |
| Default branch / visibility | `main` / public |
| Remote branches | 22 |
| Tags before work | `g0-baseline`, `cp02-contract-foundation` |
| Releases | none |
| Open PRs | #13 `docs/g1-cp01-interface-freeze` → `main` (docs only, review requested) |
| Workflows | 1 — `ADOP0001 quality gate` (`.github/workflows/deploy.yml`, id 425816898) |
| Pages | `build_type: workflow`, environment `github-pages`, custom branch policy |
| Live production (start) | root, source SHA `04dd2fc…` (recorded 2026-11-28) |
| Live beta overlay (start) | `/beta/`, source SHA `6430aba…` (2026-12-01) |
| Branch protection | not readable (App lacks administration scope); no push refused by a protection rule in this work |
| Local worktrees | clean, no unpublished commits in the copies used |

`main` was an ancestor of `beta` (`merge-base` = `04dd2fc`, ahead 87 / behind 0): no divergence.

## 2. A02 — Recovery protection

Annotated tags created before the squash merge, pushed, read back with `git ls-remote --tags`:

| Tag | Target | Purpose |
| --- | --- | --- |
| `archive/pre-consolidation-main-04dd2fc` | `04dd2fc…` | main before consolidation |
| `archive/pre-consolidation-beta-6430aba` | `6430aba…` | beta before consolidation |
| `archive/pre-consolidation-production-04dd2fc` | `04dd2fc…` | live Production source SHAs at start |
| `archive/pre-consolidation-branch-phase3-ana-ui-data-0cf2a5c` | `0cf2a5c…` | squash-merged tip (PR #3) |
| `archive/pre-consolidation-branch-phase3-editor-perf-fd34e3e` | `fd34e3e…` | PR #4 |
| `archive/pre-consolidation-branch-phase4-qa-gate-fb60ac0` | `fb60ac0…` | PR #5 |
| `archive/pre-consolidation-branch-phase4-reset-fix-0cb473c` | `0cb473c…` | PR #6 |
| `archive/pre-consolidation-branch-phase4-reg11-include-9dc4765` | `9dc4765…` | PR #7 |
| `archive/pre-consolidation-branch-phase4-reg11-zig-a40472c` | `a40472c…` | PR #8 |
| `archive/pre-consolidation-branch-phase4-report-live-bfaee7e` | `bfaee7e…` | PR #9 |
| `archive/pre-consolidation-branch-fix-pc-dark-theme-77e5be1` | `77e5be1…` | PR #10 |
| `archive/pre-consolidation-branch-docs-amkt-pilot-v1-f329dd3` | `f329dd3…` | unmerged docs branch (held) |

Pre-existing tags were left untouched; no tag was overwritten.

## 3. A03 — Squash merge and equivalence

- PR **#16** (`beta` → `main`) squash-merged → `main` = `1f162e3`.
- Snapshot before: `beta` tree `78da334857a04de9c609a51f0d8502e8fc556859`, `git ls-tree -r beta` 390
  entries, sha256 `b4e7aa0ea31d9476d75da546d07d1779d0a23a03a7d6f1330f1f1d15b19e4fc7`.
- After: `main` tree **identical** `78da3348…`, 390 entries, same sha256, `git diff beta main` empty.
- **Zero feature loss.** No conflict, no divergence, no force push.
- Unmerged work: every branch was already inside `beta` or squash-merged by a merged PR, except
  `docs/amkt-pilot-v1` (`f329dd3`, 4 documentation files, no product source) — preserved by tag and
  **not** merged or deleted without approval.

## 4. A04 — Beta channel retirement (commit `51d26cb`)

| Item | Before | After |
| --- | --- | --- |
| Build profile | `build:beta` + `ADOP_CHANNEL=beta` base `/ADOP0001/beta/` | single base `/ADOP0001/` |
| Beta E2E | `playwright.beta.config.ts`, `tests/e2e/beta/beta-channel.spec.ts`, `test:e2e:beta` | removed |
| Beta preview | `tools/release/preview-beta.mjs` | removed |
| Beta artifact | `dist-beta`, gitignore entry, workflow step | removed / proposed (owner applied) |
| Beta UI | `BETA` badge, `[BETA]` title prefix, `.beta-badge` CSS | removed |
| Storage namespace | `adop0001.beta.*`, `adop0001-beta-*` | removed; production names frozen |
| Assembly | two-channel overlay + `beta-deploy`/`beta-rollback`/`beta-remove` | single published channel; retired actions refused by name |

**Beta data — preserved, nothing deleted**

- Browser storage names are unchanged (`adop0001.*` keys; `adop0001-*`, `adop0001_*` databases),
  pinned by `tests/channel.test.ts`. A visitor's drafts, artifacts, project indexes, gateway
  settings and preferences keep their keys; beta-namespaced data is not removed.
- The deployed `/beta/` overlay is preserved byte for byte. The assembler records its hashes as the
  retired channel, carries the files forward on every deployment and refuses to publish if they
  would change. After this deployment the live `/beta/` files and hashes are identical to the
  pre-deployment capture (11/11 files).
- The old two-channel `site-manifest.json` is read and upgraded in memory
  (`normalizeManifest`); a capture carries every deployed beta byte forward.

Converted/kept regressions (`tests/release/site-assembly.test.ts`, 15 cases): retired-overlay
preservation, refusal when those bytes change, refusal of retired actions, refusal of a build
carrying retired paths, baseline integrity refusal, unknown-site refusal, metadata exclusion, legacy
manifest migration with capture, discovery scoping, capture + live verification of published and
retired bytes, baseline accept/refuse (missing/extra/changed/SHA/artifact hash), rollback locks.

**Workflow (was BLOCKED, now resolved).** Pushing `.github/workflows/deploy.yml` with the GitHub App
token is rejected without the `workflows` permission:

```
refusing to allow a GitHub App to create or update workflow `.github/workflows/deploy.yml` without `workflows` permission
```

The change was committed as `docs/gate-a/deploy.yml.proposed` + patch, and **the owner applied it in
`3160794`**. The documented copy `docs/ci-workflow.yml` is byte-identical to the live workflow.
The proposal also fixed a latent defect in the pinned workflow: `git rev-parse "refs/heads/main^{commit}"`
could never resolve in a detached checkout whose fetch maps branches to `refs/remotes/origin/*`
(simulated locally: old snippet fails, fixed snippet passes). Without that fix no production
deployment could run.

## 5. A06 — Production qualification

**CI gate on the deployed source `d89f9f2` (run 49527575322, all steps success):**
TypeScript typecheck · Vitest 1044 tests / 107 files · generated-code QA · project-language QA ·
production build · Playwright E2E (chromium, production preview) · QA evidence upload.

**Deployment (run 49529353525, `production-deploy`):** build job success (prior CI evidence for the
exact SHA, heavy checks skipped by design), deploy job success — capture, assemble, upload,
`deploy-pages`, post-deploy byte verification.

**Live observation (2026-12-15 20:28–20:31 KST)**

| Check | Observed |
| --- | --- |
| `/ADOP0001/` | 200 |
| Deployed build | `assets/index-CehfULP5.js` + `assets/index-lbSciKud.css` (new) |
| `site-manifest.json` | `adop0001.site-manifest.v2`, channel `DEPLOYED`, sourceSha `d89f9f2…`, 11 files, artifact `03b25d4f…` (recomputed hash matches) |
| Last deployment record | `production-deploy`, approval `ADOP-DIR-0001-ORDER-A/ADOP-WO-0002-A06`, ciRun `49527575322` |
| Status panel | `チャンネル Production · v1.0.0`, `Version d89f9f29d5… · 2026-12-15T11:28:13Z` (no BETA badge, no `[BETA]` title) |
| Core function | sample project → specification generated (contract table, behaviour rules, dependencies), artifact `rev 1 · 검증 유효` |
| Existing data | a draft saved before the deployment was still present after it (storage names preserved) |
| `/ADOP0001/beta/` | 200, still the retired build (`BETA ビルド · 6430aba…`), bytes unchanged |
| Stale build files | previous asset files replaced (not accumulated) |

**Baseline refresh.** `tools/release/production-baseline.json` now records the deployed SHA
`d89f9f2…`, 11 files and artifact `03b25d4f…` (emitted by the deployment run), so the next
deployment's baseline check and the pinned gate test agree with the live site.

## 6. A05 — Branch cleanup

Executed after integration, production deployment and live verification. Recovery was re-proved
afterwards: every deleted tip is still reachable from a remote tag or `main`.

| Branch | SHA | Result |
| --- | --- | --- |
| `agent/g1-core` | `b399820` | DELETED — reachable via `archive/pre-consolidation-beta-6430aba` |
| `agent/g1-data` | `7ecc378` | DELETED — beta tag |
| `agent/g1-qa` | `24aa312` | DELETED — beta tag |
| `agent/g1-ui` | `e6d5ad8` | DELETED — beta tag |
| `agent/g1-validation` | `551ecc5` | DELETED — beta tag |
| `feature/phase5-engine-foundation` | `bccb139` | DELETED — in `main` |
| `feature/phase5c-hybrid-gateway` | `3af2427` | DELETED — in `main` |
| `feature/phase5d-artifact-pipeline` | `24362ac` | DELETED — beta tag |
| `feature/phase5e-project-intelligence` | `1344f4b` | DELETED — beta tag |
| `feature/wo-uat-04-workspace-ai` | `6430aba` | DELETED — beta tag |
| `phase3/ana-ui-data` | `0cf2a5c` | DELETED — its archive tag |
| `phase3/editor-perf` | `fd34e3e` | DELETED — its archive tag |
| `phase4/qa-gate` | `fb60ac0` | DELETED — its archive tag |
| `phase4/reg11-include` | `9dc4765` | DELETED — its archive tag |
| `phase4/reg11-zig` | `a40472c` | DELETED — its archive tag |
| `phase4/report-live` | `bfaee7e` | DELETED — its archive tag |
| `phase4/reset-fix` | `0cb473c` | DELETED — its archive tag |
| `fix/pc-dark-theme` | `77e5be1` | DELETED — its archive tag |
| `beta` | `6430aba` | DELETED — `archive/pre-consolidation-beta-6430aba` |
| `docs/g1-cp01-interface-freeze` | `b453246` | **HELD** — open PR #13 |
| `docs/amkt-pilot-v1` | `f329dd3` | **HELD** — unmerged documentation, not merged without approval |
| `main` | — | upstream branch |

Remaining remote branches: `main`, `docs/amkt-pilot-v1`, `docs/g1-cp01-interface-freeze`.

## 7. Blocked / unverified

| Item | State | Detail |
| --- | --- | --- |
| Workflow push by App token | RESOLVED | rejected without `workflows` permission; owner applied `3160794` from the committed proposal |
| Branch protection settings | UNVERIFIED | `GET /branches/{branch}/protection` → 403 (App administration scope). No deletion failed; no protection rule interfered |
| ADOP0004 / MCPilot0001 | untouched | out of scope for ORDER A; `beta@f1d55f6` (v1.0.0-rc.1) and `beta@9ba9064` (v0.1.0-alpha) left as they were |

## 8. Evidence index

| Evidence | Location |
| --- | --- |
| Branch classification | task workspace `evidence/branch-classify.txt` |
| Recovery tags log + readback | `evidence/a02-tags.log`, `evidence/a05-verify-recovery.log` |
| Beta tree before / main tree after | `evidence/A03-beta-tree-before.txt`, `A03-main-tree-after.txt` |
| Dry-run capture/assemble | `evidence/a06/` |
| Gate steps | `evidence/a06-gate-steps.txt` |
| Workflow proposal + patch | `docs/gate-a/deploy.yml.proposed`, `docs/gate-a/A04_workflow_retirement.patch` |
| Live manifest after deploy | fetched `site-manifest.json`, artifact hash recomputed |
| Branch cleanup and recovery proof | `evidence/a05-cleanup.log`, `evidence/a05-verify-recovery.log` |

## 9. Next action

Phase A is complete; the upstream is a single `main`. Gate B work (ADOP0004 lightweight wrapper
migration) starts only after Gate A approval by 초설이.
