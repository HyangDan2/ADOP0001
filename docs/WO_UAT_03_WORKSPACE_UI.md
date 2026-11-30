# WO-UAT-03 — Workspace-Centric UI Consolidation

Baseline `9f4af31` (`feature/phase5e-project-intelligence`). Target channel: **beta**.
Scope: the six tools' chrome and the Workspace. No engine, contract, schema or artifact-lifecycle
change; no new dependency.

## What changed

| WO | Change | Where |
| --- | --- | --- |
| 01 | Every static sample button, language selector and pane-local file picker is gone from all six tools. Samples have one entry point: the Workspace drawer → Sample Project Modal. | `src/lib/sampleProjects.ts`, `src/components/SampleProjectModal.tsx`, `WorkspaceDrawer.tsx`, the six `*Tool.tsx` |
| 02 | The drawer is an overlay at every width (no desktop push). Opening or closing it reflows nothing: the split ratio, the output panel and every selection are untouched. The panel stays mounted while closed. | `global.css`, `WorkspaceDrawer.tsx`, `App.tsx` |
| 03 | Samples load as Workspace projects through `projectFilesFromTexts → buildProjectIndex → saveProjectIndex`; nothing is typed into an editor. The modal selects tool / project type / language / project, and a sample is stored under its own `sample:<id>` index id. | `src/lib/sampleLoader.ts`, `src/lib/workspaceStore.ts` |
| 04 | Every sample is a hierarchical project (`README.md`, `src/`, `tests/`, `docs/`, and `include/` or `internal/` or `src/main/java` where the language expects it). File selection → editor binding → language detection → indexing → Project Intelligence all run on it. | `src/lib/sampleProjects.ts` |
| 05 | Kotoha ships a **DOCX project** that generates a real `kotoha-sample/documents/sample.docx` (OOXML bytes from the engine's own sample builder) and a **Markdown project** with `sample.md`; both are opened from the explorer and run the existing round trip. | `src/lib/sampleProjects.ts`, `KotohaTool.tsx` |
| 06 | The source pane header keeps exactly one action — `プロンプト`. Clear moved to the app menu (same logic, now published on `fileBus`), the language override moved to the Workspace file properties, and the 枝織 → 貴音 hand-off moved to a drawer entry. | `SourcePaneActions.tsx`, `App.tsx`, `WorkspacePanel.tsx`, `src/lib/shioriHandoff.ts` |
| 07 | Output-side actions are header buttons: `診断` (modal with the unchanged diagnostics list), `AI 補完` (the existing pre-flight modal, now opened from the header instead of an always-visible bar), `エクスポート`. The diagnosis list and the AI bar are no longer always on screen. | `DiagnosticsAction.tsx`, `HybridAssist.tsx`, the six `*Tool.tsx` |

### Guarantees kept

- **WO-02 input arbitration**: a Workspace open now announces itself (`publishOpenStart`), so typing
  into a pane while the file is still being read still wins and the late read is dropped
  (`useWorkspaceOpenInput`). The in-pane picker's `takeFileInput` contract is unchanged for drops.
- **Artifact export guard / hybrid approval / gateway**: untouched. Diagnosis and AI supplement keep
  their test ids and their content; only the trigger moved.
- **Drafts (APP-001)**: unchanged; a workspace open still goes through the draft setters.
- **Bot language policy**: app chrome Japanese, code/samples/outputs English.

## Tests

- `tests/sample-projects.test.ts` — registry shape, hierarchical layout, safe paths, import + index of
  every sample, real `PK…` DOCX bytes, and a full `loadSampleProject` run.
- `tests/app-shell-uat03.test.ts` — the real `<App/>` in happy-dom: one sample entry point, sample
  load → workspace project → editor binding, Clear from the menu, output-header actions, Kotoha DOCX
  sample adoption.
- `tests/e2e/uat03.spec.ts` — QA-01 … QA-10 in Chromium: single entry point, overlay geometry,
  loader/index, hierarchical browsing, Kotoha samples, header contents, output actions, language
  override, 320/390 overflow, Takane spec project.
- Existing gates updated, not weakened: `uat02` (QA-04 now checks the file-derived language),
  `app` (drawer geometry), `phase2/3/4/5/5c*`, `artifacts/g1` `g2`, `takane-language-guard`,
  `reg-g0-302` (assist driven through its `open` prop).

## Out of scope / notes

- `main` is untouched; production baseline stays at `04dd2fc`.
- `.github/workflows/` is untouched (a GitHub App token cannot write workflow files).
- A tool's initial draft still starts from the built-in source it started from before; WO-01 removed
  the *entry points*, not the persisted initial draft.
