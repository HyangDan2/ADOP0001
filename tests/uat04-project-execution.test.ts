/**
 * WO-UAT-04 — workspace-level execution, mode selection, simplified AI settings
 * and embedding retrieval.
 *
 * The Playwright gate exercises the same behaviour in a real browser; these tests
 * pin the contracts a browser cannot show: which project a context belongs to,
 * what the trace names, and what is (and is not) persisted or sent.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectLanguage } from '../src/engine/parser';
import { buildProjectIndex } from '../src/engine/project';
import {
  PROJECT_EXECUTION_VERSION,
  convertKotohaProjectDocuments,
  indexWorkspaceProject,
  prepareProjectExecution,
  renderTrace,
  runProjectExecution,
  type ProjectExecutionProject,
} from '../src/engine/project/execution';
import { semanticSearch, clearSemanticCache, semanticCacheSize, localMatches } from '../src/engine/project/semanticSearch';
import type { ProjectIndex } from '../src/engine/project/types';
import { sha256Hex } from '../src/lib/artifacts/hash';
import {
  adoptWorkspace,
  clearWorkspace,
  projectIdForFolder,
  resetWorkspaceForTests,
  setWorkspaceFocus,
  setWorkspaceIndex,
  workspaceProjectRef,
  workspaceSnapshot,
} from '../src/lib/workspaceStore';
import { inputsFingerprintFor, planHybridRequest } from '../src/engine/hybrid/requestPlan';
import { DEFAULT_CONNECTION_SETTINGS, REQUEST_POLICY } from '../src/engine/hybrid/settings';
import { createMemoryApiKey } from '../src/engine/hybrid/settings';
import {
  EMBEDDING_SETTINGS_KEY,
  createEmbeddingSettingsStore,
  isEmbeddingConfigured,
  normalizeEmbeddingSettings,
  sessionEmbeddingApiKey,
  validateEmbeddingSettings,
} from '../src/engine/hybrid/embedding';
import { buildSampleDocx } from '../src/tools/kotoha/sample';

const UTIL = 'export function double(x: number): number {\n  return x * 2;\n}\n';
const MAIN = "import { double } from '../util';\nexport function run(x: number): number {\n  return double(x);\n}\n";
const README = '# Account service\n\nThe runner doubles an amount.\n';

async function projectFile(path: string, text: string) {
  const bytes = new TextEncoder().encode(text);
  return {
    path,
    text,
    language: detectLanguage(path, text),
    byteLength: bytes.byteLength,
    sha256: await sha256Hex(bytes),
  };
}

async function fixtureIndex(paths: { util?: string; main?: string; readme?: string } = {}): Promise<ProjectIndex> {
  const files = await Promise.all([
    projectFile('src/util.ts', paths.util ?? UTIL),
    projectFile('src/nested/main.ts', paths.main ?? MAIN),
    projectFile('docs/README.md', paths.readme ?? README),
  ]);
  return buildProjectIndex({ files });
}

function project(overrides: Partial<ProjectExecutionProject> = {}): ProjectExecutionProject {
  return {
    projectId: 'folder:account-service',
    rootName: 'account-service',
    revision: 4,
    indexRevision: 2,
    ...overrides,
  };
}

function textFile(path: string, text: string): File {
  return new File([text], path.split('/').pop() ?? path, { type: 'text/plain;charset=utf-8' });
}

beforeEach(() => {
  resetWorkspaceForTests();
  clearSemanticCache();
  sessionEmbeddingApiKey.clear();
});

afterEach(() => {
  clearWorkspace();
  sessionEmbeddingApiKey.clear();
  vi.restoreAllMocks();
});

describe('WO-UAT-04 §1 — workspaceStore is the active project', () => {
  it('gives every picked folder a namespaced, stable id instead of a fixed "workspace"', () => {
    expect(projectIdForFolder('account-service')).toBe('folder:account-service');
    expect(projectIdForFolder('account-service')).toBe(projectIdForFolder('  ACCOUNT-SERVICE '));
    expect(projectIdForFolder('account-service', 'files')).toBe('files:account-service');
    expect(projectIdForFolder('account-service')).not.toBe(projectIdForFolder('account-service', 'files'));
  });

  it('bumps the revision on every switch and clears the focus and the index', () => {
    const first = adoptWorkspace({
      rootName: 'a',
      entries: [{ path: 'a/src/x.ts', file: textFile('x.ts', UTIL) }],
      projectId: 'folder:a',
      origin: 'folder',
      index: null,
    });
    setWorkspaceFocus('a/src/x.ts');
    const afterFocus = workspaceSnapshot().revision;
    expect(afterFocus).toBeGreaterThan(first.revision);

    const second = adoptWorkspace({
      rootName: 'b',
      entries: [{ path: 'b/src/y.ts', file: textFile('y.ts', MAIN) }],
      projectId: 'folder:b',
      origin: 'folder',
    });
    expect(second.revision).toBeGreaterThan(afterFocus);
    expect(second.focusPath).toBeNull();
    expect(second.index).toBeNull();
    expect(workspaceProjectRef()).toMatchObject({ projectId: 'folder:b', rootName: 'b' });
  });

  it('refuses an index built for a project that is no longer open (A → B)', async () => {
    adoptWorkspace({
      rootName: 'a',
      entries: [{ path: 'a/src/x.ts', file: textFile('x.ts', UTIL) }],
      projectId: 'folder:a',
      origin: 'folder',
    });
    const revisionA = workspaceSnapshot().revision;
    const indexA = await fixtureIndex();

    // The operator switches to B before A's index arrives.
    adoptWorkspace({
      rootName: 'b',
      entries: [{ path: 'b/src/y.ts', file: textFile('y.ts', MAIN) }],
      projectId: 'folder:b',
      origin: 'folder',
    });
    expect(setWorkspaceIndex(indexA, { projectId: 'folder:a', expectRevision: revisionA })).toBe(false);
    expect(workspaceSnapshot().index).toBeNull();

    const revisionB = workspaceSnapshot().revision;
    expect(setWorkspaceIndex(indexA, { projectId: 'folder:b', expectRevision: revisionB })).toBe(true);
    expect(workspaceSnapshot().indexRevision).toBe(1);
    expect(workspaceSnapshot().index).toBe(indexA);
  });

  it('indexes the open workspace files through the shared import pipeline', async () => {
    const entries = [
      { path: 'proj/src/util.ts', file: textFile('util.ts', UTIL) },
      { path: 'proj/src/nested/main.ts', file: textFile('main.ts', MAIN) },
      { path: 'proj/logo.png', file: new File([new Uint8Array([1, 2, 3])], 'logo.png') },
    ];
    const indexed = await indexWorkspaceProject(entries, null);
    expect(indexed.index.stats.fileCount).toBe(2);
    expect(indexed.index.skipped.some((entry) => entry.path === 'proj/logo.png')).toBe(true);
    expect(indexed.parsed).toBe(2);
    expect(indexed.reused).toBe(0);
  });
});

describe('WO-UAT-04 §1 — shared project execution pipeline', () => {
  it('expands a subfolder declaration into the file that implements it, and says why', async () => {
    const index = await fixtureIndex();
    const prepared = prepareProjectExecution({
      project: project(),
      index,
      toolId: 'shiori',
      focusPath: 'src/nested/main.ts',
      tokenBudget: 8000,
    });
    const paths = prepared.trace.files.map((file) => file.path);
    expect(paths).toContain('src/nested/main.ts');
    expect(paths).toContain('src/util.ts');
    const util = prepared.trace.files.find((file) => file.path === 'src/util.ts');
    expect(util?.reason).toBe('dependency');
    expect(prepared.trace.dependencies).toContainEqual(
      expect.objectContaining({ from: 'src/nested/main.ts', to: 'src/util.ts', status: 'resolved' }),
    );
    expect(prepared.trace.version).toBe(PROJECT_EXECUTION_VERSION);
    expect(prepared.trace.workspaceId).toBe('folder:account-service');
    expect(prepared.trace.workspaceRevision).toBe(4);
    expect(prepared.trace.indexRevision).toBe(2);
    expect(prepared.trace.focusPath).toBe('src/nested/main.ts');
    expect(prepared.bundle).toContain('src/util.ts');
    expect(prepared.bundle).toContain('src/nested/main.ts');
    // The trace is reviewable text, not a hidden field.
    const rendered = renderTrace(prepared.trace);
    expect(rendered).toContain('folder:account-service');
    expect(rendered).toContain('src/util.ts (dependency');
  });

  it('reports exclusion and truncation instead of cutting silently', async () => {
    const index = await fixtureIndex();
    const prepared = prepareProjectExecution({
      project: project(),
      index,
      toolId: 'yayoi',
      focusPath: 'src/nested/main.ts',
      tokenBudget: 12,
      maxFiles: 20,
    });
    expect(prepared.selection.files.length).toBeLessThan(3);
    expect(prepared.selection.truncated).toBe(true);
    expect(prepared.trace.excluded.length).toBeGreaterThan(0);
    expect(prepared.trace.excluded.some((entry) => entry.reason === 'token budget')).toBe(true);
    expect(prepared.trace.contextTruncated).toBe(true);
  });

  it('treats a symbol query as a seed and keeps the focus file', async () => {
    const index = await fixtureIndex();
    const prepared = prepareProjectExecution({
      project: project(),
      index,
      toolId: 'takane',
      focusPath: 'docs/README.md',
      query: 'double',
      tokenBudget: 8000,
    });
    const seed = prepared.trace.files.find((file) => file.path === 'docs/README.md');
    expect(seed?.reason).toBe('seed');
    const util = prepared.trace.files.find((file) => file.path === 'src/util.ts');
    expect(util?.symbols.length).toBeGreaterThan(0);
  });

  it('runs the tool on the selected project context and returns the artifact with its trace', async () => {
    const index = await fixtureIndex();
    const result = await runProjectExecution({
      project: project(),
      index,
      toolId: 'shiori',
      focusPath: 'src/nested/main.ts',
      tokenBudget: 8000,
    });
    expect(result.stale).toBe(false);
    expect(result.result?.output.model.contracts.length).toBeGreaterThan(0);
    // The deterministic engine parses the focus file; the project is the trace.
    expect(result.result?.context.sourceName).toBe('src/nested/main.ts');
    expect(result.executedPath).toBe('src/nested/main.ts');
    expect(result.trace.files.map((file) => file.path)).toContain('src/util.ts');
  });

  it('discards a run whose project was switched while it was executing', async () => {
    const index = await fixtureIndex();
    const result = await runProjectExecution(
      { project: project(), index, toolId: 'shiori', focusPath: 'src/nested/main.ts' },
      { isCurrent: () => false },
    );
    expect(result.stale).toBe(true);
  });

  it('keeps 琴葉 per-document: DOCX → Markdown, Markdown → DOCX, never one concatenated string', async () => {
    const docx = await buildSampleDocx();
    const entries = [
      { path: 'docs/sample.docx', file: new File([docx as unknown as BlobPart], 'sample.docx') },
      { path: 'docs/notes.md', file: textFile('notes.md', '# Notes\n\nA short document.\n') },
    ];
    const index = buildProjectIndex({ files: await Promise.all([projectFile('docs/notes.md', '# Notes\n\nA short document.\n')]) });
    const selection = prepareProjectExecution({
      project: project({ projectId: 'folder:docs' }),
      index,
      toolId: 'kotoha',
      tokenBudget: 2000,
    }).selection;
    const documents = await convertKotohaProjectDocuments(entries, selection);
    expect(documents).toHaveLength(2);
    const md = documents.find((doc) => doc.path === 'docs/notes.md');
    const docxResult = documents.find((doc) => doc.path === 'docs/sample.docx');
    expect(docxResult?.direction).toBe('docx→markdown');
    expect(docxResult?.markdown).toContain('#');
    expect(md?.direction).toBe('markdown→docx');
    expect(md?.bytes).toBeGreaterThan(0);
    // The Markdown was rebuilt with the project's own DOCX bundle, not with
    // invented styles, and each document was converted on its own.
    expect(md?.bundleFrom).toBe('docs/sample.docx');
    expect(md?.markdown).toBeUndefined();
  });
});

describe('WO-UAT-04 §1 — a project request carries the project, not one file', () => {
  it('uses the project bundle as the source and records the trace on the plan', async () => {
    const index = await fixtureIndex();
    const prepared = prepareProjectExecution({
      project: project(),
      index,
      toolId: 'shiori',
      focusPath: 'src/nested/main.ts',
      tokenBudget: 8000,
    });
    const plan = await planHybridRequest({
      toolId: 'shiori',
      source: MAIN,
      sourceName: 'main.ts',
      settings: { ...DEFAULT_CONNECTION_SETTINGS, baseUrl: 'https://api.example.invalid/v1', model: 'gpt-test' },
      projectContext: {
        workspaceId: prepared.trace.workspaceId,
        workspaceRevision: prepared.trace.workspaceRevision,
        indexRevision: prepared.trace.indexRevision,
        focusPath: prepared.trace.focusPath ?? 'src/nested/main.ts',
        bundle: prepared.bundle,
        facts: prepared.facts,
        trace: prepared.trace,
      },
    });
    expect(plan.projectTrace?.workspaceId).toBe('folder:account-service');
    expect(plan.built.sections.source.name).toBe('project:folder:account-service');
    expect(plan.built.sections.source.content).toContain('src/util.ts');
    expect(plan.built.sections.localAnalysis).toContain('PROJECT FACTS');
    // The message text itself carries the project facts, not a hidden field.
    expect(plan.preview.messages.some((message) => message.content.includes('PROJECT FACTS'))).toBe(true);
  });

  it('recomputes the same approval identity from the project bundle at send time', async () => {
    // The preview hashes the project bundle; the send path must hash the same
    // bytes or a project request could never be approved.
    const index = await fixtureIndex();
    const prepared = prepareProjectExecution({
      project: project(),
      index,
      toolId: 'shiori',
      focusPath: 'src/nested/main.ts',
      tokenBudget: 8000,
    });
    const settings = { ...DEFAULT_CONNECTION_SETTINGS, baseUrl: 'https://api.example.invalid/v1', model: 'gpt-test' };
    const plan = await planHybridRequest({
      toolId: 'shiori',
      source: MAIN,
      sourceName: 'main.ts',
      settings,
      projectContext: {
        workspaceId: prepared.trace.workspaceId,
        workspaceRevision: prepared.trace.workspaceRevision,
        indexRevision: prepared.trace.indexRevision,
        focusPath: prepared.trace.focusPath ?? 'src/nested/main.ts',
        bundle: prepared.bundle,
        facts: prepared.facts,
        trace: prepared.trace,
      },
    });
    const recomputed = await inputsFingerprintFor({
      toolId: 'shiori',
      source: prepared.bundle,
      sourceName: `project:${prepared.trace.workspaceId}`,
      settings,
      secrets: [],
    });
    expect(recomputed).toBe(plan.inputsFingerprint);
  });

  it('keeps a single-file request unchanged when no project context is supplied', async () => {
    const plan = await planHybridRequest({
      toolId: 'shiori',
      source: MAIN,
      sourceName: 'main.ts',
      settings: { ...DEFAULT_CONNECTION_SETTINGS, baseUrl: 'https://api.example.invalid/v1', model: 'gpt-test' },
    });
    expect(plan.projectTrace).toBeUndefined();
    expect(plan.built.sections.source.name).toBe('main.ts');
  });
});

describe('WO-UAT-04 §3 — LLM and Embedding are independent, simplified profiles', () => {
  function memoryStorage() {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
      removeItem: (key: string) => {
        map.delete(key);
      },
      dump: () => [...map.values()].join('\n'),
    };
  }

  it('stores only base URL and model, under its own key', () => {
    const storage = memoryStorage();
    const store = createEmbeddingSettingsStore(storage);
    expect(store.read()).toEqual({ baseUrl: '', model: '' });
    const written = store.write({ baseUrl: ' https://api.example.invalid/v1 ', model: 'text-embedding-3-small' });
    expect(written.ok).toBe(true);
    expect(store.read()).toEqual({ baseUrl: 'https://api.example.invalid/v1', model: 'text-embedding-3-small' });
    expect(storage.getItem(EMBEDDING_SETTINGS_KEY)).toBeTruthy();
    expect(Object.keys(JSON.parse(storage.getItem(EMBEDDING_SETTINGS_KEY)!)).sort()).toEqual(['baseUrl', 'model']);
  });

  it('never persists an embedding key and validates like the LLM profile', () => {
    const storage = memoryStorage();
    const store = createEmbeddingSettingsStore(storage);
    store.write({ baseUrl: 'https://api.example.invalid/v1', model: 'text-embedding-3-small', apiKey: 'sk-embed' } as never);
    expect(storage.dump()).not.toContain('sk-embed');

    const holder = createMemoryApiKey();
    holder.set('sk-embed');
    expect(holder.present()).toBe(true);
    holder.clear();
    expect(holder.get()).toBeNull();

    expect(validateEmbeddingSettings({ baseUrl: 'http://api.example.invalid/v1', model: '' }).ok).toBe(false);
    expect(isEmbeddingConfigured({ baseUrl: 'https://api.example.invalid/v1', model: 'text-embedding-3-small' })).toBe(true);
    expect(normalizeEmbeddingSettings({ baseUrl: ' x ', model: ' y ' })).toEqual({ baseUrl: 'x', model: 'y' });
  });

  it('pins the fixed request policy that replaces the ten removed controls', () => {
    expect(REQUEST_POLICY).toMatchObject({
      temperature: 0.2,
      contextLimit: 32768,
      maxInputTokens: 16384,
      maxOutputTokens: 4096,
      fewShotTokenBudget: 2048,
      requestTimeoutMs: 120_000,
      streaming: true,
      structuredOutput: false,
    });
  });
});

describe('WO-UAT-04 §4 — embedding retrieval with a local fallback', () => {
  const configured = { baseUrl: 'https://api.example.invalid/v1', model: 'text-embedding-3-small' };

  it('falls back to the local search when no embedding profile exists', async () => {
    const index = await fixtureIndex();
    const result = await semanticSearch(index, 'double', { settings: { baseUrl: '', model: '' } });
    expect(result.state).toBe('unconfigured');
    expect(result.matches.map((match) => match.path)).toContain('src/util.ts');
    expect(result.matches.every((match) => match.source === 'local')).toBe(true);
  });

  it('never calls the endpoint without approval', async () => {
    const index = await fixtureIndex();
    const embedder = vi.fn(async () => [[1, 0]]);
    const result = await semanticSearch(index, 'double', {
      settings: configured,
      approved: false,
      embedder,
    });
    expect(result.state).toBe('local-only');
    expect(embedder).not.toHaveBeenCalled();
    expect(result.scope.files).toBeGreaterThan(0);
  });

  it('ranks by cosine similarity once approved, and caches per project+file revision+model', async () => {
    const index = await fixtureIndex();
    const embedder = vi.fn(async (inputs: string[]) =>
      inputs.map((input) => (input.includes('util.ts') || input === 'double' ? [1, 0] : [0, 1])),
    );
    const first = await semanticSearch(index, 'double', { settings: configured, approved: true, embedder, indexId: 'folder:a' });
    expect(first.state).toBe('embedding');
    expect(first.matches[0].path).toBe('src/util.ts');
    expect(first.cacheKey).toBeTruthy();
    expect(semanticCacheSize()).toBe(1);

    // Same project, same files, same model: the document vectors are reused.
    const callsAfterFirst = embedder.mock.calls.length;
    const second = await semanticSearch(index, 'double', { settings: configured, approved: true, embedder, indexId: 'folder:a' });
    expect(second.cacheKey).toBe(first.cacheKey);
    expect(embedder.mock.calls.length).toBe(callsAfterFirst + 1); // only the query is embedded

    // A changed file changes the cache key.
    const changed = await fixtureIndex({ util: `${UTIL}\nexport const version = 2;\n` });
    const third = await semanticSearch(changed, 'double', { settings: configured, approved: true, embedder, indexId: 'folder:a' });
    expect(third.cacheKey).not.toBe(first.cacheKey);

    // A different model changes it too.
    const otherModel = await semanticSearch(index, 'double', {
      settings: { ...configured, model: 'text-embedding-3-large' },
      approved: true,
      embedder,
      indexId: 'folder:a',
    });
    expect(otherModel.cacheKey).not.toBe(first.cacheKey);

    // Another project is another key space even with identical files.
    const otherProject = await semanticSearch(index, 'double', { settings: configured, approved: true, embedder, indexId: 'folder:b' });
    expect(otherProject.cacheKey).not.toBe(first.cacheKey);
  });

  it('falls back with the reason when the endpoint fails', async () => {
    const index = await fixtureIndex();
    const result = await semanticSearch(index, 'double', {
      settings: configured,
      approved: true,
      embedder: async () => {
        throw new Error('HTTP 500');
      },
    });
    expect(result.state).toBe('fallback');
    expect(result.reason).toContain('HTTP 500');
    expect(result.matches).toEqual(localMatches(index, 'double'));
  });
});
