/**
 * The build-profile registry.
 *
 * A build selects one profile by id (`ADOP_PRODUCT_PROFILE`, see `vite.config.ts`)
 * and the product resolves it at start. Adding a product means adding a file here
 * and a wrapper that injects it — never a fork of the engine.
 *
 * Profiles are pure data: no DOM, no storage, no network, so `vite.config.ts` can
 * import this module to name the build and the tests can load every profile.
 */

import type { ProductProfile } from '../contracts';
import { aomatsukanProfile } from './aomatsukan';
import { koWebExampleProfile } from './ko-web-example';

export const DEFAULT_PROFILE_ID = 'aomatsukan';

export const PRODUCT_PROFILES: Readonly<Record<string, ProductProfile>> = {
  [aomatsukanProfile.id]: aomatsukanProfile,
  [koWebExampleProfile.id]: koWebExampleProfile,
};

export function profileById(id: string | undefined): ProductProfile | undefined {
  if (!id) return undefined;
  return PRODUCT_PROFILES[id];
}

/** All profile ids a build may select; used by the build script and the tests. */
export const PROFILE_IDS: readonly string[] = Object.keys(PRODUCT_PROFILES);
