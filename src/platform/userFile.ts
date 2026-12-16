/**
 * ADOP-WO-0002 C-01 — the product's user file-open action.
 *
 * The product's open buttons used to hand every click straight to an
 * `<input type="file">`, which means a desktop host never saw the request: the
 * dialog, its filter and the host path all belonged to the browser widget. Where a
 * host is installed (a wrapper injected a `PlatformPort` before the first render),
 * the same click now goes through `port.openFile` instead — the port the wrapper
 * already implements. In a browser there is no host port, so nothing changes: the
 * button keeps opening its own `<input type="file">` exactly as before.
 *
 * This module is the only place the UI asks "is there a host picker?". It does not
 * touch the port contract, the engine, or the wrapper's bridge.
 */

import { platform } from './index';
import type { FileFilter } from './contracts';

/** What a product button already knows: its label and the `accept` it carries. */
export interface UserFilePick {
  /** Shown by a native dialog; the browser input never reads it. */
  description: string;
  /** The button's existing `accept` attribute, e.g. `.docx,.md`. */
  accept: string;
}

/**
 * `accept=".docx,.md,application/zip"` → the port's filter.
 *
 * MIME entries and wildcards are not extensions; the browser input still honours
 * them, and the host dialog gets the extension list it can actually filter on.
 */
export function fileFilterFromAccept(description: string, accept: string): FileFilter {
  const extensions = accept
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.startsWith('.') && entry.length > 1)
    .map((entry) => entry.slice(1));
  return { description, extensions };
}

/** What one host file-open attempt produced. */
export type HostFilePick =
  /** No host port installed: the caller keeps its `<input type="file">` flow. */
  | { kind: 'web' }
  | { kind: 'files'; files: File[] }
  /** The person dismissed the dialog. Nothing to change. */
  | { kind: 'canceled' }
  /** The host refused or failed. Nothing to change; the caller's state stays as it was. */
  | { kind: 'failed'; cause: unknown };

/**
 * Picks user files through the installed host port.
 *
 * The port's `openFile` returns one file per call, so this returns at most one item.
 * A multi-select button stays on its `<input type="file" multiple>` until the port
 * contract grows a multiple pick (Order D decision, recorded in the Phase C report).
 */
export async function pickUserFilesFromHost(pick: UserFilePick): Promise<HostFilePick> {
  const port = platform();
  if (!port.host) return { kind: 'web' };
  try {
    const picked = await port.openFile(fileFilterFromAccept(pick.description, pick.accept));
    if (!picked) return { kind: 'canceled' };
    // `slice()` hands the DOM a view backed by a plain ArrayBuffer.
    return { kind: 'files', files: [new File([picked.bytes.slice()], picked.name)] };
  } catch (cause) {
    return { kind: 'failed', cause };
  }
}

/**
 * The click gate for a file-open button.
 *
 * On the web it returns without doing anything, so the label's own activation opens
 * the input and the existing `onChange` handler runs untouched. With a host it stops
 * the input from opening a second dialog and hands the picked file to the same
 * handler the `onChange` would have called. A cancel or a host error leaves the
 * caller's state exactly as it was.
 */
export async function openUserFile(
  event: { preventDefault: () => void },
  pick: UserFilePick,
  apply: (files: File[]) => void | Promise<void>,
): Promise<void> {
  if (!platform().host) return;
  event.preventDefault();
  const result = await pickUserFilesFromHost(pick);
  if (result.kind !== 'files' || result.files.length === 0) return;
  await apply(result.files);
}
