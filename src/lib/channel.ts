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
 */

export const BUILD_VERSION: string = import.meta.env.VITE_ADOP_VERSION ?? '0.0.0';
export const BUILD_COMMIT: string = import.meta.env.VITE_ADOP_COMMIT ?? 'unknown';
export const BUILD_TIME: string = import.meta.env.VITE_ADOP_BUILD_TIME ?? '';

/** A localStorage key exactly as the product has always written it. */
export function storageKey(key: string): string {
  return key;
}

/** An IndexedDB database name exactly as the product has always written it. */
export function databaseName(name: string): string {
  return name;
}
