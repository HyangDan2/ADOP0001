/**
 * The public product: 青松館 / Aomatsukan, Japanese, web.
 *
 * This is the default profile. Every value here is what the released public site
 * already shows, so a build with no profile selected is byte-for-byte the product
 * Gate A pinned (`e7fc750`). Changing this file changes the public product; adding
 * a profile never does.
 */

import { ALL_FEATURES, type ProductProfile } from '../contracts';

export const aomatsukanProfile: ProductProfile = {
  id: 'aomatsukan',
  locale: 'ja',
  platform: 'web',
  brand: {
    artifactName: 'HD2Lab Aomatsukan',
    displayName: 'HD2Lab 青松館',
    shortName: '青松館',
    organization: 'HD2Lab',
    homeUrl: 'https://hyangdan2.github.io/',
    supportUrl: '',
    repositoryUrl: 'https://github.com/HyangDan2/ADOP0001',
  },
  features: ALL_FEATURES,
};
