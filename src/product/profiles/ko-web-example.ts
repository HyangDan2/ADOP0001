/**
 * Reference Korean web wrapper profile — the *shape* an enterprise wrapper injects.
 *
 * ADOP-WO-0002 B04 asks for two things this file separates:
 *   1. the Korean locale and branding a wrapper must be able to supply, and
 *   2. the fact that the wrapper's own configuration (internal endpoints, SSO,
 *      network policy, deployment structure) is *not* part of the public product.
 *
 * So this profile carries only what is public: a Korean locale, a Latin artifact
 * name, and switches that describe a web deployment (no MCP child process in a
 * browser). CodeWorks' real enterprise profile is built and injected by the private
 * wrapper repository; its values are `NOT VERIFIED` from ADOP0001 (see
 * `docs/gate-b/FEATURE_PARITY_REPORT.md` §B03). Nothing secret belongs here.
 *
 * It exists so the profile mechanism is exercised by a real build:
 *   npm run build:profile:ko-web-example
 */

import { featuresWith, type ProductProfile } from '../contracts';

export const koWebExampleProfile: ProductProfile = {
  id: 'ko-web-example',
  locale: 'ko',
  platform: 'web',
  brand: {
    artifactName: 'CodeWorks',
    displayName: '한국어 웹 래퍼',
    shortName: '웹 래퍼',
    organization: 'HD2Lab',
    // A wrapper supplies its own addresses; the public product must not guess them.
    homeUrl: '',
    supportUrl: '',
    repositoryUrl: '',
  },
  // A browser build has no host platform, so MCP is not offered; everything else is
  // the same shared capability the public product ships.
  features: featuresWith({ mcp: false }),
  toolCopy: {
    shiori: { label: '명세서 작성' },
    yayoi: { label: '의사코드' },
    kozue: { label: 'UML 자동 설계' },
    haruhi: { label: '테스트 생성' },
    kotoha: { label: 'DOCX↔MD 왕복' },
    takane: { label: '명세서→코드' },
  },
};
