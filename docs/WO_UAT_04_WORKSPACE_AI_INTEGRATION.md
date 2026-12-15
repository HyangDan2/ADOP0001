# WO-UAT-04 — Workspace Execution Integration & AI Configuration Simplification

Baseline `1344f4b` (`beta`). Target channel: **beta**. The six tools' execution
path, the header's mode selection, the AI connection settings and the project's
retrieval. No upstream Gateway/AGCore change, no new orchestrator, no second RAG
platform: the existing project index, context selector, hybrid orchestrator,
runner, adapters, artifact lifecycle and export guard are the ones that run.

## What changed

| WO | Change | Where |
| --- | --- | --- |
| 01 | The open Workspace project is the single source of truth: `projectId` (`folder:<root>` / `files:<root>` / `sample:<id>`), the index built for it, `revision` and `indexRevision`, and the focus file. The fixed `'workspace'` id lookups are gone. A project switch bumps the revision and clears the index, focus and context. | `src/lib/workspaceStore.ts`, `WorkspacePanel.tsx`, `ProjectIntelligencePanel.tsx` |
| 01 | One pipeline for every source: `Workspace Import → Project Index → Context Retrieval → Dependency Expansion → Context Selection → Tool Execution → Artifact Generation`, with the trace it produced. | `src/engine/project/execution.ts` |
| 01 | The panel imports files/folder/ZIP through the same adopt → index → install → persist path as the drawer, so the explorer, the analysis and every tool see one project. | `ProjectIntelligencePanel.tsx` |
| 01 | The six tools get the project around their file: the file opened from the explorer is the seed (focus), and a verified-identical editor text receives the selected project bundle plus the project facts for the hybrid pass. 弥生/梢絵/春日/貴音/枝織 through the shared component; 琴葉 keeps its per-document contract. | `features/project/projectContext.ts`, `HybridAssist.tsx`, `engine/hybrid/requestPlan.ts` |
| 01 | Execution traceability: workspace id + revision + index revision, every referenced file with its reason (`seed` / `symbol-match` / `dependency` / `dependent` / `project` / `semantic`), hash, token cost and truncation, the dependency edges, the excluded files with their reason, whether the context was cut, and the project's own counts. Reviewable in the panel and in `/project` exports. | `engine/project/execution.ts` (`renderTrace`) |
| 01 | 琴葉 on a project: each document is converted on its own (DOCX → Markdown, Markdown → DOCX with the style bundle of the project's own DOCX). A Markdown with no bundle is reported as `bundle-required` instead of being rebuilt against invented styles. | `convertKotohaProjectDocuments` |
| 02 | The six always-visible tool chips and the duplicate tool list in the kebab menu are removed. One mode button beside the brand names the active tool; it opens the six-entry modal, and choosing a mode routes immediately. Drafts, file names, options and few-shot selections stay per tool. | `App.tsx`, `ModeSelectModal.tsx`, `global.css` |
| 03 | AI connection settings are two independent three-field profiles — LLM (`base_url`, `model`, `api_key`) and Embedding (the same) — each with its own storage key, its own validation, its own test and its own memory-only key. | `components/ConnectionSettingsModal.tsx`, `engine/hybrid/settings.ts`, `engine/hybrid/embedding.ts` |
| 03 | The ten generation controls are gone from the UI and from persistence: Temperature, context window, input limit, output limit, few-shot budget, provider-profile editor, request timeout, streaming, structured output, prompt strategy, redaction-policy editor. Only `baseUrl` and `model` are stored; every other value is the fixed `REQUEST_POLICY`, so a legacy stored value cannot reach a request body implicitly. | `settings.ts` (`REQUEST_POLICY`, `normalizeConnectionSettings`, `PERSISTED_FIELDS`) |
| 03 | The prompt strategy is the operator's few-shot list (at least one enabled example → few-shot), not a removed hidden setting. The redaction policy is still applied to every request; only its editor is gone. | `requestPlan.ts` |
| 04 | Embedding retrieval over the project index, reusing the symbol/dependency search as seeds (`extraSeeds`) and the context selector as the only selection path. Cache is keyed by project id + file hashes + embedding model, so an edited file or a changed model is a miss and another project is another key space. | `engine/project/semanticSearch.ts`, `context.ts` |
| 04 | No live call without approval: the panel names the exact files/tokens it would send and requires `承認して送信`; unapproved, unconfigured or failed calls fall back to the local search with the reason. | `ProjectIntelligencePanel.tsx`, `semanticSearch.ts` |

### Guarantees kept

- **Hybrid approval / request snapshot**: a project request is sealed like any
  other — the preview names the source (`project:<workspace id>`), the body
  parameters and the trace; a changed project, index or bundle between preview
  and send invalidates the approval.
- **Artifact lifecycle / export guard**: untouched. The panel's project run
  produces an artifact for the focus file (the deterministic parsers analyse one
  file) and the project trace/bundle beside it; the artifact repository, export
  guard, validation and publishing paths are unchanged.
- **Single-file analysis (Seed/Focus)**: preserved. The local engine runs on the
  focus file; the project bundle is what the hybrid pass and the `/project`
  export carry.
- **琴葉 per-document contract**: preserved (see above); documents are never
  concatenated.
- **API key**: memory-only in both profiles, never stored, logged, exported or
  put in an artifact.
- **Bot language policy**: app chrome Japanese, code/samples/outputs English.
- **`main`**: untouched. Production baseline stays `04dd2fc` (11 files).

## Tests

- `tests/uat04-project-execution.test.ts` — workspace ids, revision and A→B
  guard, the shared pipeline (subfolder `../util` declaration → implementation
  file, reason `dependency`, trace fields), exclusion/truncation reporting,
  symbol seeds, a real tool run with its trace, stale-run discard, 琴葉
  per-document conversion with the project's bundle, the project request source
  and facts, LLM/Embedding profile independence and non-persistence, the fixed
  request policy, and embedding retrieval (unconfigured / unapproved / ranked /
  cache invalidation / fallback).
- `tests/e2e/uat04.spec.ts` — QA-01 … QA-08 in Chromium (plus QA-06b: an
  approved project request actually sends the project bundle and the fixed body
  parameters): one mode button and
  modal, no chips and no kebab duplicate, draft survival across a switch, the
  two three-field profiles and the absence of all twelve removed controls, the
  project run's trace with the subfolder dependency, A→B context isolation, the
  project context in a tool's AI preview, the embedding consent + fallback, and
  390 px geometry.
- Existing gates updated, not weakened: `hybrid-settings` (simplified contract),
  `reg-g0-302` (fixture uses the normalised settings), `app`/`uat02`
  (mode button), `phase2/4/5`, `g7-residuals`, `beta-channel` (tool switching
  through the modal), `phase5c2-int` (redaction policy seeded through storage,
  since its editor is gone). The unchanged engine, artifact, project, hybrid,
  Kotoha and release suites re-ran green.

## Verification cases (WO-05)

| Case | Evidence |
| --- | --- |
| Sample and user project use the same path | `WorkspacePanel.adopt` and `ProjectIntelligencePanel.applySources` both call `indexWorkspaceProject → setWorkspaceIndex`; the sample loader calls `buildProjectIndex → saveProjectIndex → adoptWorkspace` with the same shape (`tests/sample-projects.test.ts`, QA-03/QA-04 e2e) |
| Multiple files, declaration/implementation, subfolder dependency | `src/util.ts` declares `double`, `src/nested/main.ts` imports `../util`; the trace lists `src/util.ts (dependency)` and the resolved edge `tests/uat04-project-execution.test.ts`, e2e QA-04 |
| A/B switch never mixes contexts | revision compare in `setWorkspaceIndex`, `projectContextFor` and the panel run; unit test + e2e QA-05 |
| Revision update | `adoptWorkspace`/`setWorkspaceIndex` bump `revision`, `indexRevision`; panel and trace show it |
| Six tools' context | one shared `HybridAssist` + `projectContextFor` for 枝織/弥生/梢絵/春日/貴音; 琴葉 opt-out with its own contract |
| Single file / 琴葉 preserved | focus-file local run; per-document conversion tests |
| Mode modal / draft | unit `app-shell` + e2e QA-01/QA-02 |
| LLM / Embedding separation & mock | separate stores/keys/validation; `embedder` test seam; unit tests |
| Fallback | `unconfigured` / `local-only` / `fallback` states with reason |
| API key non-persistence | explicit persisted field lists; tests assert the stored record |
| Hybrid approval / export guard | unchanged gates re-run (`int-001`, `reg-g0-301`, export guard suites) |

## Out of scope / notes

- `.github/workflows/` is untouched (a GitHub App token cannot write workflow
  files); beta deployment uses the existing `beta-deploy` dispatch.
- The deterministic adapters analyse one file. A project-level *local* run
  therefore executes on the focus file and reports the project in the trace and
  the bundle; the project-wide reading is the hybrid pass's job.
- A Markdown rebuild needs a style bundle; the project supplies the DOCX in its
  own folder, and says so when there is none.
- The redaction-policy and provider-profile *editors* are removed at the request
  of the work order; the policies they configured are still honoured.
