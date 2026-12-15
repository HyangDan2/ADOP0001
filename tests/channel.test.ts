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

/**
 * ADOP-WO-0002 B05 (P3) — build identity is resolved, not assumed.
 *
 * The module used to read `import.meta.env.*` directly, so loading it outside a Vite
 * bundle (Node, a native host, a worker) threw before any product code ran. It now
 * takes a host injection first, then the Vite define, then static defaults.
 */
describe('build identity outside a bundler', () => {
  it('takes a host injection from `globalThis.__ADOP_BUILD__`', async () => {
    const scope = globalThis as unknown as { __ADOP_BUILD__?: Record<string, string> };
    scope.__ADOP_BUILD__ = {
      version: '1.0.0-rc.2',
      commit: 'abc1234',
      time: '2026-12-15T00:00:00.000Z',
      product: 'ko-web-example',
    };
    try {
      // A distinct specifier evaluates the module again with the injection in place.
      const injected = (await import('../src/lib/channel?injected' as string)) as typeof import('../src/lib/channel');
      expect(injected.BUILD_IDENTITY).toEqual({
        channel: 'production',
        version: '1.0.0-rc.2',
        commit: 'abc1234',
        time: '2026-12-15T00:00:00.000Z',
        product: 'ko-web-example',
      });
      expect(injected.BUILD_VERSION).toBe('1.0.0-rc.2');
      // Storage names do not move with the product — a returning user keeps their data.
      expect(injected.storageKey('adop0001.theme')).toBe('adop0001.theme');
      expect(injected.databaseName('adop0001-artifacts')).toBe('adop0001-artifacts');
    } finally {
      delete scope.__ADOP_BUILD__;
    }
  });

  it('falls back to the Vite define with no injection', async () => {
    const scope = globalThis as unknown as { __ADOP_BUILD__?: Record<string, string> };
    delete scope.__ADOP_BUILD__;
    const plain = (await import('../src/lib/channel?plain' as string)) as typeof import('../src/lib/channel');
    expect(plain.BUILD_IDENTITY.channel).toBe('production');
    expect(plain.BUILD_IDENTITY.product).toBe('aomatsukan');
    expect(plain.BUILD_IDENTITY.version).toMatch(/^\d+\.\d+\.\d+/);
  });
});
