/**
 * ADOP-WO-0002 B04 — the platform port, and what is not allowed to depend on it.
 *
 * The browser adapter has to keep doing exactly what the UI did before the port
 * existed, and the host adapter has to be usable by a wrapper without any shared code
 * knowing about the wrapper. The dependency rule (engine and tool adapters never
 * import the DOM or the platform) is enforced by `tools/qa/check-contracts.mjs`, which
 * `npm run qa:contracts` runs over the real source tree.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HostBridge, SaveRequest } from '../src/platform/contracts';
import { createHostPlatform } from '../src/platform/host';
import { createWebPlatform } from '../src/platform/web';
import { installPlatform, platform, resetPlatform } from '../src/platform';

afterEach(() => {
  resetPlatform();
  vi.restoreAllMocks();
});

describe('web platform', () => {
  it('reports what a browser can do and nothing more', () => {
    const port = createWebPlatform();
    expect(port.id).toBe('web');
    expect(port.capabilities).toEqual({
      openFile: true,
      saveFile: true,
      clipboard: true,
      workspace: false,
      mcp: false,
      storage: 'browser',
    });
    expect(port.host).toBeUndefined();
  });

  it('saves through an anchor download, unchanged from the pre-port behaviour', async () => {
    const createObjectURL = vi.fn(() => 'blob:test');
    const revokeObjectURL = vi.fn();
    const clicked: string[] = [];
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const element = originalCreate(tag) as HTMLAnchorElement;
      if (tag === 'a') element.click = () => clicked.push(element.download);
      return element;
    });

    const result = await createWebPlatform().saveFile({
      name: 'artifact.zip',
      bytes: new Uint8Array([1, 2, 3]),
      mime: 'application/zip',
    });
    expect(result).toEqual({ saved: true });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual(['artifact.zip']);
    vi.unstubAllGlobals();
  });

  it('copies text through the shared DOM helper', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await expect(createWebPlatform().copyText('hello')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
    vi.unstubAllGlobals();
  });
});

describe('host platform', () => {
  const saved: SaveRequest[] = [];
  const bridge: HostBridge = {
    id: 'codedesk-test',
    openFile: async () => ({ name: 'in.docx', path: 'C:/ws/in.docx', bytes: new Uint8Array([9]) }),
    saveFile: async (request) => {
      saved.push(request);
      return { saved: true, path: `C:/ws/${request.name}` };
    },
    copyText: async () => true,
    workspace: {
      root: 'C:/ws',
      readFile: async () => new Uint8Array(),
      writeFile: async () => undefined,
      listFiles: async () => [],
    },
    mcp: {
      status: async () => ({ running: false, tools: [] }),
      attach: async () => undefined,
      detach: async () => undefined,
    },
  };

  it('routes every capability to the wrapper bridge', async () => {
    const port = createHostPlatform(bridge);
    expect(port.id).toBe('desktop');
    expect(port.capabilities).toMatchObject({ workspace: true, mcp: true, storage: 'host', clipboard: true });
    expect((await port.openFile({ description: 'docx', extensions: ['docx'] }))?.path).toBe('C:/ws/in.docx');
    const result = await port.saveFile({ name: 'out.docx', bytes: new Uint8Array([1]), mime: 'application/octet-stream' });
    expect(result.saved).toBe(true);
    expect(saved[0].name).toBe('out.docx');
    await expect(port.copyText('x')).resolves.toBe(true);
  });

  it('reports no clipboard when the wrapper does not implement one', () => {
    const port = createHostPlatform({ ...bridge, copyText: undefined });
    expect(port.capabilities.clipboard).toBe(false);
    return expect(port.copyText('x')).resolves.toBe(false);
  });

  it('refuses a bridge with no id rather than running an anonymous host', () => {
    expect(() => createHostPlatform({ ...bridge, id: '' })).toThrow(/id/);
  });
});

describe('platform selection', () => {
  it('defaults to the browser and yields to an injected host', () => {
    expect(platform().id).toBe('web');
    const host = createHostPlatform({ ...{} as HostBridge, id: 'wrapper', openFile: async () => null, saveFile: async () => ({ saved: true }) } as HostBridge);
    installPlatform(host);
    expect(platform().id).toBe('desktop');
    resetPlatform();
    expect(platform().id).toBe('web');
  });
});
