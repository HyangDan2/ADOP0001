import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { registerStoredProfiles } from './engine/hybrid/providerConfig';
import { applyProductProfile, product } from './product';
import { shellText } from './i18n';
import './styles/global.css';

// ADOP-WO-0002 B04: one place decides the product. The profile selects the UI
// resource set, the artifact branding and the capability switches before the first
// render, so no component has to know which product it is running as.
const activeProfile = applyProductProfile();

// INT-006: a deployment's own capability profiles are data, applied at start.
registerStoredProfiles();

document.documentElement.dataset.theme = document.documentElement.dataset.theme ?? 'dark';
// The document is part of the product surface: language, title and description come
// from the profile, not from the shared index.html.
document.documentElement.lang = activeProfile.locale;
document.title = shellText('documentTitle', { displayName: activeProfile.brand.displayName });
document
  .querySelector('meta[name="description"]')
  ?.setAttribute('content', shellText('documentDescription', { displayName: activeProfile.brand.displayName }));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Exposed for diagnostics and for the profile QA script; it is data only.
(globalThis as unknown as { __ADOP_ACTIVE_PRODUCT__?: unknown }).__ADOP_ACTIVE_PRODUCT__ = product();
