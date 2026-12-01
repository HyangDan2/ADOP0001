/**
 * WO-UAT-04 — project context for a tool pane.
 *
 * A tool's AI supplement runs against the file in its editor. When that file was
 * opened from the active Workspace project, the supplement also gets the project
 * around it: the files the index pulled in by dependency expansion, the symbol
 * table and the dependency graph — exactly what the shared pipeline selects.
 *
 * Three rules keep this from mixing projects:
 *
 * 1. the context is built only while the editor's text is *identical* to the
 *    workspace file it was opened from (`focus` verified by content);
 * 2. the project must still be the one that was open when the request started
 *    (revision compare after every await);
 * 3. a tool whose contract converts one document at a time (琴葉) never receives
 *    a project bundle — its scope checkboxes stay per document.
 */

import type { ToolId } from '../../adapters/types';
import {
  prepareProjectExecution,
  projectFactSheet,
  type ProjectExecutionTrace,
  type PreparedProjectExecution,
} from '../../engine/project/execution';
import { workspaceFileAt, workspaceProjectRef, workspaceSnapshot } from '../../lib/workspaceStore';

export interface ToolProjectContext extends PreparedProjectExecution {
  workspaceId: string;
  workspaceRevision: number;
  indexRevision: number;
  rootName: string;
  focusPath: string;
  trace: ProjectExecutionTrace;
}

export interface ProjectContextRequest {
  toolId: ToolId;
  /** The editor's current text; the focus file must match it exactly. */
  source: string;
  sourceName?: string;
  tokenBudget?: number;
  query?: string;
}

/** 琴葉 converts one document at a time; a project bundle would break that contract. */
const PROJECT_CONTEXT_TOOLS: readonly ToolId[] = ['shiori', 'yayoi', 'kozue', 'haruhi', 'takane'];

/**
 * The synchronous answer to "could a project context exist right now?". The
 * preview uses it so a tab with no project never pays an extra await (and its
 * request lifecycle stays exactly as it was before WO-UAT-04).
 */
export function projectContextPossible(toolId: ToolId): boolean {
  if (!PROJECT_CONTEXT_TOOLS.includes(toolId)) return false;
  const snapshot = workspaceSnapshot();
  return Boolean(snapshot.index && snapshot.focusPath);
}

/**
 * Builds the project context for a pane, or `null` when there is nothing safe to
 * attach (no project, no index, no focus, a different project, edited text).
 */
export async function projectContextFor(request: ProjectContextRequest): Promise<ToolProjectContext | null> {
  if (!PROJECT_CONTEXT_TOOLS.includes(request.toolId)) return null;
  const before = workspaceSnapshot();
  const ref = workspaceProjectRef();
  if (!ref || !before.index || !before.focusPath) return null;
  const focusPath = before.focusPath;
  const file = workspaceFileAt(focusPath);
  if (!file || !request.source.trim()) return null;
  // The pane's text must still be the workspace file, byte for byte. Typing into
  // the editor therefore opts the pane out of project context instead of mixing
  // the project's other files into a file that is no longer that file.
  let text: string;
  try {
    text = await file.text();
  } catch {
    return null;
  }
  if (workspaceSnapshot().revision !== before.revision) return null;
  if (text !== request.source) return null;
  const prepared = prepareProjectExecution({
    project: ref,
    index: before.index,
    toolId: request.toolId,
    focusPath,
    ...(request.query ? { query: request.query } : {}),
    ...(request.tokenBudget ? { tokenBudget: request.tokenBudget } : {}),
  });
  if (workspaceSnapshot().revision !== before.revision) return null;
  return {
    ...prepared,
    facts: prepared.facts || projectFactSheet(before.index),
    workspaceId: ref.projectId,
    workspaceRevision: ref.revision,
    indexRevision: ref.indexRevision,
    rootName: ref.rootName,
    focusPath,
    trace: prepared.trace,
  };
}
