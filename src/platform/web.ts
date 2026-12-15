/**
 * The browser platform: file picker, download, clipboard.
 *
 * This is the only module in `src/platform` that touches DOM globals, and it is the
 * default the public product runs on. Its behaviour is exactly what the UI did
 * before the port existed — the same `<input type="file">` element, the same
 * download-through-an-anchor and the same clipboard fallback (`src/lib/dom.ts`).
 */

import { copyText as domCopyText, downloadBlob } from '../lib/dom';
import type { FileFilter, PickedFile, PlatformPort, SaveRequest, SaveResult } from './contracts';

function acceptFor(filter: FileFilter): string {
  return filter.extensions.map((extension) => `.${extension}`).join(',');
}

export function createWebPlatform(): PlatformPort {
  return {
    id: 'web',
    capabilities: {
      openFile: true,
      saveFile: true,
      clipboard: true,
      workspace: false,
      mcp: false,
      storage: 'browser',
    },
    async openFile(filter: FileFilter): Promise<PickedFile | null> {
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = acceptFor(filter);
        input.style.position = 'fixed';
        input.style.opacity = '0';
        let settled = false;
        const finish = (file: File | null) => {
          if (settled) return;
          settled = true;
          input.remove();
          if (!file) {
            resolve(null);
            return;
          }
          file
            .arrayBuffer()
            .then((buffer) => resolve({ name: file.name, bytes: new Uint8Array(buffer) }))
            .catch(() => resolve(null));
        };
        input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true });
        // A dismissed dialog fires no event in some browsers; focus returning to the
        // window without a pick settles it as cancelled.
        window.addEventListener(
          'focus',
          () => window.setTimeout(() => finish(input.files?.[0] ?? null), 400),
          { once: true },
        );
        document.body.appendChild(input);
        input.click();
      });
    },
    async saveFile(request: SaveRequest): Promise<SaveResult> {
      downloadBlob(request.name, request.bytes, request.mime);
      return { saved: true };
    },
    copyText: (text: string) => domCopyText(text),
  };
}
