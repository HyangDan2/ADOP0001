/**
 * ADOP-WO-0002 B04 — UI resource contract.
 *
 * What lives here is *words the product shows to a person*. It is the only place a
 * locale may change. Three rules make that enforceable:
 *
 *   1. A dictionary is typed, so a missing translation is a compile error and a
 *      missing key can never silently fall through to `undefined` in the UI.
 *   2. Machine payloads are not in here at all. Tool schemas, artifact JSON, parser
 *      output, MCP contracts and generated code have their own contracts and stay
 *      in English in every locale (tests/language.test.ts).
 *   3. Generated artifacts take their product name from `ProductBrand.artifactName`
 *      (Latin only), not from this dictionary — see `src/engine/branding.ts`.
 *
 * A wrapper that needs its own wording supplies a profile `toolCopy` override or its
 * own dictionary; it does not edit the shared components.
 */

import type { ToolId } from '../adapters/types';
import type { Locale } from '../product/contracts';

/** The copy for one tool in the mode switcher, the drawer and the About modal. */
export interface ToolCopy {
  /** Japanese brand title (枝織). Shown as the small mark in the mode button. */
  japanese: string;
  /** Locale label ("仕様書作成" / "명세서 작성"). */
  label: string;
  tagline: string;
  longDescription: string;
}

export interface ShellCopy {
  /** `<title>` and the About header. */
  documentTitle: string;
  documentDescription: string;
  /** Accessible name of the brand link. */
  brandHome: string;
  drawerOpen: string;
  drawerClose: string;
  menuOpen: string;
  menuTitle: string;
  /** `{japanese}` and `{label}` are filled in by `format`. */
  modeAria: string;
  modeTitle: string;
  /** `{root}`, `{files}`, `{indexed}`, `{symbols}`. */
  sampleLoaded: string;
  close: string;
  themeToLight: string;
  themeToDark: string;
  /** Notice when a profile switches a capability off (shown instead of the UI). */
  featureUnavailable: string;
}

export interface UiDictionary {
  locale: Locale;
  shell: ShellCopy;
  tools: Record<ToolId, ToolCopy>;
  /** Artifact type labels, keyed by `ArtifactType` (machine id stays the same). */
  artifactTypes: Record<string, string>;
  /** Kotoha structural-warning labels, keyed by the warning `code`. */
  warnings: Record<string, string>;
}

/** `format('現在のモード: {label}', { label: '仕様書作成' })`. */
export function format(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match,
  );
}
