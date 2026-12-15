/**
 * The host platform: a native wrapper's bridge, adapted to `PlatformPort`.
 *
 * A desktop wrapper (CodeDesk R1.0 today, a WebView2 host next) implements
 * `HostBridge` — file pick, save, clipboard, an optional bounded workspace and an
 * optional MCP module — and installs this adapter before the product starts:
 *
 *   installPlatform(createHostPlatform(bridge));
 *
 * Everything else about the product stays the same build. In particular the engine
 * is untouched: the host moves bytes, it does not compute.
 *
 * There is deliberately no Electron or WebView2 import here — this file is the
 * contract boundary, so it compiles in any environment and a wrapper can be written
 * without touching the shared UI.
 */

import type {
  FileFilter,
  HostBridge,
  PickedFile,
  PlatformPort,
  SaveRequest,
  SaveResult,
} from './contracts';

export function createHostPlatform(bridge: HostBridge, id: 'desktop' | 'web' = 'desktop'): PlatformPort {
  if (!bridge?.id) throw new Error('host bridge has no id');
  return {
    id,
    capabilities: {
      openFile: true,
      saveFile: true,
      clipboard: typeof bridge.copyText === 'function',
      workspace: Boolean(bridge.workspace),
      mcp: Boolean(bridge.mcp),
      storage: 'host',
    },
    openFile: (filter: FileFilter): Promise<PickedFile | null> => bridge.openFile(filter),
    saveFile: (request: SaveRequest): Promise<SaveResult> => bridge.saveFile(request),
    async copyText(text: string): Promise<boolean> {
      if (!bridge.copyText) return false;
      return bridge.copyText(text);
    },
    host: bridge,
  };
}
