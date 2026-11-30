import { useEffect, useMemo, useRef, useState } from 'react';
import { EmptyHint, LineEditor, ToolPane, WorkspacePanes, useDropFile } from '../../components/ui';
import { ExportModal } from '../../components/ExportModal';
import { SourcePaneActions } from '../../components/SourcePaneActions';
import { CODE_FILE_ACCEPT } from '../../lib/fileKinds';
import { useOpenedFile } from '../../lib/fileBus';
import { readSourceFile, takeFileInput } from '../../lib/fileInput';
import { useInputArbiter } from '../../lib/inputArbiter';
import { downloadBlob } from '../../lib/util';
import { useToolDraft } from '../../lib/drafts';
import { assertArtifactRevision } from '../../lib/artifactRevision';
import { errorMessage, useRequestGate } from '../../lib/requestGate';
import { DraftStateBadge } from '../../components/DraftStateBadge';
import { EngineDiagnostics } from '../../components/EngineDiagnostics';
import { storageKey } from '../../lib/channel';
import type { EngineDiagnostic } from '../../adapters/types';
import { SAMPLE_BY_EXT } from '../samples';
import { ALL_SECTIONS, type ShioriOutput, type SpecSection } from './adapter';
import { runEngine } from '../../engine/core/runner';
import { HybridAssist } from '../../components/HybridAssist';
import { ARTIFACT_SLOTS, shioriContents } from '../../features/artifacts/tools';
import { useArtifactCapture } from '../../components/artifacts/useArtifactCapture';
import { ArtifactSlotStatus } from '../../components/artifacts/ArtifactStatus';
import { entryByRole, guardCopyText, guardExport } from '../../components/artifacts/ExportGuard';

const SECTION_LABEL: Record<SpecSection, string> = {
  overview: '概要',
  contracts: 'コントラクト',
  behaviour: '振る舞い',
  errors: 'エラー',
  dependencies: '依存関係',
  types: '型定義',
};

type View = 'preview' | 'markdown' | 'html';

