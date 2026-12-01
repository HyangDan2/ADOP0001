/**
 * WO-UAT-03 / WO-UAT-04 — the workspace's open project.
 *
 * WO-UAT-04 makes this store the single source of truth for "the active
 * project": the drawer, the explorer, the sample loader, the project panel and
 * every tool's project context read one snapshot. There is no second index and
 * no fixed id: a project carries the id it was stored under (`folder:<root>` for
 * a picked folder, `files:<root>` for a file selection, `sample:<id>` for a
 * sample), the index built from its files, and a revision that changes whenever
 * the project or its index changes.
 *
 * The revision is what keeps two projects apart. Asynchronous work (indexing,
 * embedding, a context selection) captures the revision it started under and is
 * discarded when it no longer matches, so switching from project A to project B
 * can never deliver A's index, files or context into B.
 *
 * Nothing here touches a tool's editor: opening a file still goes through
 * `fileBus`, which is what keeps the sample path identical to the folder path.
 */

import { useSyncExternalStore } from 'react';
import type { ProjectIndex } from '../engine/project/types';
import { buildWorkspaceTree, type WorkspaceNode } from './workspace';

export interface WorkspaceEntry {
  /** POSIX path relative to the project root. */
  path: string;
  file: File;
}

export type WorkspaceOrigin = 'folder' | 'files' | 'sample';

export interface WorkspaceSnapshot {
  /** Index id the project is stored under (`folder:<root>`, `sample:<id>`, …). */
  projectId: string | null;
  rootName: string | null;
  entries: WorkspaceEntry[];
  tree: WorkspaceNode[];
  origin: WorkspaceOrigin | null;
  /** Set when the open project came from the Sample Project Modal. */
  sampleProjectId: string | null;
  /** Index built for this project. */
  index: ProjectIndex | null;
  /** Bumped on every project switch and on every index change. */
  revision: number;
  /** Bumped whenever `index` is replaced; `0` means "no index yet". */
  indexRevision: number;
  /** The file the operator last opened from the explorer (project context seed). */
  focusPath: string | null;
}

const EMPTY: WorkspaceSnapshot = {
  projectId: null,
  rootName: null,
  entries: [],
  tree: [],
  origin: null,
  sampleProjectId: null,
  index: null,
  revision: 0,
  indexRevision: 0,
  focusPath: null,
};

let snapshot: WorkspaceSnapshot = EMPTY;
let revisionCounter = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function workspaceSnapshot(): WorkspaceSnapshot {
  return snapshot;
}

