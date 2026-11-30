// @vitest-environment happy-dom
/**
 * WO-UAT-03 — the workspace-centric shell, exercised through the real App.
 *
 * The Playwright gate runs these flows in a browser; this test drives the same
 * components in happy-dom so a selector, a state or a wiring mistake fails the
 * unit gate as well. Layout geometry (overlay position, split width) stays in
 * `tests/e2e/uat03.spec.ts`, because only a real browser measures it.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../src/App';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function element<T extends HTMLElement = HTMLElement>(testId: string): T {
  const found = container.querySelector<T>(`[data-testid="${testId}"]`);
  if (!found) throw new Error(`Missing ${testId}`);
  return found;
}

function query(testId: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
}

function click(target: string | HTMLElement) {
  const node = typeof target === 'string' ? element(target) : target;
  act(() => {
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function settle(ms = 60) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

/** Waits until a predicate over the DOM holds, or fails the test. */
async function until(check: () => boolean, label: string, timeout = 6_000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (check()) return;
    await settle(80);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

beforeEach(async () => {
  window.location.hash = '#/shiori';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(createElement(App));
  });
  await settle(400);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('WO-UAT-03 app shell', () => {
  it('keeps one sample entry point and no sample controls in the panes', () => {
    const head = element('pane-shiori-input').querySelectorAll('.pane-head > *');
    expect(head.length).toBe(2);
    expect(head[0].className).toBe('pane-title');
    expect(head[1].getAttribute('data-testid')).toBe('prompt-open-shiori');
    expect(query('source-language-shiori')).toBeNull();
    expect(query('shiori-open')).toBeNull();
    expect(query('hybrid-bar')).toBeNull();
    // The entry point lives inside the drawer, and the panes carry none.
    expect(element('drawer-samples').closest('[data-testid="workspace-drawer"]')).toBeTruthy();
    expect(element('pane-shiori-input').querySelector('[data-testid="drawer-samples"]')).toBeNull();
    click('workspace-toggle');
    expect(element('workspace-drawer').getAttribute('data-state')).toBe('open');
    expect(element('drawer-samples')).toBeTruthy();
  });

  it('loads a sample as a workspace project and binds the file to the editor', async () => {
    const editor = element('source-editor') as HTMLTextAreaElement;
    const before = editor.value;
    click('workspace-toggle');
    click('drawer-samples');
    expect(query('sample-modal')).toBeTruthy();
    click('sample-tool-shiori');
    click('sample-language');
    await settle();
    (element('sample-language') as HTMLSelectElement).value = 'python';
    act(() => {
      element('sample-language').dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
    click('sample-load');
    await until(() => !query('sample-modal'), 'the sample modal to close');
    expect(element('workspace-project').textContent).toContain('account-service');
    // Nothing was injected into the editor by the loader.
    expect((element('source-editor') as HTMLTextAreaElement).value).toBe(before);

    // The file property panel appears once a file is opened from the explorer.
    const filter = element('workspace-filter') as HTMLInputElement;
    act(() => {
      filter.value = 'account_service.py';
      filter.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    const file = container.querySelector<HTMLElement>(
      '[data-testid="workspace-file"][data-path="account-service/src/account_service.py"]',
    );
    expect(file).toBeTruthy();
    click(file!);
    await until(
      () => (element('source-editor') as HTMLTextAreaElement).value.includes('MAX_RETRIES = 3'),
      'the file to reach the editor',
    );
    expect(element('workspace-drawer').getAttribute('data-state')).toBe('closed');
    expect(element('pane-shiori-input').textContent).toContain('account_service.py');
    // The pane foot names the Python file; the run resolved the language itself.
    await until(() => (query('shiori-markdown') ? true : query('shiori-preview') !== null), 'shiori output');
    click('shiori-tab-markdown');
    await until(() => (query('shiori-markdown')?.textContent ?? '').includes('Language**: Python'), 'python detection');
  });

  it('clears the active input from the app menu', async () => {
    const editor = element('source-editor') as HTMLTextAreaElement;
    expect(editor.value.length).toBeGreaterThan(0);
    click('kebab-button');
    click('clear-input');
    await settle();
    expect((element('source-editor') as HTMLTextAreaElement).value).toBe('');
  });

  it('puts diagnosis, AI supplement and export in the output header', () => {
    const output = element('pane-shiori-output');
    const head = output.querySelector('.pane-head');
    expect(head?.querySelector('[data-testid="diagnostics-open"]')).toBeTruthy();
    expect(head?.querySelector('[data-testid="hybrid-open"]')).toBeTruthy();
    expect(head?.querySelector('[data-testid="shiori-export"]')).toBeTruthy();
    click('diagnostics-open');
    expect(query('diagnostics-modal')).toBeTruthy();
    click('diagnostics-close');
    expect(query('diagnostics-modal')).toBeNull();
  });

  it('loads the Kotoha DOCX sample project as a real document', async () => {
    window.location.hash = '#/kotoha';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await settle(300);
    click('workspace-toggle');
    click('drawer-samples');
    click('sample-tool-kotoha');
    click('sample-type-docx');
    act(() => {
      (element('sample-project-kotoha-docx') as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await settle();
    click('sample-load');
    await until(() => !query('sample-modal'), 'the sample modal to close');
    const filter = element('workspace-filter') as HTMLInputElement;
    act(() => {
      filter.value = 'sample.docx';
      filter.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    const file = container.querySelector<HTMLElement>(
      '[data-testid="workspace-file"][data-path="kotoha-sample/documents/sample.docx"]',
    );
    expect(file, 'the generated .docx is in the project').toBeTruthy();
    click(file!);
    const lossy = query('kotoha-loss-continue');
    if (lossy) click(lossy);
    const kotohaText = () => {
      const editor = query('source-editor') as HTMLTextAreaElement | null;
      return editor?.value ?? '';
    };
    try {
      await until(() => kotohaText().includes('Kotoha Round-Trip Sample'), 'the document to be decomposed', 15_000);
    } catch (cause) {
      throw new Error(`${(cause as Error).message}: ${element('pane-kotoha-document').textContent?.slice(0, 400)}`);
    }
    expect(element('kotoha-panel').textContent).toContain('見出し1の色');
  });
});
