// @vitest-environment happy-dom
/**
 * ADOP-WO-0002 C-01 — the user file-open buttons reach the host port.
 *
 * The Gate C finding was that the product's open buttons used nothing but an
 * `<input type="file">`, so an installed host never saw the request. These tests are
 * the three items the Acting PO asked for, on the real component:
 *
 *   1. clicking the existing user file-open button calls the host `PlatformPort.openFile`;
 *   2. a cancelled or failed host pick leaves the screen exactly as it was;
 *   3. with no host installed the browser flow is unchanged (`<input type="file">`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PromptPane } from '../src/components/PromptPane';
import { toolById } from '../src/adapters/registry';
import type { HostBridge } from '../src/platform/contracts';
import { createHostPlatform } from '../src/platform/host';
import { installPlatform, platform, resetPlatform } from '../src/platform';
import { fileFilterFromAccept, openUserFile, pickUserFilesFromHost } from '../src/platform/userFile';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  resetPlatform();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

function bridge(openFile: HostBridge['openFile']): HostBridge {
  return {
    id: 'codedesk-test',
    openFile,
    saveFile: async (request) => ({ saved: true, path: `C:/ws/${request.name}` }),
    copyText: async () => true,
  };
}

function element(testId: string): HTMLElement {
  const found = container?.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  if (!found) throw new Error(`Missing ${testId}`);
  return found;
}

async function settle(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function renderPromptPane() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      createElement(PromptPane, {
        tool: toolById('shiori'),
        version: 0,
        onOpenManager: () => undefined,
        onChanged: () => undefined,
      }),
    );
  });
  await settle();
}

describe('fileFilterFromAccept', () => {
  it('turns the accept attribute into the port filter and drops MIME entries', () => {
    expect(fileFilterFromAccept('ドキュメント', '.DOCX, .md ,application/zip,*/*')).toEqual({
      description: 'ドキュメント',
      extensions: ['docx', 'md'],
    });
  });
});

describe('openUserFile', () => {
  it('does nothing on the web so the label keeps opening its own input', async () => {
    const preventDefault = vi.fn();
    const apply = vi.fn();
    await openUserFile({ preventDefault }, { description: 'x', accept: '.md' }, apply);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    expect(platform().host).toBeUndefined();
  });

  it('asks the installed host port, with the button filter, and hands the file on', async () => {
    const openFile = vi.fn(async () => ({
      name: 'in.ts',
      path: 'C:/ws/in.ts',
      bytes: new Uint8Array([0x61, 0x62]),
    }));
    installPlatform(createHostPlatform(bridge(openFile)));
    const preventDefault = vi.fn();
    const applied: File[] = [];

    await openUserFile(
      { preventDefault },
      { description: '入力ファイル', accept: '.ts,.md' },
      (files) => {
        applied.push(...files);
      },
    );

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(openFile).toHaveBeenCalledWith({ description: '入力ファイル', extensions: ['ts', 'md'] });
    expect(applied.map((file) => file.name)).toEqual(['in.ts']);
    await expect(applied[0].text()).resolves.toBe('ab');
  });

  it('leaves the caller alone when the host pick was cancelled', async () => {
    installPlatform(createHostPlatform(bridge(async () => null)));
    const apply = vi.fn();
    await openUserFile({ preventDefault: vi.fn() }, { description: 'x', accept: '.md' }, apply);
    expect(apply).not.toHaveBeenCalled();
    await expect(
      pickUserFilesFromHost({ description: 'x', accept: '.md' }),
    ).resolves.toEqual({ kind: 'canceled' });
  });

  it('turns a host error into no change instead of an unhandled rejection', async () => {
    const cause = new Error('E_IO');
    installPlatform(createHostPlatform(bridge(async () => Promise.reject(cause))));
    const apply = vi.fn();
    await expect(
      openUserFile({ preventDefault: vi.fn() }, { description: 'x', accept: '.md' }, apply),
    ).resolves.toBeUndefined();
    expect(apply).not.toHaveBeenCalled();
    await expect(pickUserFilesFromHost({ description: 'x', accept: '.md' })).resolves.toEqual({
      kind: 'failed',
      cause,
    });
  });
});

describe('the product file-open button', () => {
  it('calls the host port when a host is installed and shows the picked file', async () => {
    const openFile = vi.fn(async () => ({
      name: 'spec.ts',
      path: 'C:/ws/spec.ts',
      bytes: new TextEncoder().encode('export const a = 1;'),
    }));
    installPlatform(createHostPlatform(bridge(openFile)));
    await renderPromptPane();

    const label = element('prompt-input-open');
    act(() => {
      label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    await settle();

    expect(openFile).toHaveBeenCalledWith({
      description: '入力ファイル',
      extensions: expect.arrayContaining(['ts', 'md']),
    });
    expect(label.textContent).toContain('入力: spec.ts');
    // The browser input never opened a second dialog.
    const input = element('prompt-input-file') as HTMLInputElement;
    expect(input.value).toBe('');
  });

  it('keeps the state and the label when the host pick is cancelled', async () => {
    installPlatform(createHostPlatform(bridge(async () => null)));
    await renderPromptPane();

    const label = element('prompt-input-open');
    const before = label.textContent;
    act(() => {
      label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    await settle();

    expect(label.textContent).toBe(before);
    expect(label.textContent).toContain('入力ファイルを開く');
  });

  it('still loads through <input type="file"> when no host is installed (web regression)', async () => {
    await renderPromptPane();
    const input = element('prompt-input-file') as HTMLInputElement;
    const file = new File(['x = 1'], 'web.ts', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });

    act(() => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();

    expect(element('prompt-input-open').textContent).toContain('入力: web.ts');
  });
});
