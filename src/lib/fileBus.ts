/**
 * Opened-file bus between the PC workspace rail and the tool panes.
 *
 * A file can be opened before its tool mounts (the rail also switches tools),
 * so a delivery with no listener is queued and handed over on subscribe.
 */
import { useEffect, useRef } from 'react';
import type { ToolId } from '../adapters/types';
import { isBinaryFile } from './fileKinds';
import type { InputArbiter } from './inputArbiter';

export interface OpenedFile {
  /** Unique delivery id, so a tool can ignore a repeat of the same file. */
  id: string;
  /** Workspace path (`src/app.ts`) or the bare file name. */
  path: string;
  name: string;
  text: string;
  /** The original `File`, needed by 琴葉 for `.docx` bytes. */
  file: File;
}

const listeners = new Map<ToolId, Set<(payload: OpenedFile) => void>>();
const pending = new Map<ToolId, OpenedFile[]>();

export function publishOpenedFile(toolId: ToolId, payload: OpenedFile): void {
  const set = listeners.get(toolId);
  if (set && set.size) {
    for (const listener of set) listener(payload);
    return;
  }
  const queue = pending.get(toolId) ?? [];
  queue.push(payload);
  pending.set(toolId, queue.slice(-4));
}

export function subscribeOpenedFile(toolId: ToolId, handler: (payload: OpenedFile) => void): () => void {
  const set = listeners.get(toolId) ?? new Set();
  set.add(handler);
  listeners.set(toolId, set);
  const queue = pending.get(toolId);
  if (queue && queue.length) {
    pending.delete(toolId);
    for (const payload of queue) handler(payload);
  }
  return () => {
    set.delete(handler);
    if (!set.size) listeners.delete(toolId);
  };
}

/** Subscribes a tool pane to files opened from the workspace rail. */
export function useOpenedFile(toolId: ToolId, handler: (payload: OpenedFile) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribeOpenedFile(toolId, (payload) => ref.current(payload)), [toolId]);
}

/* ------------------------------------------------------------------ */
/* Clear-input bus (WO-UAT-03 §6)                                      */
/* ------------------------------------------------------------------ */
/**
 * The Clear button left the source header, but clearing is still a real edit:
 * the app menu asks the active tool to drop its input, and the tool keeps the
 * same "supersede any pending read" behaviour it had when the button was local.
 */
const clearListeners = new Map<ToolId, Set<() => void>>();
const pendingClear = new Set<ToolId>();

export function publishClearInput(toolId: ToolId): void {
  const set = clearListeners.get(toolId);
  if (set && set.size) {
    for (const listener of set) listener();
    return;
  }
  pendingClear.add(toolId);
}

export function subscribeClearInput(toolId: ToolId, handler: () => void): () => void {
  const set = clearListeners.get(toolId) ?? new Set();
  set.add(handler);
  clearListeners.set(toolId, set);
  if (pendingClear.delete(toolId)) handler();
  return () => {
    set.delete(handler);
    if (!set.size) clearListeners.delete(toolId);
  };
}

export function useClearInput(toolId: ToolId, handler: () => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribeClearInput(toolId, () => ref.current()), [toolId]);
}

/** Creates the payload for a workspace/file-picker selection. */
export async function openedFileFrom(file: File, path?: string): Promise<OpenedFile> {
  const resolvedPath = path ?? file.name;
  const name = resolvedPath.split('/').pop() ?? file.name;
  const text = isBinaryFile(name) ? '' : await file.text();
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    path: resolvedPath,
    name,
    text,
    file,
  };
}

/* ------------------------------------------------------------------ */
/* Workspace open with the input arbiter (WO-02 kept for WO-UAT-03)     */
/* ------------------------------------------------------------------ */

/**
 * WO-UAT-03 §6 moved file loading into the Workspace, and WO-02's guarantee has
 * to survive the move: typing into a pane while a workspace file is still being
 * read must win, and the late read must be dropped.
 *
 * The panel announces that a read started; the tool numbers that moment in its
 * own arbiter. When the payload arrives it is applied only while that number is
 * still the newest input event, so typing, Clear or another workspace open
 * supersedes a read that has not landed yet.
 */
const openStartListeners = new Map<ToolId, Set<() => void>>();

export function publishOpenStart(toolId: ToolId): void {
  const set = openStartListeners.get(toolId);
  if (!set) return;
  for (const listener of set) listener();
}

export function subscribeOpenStart(toolId: ToolId, handler: () => void): () => void {
  const set = openStartListeners.get(toolId) ?? new Set();
  set.add(handler);
  openStartListeners.set(toolId, set);
  return () => {
    set.delete(handler);
    if (!set.size) openStartListeners.delete(toolId);
  };
}

/** Subscribes a pane to workspace opens, keeping the pending read in its arbiter. */
export function useWorkspaceOpenInput(
  toolId: ToolId,
  input: InputArbiter,
  onOpen: (payload: OpenedFile) => void,
): void {
  const pending = useRef<number | null>(null);
  const handler = useRef(onOpen);
  handler.current = onOpen;
  useEffect(() => {
    const offStart = subscribeOpenStart(toolId, () => {
      pending.current = input.beginRead();
    });
    const offOpen = subscribeOpenedFile(toolId, (payload) => {
      const token = pending.current;
      pending.current = null;
      // A newer input event (typing, Clear, another open) owns the pane now.
      if (token !== null && !input.isReadCurrent(token)) return;
      input.commit();
      handler.current(payload);
    });
    return () => {
      offStart();
      offOpen();
    };
  }, [toolId, input]);
}
