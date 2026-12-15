# GATE B — Common Product Contract

**Gate:** B — Product Parity & Common Architecture (ADOP-WO-0002 Rev.00 §4, B01–B05)
**Verdict:** PASS (local + build + browser verification; Windows host execution not in scope of this phase)
**Repository:** `HyangDan2/ADOP0001` (sole upstream) · derivative `HyangDan2/ADOP0004` read only
**Pinned upstream at start:** `e7fc750472dbef4aa77b6ab2da241e424c9db0b1`
**Comparison target:** `ADOP0004 beta @ f1d55f66cdd90d622849e73d5129ef1b41e13aa4` (RC.1, not modified)
**Branch:** `feature/wo-0002-phase-b` → merged to `main` (squash)
**Commit SHA:** recorded in the issue comment for this gate (`main` after merge)
**Date:** 2026-12-15

Reporting contract: Gate / Verdict / Repository / Commit SHA / Completed / Failed·Blocked / Evidence / Next Action.

---

## 1. Completed

| Item | Result |
| --- | --- |
| **B01 Feature inventory** | Both trees measured from source (file/line counts, `diff -rq` of the vendored copy). The derivative carries 44 of 118 upstream engine/tool files and 9 of them were locally modified. Recorded in `docs/gate-b/FEATURE_PARITY_REPORT.md` §B01. |
| **B02 Required feature parity FP01–FP20** | Full matrix with code evidence per row, judged against `ADOP0004` RC.1: **3 `REUSED`** (FP01, FP02, FP06), **9 `ADAPTED`** (FP03, FP04, FP05, FP07, FP08, FP13, FP14, FP15, FP20), **8 `MISSING`** (FP09–FP12, FP16, FP17, FP18, FP19). No `MISSING` item was marked complete. |
| **B03 Enterprise configuration** | CodeWorks internal shape not reachable from this session → **NOT VERIFIED** for feature, UI, LLM/Embedding connection, auth and security policy, settings, workspace, user data and deployment structure. Nothing was inferred or fabricated. |
| **B04 Common product build & platform abstraction** | Implemented in ADOP0001: `ProductProfile` contract, profile resolution/injection, `src/i18n` (ja/ko typed resources, code→label separation), `src/engine/branding.ts` (Latin-only artifact brand), `PlatformPort` + web adapter + host bridge adapter, build-profile support in `vite.config.ts` (`dist/`, `dist-ko-web-example/`), and dependency-boundary QA. Public default product unchanged. |
| **B05 Patch upstreaming** | P1 DEF-01 fixed in `src/tools/kotoha/write.ts` with regression test + python-docx check; P2 DOM helpers moved to `src/lib/dom.ts`; P3 `src/lib/channel.ts` resolves build identity from injection → Vite define → defaults. Branding/translation patches (P4, observed beyond the WO list) replaced with data-driven brand + UI resources. |
| **Verification** | `tsc` clean · Vitest 112 files / 1,080 tests PASS · DEF-01 5/5 after (3/5 fail before) · python-docx 1.2.0 opens and re-saves the rebuilt package · generated QA PASS 39/FAIL 0/SKIP 11 · language QA PASS 3/SKIP 5/FAIL 0 · contracts 4/4 · profile builds 14/14 · Playwright Chromium 119/119 + profile E2E 3/3. |

### Change scope (ADOP0001 only)

| Area | Files |
| --- | --- |
| New — product layer | `src/product/{contracts,index}.ts`, `src/product/profiles/{aomatsukan,ko-web-example,index}.ts` |
| New — platform port | `src/platform/{contracts,index,web,host}.ts` |
| New — UI resources | `src/i18n/{types,index,ja,ko}.ts` |
| New — engine data | `src/engine/branding.ts`, `src/lib/dom.ts` |
| New — QA | `tools/qa/check-contracts.mjs`, `tools/qa/check-build-profiles.mjs`, `tools/qa/check-docx-external.mjs` |
| Modified — engine patch/fix | `src/tools/kotoha/write.ts` (P1), `src/lib/channel.ts` (P3), `src/lib/util.ts` (P2), `src/engine/hybrid/tools/kotoha.ts` (code-only fact) |
| Modified — branding/translation | `src/tools/{shiori,takane,yayoi}/adapter.ts`, `src/tools/haruhi/emit.ts`, `src/tools/kotoha/KotohaTool.tsx`, `src/components/{ExportModal,FewShotModal}.tsx`, `src/components/artifacts/{ArtifactWorkspace,WorkspaceGuard}.ts(x)`, six `*Tool.tsx` imports |
| Modified — shell/wiring | `src/App.tsx`, `src/main.tsx`, `src/adapters/registry.ts`, `vite.config.ts`, `playwright.config.ts`, `package.json`, `.gitignore`, `ARCHITECTURE.md` |
| New — tests | `tests/def-01-docx-namespaces.test.ts`, `tests/product-profile.test.ts`, `tests/i18n-resources.test.ts`, `tests/platform-port.test.ts`, `tests/product-artifact-language.test.ts`, `tests/e2e/profile-build.spec.ts`, extended `tests/channel.test.ts` and `tests/fixtures/docx-fixtures.ts` |

`ADOP0004` was not written to: no source, Electron RC, release asset or branch in `f1d55f6` changed.

## 2. Common build contract

```text
src/product   ProductProfile (id · locale · platform · brand · features · toolCopy)
              applyProductProfile() = install UI locale + artifact brand + capability set
src/i18n      UiDictionary (shell · tools · artifactTypes · warnings), code→label only in the UI
src/engine/branding.ts  artifactName (Latin only) written into generated files
src/platform  PlatformPort { openFile, saveFile, copyText, host? } → web adapter | host adapter
vite.config   ADOP_PRODUCT_PROFILE → VITE_ADOP_PRODUCT, outDir, base, document metadata
qa:contracts  engine never imports DOM / platform / React / UI resources; tool engines (P2 rule)
```

