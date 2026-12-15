/**
 * Browser-only surface helpers.
 *
 * ADOP-WO-0002 B05 (P2) — `downloadBlob` and `copyText` used to live in
 * `src/lib/util.ts`, which the engine and the tool adapters import. That made the
 * common engine impossible to load outside a browser: `document`, `Blob` and
 * `navigator.clipboard` are touched as soon as the module is evaluated elsewhere
 * (Node for tests and the MCP module, WebView2 hosts, workers).
 *
 * They now live here and only the UI layer imports this module. Anything that runs
 * on the platform-independent side (engine, adapters, artifact pipeline, project
 * intelligence) must not depend on it; a host that is not a browser supplies the
 * same capability through `PlatformPort` (`src/platform/contracts.ts`).
 */

export function downloadBlob(fileName: string, data: string | Blob | Uint8Array | ArrayBuffer, type: string): void {
  const blob = new Blob([data as unknown as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
