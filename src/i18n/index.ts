/**
 * UI resource resolution.
 *
 * The active dictionary is chosen by the product profile's locale and can be
 * replaced at start (`installUiLocale`) by a wrapper that ships its own wording.
 * Lookups always fall back to `ja` (the reference locale), so a partially translated
 * dictionary renders the reference string instead of a blank label — a missing
 * translation is a defect to fix, not a blank screen.
 */

import type { Locale } from '../product/contracts';
import { ja } from './ja';
import { ko } from './ko';
import type { ShellCopy, ToolCopy, UiDictionary } from './types';
import { format } from './types';
import type { ToolId } from '../adapters/types';

const DICTIONARIES: Readonly<Record<Locale, UiDictionary>> = { ja, ko, en: ja };

let active: UiDictionary = ja;

/** Selects the dictionary for a locale. Unknown locales keep the reference set. */
export function installUiLocale(locale: Locale): UiDictionary {
  active = DICTIONARIES[locale] ?? ja;
  return active;
}

/** A wrapper may inject a complete dictionary (its own wording, not a locale name). */
export function installUiDictionary(dictionary: UiDictionary): void {
  active = dictionary;
}

export function ui(): UiDictionary {
  return active;
}

export function shell(): ShellCopy {
  return active.shell;
}

/** Shell copy with `{placeholder}` substitution. */
export function shellText(key: keyof ShellCopy, params: Record<string, string | number> = {}): string {
  return format(active.shell[key], params);
}

export function toolCopy(id: ToolId): ToolCopy {
  return active.tools[id] ?? ja.tools[id];
}

/**
 * A localized label for a machine code, with the engine's own reference text as the
 * last fallback. Machine payloads carry the stable `code`; the words come from here.
 */
export function labelFor(section: 'artifactTypes' | 'warnings', code: string, fallback: string): string {
  return active[section][code] ?? fallback;
}

export { format };
