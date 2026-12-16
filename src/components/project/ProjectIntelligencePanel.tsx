import { useEffect, useMemo, useRef, useState } from 'react';
import type { ToolId } from '../../adapters/types';
import type { EngineResult } from '../../adapters/types';
import type { ToolOutput } from '../../engine/core/contracts';
import { PROJECT_TOOLS } from '../../engine/project/bundles';
import { selectProjectContext } from '../../engine/project/context';
import {
  convertKotohaProjectDocuments,
  indexWorkspaceProject,
  prepareProjectExecution,
  renderTrace,
  runProjectExecution,
  type KotohaDocumentResult,
  type ProjectExecutionTrace,
} from '../../engine/project/execution';
import { planProjectHybridRequest } from '../../features/project/projectAnalysis';
import { openUserFile } from '../../platform/userFile';
import { PROJECT_IMPORT_LIMITS,
  readProjectFiles,
  readProjectZip,
  type ProjectFileLike,
} from '../../lib/project/importSources';
import { loadProjectIndex, saveProjectIndex } from '../../lib/project/store';
import {
  adoptWorkspace,
  projectIdForFolder,
  setWorkspaceIndex,
  useWorkspace,
  workspaceSnapshot,
  workspaceProjectRef,
  type WorkspaceEntry,
} from '../../lib/workspaceStore';
import { semanticSearch, type SemanticSearchResult } from '../../engine/project/semanticSearch';

/**
 * WO-UAT-04 §1 — the project panel reads the *active Workspace project*.
 *
 * Importing here is the same import the drawer performs: the files become the
 * open project (`adoptWorkspace`), the index is built once
 * (`indexWorkspaceProject`), installed in the workspace (`setWorkspaceIndex`)
 * and stored under the project's own id. The panel no longer owns a private
 * index under a fixed id, so the explorer, every tool's project context and this
 * analysis can never disagree about which project is open.
 */

/** C-01: the ZIP open button's host picker — same accept as its input, native dialog in a host. */
const PROJECT_ZIP_PICK = { description: 'プロジェクト ZIP', accept: '.zip,application/zip' };

interface PlanSummary {
  allowed: boolean;
  blocked: string[];
  destination: string;
  model: string;
  fits: boolean;
  sourceTokens: number;
  inputTokens: number;
  fingerprint: string;
  files: number;
}

interface RunSummary {
  toolId: ToolId;
  workspaceId: string;
  revision: number;
  files: number;
  tokens: number;
  truncated: boolean;
  diagnostics: number;
  documents?: KotohaDocumentResult[];
  outputSummary: string;
}

function asFileLikes(files: FileList): ProjectFileLike[] {
  return [...files].map((file) => ({
    name: file.name,
    ...(file.webkitRelativePath ? { webkitRelativePath: file.webkitRelativePath } : {}),
    arrayBuffer: () => file.arrayBuffer(),
  }));
}

