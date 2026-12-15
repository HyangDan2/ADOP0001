/**
 * ADOP-WO-0002 B04 — the product layer.
 *
 * One shared product, several wrappers. A build selects a profile
 * (`src/product/profiles`), and the product layer applies it in one place:
 *
 *   profile → UI locale (`src/i18n`) → artifact branding (`src/engine/branding`)
 *
 * A wrapper that cannot be built from a public profile injects its own before the
 * first render:
 *
 *   globalThis.__ADOP_PRODUCT__ = { id: 'codeworks', locale: 'ko', … };
 *   await import('./main');
 *
 * Nothing else in the shared code may branch on a product id. Features are read from
 * `features`, never by comparing `id`.
 */

import { installArtifactBranding } from '../engine/branding';
import { installUiLocale, toolCopy } from '../i18n';
import type { ToolCopy } from '../i18n/types';
import { BUILD_IDENTITY } from '../lib/channel';
import type { ToolId } from '../adapters/types';
import { ALL_FEATURES, type Locale, type PlatformId, type ProductFeatures, type ProductProfile } from './contracts';
import { DEFAULT_PROFILE_ID, profileById } from './profiles';

interface ProductGlobals {
  __ADOP_PRODUCT__?: ProductProfile;
}

const LOCALES: readonly Locale[] = ['ja', 'ko', 'en'];
const PLATFORMS: readonly PlatformId[] = ['web', 'desktop'];

let active: ProductProfile | undefined;

/** Refuses a profile that would leave the shared product in an undefined state. */
export function validateProductProfile(profile: ProductProfile): ProductProfile {
  if (!profile || typeof profile !== 'object') throw new Error('product profile is missing');
  if (!profile.id || typeof profile.id !== 'string') throw new Error('product profile id is missing');
  if (!LOCALES.includes(profile.locale)) throw new Error(`unknown locale in product profile: ${String(profile.locale)}`);
  if (!PLATFORMS.includes(profile.platform)) {
    throw new Error(`unknown platform in product profile: ${String(profile.platform)}`);
  }
  if (!profile.brand?.artifactName || !profile.brand?.displayName) {
    throw new Error(`product profile ${profile.id} has no brand name`);
  }
  return {
    ...profile,
    // A profile that lists only the switches it changes inherits the rest.
    features: { ...ALL_FEATURES, ...profile.features },
  };
}

/**
 * Which profile this process runs: a wrapper's injection wins, then the build
 * profile (`import.meta.env.VITE_ADOP_PRODUCT`), then the public product.
 */
export function resolveProductProfile(): ProductProfile {
  const injected = (globalThis as unknown as ProductGlobals).__ADOP_PRODUCT__;
  if (injected) return validateProductProfile(injected);
  const built = profileById(BUILD_IDENTITY.product);
  if (built) return validateProductProfile(built);
  return validateProductProfile(profileById(DEFAULT_PROFILE_ID)!);
}

/** Applies a profile to every shared layer. Called once, before the first render. */
export function applyProductProfile(profile: ProductProfile = resolveProductProfile()): ProductProfile {
  const validated = validateProductProfile(profile);
  active = validated;
  installUiLocale(validated.locale);
  installArtifactBranding(validated.brand.artifactName);
  return validated;
}

export function product(): ProductProfile {
  return active ?? applyProductProfile();
}

/** Capability read. UI code asks this instead of guessing from the product id. */
export function enabled(feature: keyof ProductFeatures): boolean {
  return product().features[feature] === true;
}

/**
 * Tool copy for the catalog: profile override over the locale dictionary.
 *
 * The profile is resolved first, so the dictionary that answers is the one for the
 * active locale — calling this at module load is what fixes a bundle's wording.
 */
export function toolCopyFor(id: ToolId): ToolCopy {
  const base = toolCopy(id);
  const override = product().toolCopy?.[id];
  if (!override) return base;
  return { ...base, ...override };
}
