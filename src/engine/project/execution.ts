/**
 * WO-UAT-04 — the shared project execution pipeline.
 *
 * Every tool runs the same path over the active Workspace project:
 *
 *   Workspace Import → Project Index → Context Retrieval → Dependency Expansion
 *   → Context Selection → Tool Execution → Artifact Generation
 *
 * The first five stages already existed as separate modules (`buildProjectIndex`,
 * `selectProjectContext`, `buildProjectSnapshot`, `buildProjectToolBundle`).
 * This module joins them into one call, keeps the single-file seed/focus, and
 * returns the *trace* of what the run actually saw:
 *
 * - the workspace id and revision the run belongs to (so a result computed for
 *   project A can never be applied to project B),
 * - every referenced file with its reason (seed / symbol match / dependency /
 *   dependent / project), hash, token cost and whether it was cut,
 * - the dependency edges that pulled the file in,
 * - the files that were excluded and why,
 * - the symbol ids the selection matched,
 * - whether the context was truncated (a report, never a silent cut).
 *
 * The tool execution stage reuses `runEngine` and the six adapters; 琴葉 keeps
 * its per-document contract — a project-level run converts each document on its
 * own (DOCX → Markdown, Markdown → DOCX) instead of gluing documents together.
 */

import type { ToolId } from '../../adapters/types';
import type { EngineRunResult, ToolOptions } from '../core/contracts';
import { runEngine } from '../core/runner';
import { ALL_SECTIONS } from '../../tools/shiori/adapter';
import type { WorkspaceEntry } from '../../lib/workspaceStore';
import { readProjectFiles, type ProjectFileLike } from '../../lib/project/importSources';
import { buildProjectIndex } from '.';
import { buildProjectSnapshot, buildProjectToolBundle, PROJECT_TOOLS, type ProjectSnapshot } from './bundles';
import { selectProjectContext, type ProjectContextSelection } from './context';
import type { ProjectIndex, ProjectSkippedFile } from './types';

export const PROJECT_EXECUTION_VERSION = 'adop0001.project-execution.v1';

/** The default per-tool options a project run uses (the same the panes start from). */
export const PROJECT_TOOL_OPTIONS: { [K in ToolId]: ToolOptions<K> } = {
  shiori: { sections: [...ALL_SECTIONS], includePrivate: true },
  yayoi: { style: 'standard', depth: 'detailed' },
  kozue: { kind: 'auto', direction: 'TD' },
  haruhi: { framework: 'vitest' },
  kotoha: { action: 'decompose' },
  takane: { language: 'python' },
};

export interface ProjectExecutionProject {
  projectId: string;
  rootName: string;
  revision: number;
  indexRevision: number;
}

export interface ProjectExecutionRequest {
  project: ProjectExecutionProject;
  index: ProjectIndex;
  toolId: ToolId;
  /** The file the operator is looking at; always a seed when present. */
  focusPath?: string;
  query?: string;
  tokenBudget?: number;
  maxFiles?: number;
  depth?: number;
  options?: Partial<ToolOptions<ToolId>>;
  /** WO-UAT-04: embedding hits that become extra context seeds. */
  semanticMatches?: string[];
}

export interface TraceFile {
  path: string;
  reason: string;
  language: string;
  sha256: string;
  tokens: number;
  truncated: boolean;
  /** Symbol ids this file contributed through a symbol match. */
  symbols: string[];
}

export interface TraceDependency {
  from: string;
  to: string | null;
  specifier: string;
  status: string;
}

export interface TraceExcludedFile {
  path: string;
  reason: string;
}

export interface ProjectFacts {
  files: number;
  symbols: number;
  references: number;
  dependencies: number;
  cycles: number;
  unresolved: number;
}

export interface ProjectExecutionTrace {
  version: typeof PROJECT_EXECUTION_VERSION;
  workspaceId: string;
  workspaceRevision: number;
  indexRevision: number;
  toolId: ToolId;
  focusPath: string | null;
  query: string | null;
  scope: { files: number; tokens: number; budget: number; truncated: boolean };
  files: TraceFile[];
  symbols: string[];
  dependencies: TraceDependency[];
  excluded: TraceExcludedFile[];
  contextTruncated: boolean;
  project: ProjectFacts;
}

export interface PreparedProjectExecution {
  selection: ProjectContextSelection;
  snapshot: ProjectSnapshot;
  bundle: string;
  trace: ProjectExecutionTrace;
  facts: string;
}

function projectFacts(index: ProjectIndex): ProjectFacts {
  return {
    files: index.stats.fileCount,
    symbols: index.stats.symbolCount,
    references: index.stats.referenceCount,
    dependencies: index.stats.dependencyCount,
    cycles: index.stats.cycleCount,
    unresolved: index.stats.unresolvedDependencies,
  };
}