export function subscribeWorkspace(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useWorkspace(): WorkspaceSnapshot {
  return useSyncExternalStore(subscribeWorkspace, workspaceSnapshot, workspaceSnapshot);
}

/**
 * A stable project id for a picked folder / file selection. It is derived from
 * the root name so the same folder returns to the same stored index, and it is
 * namespaced so it can never collide with a sample id.
 */
export function projectIdForFolder(rootName: string, origin: 'folder' | 'files' = 'folder'): string {
  const slug = (rootName || 'workspace')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣._-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'workspace';
  return `${origin}:${slug}`;
}

export interface AdoptWorkspaceInput {
  rootName: string;
  entries: WorkspaceEntry[];
  projectId: string;
  origin: WorkspaceOrigin;
  sampleProjectId?: string | null;
  index?: ProjectIndex | null;
}

/** Replaces the open project. The tree is rebuilt from the entries. */
export function adoptWorkspace(input: AdoptWorkspaceInput): WorkspaceSnapshot {
  revisionCounter += 1;
  snapshot = {
    projectId: input.projectId,
    rootName: input.rootName,
    entries: [...input.entries].sort((a, b) => a.path.localeCompare(b.path)),
    tree: buildWorkspaceTree(input.entries.map((entry) => ({ path: entry.path, size: entry.file.size }))),
    origin: input.origin,
    sampleProjectId: input.sampleProjectId ?? null,
    index: input.index ?? null,
    revision: revisionCounter,
    indexRevision: input.index ? 1 : 0,
    focusPath: null,
  };
  emit();
  return snapshot;
}

/**
 * Installs an index for the project the caller indexed. Returns `false` (and
 * changes nothing) when the project was switched or re-indexed meanwhile, which
 * is how a slow index of project A is kept out of project B.
 */
export function setWorkspaceIndex(
  index: ProjectIndex,
  options: { projectId?: string; expectRevision?: number } = {},
): boolean {
  if (!snapshot.projectId) return false;
  if (options.projectId && options.projectId !== snapshot.projectId) return false;
  if (options.expectRevision !== undefined && options.expectRevision !== snapshot.revision) return false;
  revisionCounter += 1;
  snapshot = {
    ...snapshot,
    index,
    revision: revisionCounter,
    indexRevision: snapshot.indexRevision + 1,
    focusPath:
      snapshot.focusPath && index.files.some((file) => file.path === snapshot.focusPath)
        ? snapshot.focusPath
        : null,
  };
  emit();
  return true;
}

/** Marks the file the operator selected as the project-context seed. */
export function setWorkspaceFocus(path: string | null): void {
  if (snapshot.focusPath === path) return;
  if (path !== null && !snapshot.entries.some((entry) => entry.path === path)) return;
  revisionCounter += 1;
  snapshot = {
    ...snapshot,
    focusPath: path,
    revision: revisionCounter,
  };
  emit();
}

/** The file behind a workspace path, or `undefined` when the project changed. */
export function workspaceFileAt(path: string): File | undefined {
  return snapshot.entries.find((entry) => entry.path === path)?.file;
}

export function workspaceEntryAt(path: string): WorkspaceEntry | undefined {
  return snapshot.entries.find((entry) => entry.path === path);
}

export interface WorkspaceProjectRef {
  projectId: string;
  origin: WorkspaceOrigin;
  revision: number;
  indexRevision: number;
  rootName: string;
}

/** The identity of the active project, or `null` when nothing is open. */
export function workspaceProjectRef(): WorkspaceProjectRef | null {
  if (!snapshot.projectId || !snapshot.rootName || !snapshot.origin) return null;
  return {
    projectId: snapshot.projectId,
    origin: snapshot.origin,
    revision: snapshot.revision,
    indexRevision: snapshot.indexRevision,
    rootName: snapshot.rootName,
  };
}

/**
 * Renames one file inside the open project — the manual language override of
 * WO-UAT-03 §3. Only the extension is meant to move, and the bytes are kept:
 * the same `File` object is re-registered under the new path. The index is
 * dropped: a renamed file has a new path and therefore a new analysis.
 */
export function renameWorkspaceFile(path: string, nextPath: string): boolean {
  const target = snapshot.entries.find((entry) => entry.path === path);
  if (!target) return false;
  if (path === nextPath) return true;
  if (snapshot.entries.some((entry) => entry.path === nextPath)) return false;
  const entries = snapshot.entries.map((entry) => (entry.path === path ? { ...entry, path: nextPath } : entry));
  revisionCounter += 1;
  snapshot = {
    ...snapshot,
    entries: entries.sort((a, b) => a.path.localeCompare(b.path)),
    tree: buildWorkspaceTree(entries.map((entry) => ({ path: entry.path, size: entry.file.size }))),
    index: null,
    indexRevision: 0,
    revision: revisionCounter,
    focusPath: snapshot.focusPath === path ? nextPath : snapshot.focusPath,
  };
  emit();
  return true;
}

export function clearWorkspace(): void {
  revisionCounter += 1;
  snapshot = { ...EMPTY, revision: revisionCounter };
  emit();
}

/** Test hook: forget every subscription and the open project. */
export function resetWorkspaceForTests(): void {
  listeners.clear();
  revisionCounter += 1;
  snapshot = { ...EMPTY, revision: revisionCounter };
}
