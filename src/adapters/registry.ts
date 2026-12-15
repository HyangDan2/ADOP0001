import type { ToolId } from './types';
import type { TypedEngineAdapter } from '../engine/core/contracts';
import { toolCopyFor } from '../product';
import { ShioriAdapter } from '../tools/shiori/adapter';
import { YayoiAdapter } from '../tools/yayoi/adapter';
import { KozueAdapter } from '../tools/kozue/adapter';
import { HaruhiAdapter } from '../tools/haruhi/adapter';
import { KotohaAdapter } from '../tools/kotoha/adapter';
import { TakaneAdapter } from '../tools/takane/adapter';

export interface ToolMetaOf<K extends ToolId> {
  id: K;
  path: string;
  /** Japanese brand title, e.g. 枝織. */
  japanese: string;
  /** Japanese switcher label shown beside the brand title. */
  label: string;
  tagline: string;
  longDescription: string;
  adapter: TypedEngineAdapter<K>;
}

/** Each tool keeps its own option/output types through the whole registry. */
export type ToolMeta = { [K in ToolId]: ToolMetaOf<K> }[ToolId];

const ADAPTERS = {
  shiori: new ShioriAdapter(),
  yayoi: new YayoiAdapter(),
  kozue: new KozueAdapter(),
  haruhi: new HaruhiAdapter(),
  kotoha: new KotohaAdapter(),
  takane: new TakaneAdapter(),
} as const;

/**
 * Engine registry. Every tool is resolved through this table, so a future
 * `hybrid-ai` adapter can replace a `local-static` one without touching the UI.
 *
 * ADOP-WO-0002 B04: the display copy (label, tagline, description) comes from the UI
 * resource set for the active profile locale, and a wrapper may override any of it
 * through `ProductProfile.toolCopy`. The tool *id*, its route and its adapter do not
 * change per product — artifacts, MCP tool names, storage and generated file names
 * must mean the same thing everywhere.
 */
function entry<K extends ToolId>(id: K, adapter: TypedEngineAdapter<K>): ToolMetaOf<K> {
  const copy = toolCopyFor(id);
  return {
    id,
    path: `#/${id}`,
    japanese: copy.japanese,
    label: copy.label,
    tagline: copy.tagline,
    longDescription: copy.longDescription,
    adapter,
  };
}

export const TOOLS: readonly ToolMeta[] = [
  entry('shiori', ADAPTERS.shiori),
  entry('yayoi', ADAPTERS.yayoi),
  entry('kozue', ADAPTERS.kozue),
  entry('haruhi', ADAPTERS.haruhi),
  entry('kotoha', ADAPTERS.kotoha),
  entry('takane', ADAPTERS.takane),
];

/** Typed access to the singleton adapter for a tool. */
export function adapterFor(id: 'shiori'): TypedEngineAdapter<'shiori'>;
export function adapterFor(id: 'yayoi'): TypedEngineAdapter<'yayoi'>;
export function adapterFor(id: 'kozue'): TypedEngineAdapter<'kozue'>;
export function adapterFor(id: 'haruhi'): TypedEngineAdapter<'haruhi'>;
export function adapterFor(id: 'kotoha'): TypedEngineAdapter<'kotoha'>;
export function adapterFor(id: 'takane'): TypedEngineAdapter<'takane'>;
export function adapterFor(id: ToolId): TypedEngineAdapter<ToolId>;
export function adapterFor(id: ToolId): TypedEngineAdapter<ToolId> {
  return ADAPTERS[id];
}

export function toolById(id: string | undefined): ToolMeta {
  return TOOLS.find((tool) => tool.id === id) ?? TOOLS[0];
}

export function toolFromHash(hash: string): ToolMeta {
  const match = hash.match(/^#\/([a-z]+)/);
  return toolById(match?.[1]);
}
