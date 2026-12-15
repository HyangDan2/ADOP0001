/**
 * ADOP-WO-0002 B04 — the product profile contract.
 *
 * What a profile may change, what it may not, and what happens when a wrapper hands
 * the product a broken one. These tests are the executable half of
 * `src/product/contracts.ts`.
 */

import { afterEach, describe, expect, it } from 'vitest';
import {
  ALL_FEATURES,
  featuresWith,
  type ProductProfile,
} from '../src/product/contracts';
import {
  applyProductProfile,
  enabled,
  product,
  resolveProductProfile,
  toolCopyFor,
  validateProductProfile,
} from '../src/product';
import { aomatsukanProfile } from '../src/product/profiles/aomatsukan';
import { koWebExampleProfile } from '../src/product/profiles/ko-web-example';
import { PRODUCT_PROFILES, PROFILE_IDS, profileById } from '../src/product/profiles';
import { artifactBrand, installArtifactBranding, resetArtifactBranding } from '../src/engine/branding';
import { installUiLocale, shellText, toolCopy } from '../src/i18n';
import { BUILD_IDENTITY } from '../src/lib/channel';

const restore = () => {
  applyProductProfile(aomatsukanProfile);
  resetArtifactBranding();
  installUiLocale('ja');
};

afterEach(restore);

describe('the public profile is the reference product', () => {
  it('is the default and keeps every capability on', () => {
    expect(BUILD_IDENTITY.product).toBe('aomatsukan');
    expect(resolveProductProfile().id).toBe('aomatsukan');
    expect(aomatsukanProfile.locale).toBe('ja');
    expect(aomatsukanProfile.platform).toBe('web');
    expect(aomatsukanProfile.features).toEqual(ALL_FEATURES);
    expect(aomatsukanProfile.brand.artifactName).toBe('HD2Lab Aomatsukan');
  });

  it('names the same six tools, in the same order, with the same routes', () => {
    expect(PROFILE_IDS).toEqual(['aomatsukan', 'ko-web-example']);
    expect(profileById('aomatsukan')).toBe(aomatsukanProfile);
    expect(profileById('nope')).toBeUndefined();
    expect(PRODUCT_PROFILES.aomatsukan).toBe(aomatsukanProfile);
  });
});

describe('applying a profile', () => {
  it('switches the UI resource set, the artifact branding and the capability set together', () => {
    const applied = applyProductProfile(koWebExampleProfile);
    expect(applied.locale).toBe('ko');
    expect(shellText('modeTitle')).toBe('도구(모드) 선택');
    expect(toolCopy('shiori').label).toBe('명세서 작성');
    expect(artifactBrand().productName).toBe('CodeWorks');
    expect(product().id).toBe('ko-web-example');
    // A web build has no host platform, so the profile turns MCP off.
    expect(enabled('mcp')).toBe(false);
    expect(enabled('hybridAi')).toBe(true);
  });

  it('lets a profile rename a tool without moving its identity', () => {
    const renamed: ProductProfile = {
      ...aomatsukanProfile,
      toolCopy: { kotoha: { label: 'Word 왕복' } },
    };
    applyProductProfile(renamed);
    expect(toolCopyFor('kotoha').label).toBe('Word 왕복');
    // Everything the machine sees is unchanged.
    expect(toolCopyFor('kotoha').japanese).toBe(toolCopy('kotoha').japanese);
  });

  it('merges a partial feature set over the baseline instead of dropping switches', () => {
    const profile = validateProductProfile({
      ...aomatsukanProfile,
      id: 'partial',
      features: { mcp: false } as never,
    });
    expect(profile.features).toEqual({ ...ALL_FEATURES, mcp: false });
    expect(featuresWith({ embedding: false })).toEqual({ ...ALL_FEATURES, embedding: false });
  });

  it('resolves the profile baked into the build when nothing is injected', () => {
    expect(resolveProductProfile().id).toBe(BUILD_IDENTITY.product);
  });
});

describe('a broken profile is refused, not half applied', () => {
  const broken = (patch: Partial<ProductProfile>) => () => validateProductProfile({ ...aomatsukanProfile, ...patch });

  it('refuses an unknown locale', () => {
    expect(broken({ locale: 'fr' as never })).toThrow(/unknown locale/);
  });

  it('refuses an unknown platform', () => {
    expect(broken({ platform: 'embedded' as never })).toThrow(/unknown platform/);
  });

  it('refuses a profile with no brand name', () => {
    expect(broken({ brand: { ...aomatsukanProfile.brand, artifactName: '' } })).toThrow(/brand/);
  });

  it('refuses an artifact name that is not Latin — artifacts are machine payloads', () => {
    expect(() => installArtifactBranding('青松館')).toThrow(/Latin/);
    expect(() => installArtifactBranding('코드워크스')).toThrow(/Latin/);
    expect(artifactBrand().productName).toBe('HD2Lab Aomatsukan');
  });
});