function dependencyEdgesFor(index: ProjectIndex, paths: string[]): TraceDependency[] {
  const wanted = new Set(paths);
  return index.graph.edges
    .filter((edge) => wanted.has(edge.from) || (edge.to !== null && wanted.has(edge.to)))
    .map((edge) => ({ from: edge.from, to: edge.to, specifier: edge.specifier, status: edge.status }));
}

/** Deterministic project fact sheet (symbols, dependencies, cycles) for the tool. */
export function projectFactSheet(index: ProjectIndex, limit = 40): string {
  const lines: string[] = [
    `PROJECT FACTS (${PROJECT_EXECUTION_VERSION})`,
    `files: ${index.stats.fileCount}, symbols: ${index.stats.symbolCount}, references: ${index.stats.referenceCount}`,
    'symbols:',
  ];
  for (const symbol of index.symbolTable.symbols.slice(0, limit)) {
    lines.push(`- ${symbol.filePath}:${symbol.line} ${symbol.kind} ${symbol.owner ? `${symbol.owner}.` : ''}${symbol.name}`);
  }
  lines.push('dependencies:');
  for (const edge of index.graph.edges.slice(0, limit)) {
    lines.push(`- ${edge.from} -> ${edge.to ?? edge.specifier} (${edge.status})`);
  }
  if (index.graph.cycles.length) {
    lines.push('cycles:');
    for (const cycle of index.graph.cycles) lines.push(`- ${cycle.files.join(' -> ')}`);
  }
  if (index.graph.unresolved.length) {
    lines.push('unresolved:');
    for (const entry of index.graph.unresolved.slice(0, limit)) lines.push(`- ${entry.from} -> ${entry.specifier}`);
  }
  return lines.join('\n');
}

/**
 * Stages 3–5: context retrieval, dependency expansion and selection, plus the
 * per-tool bundle and the trace. Nothing is executed and nothing is sent.
 */
export function prepareProjectExecution(request: ProjectExecutionRequest): PreparedProjectExecution {
  const selection = selectProjectContext(request.index, {
    ...(request.focusPath ? { filePath: request.focusPath } : {}),
    ...(request.query ? { query: request.query } : {}),
    ...(request.semanticMatches?.length ? { extraSeeds: request.semanticMatches } : {}),
    tokenBudget: request.tokenBudget ?? 8000,
    ...(request.maxFiles ? { maxFiles: request.maxFiles } : {}),
    ...(request.depth !== undefined ? { depth: request.depth } : {}),
  });
  const snapshot = buildProjectSnapshot(request.index, selection);
  const descriptor = PROJECT_TOOLS.find((entry) => entry.toolId === request.toolId) ?? PROJECT_TOOLS[0];
  const bundle = buildProjectToolBundle(descriptor, request.index, selection);
  const paths = selection.files.map((file) => file.path);
  const trace: ProjectExecutionTrace = {
    version: PROJECT_EXECUTION_VERSION,
    workspaceId: request.project.projectId,
    workspaceRevision: request.project.revision,
    indexRevision: request.project.indexRevision,
    toolId: request.toolId,
    focusPath: request.focusPath ?? null,
    query: request.query ?? null,
    scope: {
      files: selection.files.length,
      tokens: selection.tokens,
      budget: selection.budget,
      truncated: selection.truncated,
    },
    files: selection.files.map((file) => ({
      path: file.path,
      reason: file.reason,
      language: file.language,
      sha256: file.sha256,
      tokens: file.tokens,
      truncated: file.truncated,
      symbols: file.symbolIds,
    })),
    symbols: selection.files.flatMap((file) => file.symbolIds),
    dependencies: dependencyEdgesFor(request.index, paths),
    excluded: selection.excluded.map((entry) => ({ path: entry.path, reason: entry.reason })),
    contextTruncated: selection.truncated,
    project: projectFacts(request.index),
  };
  return { selection, snapshot, bundle, trace, facts: projectFactSheet(request.index) };
}

export interface ProjectExecutionResult<K extends ToolId> {
  trace: ProjectExecutionTrace;
  selection: ProjectContextSelection;
  snapshot: ProjectSnapshot;
  bundle: string;
  /** The tool's own artifact for the project (absent for 琴葉, see documents). */
  result?: EngineRunResult<K>;
  documents?: KotohaDocumentResult[];
  /** The file the local engine actually parsed (the project's focus seed). */
  executedPath: string | null;
}

