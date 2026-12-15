/**
 * Build identity and the frozen storage names of the published site.
 *
 * ADOP-WO-0002 A04 retired the beta channel (WO-OPS-01A/B): the product is built
 * once and published once at /ADOP0001/, so there is no longer a per-channel
 * storage namespace. The names below are the ones every release has written since
 * WO-OPS-01 and they stay exactly as they were, so a browser that already holds
 * drafts, artifacts, project indexes, gateway settings or preferences keeps read
 * access to them across the update. `storageKey`/`databaseName` remain the single
 * entry point for those names: a release that forgets one shows up in
 * tests/channel.test.ts.
 *
 * ADOP-WO-0002 B05 (P3) — this module used to read `import.meta.env.*` at module
 * evaluation time. That is a Vite build-time define, so the same module could not be
 * loaded outside the bundle (Node for the engine tests and the MCP module, a native
 * WebView2 host, a worker): `import.meta.env` is undefined there and the property
 * access threw before any product code ran. Build identity now resolves in this
 * order, and the first source that answers wins:
 *
 *   1. `globalThis.__ADOP_BUILD__` — a host or wrapper sets it before importing the
 *      product (CodeDesk/CodeWorks set their own version and commit).
 *   2. `import.meta.env.VITE_ADOP_*` — the Vite build (`vite.config.ts` defines all
 *      three for every profile).
 *   3. Static defaults — the module stays loadable with no environment at all.
 *
 * Storage names are deliberately *not* derived from any of it: a profile or a host
 * must never move a returning user's data.
 */

export type DeploymentChannel = 'production';

/** Build identity as one value so a host can inject it in a single assignment. */
export interface BuildIdentity {
  channel: DeploymentChannel;
  version: string;
  commit: string;
  /** ISO-8601 build timestamp; empty when the build did not record one. */
  time: string;
  /** Product profile id the bundle was built for, e.g. `aomatsukan`. */
  product: string;
}

interface AdopBuildGlobals {
  __ADOP_BUILD__?: Partial<BuildIdentity>;
}

function runtime(): AdopBuildGlobals {
  return globalThis as unknown as AdopBuildGlobals;
}

/** Vite replaces `import.meta.env`; outside a Vite bundle it is simply absent. */
function viteEnv(key: string): string | undefined {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const value = env?.[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function resolveIdentity(): BuildIdentity {
  const injected = runtime().__ADOP_BUILD__ ?? {};
  return {
    channel: 'production',
    version: injected.version ?? viteEnv('VITE_ADOP_VERSION') ?? '0.0.0',
    commit: injected.commit ?? viteEnv('VITE_ADOP_COMMIT') ?? 'unknown',
    time: injected.time ?? viteEnv('VITE_ADOP_BUILD_TIME') ?? '',
    product: injected.product ?? viteEnv('VITE_ADOP_PRODUCT') ?? 'aomatsukan',
  };
}

export const BUILD_IDENTITY: BuildIdentity = resolveIdentity();

export const BUILD_VERSION: string = BUILD_IDENTITY.version;
export const BUILD_COMMIT: string = BUILD_IDENTITY.commit;
export const BUILD_TIME: string = BUILD_IDENTITY.time;

/** A localStorage key exactly as the product has always written it. */
export function storageKey(key: string): string {
  return key;
}

/** An IndexedDB database name exactly as the product has always written it. */
export function databaseName(name: string): string {
  return name;
}
