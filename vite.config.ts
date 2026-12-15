import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { CSP_META_HTTP_EQUIV, CSP_POLICY } from './src/lib/cspPolicy';
import type { ProductProfile } from './src/product/contracts';
import { DEFAULT_PROFILE_ID, PRODUCT_PROFILES, profileById } from './src/product/profiles';

// ADOP0001 is published under a GitHub Pages project sub-path. ADOP-WO-0002 A04
// retired the beta channel, so this is the only base the public product is built for.
const PUBLIC_BASE = '/ADOP0001/';

/**
 * ADOP-WO-0002 B04 — the build profile.
 *
 * `ADOP_PRODUCT_PROFILE` selects one entry of `src/product/profiles`; the default is
 * the public 青松館 / Aomatsukan build, so `npm run build` keeps producing exactly
 * what Gate A pinned (same `dist/`, same `base`, same index.html). A wrapper build
 * (`npm run build:profile:<id>`) gets its own `dist-<id>/`, a relative base unless
 * `ADOP_PRODUCT_BASE` says otherwise, and the profile's document metadata.
 *
 * The selection is a build input, never a runtime guess: the id is baked into the
 * bundle as `import.meta.env.VITE_ADOP_PRODUCT` and re-validated at start.
 */
const productId = process.env.ADOP_PRODUCT_PROFILE ?? DEFAULT_PROFILE_ID;
const profile = profileById(productId);
if (!profile) {
  throw new Error(
    `unknown ADOP_PRODUCT_PROFILE ${productId}; known profiles: ${Object.keys(PRODUCT_PROFILES).join(', ')}`,
  );
}
// Narrowed once with an explicit type so the plugin closures below see a profile.
const activeProfile: ProductProfile = profile;
const isPublicProfile = activeProfile.id === DEFAULT_PROFILE_ID;
const base = isPublicProfile ? PUBLIC_BASE : process.env.ADOP_PRODUCT_BASE ?? './';
const outDir = isPublicProfile ? 'dist' : `dist-${activeProfile.id}`;

/**
 * WO-12 — inject the CSP meta tag into the built index.html only.
 *
 * `apply: 'build'` keeps the dev server usable (React Fast Refresh needs an
 * inline preamble, which a strict `script-src 'self'` would block); `npm run
 * preview` and GitHub Pages serve the built file, so what the E2E suite and the
 * deployed site see is the same policy.
 */
function cspMetaPlugin(): Plugin {
  return {
    name: 'adop0001-csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          {
            tag: 'meta',
            attrs: { 'http-equiv': CSP_META_HTTP_EQUIV, content: CSP_POLICY },
            injectTo: 'head-prepend',
          },
        ],
      };
    },
  };
}

/**
 * B04 — document metadata for a wrapper build.
 *
 * `index.html` ships the public Japanese document, and that stays the source of
 * truth for the public product (a wrapper does not edit it). When a profile other
 * than the public one is selected, the `<html lang>`, `<title>` and description are
 * rewritten to the profile's own values; the runtime sets the same values again from
 * the UI resources (`src/main.tsx`), so the static file and the running app agree.
 */
function productMetaPlugin(): Plugin {
  return {
    name: 'adop0001-product-meta',
    apply: 'build',
    transformIndexHtml(html) {
      if (isPublicProfile) return html;
      const description = `${activeProfile.brand.displayName} — ${activeProfile.locale}`;
      return html
        .replace(/<html lang="[^"]*"/, `<html lang="${activeProfile.locale}"`)
        .replace(/<title>[^<]*<\/title>/, `<title>${activeProfile.brand.displayName}</title>`)
        .replace(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${description}"`);
    },
  };
}

function resolveCommit(): string {
  if (process.env.ADOP_COMMIT) return process.env.ADOP_COMMIT;
  try {
    return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

const buildInfo = {
  'import.meta.env.VITE_ADOP_VERSION': JSON.stringify(
    JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version,
  ),
  'import.meta.env.VITE_ADOP_COMMIT': JSON.stringify(resolveCommit()),
  'import.meta.env.VITE_ADOP_BUILD_TIME': JSON.stringify(process.env.ADOP_BUILD_TIME ?? new Date().toISOString()),
  // The profile id the bundle was built for (`src/lib/channel.ts` reads it back).
  'import.meta.env.VITE_ADOP_PRODUCT': JSON.stringify(activeProfile.id),
};

export default defineConfig({
  base,
  define: buildInfo,
  plugins: [react(), cspMetaPlugin(), productMetaPlugin()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
    outDir,
  },
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true, strictPort: true },
  test: {
    globals: true,
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
  },
});
