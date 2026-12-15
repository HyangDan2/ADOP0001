/**
 * WO-OPS-01B — the storage names of the published site are frozen.
 *
 * ADOP-WO-0002 A04 retired the beta channel, so there is no second namespace any
 * more; what still matters is that every name the product writes is the exact
 * name earlier releases wrote. These are the names found across the source tree,
 * so a future key that invents a new name shows up here instead of silently
 * orphaning a visitor's drafts, artifacts or settings.
 */
import { describe, expect, it } from 'vitest';
import { databaseName, storageKey } from '../src/lib/channel';

const KEYS = [
  'adop0001.theme',
  'adop0001.workspace.open',
  'adop0001.engine.mode',
  'adop0001.draft.shiori',
  'adop0001.prompt.shiori',
  'adop0001.fewshot.v1',
  'adop0001.shiori.latest',
  'adop0001.kotoha.presets',
  'adop0001.hybrid.connection',
  'adop0001.hybrid.providers.v1',
  'adop0001.hybrid.redaction.v1',
];

const DBS = [
  'adop0001-artifacts',
  'adop0001-drafts',
  'adop0001-project-index',
  'adop0001-kotoha',
  'adop0001_fewshot_v1',
];

describe('published storage names', () => {
  it('leaves every key and database name untouched', () => {
    for (const key of KEYS) expect(storageKey(key)).toBe(key);
    for (const name of DBS) expect(databaseName(name)).toBe(name);
  });

  it('does not derive a second namespace', () => {
    expect(storageKey('adop0001.theme')).not.toContain('beta');
    expect(databaseName('adop0001-artifacts')).not.toContain('beta');
  });
});