Evidence for the boundaries: `npm run qa:contracts` → 4/4 PASS; a deliberately injected
`src/engine/**` → `lib/dom` import makes it exit 1.

## 3. Per-profile results

| Profile | Build | Document | Runtime (browser) | Notes |
| --- | --- | --- | --- | --- |
| `aomatsukan` (public) | `dist/`, base `/ADOP0001/` | `lang=ja`, title `HD2Lab 青松館…`, CSP meta | resolves `{id: aomatsukan, locale: ja, platform: web}`, brand `HD2Lab 青松館`, mode button `仕様書作成` | behaviour and defaults unchanged |
| `ko-web-example` (reference wrapper) | `dist-ko-web-example/`, base `./` | `lang=ko`, title `한국어 웹 래퍼`, CSP meta | resolves `{id: ko-web-example, locale: ko, platform: web}`, brand `한국어 웹 래퍼`, mode button `명세서 작성`, same route `#/shiori` | `mcp: false` (browser), every other capability on; artifact brand `CodeWorks` (Latin) |

`npm run qa:profiles` → 14/14 PASS (both bundles: build input marker, document metadata, brand, copy,
base, CSP). `tests/e2e/profile-build.spec.ts` → 3/3 PASS with both preview servers running.

Public bundle 4,742.5 KiB (unchanged class of size: both dictionaries and all profiles ship as data;
the selected profile is fixed at build time by `VITE_ADOP_PRODUCT`).

## 4. Regression evidence — six engines and the core flows

| Surface | Evidence | Result |
| --- | --- | --- |
| 枝織 Shiori (spec) | `tests/shiori.test.ts`, `tests/language.test.ts`, E2E `app.spec.ts:190`, `phase3 REG-17` | PASS |
| 弥生 Yayoi (pseudocode) | `tests/yayoi.test.ts`, E2E `app.spec.ts:225` | PASS |
| 梢絵 Kozue (UML + Mermaid) | `tests/kozue.test.ts`, E2E `app.spec.ts:238`, `g7 G6-RES-004` (lazy Mermaid) | PASS |
| 春日 Haruhi (tests, 5 frameworks) | `tests/haruhi*.test.ts`, generated QA (Vitest/Jest/Pytest executed) | PASS |
| 琴葉 Kotoha (DOCX↔MD) | `tests/kotoha*.test.ts`, **DEF-01 new**, `qa:docx-external`, E2E `app.spec.ts:287`, `phase2 REG-07/08/09` | PASS |
| 貴音 Takane (spec→code) | `tests/takane*.test.ts`, `phase3 REG-10/11`, E2E `app.spec.ts:317/365` | PASS |
| Workspace · project intelligence | `tests/workspace.test.ts`, `tests/project/*`, E2E `uat03 QA-01…10`, `g4-project-intelligence` | PASS |
| Artifact lifecycle · export guard | `tests/artifacts/*`, `tests/cfix-*.test.ts`, E2E `artifacts/*` (21) | PASS |
| Hybrid AI (no network) | `tests/hybrid-*.test.ts`, `tests/request-gate.test.ts`, E2E `phase5c*`, `uat04 QA-03/06/07` | PASS |

Unit totals: **112 files / 1,080 tests** (baseline `e7fc750`: 107 files / 1,044 tests; +5 files / +36 tests).
E2E totals: **119 PASS** (Chromium, 18 files) + **3 PASS** (profile builds).

## 5. Failed / Blocked / Not verified

| Item | Status | Detail |
| --- | --- | --- |
| CodeWorks enterprise configuration (B03) | **NOT VERIFIED** | No access to the internal shape from this session. No values inferred. |
| C / C++ / Go / Java / C# generated-code toolchains | **SKIP** (environment) | This host has no `gcc`, `g++`, `go`, `javac`, `junit`, `dotnet`; those pairs are reported SKIP, never PASS (`qa:generated` SKIP 11, `qa:languages` SKIP 5). |
| Jest-run pairs | SKIP (artifact) | Two generated Jest suites are generated-only in this environment (see `.qa-out/logs`). |
| Firefox / WebKit E2E projects | NOT RUN | Only the Chromium browser build is installed on this host. Not a product assertion. |
| Windows / WebView2 / Electron execution | NOT RUN | Out of scope for Phase B; no Windows host. Phase C owns the shell spike. |
| Tool-pane Korean copy (FP20 detail) | ADAPTED (open) | Shell + tool catalogue translated; the six pane bodies still carry Japanese copy in the shared components. Recorded, not claimed. |
| Phase C (WebView2 spike) | NOT STARTED | Held for ORDER C, as instructed. |

## 6. Evidence files

| File | Content |
| --- | --- |
| `docs/gate-b/FEATURE_PARITY_REPORT.md` | B01 inventory, FP01–FP20 matrix, B03 NOT VERIFIED scope, P1–P4 detail |
| `docs/gate-b/GATE_B_REPORT.md` | this report |
| `ARCHITECTURE.md` §0, §6, §7 | product/platform layer, resource sets, build profiles, enforced boundaries |
| `tests/def-01-docx-namespaces.test.ts`, `tests/product-*.test.ts`, `tests/i18n-resources.test.ts`, `tests/platform-port.test.ts` | the executable contract |
| `tools/qa/check-contracts.mjs`, `check-build-profiles.mjs`, `check-docx-external.mjs` | boundary, build-profile and independent-reader checks |

## 7. Next action

**Next Action: ORDER C 승인 대기.**
Phase C (WebView2 feasibility spike) was not started. No ADOP0004 change, no Electron RC change, and
no derivative migration was performed in this phase.