/**
 * Stages 6–7: the tool runs and the artifact is returned with the trace that
 * produced it.
 *
 * The deterministic parsers analyse **one file**, so the local execution stage
 * runs on the project's focus file (the seed) — that is the single-file analysis
 * the engine contracts promise. The project around it is not lost: the trace
 * names every file the context selected, the dependency edges that pulled them
 * in and what was excluded, and the bundle (`/project` export) carries the
 * selected sources. The hybrid pass is the stage that gives the model the whole
 * bundle (see `projectContext`).
 *
 * A result whose workspace revision changed while it ran is discarded
 * (`stale`), so a switch to another project cannot be overwritten by an older
 * run.
 */
export async function runProjectExecution<K extends ToolId>(
  request: ProjectExecutionRequest & { toolId: K },
  options: { signal?: AbortSignal; isCurrent?: () => boolean } = {},
): Promise<ProjectExecutionResult<K> & { stale: boolean }> {
  const prepared = prepareProjectExecution(request);
  const isCurrent = options.isCurrent ?? (() => true);
  if (request.toolId === 'kotoha') {
    return { ...prepared, documents: [], executedPath: null, stale: !isCurrent() };
  }
  const focus = request.focusPath
    ? request.index.analyses.find((analysis) => analysis.file.path === request.focusPath)?.file
    : undefined;
  const source = focus ? focus.text : prepared.bundle;
  const sourceName = focus ? focus.path : `project:${request.project.rootName}`;
  const result = await runEngine(request.toolId, {
    sourceName,
    source,
    options: {
      ...PROJECT_TOOL_OPTIONS[request.toolId],
      ...(request.options ?? {}),
    } as ToolOptions<K>,
    mode: 'local-static',
    ...(options.signal ? { signal: options.signal } : {}),
  });
  return { ...prepared, result, executedPath: focus?.path ?? null, stale: !isCurrent() };
}

/* ------------------------------------------------------------------ */
/* Project import + index (stage 1–2)                                  */
/* ------------------------------------------------------------------ */

export interface WorkspaceIndexResult {
  index: ProjectIndex;
  skipped: ProjectSkippedFile[];
  parsed: number;
  reused: number;
}

/** Indexes the open Workspace project; unchanged analyses of `previous` are reused. */
export async function indexWorkspaceProject(
  entries: readonly WorkspaceEntry[],
  previous: ProjectIndex | null = null,
  skipped: ProjectSkippedFile[] = [],
): Promise<WorkspaceIndexResult> {
  const likes: ProjectFileLike[] = entries.map((entry) => ({
    name: entry.path.split('/').pop() ?? entry.path,
    webkitRelativePath: entry.path,
    arrayBuffer: () => entry.file.arrayBuffer(),
  }));
  const sources = await readProjectFiles(likes, [...skipped]);
  const index = buildProjectIndex({ files: sources.files, skipped: sources.skipped, previous });
  return { index, skipped: index.skipped, parsed: index.stats.parsedFiles, reused: index.stats.reusedFiles };
}

/* ------------------------------------------------------------------ */
/* 琴葉 — per-document conversion                                      */
/* ------------------------------------------------------------------ */

export interface KotohaDocumentResult {
  path: string;
  direction: 'docx→markdown' | 'markdown→docx';
  paragraphs: number;
  bytes: number;
  warnings: number;
  markdown?: string;
  /** For a rebuilt Markdown: the document whose style bundle it used. */
  bundleFrom?: string;
  error?: string;
}

/**
 * WO-UAT-04 §1 — 琴葉 keeps its per-document contract on a project run: each
 * selected document is converted on its own through the existing adapter, and
 * the project result is the set of documents, never a concatenated string.
 *
 * A Markdown rebuild needs a style bundle. The project supplies it the way the
 * tool does: a `.docx` in the same folder is decomposed first, and its bundle is
 * what rebuilds the Markdown beside it. A Markdown with no such document is
 * reported as `bundle-required` instead of being rebuilt against invented
 * styles.
 */