export function ShioriTool() {
  // APP-001: the input survives a tool switch and a reload.
  const { draft, setField, state: draftState } = useToolDraft('shiori', {
    source: SAMPLE_BY_EXT[0].code,
    fileName: SAMPLE_BY_EXT[0].fileName,
    sections: ALL_SECTIONS as SpecSection[],
  });
  const { source, fileName, sections } = draft;
  /** WO-02: typing, Clear, samples and workspace opens all supersede a pending file read. */
  const input = useInputArbiter();
  const setSource = (value: string) => {
    input.commit();
    setField('source', value);
  };
  const setFileName = (value: string) => setField('fileName', value);
  const [output, setOutput] = useState<ShioriOutput | null>(null);
  const [view, setView] = useState<View>('preview');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [diagnostics, setDiagnostics] = useState<EngineDiagnostic[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const gate = useRequestGate();
  /** PATCH-006: the input an output belongs to, and the input it was built from. */
  const inputRevision = useRef(0);
  const outputRevision = useRef<number | null>(null);
  /** CP03: every successful run is captured before the Shiori publish. */
  const artifact = useArtifactCapture<'shiori'>(ARTIFACT_SLOTS.shiori);


  const run = async (text: string, name: string, activeSections: SpecSection[]) => {
    const revision = inputRevision.current;
    if (!text.trim()) {
      // The debounce may replace a run that was still busy; the empty input is
      // the newest state, so it owns the release of the busy flag (FIX-006).
      gate.invalidate();
      setBusy(false);
      setOutput(null);
      setDiagnostics([]);
      setError(null);
      outputRevision.current = null;
      return;
    }
    const request = gate.start();
    setBusy(true);
    setError(null);
    try {
      const result = await runEngine('shiori', {
        sourceName: name,
        source: text,
        options: { sections: activeSections, includePrivate: true },
        mode: 'local-static',
        signal: request.signal,
      });
      if (!request.isCurrent()) return;
      setOutput(result.output);
      setDiagnostics(result.diagnostics);
      setElapsed(result.elapsedMs);
      outputRevision.current = revision;
      artifact.remember(result.context);
      artifact.capture({
        contents: shioriContents(result.output),
        inputRevision: revision,
        isCurrent: () => outputRevision.current === revision && inputRevision.current === revision,
      });
      try {
        localStorage.setItem(
          storageKey('adop0001.shiori.latest'),
          JSON.stringify({ markdown: result.output.markdown, fileName: name, savedAt: new Date().toISOString() }),
        );
      } catch {
        /* storage unavailable: 貴音 offers its own samples instead */
      }
    } catch (cause) {
      if (!request.isCurrent()) return;
      setOutput(null);
      setDiagnostics([]);
      setError(errorMessage(cause, '仕様書を生成できませんでした。'));
      outputRevision.current = null;
    } finally {
      if (request.isCurrent()) setBusy(false);
    }
  };

  useEffect(() => {
    inputRevision.current += 1;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void run(source, fileName, sections), 260);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
      // A source/option change, reset or unmount supersedes the run immediately;
      // the debounce alone would leave the previous request current for ~250 ms.
      gate.invalidate();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, fileName, sections]);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 1900);
  };

  const loadFile = async (file: File) => {
    // WO-02: only the newest input may land. A slower read loses to a later
    // pick, to typing, to Clear, to a sample or to a workspace open.
    const readId = input.beginRead();
    const read = await readSourceFile(file);
    if (!input.isReadCurrent(readId)) return;
    if (read.text === null) {
      showToast(read.error);
      return;
    }
    setSource(read.text);
    setFileName(file.name);
  };

  const drop = useDropFile((file) => void loadFile(file));

  useOpenedFile('shiori', (opened) => {
    // A workspace pick is a newer input than any read still in flight.
    input.commit();
    setSource(opened.text);
    setFileName(opened.name);
    showToast(`${opened.path} を開きました`);
  });

  const baseName = fileName.replace(/\.[^.]+$/, '') || 'specification';

  const binding = {
    slot: ARTIFACT_SLOTS.shiori,
    assertCurrent: () => assertArtifactRevision(inputRevision.current, output ? outputRevision.current : null),
    liveFingerprint: () => artifact.liveFingerprint(),
  };

  const download = async (kind: 'md' | 'html', base: string) => {
    // PATCH-006 first; the artifact guard then proves the bytes still describe
    // the stored revision before anything is written.
    binding.assertCurrent();
    if (!output) return;
    const isMarkdown = kind === 'md';
    await guardExport(
      binding,
      [
        {
          format: isMarkdown ? 'markdown' : 'html',
          fileName: isMarkdown ? `${base}.spec.md` : `${base}.spec.html`,
          contentType: isMarkdown ? 'text/markdown' : 'text/html',
          entry: entryByRole(isMarkdown ? 'primary' : 'rendered'),
          payload: () => (isMarkdown ? output.markdown : output.html),
        },
      ],
      (bytes, name) =>
        downloadBlob(name, bytes, isMarkdown ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8'),
    );
  };

  const toggleSection = (section: SpecSection) => {
    const next = sections.includes(section)
      ? sections.filter((s) => s !== section)
      : [...ALL_SECTIONS.filter((s) => sections.includes(s) || s === section)];
    setField('sections', next);
  };

  const model = output?.model;
  const stats = useMemo(
    () => [
      { label: 'Contracts', value: model?.contracts.length ?? 0 },
      { label: 'Rules', value: model?.guardCount ?? 0 },
      { label: 'Errors', value: model?.errorCount ?? 0 },
      { label: 'Types', value: model?.typeCount ?? 0 },
      { label: 'Deps', value: model?.dependencies.length ?? 0 },
    ],
    [model],
  );

  return (
    <>
      <WorkspacePanes>
        <ToolPane
          title="ソース入力"
          testId="pane-shiori-input"
          actions={
            <>
              <SourcePaneActions
                toolId="shiori"
                fileName={fileName}
                source={source}
                onFileName={setFileName}
              />
              <label className="btn btn-sm" data-testid="shiori-open">
                ファイルを開く
                <input
                  type="file"
                  accept={CODE_FILE_ACCEPT}
                  style={{ display: 'none' }}
                  onChange={(event) => {
                    const file = takeFileInput(event);
                    if (file) void loadFile(file);
                  }}
                />
              </label>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSource('')}>
                クリア
              </button>
            </>
          }
          foot={
            <>
              <span>{fileName}</span>
              <span>{source.split('\n').length} 行</span>
              <span>{source.length.toLocaleString('ja-JP')} 文字</span>
            </>
          }
        >
          <div style={{ display: 'flex', gap: 6, padding: '8px 10px', flexWrap: 'wrap', borderBottom: '1px solid var(--border)' }}>
            {/* WO-UAT-02 §4: the language lives in the pane header now, so this row
                is labelled for what it actually does — it loads an example. */}
            <span className="pane-sublabel">サンプル</span>
            {SAMPLE_BY_EXT.map((sample) => (
              <button
                key={sample.fileName}
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSource(sample.code);
                  setFileName(sample.fileName);
                }}
              >
                {sample.label}
              </button>
            ))}
          </div>
          <div style={{ position: 'relative', flex: 1, display: 'flex', minHeight: 0 }} {...drop.handlers}>
            <LineEditor
              value={source}
              onChange={setSource}
              placeholder="ここにコードを貼り付けるか、ファイルをドロップするか、サンプルを選んでください。"
              ariaLabel="ソースコード"
            />
            <div className={`dropzone ${drop.active ? 'active' : ''}`}>解析するソースファイルをドロップ</div>
          </div>
        </ToolPane>

        <ToolPane
          title="仕様書"
          testId="pane-shiori-output"
          actions={
            <>
              <div className="tabs" role="tablist" aria-label="仕様書の表示">
                {(['preview', 'markdown', 'html'] as View[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    className="tab"
                    aria-selected={view === item}
                    onClick={() => setView(item)}
                    data-testid={`shiori-tab-${item}`}
                  >
                    {item === 'preview' ? 'プレビュー' : item === 'markdown' ? 'Markdown' : 'HTML'}
                  </button>
                ))}
              </div>
            </>
          }
          foot={
            <>
              <span>
                {busy ? '生成中…' : `${elapsed} ms で生成`}
              </span>
              <span>{fileName.replace(/\.[^.]+$/, '')}.spec.md</span>
            </>
          }
        >
          <div style={{ display: 'flex', gap: 6, padding: '8px 12px', flexWrap: 'wrap', borderBottom: '1px solid var(--border)' }}>
            {ALL_SECTIONS.map((section) => (
              <label key={section} className="badge" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={sections.includes(section)}
                  onChange={() => toggleSection(section)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                {SECTION_LABEL[section]}
              </label>
            ))}
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm btn-primary" disabled={!output} onClick={() => setExportOpen(true)} data-testid="shiori-export">
                エクスポート
              </button>
            </span>
          </div>

          <div className="scroll">
            {error ? <EmptyHint title="生成に失敗しました">{error}</EmptyHint> : null}
            {!error && !output ? <EmptyHint title="まだ仕様書がありません">ソースファイルを貼り付けるかドロップしてください。</EmptyHint> : null}
            {!error && output && view === 'markdown' ? (
              <pre className="md-view" data-testid="shiori-markdown">{output.markdown}</pre>
            ) : null}
            {!error && output && view === 'html' ? (
              <pre className="md-view" data-testid="shiori-html">{output.html}</pre>
            ) : null}
            {!error && output && view === 'preview' ? (
              <div className="spec-preview" data-testid="shiori-preview">
                <h2 className="spec-title">Specification — {output.model.title}</h2>
                <div className="spec-cards">
                  {stats.map((stat) => (
                    <div className="stat" key={stat.label}>
                      <b>{stat.value}</b>
                      <span>{stat.label}</span>
                    </div>
                  ))}
                </div>
                <div className="spec-section">
                  <h3>Contract table</h3>
                  <div className="table-scroll">
                    <table className="grid">
                      <thead>
                        <tr>
                          <th>Contract</th>
                          <th>Returns</th>
                          <th>Visibility</th>
                          <th>Errors</th>
                        </tr>
                      </thead>
                      <tbody>
                        {output.model.contracts.map((contract) => (
                          <tr key={contract.name + contract.line}>
                            <td><code>{contract.signature}</code></td>
                            <td>{contract.returns}</td>
                            <td>{contract.visibility}</td>
                            <td>{contract.errors.join(', ') || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                {output.model.rules.length ? (
                  <div className="spec-section">
                    <h3>Behaviour rules</h3>
                    <div className="table-scroll">
                      <table className="grid">
                        <thead>
                          <tr>
                            <th>Function</th>
                            <th>Line</th>
                            <th>When</th>
                            <th>Then</th>
                          </tr>
                        </thead>
                        <tbody>
                          {output.model.rules.map((rule, index) => (
                            <tr key={`${rule.function}-${rule.line}-${index}`}>
                              <td>{rule.function}</td>
                              <td>{rule.line}</td>
                              <td><code>{rule.condition}</code></td>
                              <td>{rule.action.toUpperCase()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
                <div className="spec-section" data-testid="shiori-notes">
                  <h3>解析メモ</h3>
                  {output.model.notes.length ? (
                    <ul>
                      {output.model.notes.map((note) => (
                        <li key={note} style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {note}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p style={{ fontSize: 12, color: 'var(--muted)' }}>完全に解析できました。注意事項はありません。</p>
                  )}
                </div>
                {output.model.dependencies.length ? (
                  <div className="spec-section">
                    <h3>Dependencies</h3>
                    <div className="table-scroll">
                      <table className="grid">
                        <thead>
                          <tr>
                            <th>Module</th>
                            <th>Kind</th>
                            <th>Scope</th>
                          </tr>
                        </thead>
                        <tbody>
                          {output.model.dependencies.map((dep) => (
                            <tr key={dep.module + dep.line}>
                              <td><code>{dep.module}</code></td>
                              <td>{dep.kind}</td>
                              <td>{dep.external ? 'external' : 'local'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </ToolPane>
      </WorkspacePanes>
      <HybridAssist
        toolId="shiori"
        source={source}
        sourceName={fileName}
        options={{ sections, includePrivate: true }}
        localOutput={output}
        onApplied={(next, note) => {
          setOutput(next);
          // CP03: the AI proposal changed the artifact, not the input; append a
          // revision instead of re-registering the base.
          const revision = inputRevision.current;
          outputRevision.current = revision;
          artifact.capture({
            contents: shioriContents(next),
            inputRevision: revision,
            forceAppend: true,
            isCurrent: () => outputRevision.current === revision && inputRevision.current === revision,
          });
          showToast(note);
        }}
      />
      <div className="statusbar">
        <span className="dot" /> <span>ローカル静的解析</span>
        <span>{busy ? '処理中' : '待機中'}</span>
        <DraftStateBadge state={draftState} />
        <ArtifactSlotStatus
          slot={ARTIFACT_SLOTS.shiori}
          label="仕様書"
          stale={outputRevision.current === null || outputRevision.current !== inputRevision.current}
        />
        <span className={error ? 'err' : 'ok'} data-testid="status-message" data-state={error ? 'error' : busy ? 'busy' : 'ok'}>
          {error ? `エラー: ${error}` : busy ? '処理中' : 'エラーなし'}
        </span>
        <EngineDiagnostics diagnostics={diagnostics} />
      </div>
      {toast ? <div className="toast">{toast}</div> : null}
      {exportOpen && output ? (
        <ExportModal
          toolLabel="仕様書作成（枝織）"
          defaultBase={baseName}
          onClose={() => setExportOpen(false)}
          formats={[
            {
              id: 'markdown',
              label: '.spec.md',
              description: '契約表・振る舞い・エラー経路を含む Markdown 仕様書',
              fileName: (base) => `${base}.spec.md`,
              run: (base) => download('md', base),
              copy: () =>
                guardCopyText(binding, {
                  format: 'markdown',
                  fileName: `${baseName}.spec.md`,
                  contentType: 'text/markdown',
                  entry: entryByRole('primary'),
                  text: output.markdown,
                }),
            },
            {
              id: 'html',
              label: '.spec.html',
              description: 'そのまま配布できるスタンドアロン HTML 仕様書',
              fileName: (base) => `${base}.spec.html`,
              run: (base) => download('html', base),
              copy: () =>
                guardCopyText(binding, {
                  format: 'html',
                  fileName: `${baseName}.spec.html`,
                  contentType: 'text/html',
                  entry: entryByRole('rendered'),
                  text: output.html,
                }),
            },
          ]}
        />
      ) : null}
    </>
  );
}
