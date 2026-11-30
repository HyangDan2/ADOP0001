/**
 * WO-UAT-03 — the workspace's open project.
 *
 * The drawer, the file explorer, the sample loader and the tool panes all read
 * one project, so a sample that is loaded from the modal appears in exactly the
 * same tree a picked folder does. The state lives outside React because the
 * sample loader runs from a modal that is not a child of the panel; the panel
 * subscribes and re-renders.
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
  /** Index id the project was stored under (`workspace` for a picked folder). */
  projectId: string | null;
  rootName: string | null;
  entries: WorkspaceEntry[];
  tree: WorkspaceNode[];
  origin: WorkspaceOrigin | null;
  /** Set when the open project came from the Sample Project Modal. */
  sampleProjectId: string | null;
  /** Index built for this project, when the loader ran one. */
  index: ProjectIndex | null;
}

const EMPTY: WorkspaceSnapshot = {
  projectId: null,
  rootName: null,
  entries: [],
  tree: [],
  origin: null,
  sampleProjectId: null,
  index: null,
};

let snapshot: WorkspaceSnapshot = EMPTY;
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
  snapshot = {
    projectId: input.projectId,
    rootName: input.rootName,
    entries: [...input.entries].sort((a, b) => a.path.localeCompare(b.path)),
    tree: buildWorkspaceTree(input.entries.map((entry) => ({ path: entry.path, size: entry.file.size }))),
    origin: input.origin,
    sampleProjectId: input.sampleProjectId ?? null,
    index: input.index ?? null,
  };
  emit();
  return snapshot;
}

/** The file behind a workspace path, or `undefined` when the project changed. */
export function workspaceFileAt(path: string): File | undefined {
  return snapshot.entries.find((entry) => entry.path === path)?.file;
}

export function workspaceEntryAt(path: string): WorkspaceEntry | undefined {
  return snapshot.entries.find((entry) => entry.path === path);
}

/**
 * Renames one file inside the open project — the manual language override of
 * WO-UAT-03 §3. Only the extension is meant to move, and the bytes are kept:
 * the same `File` object is re-registered under the new path.
 */
export function renameWorkspaceFile(path: string, nextPath: string): boolean {
  const target = snapshot.entries.find((entry) => entry.path === path);
  if (!target) return false;
  if (path === nextPath) return true;
  if (snapshot.entries.some((entry) => entry.path === nextPath)) return false;
  const entries = snapshot.entries.map((entry) => (entry.path === path ? { ...entry, path: nextPath } : entry));
  snapshot = {
    ...snapshot,
    entries: entries.sort((a, b) => a.path.localeCompare(b.path)),
    tree: buildWorkspaceTree(entries.map((entry) => ({ path: entry.path, size: entry.file.size }))),
  };
  emit();
  return true;
}

export function clearWorkspace(): void {
  snapshot = EMPTY;
  emit();
}
