/**
 * The 枝織 → 貴音 hand-off.
 *
 * 枝織 keeps its last specification in local storage so 貴音 can start from it
 * without a download. WO-UAT-03 moved the trigger out of 貴音's source header:
 * the drawer offers the same document as a file, and it is delivered through
 * the ordinary opened-file bus, so it behaves exactly like a workspace file.
 */

import { storageKey } from './channel';
import type { OpenedFile } from './fileBus';

const SHIORI_KEY = storageKey('adop0001.shiori.latest');

export interface ShioriRecord {
  markdown: string;
  fileName: string;
  savedAt: string;
}

export function readShioriRecord(): ShioriRecord | null {
  try {
    const raw = localStorage.getItem(SHIORI_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ShioriRecord>;
    if (typeof parsed.markdown !== 'string' || !parsed.markdown.trim()) return null;
    return {
      markdown: parsed.markdown,
      fileName: typeof parsed.fileName === 'string' ? parsed.fileName : 'specification',
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** A specification record as an opened file for 貴音. */
export function shioriRecordFile(record: ShioriRecord): OpenedFile {
  const name = `${record.fileName.replace(/(\.spec)?\.md$/i, '').replace(/\.[^.]+$/, '') || 'specification'}.spec.md`;
  return {
    id: `shiori-latest-${Date.now().toString(36)}`,
    path: `shiori/${name}`,
    name,
    text: record.markdown,
    file: new File([record.markdown], name, { type: 'text/markdown;charset=utf-8' }),
  };
}
