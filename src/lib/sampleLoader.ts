/**
 * WO-UAT-03 §3 — the Sample Project Loader.
 *
 * A sample is not injected into an editor. Its files are materialised as real
 * `File` objects, written into the open Workspace, and pushed through the same
 * import & indexing pipeline a picked folder uses:
 *
 *   projectFilesFromTexts  →  buildProjectIndex  →  saveProjectIndex
 *
 * That is what makes subfolder browsing, extension-based language detection,
 * the symbol table, the dependency graph and Project Intelligence work on a
 * sample exactly as they do on the operator's own files. A generated binary
 * (the Kotoha `.docx`) is carried as bytes so the round trip starts from a real
 * document.
 *
 * The loader never writes into the user's project index: a sample is stored
 * under `sample:<id>`, and loading one replaces only the open Workspace view,
 * never a saved folder project.
 */

import { buildProjectIndex } from '../engine/project';
import type { ProjectIndex, ProjectSkippedFile } from '../engine/project/types';
import { saveProjectIndex } from './project/store';
import { projectFilesFromTexts, safeProjectPath } from './project/importSources';
import { adoptWorkspace, type WorkspaceEntry } from './workspaceStore';
import { sampleProjectFileCount, type SampleProject } from './sampleProjects';

export const SAMPLE_PROJECT_ID_PREFIX = 'sample:';

export interface LoadSampleResult {
  ok: boolean;
  root: string;
  /** Files written into the workspace. */
  files: number;
  /** Files the parser indexed (text files that the import pipeline accepted). */
  indexedFiles: number;
  symbols: number;
  dependencies: number;
  skipped: number;
  entry: string;
  error?: string;
}

function fileNameOf(path: string): string {
  return path.split('/').pop() ?? path;
}

function mimeFor(path: string): string {
  if (/\.docx$/i.test(path)) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (/\.md$/i.test(path)) return 'text/markdown;charset=utf-8';
  if (/\.json$/i.test(path)) return 'application/json;charset=utf-8';
  return 'text/plain;charset=utf-8';
}

/** Materialises the project's files under `<root>/<path>`, refusing unsafe paths. */
export async function materialiseSampleProject(
  project: SampleProject,
): Promise<{ entries: WorkspaceEntry[]; textPaths: string[]; binaryPaths: string[] }> {
  const entries: WorkspaceEntry[] = [];
  const textPaths: string[] = [];
  const binaryPaths: string[] = [];
  for (const file of project.files) {
    const path = safeProjectPath(`${project.root}/${file.path}`);
    const name = fileNameOf(path);
    if (file.kind === 'docx') {
      const bytes = file.bytes ? await file.bytes() : new Uint8Array();
      entries.push({ path, file: new File([bytes as unknown as BlobPart], name, { type: mimeFor(path) }) });
      binaryPaths.push(path);
      continue;
    }
    entries.push({ path, file: new File([file.text], name, { type: mimeFor(path) }) });
    textPaths.push(path);
  }
  if (!entries.length) throw new Error('このサンプルには読み込めるファイルがありません。');
  if (!entries.some((entry) => entry.path === `${project.root}/${project.entry}`)) {
    throw new Error(`サンプルの入口ファイルが見つかりません（${project.entry}）。`);
  }
  return { entries, textPaths, binaryPaths };
}

/**
 * Loads one sample project into the Workspace and indexes it.
 * A failure leaves the current Workspace untouched.
 */
export async function loadSampleProject(project: SampleProject): Promise<LoadSampleResult> {
  const empty: LoadSampleResult = {
    ok: false,
    root: project.root,
    files: 0,
    indexedFiles: 0,
    symbols: 0,
    dependencies: 0,
    skipped: 0,
    entry: project.entry,
  };
  try {
    const { entries, textPaths, binaryPaths } = await materialiseSampleProject(project);
    const texts = await Promise.all(
      entries
        .filter((entry) => textPaths.includes(entry.path))
        .map(async (entry) => ({ path: entry.path, text: await entry.file.text() })),
    );
    const skipped: ProjectSkippedFile[] = binaryPaths.map((path) => ({ path, reason: 'binary document (not indexed)' }));
    const sources = await projectFilesFromTexts(texts, skipped);
    const index: ProjectIndex = buildProjectIndex({ files: sources.files, skipped: sources.skipped });
    // A sample owns its own index id; the operator's folder project stays as it was.
    const projectId = `${SAMPLE_PROJECT_ID_PREFIX}${project.id}`;
    void saveProjectIndex(projectId, index).catch(() => false);
    adoptWorkspace({
      rootName: project.root,
      entries,
      projectId,
      origin: 'sample',
      sampleProjectId: project.id,
      index,
    });
    return {
      ok: true,
      root: project.root,
      files: sampleProjectFileCount(project),
      indexedFiles: index.stats.fileCount,
      symbols: index.stats.symbolCount,
      dependencies: index.stats.dependencyCount,
      skipped: index.skipped.length,
      entry: project.entry,
    };
  } catch (cause) {
    return { ...empty, error: cause instanceof Error ? cause.message : String(cause) };
  }
}