function downloadText(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function outputSummaryOf(toolId: ToolId, result: EngineResult<ToolOutput<ToolId>>): string {
  switch (toolId) {
    case 'shiori': {
      const model = (result.output as ToolOutput<'shiori'>).model;
      return `契約 ${model.contracts.length} · ルール ${model.guardCount} · 依存 ${model.dependencies.length}`;
    }
    case 'yayoi': {
      const output = result.output as ToolOutput<'yayoi'>;
      return `ブロック ${output.blocks.length} · 文 ${output.stats.statements}`;
    }
    case 'kozue': {
      const output = result.output as ToolOutput<'kozue'>;
      return `${output.activeKind} · ${output.mermaid[output.activeKind].split('\n').length} 行の Mermaid`;
    }
    case 'haruhi': {
      const output = result.output as ToolOutput<'haruhi'>;
      return `テスト ${output.cases.length} 件 · ${output.code.split('\n').length} 行`;
    }
    case 'takane': {
      const output = result.output as ToolOutput<'takane'>;
      return `生成 ${output.files?.length ?? 0} ファイル`;
    }
    default:
      return '生成しました';
  }
}

export function ProjectIntelligencePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const workspace = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [toolId, setToolId] = useState<ToolId>('shiori');
  const [budget, setBudget] = useState(8000);
  const [plan, setPlan] = useState<PlanSummary | null>(null);
  const [trace, setTrace] = useState<ProjectExecutionTrace | null>(null);
  const [run, setRun] = useState<RunSummary | null>(null);
  const [semantic, setSemantic] = useState<SemanticSearchResult | null>(null);
  const [embeddingOpen, setEmbeddingOpen] = useState(false);
  const folderInput = useRef<HTMLInputElement>(null);

  const index = workspace.index;

  useEffect(() => {
    if (!open) return;
    if (workspace.index || !workspace.projectId) return;
    let cancelled = false;
    const projectId = workspace.projectId;
    const revision = workspace.revision;
    void (async () => {
      const stored = await loadProjectIndex(projectId);
      if (cancelled || !stored || workspaceSnapshot().revision !== revision) return;
      if (setWorkspaceIndex(stored, { projectId })) {
        setNotice(`保存済みの索引を読み込みました（${stored.stats.fileCount} ファイル）。`);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, workspace.projectId, workspace.revision]);

  useEffect(() => {
    folderInput.current?.setAttribute('webkitdirectory', '');
    folderInput.current?.setAttribute('directory', '');
  }, [open]);

  useEffect(() => {
    if (!index) {
      setSelectedPath('');
      return;
    }
    if (!selectedPath || !index.files.some((file) => file.path === selectedPath)) {
      setSelectedPath(index.files[0]?.path ?? '');
    }
  }, [index, selectedPath]);

  const selection = useMemo(() => {
    if (!index) return null;
    return selectProjectContext(index, {
      ...(selectedPath ? { filePath: selectedPath } : {}),
      ...(query ? { query } : {}),
      ...(semantic?.state === 'embedding' ? { extraSeeds: semantic.matches.map((match) => match.path) } : {}),
      tokenBudget: budget,
      maxFiles: 20,
    });
  }, [index, selectedPath, query, budget, semantic]);

  const preview = useMemo(() => {
    if (!index) return null;
    const ref = workspaceProjectRef();
    if (!ref) return null;
    return prepareProjectExecution({
      project: ref,
      index,
      toolId,
      ...(selectedPath ? { focusPath: selectedPath } : {}),
      ...(query ? { query } : {}),
      ...(semantic?.state === 'embedding' ? { semanticMatches: semantic.matches.map((match) => match.path) } : {}),
      tokenBudget: budget,
      maxFiles: 20,
    });
  }, [index, selectedPath, query, budget, toolId, workspace.revision, semantic]);

  const symbols = useMemo(() => {
    if (!index) return [];
    const needle = query.trim().toLowerCase();
    const list = needle
      ? index.symbolTable.symbols.filter((symbol) => symbol.name.toLowerCase().includes(needle))
      : index.symbolTable.symbols;
    return list.slice(0, 200);
  }, [index, query]);

  const dependencies = useMemo(() => {
    if (!index) return [];
    const scoped = selectedPath ? index.graph.edges.filter((edge) => edge.from === selectedPath) : index.graph.edges;
    return scoped.slice(0, 100);
  }, [index, selectedPath]);

  if (!open) return null;

  /**
   * One import path for every source (file list, folder, ZIP): adopt the project,
   * index it, install the index and persist it under the project id. Analyses that
   * are unchanged (same path, same hash, same language) are reused from the index
   * that is already open — reuse is content-addressed, so it is safe across a
   * project switch as well.
   */
  const applySources = async (
    sources: Awaited<ReturnType<typeof readProjectFiles>>,
    rootName: string,
    origin: 'folder' | 'files',
  ) => {
    const projectId = projectIdForFolder(rootName, origin);
    const previous = workspaceSnapshot().index;
    const workspaceEntries: WorkspaceEntry[] = sources.files.map((file) => ({
      path: file.path,
      file: new File([file.text], file.path.split('/').pop() ?? file.path, { type: 'text/plain;charset=utf-8' }),
    }));
    adoptWorkspace({ rootName, entries: workspaceEntries, projectId, origin });
    // A file the import refused (a binary, an unsupported extension) is reported
    // once, from the import itself, not re-discovered from the entries.
    const indexed = await indexWorkspaceProject(workspaceEntries, previous, sources.skipped);
    const installed = setWorkspaceIndex(indexed.index, {
      projectId,
      expectRevision: workspaceSnapshot().revision,
    });
    if (!installed) {
      throw new Error('プロジェクトが切り替わったため、この索引は反映しませんでした。');
    }
    void saveProjectIndex(projectId, indexed.index).catch(() => false);
    setRun(null);
    setPlan(null);
    setTrace(null);
    setSemantic(null);
    setNotice(
      `索引を更新しました（${indexed.index.stats.fileCount} ファイル、再解析 ${indexed.parsed}、再利用 ${indexed.reused}、スキップ ${indexed.skipped.length}）。` +
        ` ワークスペース ${projectId} · revision ${workspaceSnapshot().revision}`,
    );
  };

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      const first = files[0] as File & { webkitRelativePath?: string };
      const relative = first.webkitRelativePath ?? '';
      const rootName = relative.includes('/') ? relative.split('/')[0] : 'files';
      await applySources(await readProjectFiles(asFileLikes(files)), rootName, 'files');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const importZip = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      if (file.size > PROJECT_IMPORT_LIMITS.maxTotalBytes) {
        throw new Error(`ZIP が上限（${PROJECT_IMPORT_LIMITS.maxTotalBytes} バイト）を超えています。`);
      }
      const rootName = (file.name.replace(/\.zip$/i, '') || 'project').trim();
      await applySources(await readProjectZip(new Uint8Array(await file.arrayBuffer())), rootName, 'folder');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const previewPlan = async () => {
    if (!index) return;
    const ref = workspaceProjectRef();
    if (!ref) return;
    setBusy(true);
    setError(null);
    try {
      const result = await planProjectHybridRequest({
        index,
        toolId,
        tokenBudget: budget,
        ...(query ? { query } : {}),
        ...(selectedPath ? { filePath: selectedPath } : {}),
      });
      setPlan({
        allowed: result.plan.preview.allowed,
        blocked: result.plan.preview.blockedReasons,
        destination: result.plan.preview.destination?.host ?? '未設定',
        model: result.plan.preview.model,
        fits: result.plan.budget.fits,
        sourceTokens: result.plan.budget.sourceTokens,
        inputTokens: result.plan.budget.estimatedInputTokens,
        fingerprint: result.plan.preview.fingerprint.slice(0, 12),
        files: result.selection.files.length,
      });
      setTrace(prepareProjectExecution({
        project: ref,
        index,
        toolId,
        ...(selectedPath ? { focusPath: selectedPath } : {}),
        ...(query ? { query } : {}),
        tokenBudget: budget,
        maxFiles: 20,
      }).trace);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const executeProject = async () => {
    if (!index) return;
    const ref = workspaceProjectRef();
    if (!ref) return;
    setBusy(true);
    setError(null);
    try {
      const revision = workspaceSnapshot().revision;
      const result = await runProjectExecution(
        {
          project: ref,
          index,
          toolId,
          ...(selectedPath ? { focusPath: selectedPath } : {}),
          ...(query ? { query } : {}),
          ...(semantic?.state === 'embedding' ? { semanticMatches: semantic.matches.map((match) => match.path) } : {}),
          tokenBudget: budget,
          maxFiles: 20,
        },
        { isCurrent: () => workspaceSnapshot().revision === revision },
      );
      if (result.stale) {
        setError('プロジェクトが切り替わったため、この実行結果は破棄しました。');
        return;
      }
      let documents: KotohaDocumentResult[] | undefined;
      if (toolId === 'kotoha') {
        documents = await convertKotohaProjectDocuments(workspaceSnapshot().entries, result.selection);
      }
      setTrace(result.trace);
      setRun({
        toolId,
        workspaceId: result.trace.workspaceId,
        revision: result.trace.workspaceRevision,
        files: result.trace.scope.files,
        tokens: result.trace.scope.tokens,
        truncated: result.trace.contextTruncated,
        diagnostics: result.result?.diagnostics.length ?? 0,
        ...(documents ? { documents } : {}),
        outputSummary: result.result ? outputSummaryOf(toolId, result.result as EngineResult<ToolOutput<ToolId>>) : '文書ごとに変換',
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const searchSemantic = async (approved: boolean) => {
    if (!index || !query.trim()) return;
    setEmbeddingOpen(false);
    setBusy(true);
    setError(null);
    try {
      const result = await semanticSearch(index, query, {
        approved,
        indexId: workspace.projectId ?? 'workspace',
      });
      setSemantic(result);
      if (result.state === 'unconfigured') {
        setNotice('Embedding が未設定のため、ローカル検索（シンボル・依存）で代替しました。');
      } else if (result.state === 'fallback') {
        setNotice(`Embedding 検索に失敗したため、ローカル検索で代替しました（${result.reason ?? '原因不明'}）。`);
      } else if (result.state === 'local-only') {
        setNotice('送信の承認がないため、Embedding は呼び出していません。ローカル検索の結果です。');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop sheet-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal artifact-workspace sheet"
        role="dialog"
        aria-modal="true"
        aria-label="プロジェクト分析"
        onClick={(event) => event.stopPropagation()}
        data-testid="project-panel"
      >
        <div className="modal-head">
          <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="閉じる">
            ×
          </button>
          <span className="jp">プロジェクト</span>
          <h2>プロジェクト分析</h2>
        </div>

        <p className="muted">
          ワークスペースで開いているプロジェクトを分析します。読み込み・索引・文脈選択はローカルのみで、AI への送信は行いません。
        </p>

        <div className="badge soft" data-testid="project-workspace" data-revision={workspace.revision}>
          {workspace.projectId
            ? `ワークスペース ${workspace.projectId} · revision ${workspace.revision} · 索引 ${workspace.indexRevision}`
            : 'ワークスペースは未読み込み'}
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBlock: '0.75rem' }}>
          <label className="btn btn-sm">
            ファイルを追加
            <input
              type="file"
              multiple
              style={{ display: 'none' }}
              data-testid="project-import-files"
              onChange={(event) => {
                void importFiles(event.target.files);
                event.target.value = '';
              }}
            />
          </label>
          <label className="btn btn-sm">
            フォルダーを追加
            <input
              ref={folderInput}
              type="file"
              multiple
              style={{ display: 'none' }}
              data-testid="project-import-folder"
              onChange={(event) => {
                void importFiles(event.target.files);
                event.target.value = '';
              }}
            />
          </label>
          <label
            className="btn btn-sm"
            onClick={(event) => void openUserFile(event, PROJECT_ZIP_PICK, (files) => importZip(files[0]))}
            data-testid="project-import-zip-open"
          >
            ZIP を読み込む
            <input
              type="file"
              accept=".zip,application/zip"
              style={{ display: 'none' }}
              data-testid="project-import-zip"
              onChange={(event) => {
                void importZip(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </label>
          {busy ? <span className="muted">処理中…</span> : null}
        </div>

        {error ? (
          <p className="err" role="alert" data-testid="project-error">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="toast" role="status" data-testid="project-notice">
            {notice}
          </p>
        ) : null}

        {index ? (
          <>
            <div className="badge soft" data-testid="project-summary">
              ファイル {index.stats.fileCount} / シンボル {index.stats.symbolCount} / 依存 {index.stats.dependencyCount} /
              循環 {index.stats.cycleCount} / 未解決 {index.stats.unresolvedDependencies}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginTop: '0.75rem' }}>
              <section aria-label="ファイル一覧">
                <h3>エクスプローラー</h3>
                <ul className="workspace-artifact-list" style={{ maxHeight: '32vh', overflow: 'auto' }}>
                  {index.files.map((file) => (
                    <li key={file.path}>
                      <button
                        type="button"
                        className={`workspace-artifact-row ${file.path === selectedPath ? 'active' : ''}`}
                        onClick={() => setSelectedPath(file.path)}
                        data-testid="project-file"
                      >
                        <span className="ws-name">{file.path}</span>
                        <span className="badge soft">{file.language}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-label="シンボル検索">
                <h3>シンボル検索</h3>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="名前で検索"
                  data-testid="project-symbol-query"
                  style={{ width: '100%' }}
                />
                <ul style={{ maxHeight: '26vh', overflow: 'auto', paddingLeft: '1rem' }} data-testid="project-symbols">
                  {symbols.map((symbol) => (
                    <li key={symbol.id}>
                      <button type="button" className="linklike" onClick={() => setSelectedPath(symbol.filePath)}>
                        {symbol.owner ? `${symbol.owner}.` : ''}
                        {symbol.name}
                      </button>{' '}
                      <span className="muted">
                        {symbol.kind} · {symbol.filePath}:{symbol.line}
                        {symbol.exported ? ' · exported' : ''}
                      </span>
                    </li>
                  ))}
                  {!symbols.length ? <li className="muted">該当なし</li> : null}
                </ul>
              </section>

              <section aria-label="依存関係">
                <h3>依存関係</h3>
                <p className="muted">{selectedPath ? `${selectedPath} からの依存` : 'すべての依存'}</p>
                <ul style={{ maxHeight: '22vh', overflow: 'auto', paddingLeft: '1rem' }} data-testid="project-dependencies">
                  {dependencies.map((edge) => (
                    <li key={`${edge.from}:${edge.line}:${edge.specifier}`}>
                      {edge.from} → {edge.to ?? edge.specifier}{' '}
                      <span className="badge soft" data-status={edge.status}>
                        {edge.status}
                      </span>
                    </li>
                  ))}
                  {!dependencies.length ? <li className="muted">依存なし</li> : null}
                </ul>
                {index.graph.cycles.length ? (
                  <div data-testid="project-cycles">
                    <strong>循環</strong>
                    <ul>
                      {index.graph.cycles.map((cycle) => (
                        <li key={cycle.files.join('|')}>{cycle.files.join(' → ')}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {index.graph.unresolved.length ? (
                  <div data-testid="project-unresolved">
                    <strong>未解決</strong>
                    <ul>
                      {index.graph.unresolved.slice(0, 10).map((entry) => (
                        <li key={`${entry.from}:${entry.line}:${entry.specifier}`}>
                          {entry.from} → {entry.specifier}（{entry.line} 行）
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </section>
            </div>

            <section aria-label="コンテキスト" style={{ marginTop: '0.75rem' }}>
              <h3>収集コンテキスト</h3>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <label>
                  ツール{' '}
                  <select value={toolId} onChange={(event) => setToolId(event.target.value as ToolId)} data-testid="project-tool">
                    {PROJECT_TOOLS.map((entry) => (
                      <option key={entry.toolId} value={entry.toolId}>
                        {entry.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  トークン予算{' '}
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={budget}
                    onChange={(event) => setBudget(Math.max(500, Number(event.target.value) || 500))}
                    data-testid="project-budget"
                    style={{ width: '7rem' }}
                  />
                </label>
                <span className="muted">
                  {selection?.files.length ?? 0} ファイル / 約 {selection?.tokens ?? 0} tokens
                  {selection?.truncated ? '（抜粋あり）' : ''}
                </span>
                <button type="button" className="btn btn-sm" onClick={() => void previewPlan()} disabled={busy} data-testid="project-plan">
                  ハイブリッド計画
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void executeProject()} disabled={busy} data-testid="project-run">
                  プロジェクト実行
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => downloadText(`project-${toolId}.md`, preview?.bundle ?? '')}
                  data-testid="project-bundle-download"
                >
                  バンドルを保存
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setEmbeddingOpen(true)}
                  disabled={busy || !query.trim()}
                  data-testid="project-semantic"
                  title="Embedding 検索は、送信対象を確認して承認したときだけ呼び出します。"
                >
                  意味検索
                </button>
              </div>
              {plan ? (
                <p className="badge soft" data-testid="project-plan-summary">
                  {plan.allowed ? '送信可' : '送信不可'} / {plan.files} ファイル / 入力 {plan.inputTokens} tokens（ソース{' '}
                  {plan.sourceTokens}）/ 予算内 {plan.fits ? 'はい' : 'いいえ'} / 宛先 {plan.destination} / {plan.model} / 承認{' '}
                  {plan.fingerprint}…
                  {plan.blocked.length ? ` / ブロック: ${plan.blocked.join(', ')}` : ''}
                </p>
              ) : null}
              {embeddingOpen ? (
                <div className="badge soft" role="alertdialog" aria-label="Embedding 送信の確認" data-testid="project-semantic-consent">
                  <p>
                    Embedding エンドポイントへ送信する対象: {selection?.files.length ?? 0} ファイル / 約 {selection?.tokens ?? 0}{' '}
                    tokens（{selection?.files.map((file) => file.path).join(', ') || '—'}）
                  </p>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => void searchSemantic(true)} data-testid="project-semantic-approve">
                    承認して送信
                  </button>{' '}
                  <button type="button" className="btn btn-sm" onClick={() => void searchSemantic(false)} data-testid="project-semantic-local">
                    送信せずローカル検索
                  </button>
                </div>
              ) : null}
              {semantic ? (
                <p className="badge soft" data-testid="project-semantic-result" data-state={semantic.state}>
                  意味検索: {semantic.state} / {semantic.matches.length} 件
                  {semantic.matches.length ? ` — ${semantic.matches.slice(0, 5).map((match) => `${match.path}(${match.score.toFixed(2)})`).join(', ')}` : ''}
                  {semantic.cacheKey ? ` · cache ${semantic.cacheKey.slice(0, 8)}` : ''}
                </p>
              ) : null}
              {run ? (
                <div className="badge soft" data-testid="project-run-summary" data-workspace={run.workspaceId} data-revision={run.revision}>
                  実行 {run.workspaceId} · revision {run.revision} / {run.files} ファイル / {run.tokens} tokens
                  {run.truncated ? '（抜粋）' : ''} / 診断 {run.diagnostics} / {run.outputSummary}
                  {run.documents?.length
                    ? ` / 文書 ${run.documents.length} 件（${run.documents.map((doc) => `${doc.path}:${doc.direction}${doc.error ? ' 失敗' : ' OK'}`).join(', ')}）`
                    : ''}
                </div>
              ) : null}
              <pre
                data-testid="project-context-preview"
                style={{ maxHeight: '24vh', overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: '0.8rem' }}
              >
                {(preview?.bundle ?? '').slice(0, 6000)}
                {(preview?.bundle ?? '').length > 6000 ? '\n…（以降は保存したバンドルに含まれます）' : ''}
              </pre>
              {trace ? (
                <pre
                  data-testid="project-trace"
                  data-workspace={trace.workspaceId}
                  data-revision={trace.workspaceRevision}
                  style={{ maxHeight: '24vh', overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: '0.8rem' }}
                >
                  {renderTrace(trace)}
                </pre>
              ) : null}
            </section>
          </>
        ) : (
          <p className="muted" data-testid="project-empty">
            ファイル・フォルダー・ZIP のいずれかを読み込むか、ワークスペースでプロジェクトを開いてください。
          </p>
        )}
      </div>
    </div>
  );
}
