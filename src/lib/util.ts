/** Small, dependency-free helpers shared by the local adapters. */

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback for environments without WebCrypto (tests, old browsers).
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 = (h1 ^ bytes[i]) * 16777619 >>> 0;
    h2 = (h2 + bytes[i] * (i + 7)) >>> 0;
  }
  const part = (n: number) => n.toString(16).padStart(8, '0');
  let out = '';
  for (let i = 0; i < 8; i += 1) out += part((h1 * (i + 3)) >>> 0) + part((h2 ^ (i * 2654435761)) >>> 0);
  return out.slice(0, 64);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * ADOP-WO-0002 B05 (P2): `downloadBlob` and `copyText` moved to `src/lib/dom.ts`.
 * This module is imported by the engine and the adapters, so it stays free of DOM
 * globals (`document`, `Blob`, `navigator`). Import them from `lib/dom` in the UI.
 */

export function baseName(file: string): string {
  const clean = file.replace(/\\/g, '/');
  const last = clean.slice(clean.lastIndexOf('/') + 1);
  return last.replace(/\.[^.]+$/, '') || 'source';
}

export function trimIndent(lines: string[]): string[] {
  const indents = lines
    .filter((l) => l.trim().length > 0)
    .map((l) => l.match(/^[ \t]*/)?.[0].length ?? 0);
  const min = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(min));
}