export async function convertKotohaProjectDocuments(
  entries: readonly WorkspaceEntry[],
  selection: ProjectContextSelection,
): Promise<KotohaDocumentResult[]> {
  const byPath = new Map(entries.map((entry) => [entry.path, entry.file]));
  const documents: KotohaDocumentResult[] = [];
  const bundles = new Map<string, { path: string; bundle: Awaited<ReturnType<typeof decomposeBundle>> }>();

  async function decomposeBundle(path: string, file: File) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await runEngine('kotoha', {
      sourceName: path,
      source: '',
      options: { action: 'decompose', bytes, fileName: path },
      mode: 'local-static',
    });
    return result.output;
  }

  // The document set is the workspace's documents: a `.docx` is binary and is
  // never in the text index, so it is taken from the open project's entries.
  const documentsInOrder = [...byPath.keys()].sort();
  // A Markdown takes part when the context selection reached it; a project with
  // no Markdown in its index still converts the documents it has.
  const selectedMarkdown = new Set(
    selection.files.map((file) => file.path).filter((filePath) => filePath.toLowerCase().endsWith('.md')),
  );

  // Pass 1 — every DOCX is decomposed on its own and offers its style bundle.
  for (const path of documentsInOrder) {
    if (!path.toLowerCase().endsWith('.docx')) continue;
    const source = byPath.get(path);
    if (!source) continue;
    try {
      const output = await decomposeBundle(path, source);
      bundles.set(path, { path, bundle: output });
      documents.push({
        path,
        direction: 'docx→markdown',
        paragraphs: output.bundle.stats.paragraphs,
        bytes: source.size,
        warnings: output.bundle.warnings?.length ?? 0,
        markdown: output.markdown,
      });
    } catch (cause) {
      documents.push({
        path,
        direction: 'docx→markdown',
        paragraphs: 0,
        bytes: 0,
        warnings: 0,
        error: cause instanceof Error ? cause.message : String(cause),
      });
    }
  }

  // Pass 2 — each Markdown is rebuilt with the bundle of its own folder (or the
  // first document of the project), one document at a time.
  for (const path of documentsInOrder) {
    if (!path.toLowerCase().endsWith('.md')) continue;
    if (selectedMarkdown.size && !selectedMarkdown.has(path)) continue;
    const source = byPath.get(path);
    if (!source) continue;
    const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    const donor =
      [...bundles.values()].find((entry) => entry.path.startsWith(`${folder}/`) || folder === '') ??
      [...bundles.values()][0] ??
      null;
    if (!donor) {
      documents.push({
        path,
        direction: 'markdown→docx',
        paragraphs: 0,
        bytes: 0,
        warnings: 0,
        error: 'スタイルバンドルがありません（同じプロジェクトに .docx が必要です）。',
      });
      continue;
    }
    try {
      const markdown = await source.text();
      const result = await runEngine('kotoha', {
        sourceName: path,
        source: markdown,
        options: { action: 'rebuild', markdown, bundle: donor.bundle.bundle, fileName: path },
        mode: 'local-static',
      });
      documents.push({
        path,
        direction: 'markdown→docx',
        paragraphs: result.output.paragraphs ?? 0,
        bytes: result.output.docx?.byteLength ?? 0,
        warnings: result.output.warnings.length,
        bundleFrom: donor.path,
      });
    } catch (cause) {
      documents.push({
        path,
        direction: 'markdown→docx',
        paragraphs: 0,
        bytes: 0,
        warnings: 0,
        error: cause instanceof Error ? cause.message : String(cause),
      });
    }
  }
  return documents;
}

/** Renders a trace as the reviewable block the panel and the exported bundle carry. */
export function renderTrace(trace: ProjectExecutionTrace): string {
  const lines = [
    `### 実行トレース (${trace.version})`,
    `- ワークスペース: \`${trace.workspaceId}\` · revision ${trace.workspaceRevision} · index ${trace.indexRevision}`,
    `- ツール: ${trace.toolId}`,
    `- 焦点: ${trace.focusPath ?? '（なし）'}${trace.query ? ` · 検索語: ${trace.query}` : ''}`,
    `- 範囲: ${trace.scope.files} ファイル / ${trace.scope.tokens} tokens（予算 ${trace.scope.budget}）${trace.contextTruncated ? ' · 一部抜粋' : ''}`,
    '- 参照ファイル:',
    ...trace.files.map(
      (file) =>
        `  - ${file.path} (${file.reason}${file.truncated ? ' / 抜粋' : ''}, ${file.tokens} tokens, sha256 ${file.sha256.slice(0, 12)})` +
        (file.symbols.length ? ` symbols: ${file.symbols.join(', ')}` : ''),
    ),
    ...(trace.excluded.length
      ? ['- 除外:', ...trace.excluded.map((entry) => `  - ${entry.path} (${entry.reason})`)]
      : ['- 除外: なし']),
    ...(trace.dependencies.length
      ? [
          '- 依存:',
          ...trace.dependencies
            .slice(0, 40)
            .map((edge) => `  - ${edge.from} → ${edge.to ?? edge.specifier} (${edge.status})`),
        ]
      : []),
    '- プロジェクト: ' +
      `ファイル ${trace.project.files} · シンボル ${trace.project.symbols} · 依存 ${trace.project.dependencies} · 循環 ${trace.project.cycles} · 未解決 ${trace.project.unresolved}`,
  ];
  return lines.join('\n');
}
