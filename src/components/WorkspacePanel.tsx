import { useEffect, useMemo, useRef, useState } from 'react';
import type { ToolId } from '../adapters/types';
import {
  CODE_FILE_ACCEPT,
  DOCX_FILE_ACCEPT,
  FEW_SHOT_FILE_ACCEPT,
  extensionOf,
  isBinaryFile,
  languageTagFor,
  swapExtension,
  targetToolForFile,
} from '../lib/fileKinds';
import { openedFileFrom, type OpenedFile } from '../lib/fileBus';
import { readSourceFile } from '../lib/fileInput';
import { createLatestGuard } from '../lib/latestOnly';
import { saveExample } from '../lib/fewShotStore';
import { detectLanguage } from '../engine/parser';
import {
  countWorkspaceFiles,
  defaultExpanded,
  filesFromInput,
  filterWorkspaceTree,
  pickDirectory,
  type WorkspaceFileNode,
  type WorkspaceNode,
} from '../lib/workspace';
import {
  adoptWorkspace,
  projectIdForFolder,
  renameWorkspaceFile,
  setWorkspaceFocus,
  setWorkspaceIndex,
  useWorkspace,
  workspaceEntryAt,
  workspaceFileAt,
  workspaceSnapshot,
} from '../lib/workspaceStore';
import { indexWorkspaceProject } from '../engine/project/execution';
import { saveProjectIndex } from '../lib/project/store';

const MAX_ATTACH_BYTES = 512 * 1024;

/** Languages the workspace may relabel a file to (WO-UAT-03 §3 manual override). */
const OVERRIDE_LANGUAGES = ['typescript', 'javascript', 'python', 'java', 'go', 'c', 'cpp', 'csharp'] as const;
const OVERRIDE_EXTENSION: Record<(typeof OVERRIDE_LANGUAGES)[number], string> = {
  typescript: 'ts',
  javascript: 'js',
  python: 'py',
  java: 'java',
  go: 'go',
  c: 'c',
  cpp: 'cpp',
  csharp: 'cs',
};

export function WorkspacePanel(props: {
  activeToolId: ToolId;
  onOpenFile: (targetTool: ToolId, payload: OpenedFile) => void;
  /** Announces that a read started, so the pane's arbiter can outrank it (WO-02). */
  onOpenStart: (targetTool: ToolId) => void;
  onFewShotAdded: () => void;
  onCollapse: () => void;
}) {
  const workspace = useWorkspace();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  /**
   * INT-008: reading a file is asynchronous. If the operator clicks another file
   * (or opens another folder) while the first read is in flight, the older read
   * must not replace the newer selection. Every read carries a token; only the
   * newest token may hand a payload to the tool pane.
   */
  const readGuard = useMemo(() => createLatestGuard(), []);
  /** The tree identity a folder/sample load last produced, so expansion resets once. */
  const treeRef = useRef<WorkspaceNode[] | null>(null);

  useEffect(() => {
    if (treeRef.current === workspace.tree) return;
    treeRef.current = workspace.tree;
    setExpanded(defaultExpanded(workspace.tree, 2));
    if (selectedPath && !workspaceEntryAt(selectedPath)) setSelectedPath(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.tree]);

  const announce = (message: string) => {
    setFeedback(message);
    window.setTimeout(() => setFeedback(null), 2400);
  };

  const adopt = (name: string, entries: { path: string; file: File }[]) => {
    // A new folder invalidates any read that started against the old one.
    readGuard.invalidate();
    // WO-UAT-04: the picked folder becomes a named project (no fixed id), and it
    // is indexed through the same pipeline a sample uses, so the panel and every
    // tool's project context see one project.
    const projectId = projectIdForFolder(name, 'folder');
    adoptWorkspace({ rootName: name, entries, projectId, origin: 'folder' });
    setSelectedPath(null);
    setError(null);
    announce(`${name} を読み込みました（${entries.length} ファイル）`);
    const revision = workspaceSnapshot().revision;
    void (async () => {
      try {
        const indexed = await indexWorkspaceProject(entries, null);
        if (!setWorkspaceIndex(indexed.index, { projectId, expectRevision: revision })) return;
        void saveProjectIndex(projectId, indexed.index).catch(() => false);
        announce(`索引を作成しました（${indexed.index.stats.fileCount} ファイル、シンボル ${indexed.index.stats.symbolCount}）`);
      } catch {
        // A project that cannot be indexed is still usable as files; the panel says so.
        announce(`${name} を読み込みました（索引は作成できませんでした）`);
      }
    })();
  };

  const clickFolderInput = () => document.getElementById('workspace-folder-fallback')?.click();

  const openFolder = async () => {
    setError(null);
    // A picker cannot be automated, so automated browsers go straight to the input.
    const automated = typeof navigator !== 'undefined' && Boolean(navigator.webdriver);
    if (automated) {
      clickFolderInput();
      return;
    }
    setBusy(true);
    try {
      const picked = await pickDirectory();
      if (picked) {
        adopt(picked.name, picked.files);
        return;
      }
      clickFolderInput();
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return;
      setError('フォルダの選択を取りやめました。もう一度「フォルダを開く」を押してください。');
    } finally {
      setBusy(false);
    }
  };

  const toggleDir = (path: string) => setExpanded((current) => ({ ...current, [path]: !current[path] }));

  const openFile = async (node: WorkspaceFileNode) => {
    const file = workspaceFileAt(node.path);
    if (!file) {
      setError('このファイルは読み込めませんでした。フォルダを開き直してください。');
      return;
    }
    const token = readGuard.next();
    const target = targetToolForFile(node.path, props.activeToolId);
    // The pane numbers this moment in its own arbiter: typing while the read is
    // still running wins, exactly as it did with the in-pane file picker.
    props.onOpenStart(target);
    try {
      const payload = await openedFileFrom(file, node.path);
      // A newer click (or a new folder) happened while this read was running.
      if (!readGuard.current(token)) return;
      setSelectedPath(node.path);
      // WO-UAT-04: this file is the project-context seed (focus) from now on.
      setWorkspaceFocus(node.path);
      props.onOpenFile(target, payload);
      // The drawer overlays the input panel, so it gets out of the way once the
      // file is handed over; the project, the filter and the selection stay.
      props.onCollapse();
    } catch {
      if (!readGuard.current(token)) return;
      setError(`ファイルを読み取れませんでした（${node.name}）。フォルダを開き直してください。`);
    }
  };

  const attachFewShot = async (node: WorkspaceFileNode) => {
    const file = workspaceFileAt(node.path);
    if (!file) return;
    if (isBinaryFile(node.path)) {
      setError('バイナリ文書は Few-shot 例として保存できません。');
      return;
    }
    if (file.size > MAX_ATTACH_BYTES) {
      setError('512KB を超えるファイルは Few-shot 例にできません。');
      return;
    }
    const read = await readSourceFile(file);
    if (read.text === null) {
      setError(read.error);
      return;
    }
    await saveExample({
      toolId: props.activeToolId,
      title: node.name,
      outputFileName: node.name,
      outputText: read.text,
      targetLanguage: languageTagFor(node.name),
      enabled: true,
    });
    props.onFewShotAdded();
    announce(`${node.name} を Few-shot 例に追加しました`);
  };

  const visible = filterWorkspaceTree(workspace.tree, filter);
  const selected = selectedPath ? workspaceEntryAt(selectedPath) ?? null : null;
  const selectedLanguage = selected ? detectLanguage(selected.path, '') : null;
  const canRelabel = Boolean(selected) && !isBinaryFile(selected!.path) && extensionOf(selected!.path) !== 'md';

  const relabel = (language: (typeof OVERRIDE_LANGUAGES)[number]) => {
    if (!selected) return;
    const slash = selected.path.lastIndexOf('/');
    const dir = slash >= 0 ? selected.path.slice(0, slash + 1) : '';
    const nextPath = `${dir}${swapExtension(selected.path.slice(dir.length), OVERRIDE_EXTENSION[language])}`;
    const renamed = renameWorkspaceFile(selected.path, nextPath);
    if (renamed) {
      // The new path needs a new analysis; re-index the open project (the old
      // index was dropped by the rename).
      const projectId = workspaceSnapshot().projectId;
      const revision = workspaceSnapshot().revision;
      const entries = workspaceSnapshot().entries;
      if (projectId) {
        void (async () => {
          try {
            const indexed = await indexWorkspaceProject(entries, null);
            if (!setWorkspaceIndex(indexed.index, { projectId, expectRevision: revision })) return;
            void saveProjectIndex(projectId, indexed.index).catch(() => false);
          } catch {
            /* the file is still openable; the panel reports the missing index */
          }
        })();
      }
    }
    if (!renamed) {
      setError('同じ名前のファイルが既にあるため、言語を変更できませんでした。');
      return;
    }
    setSelectedPath(nextPath);
    announce(`${nextPath.split('/').pop()} に変更しました（開き直すと反映されます）`);
  };

  const renderNodes = (nodes: WorkspaceNode[], depth: number) =>
    nodes.map((node) =>
      node.kind === 'dir' ? (
        <div key={node.path} className="ws-node">
          <button
            type="button"
            className="ws-dir"
            style={{ paddingLeft: 6 + depth * 12 }}
            aria-expanded={Boolean(expanded[node.path] ?? filter.trim())}
            onClick={() => toggleDir(node.path)}
            data-testid="workspace-dir"
            data-path={node.path}
          >
            <span className="ws-caret" aria-hidden="true">
              {expanded[node.path] || filter.trim() ? '▾' : '▸'}
            </span>
            <span className="ws-name">{node.name}</span>
            <span className="ws-count">{node.fileCount}</span>
          </button>
          {expanded[node.path] || filter.trim() ? <div className="ws-children">{renderNodes(node.children, depth + 1)}</div> : null}
        </div>
      ) : (
        <div key={node.path} className={`ws-file-row${node.path === selectedPath ? ' active' : ''}`}>
          <button
            type="button"
            className="ws-file"
            style={{ paddingLeft: 6 + depth * 12 }}
            onClick={() => void openFile(node)}
            title={`${node.path} を開く`}
            data-testid="workspace-file"
            data-path={node.path}
          >
            <span className="ws-name">{node.name}</span>
          </button>
          <button
            type="button"
            className="ws-attach"
            aria-label={`${node.name} を Few-shot 例に追加`}
            title="Few-shot 例に追加"
            onClick={() => void attachFewShot(node)}
            data-testid="workspace-attach"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M20.2 11.6 12.1 19.7a4.6 4.6 0 0 1-6.5-6.5l8.1-8.1a3.1 3.1 0 1 1 4.4 4.4l-8 8a1.6 1.6 0 1 1-2.3-2.3l7.3-7.3" />
            </svg>
          </button>
        </div>
      ),
    );

  return (
    <aside className="ws-rail" aria-label="ワークスペース" data-testid="workspace-rail">
      <div className="ws-head">
        <span className="ws-title">ワークスペース</span>
        <button type="button" className="icon-btn ws-collapse" aria-label="ワークスペースを閉じる" title="ワークスペースを閉じる" onClick={props.onCollapse} data-testid="workspace-collapse">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M15 5 8 12l7 7" />
          </svg>
        </button>
      </div>

      <div className="ws-toolbar">
        <button type="button" className="btn btn-sm btn-primary ws-open" onClick={() => void openFolder()} disabled={busy} data-testid="workspace-open">
          {busy ? '読み込み中…' : 'フォルダを開く'}
        </button>
        <input
          id="workspace-folder-fallback"
          type="file"
          // The directory picker attribute is non-standard but supported by every major browser.
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          multiple
          className="visually-hidden"
          aria-label="フォルダを選択"
          data-testid="workspace-folder-input"
          onChange={(event) => {
            const list = event.target.files;
            event.target.value = '';
            if (!list || !list.length) return;
            const { root, files: entries } = filesFromInput(list);
            adopt(root || 'フォルダ', entries);
          }}
        />
        <label className="btn btn-sm ws-file-open" data-testid="workspace-open-files">
          ファイルを開く
          <input
            type="file"
            multiple
            accept={[CODE_FILE_ACCEPT, DOCX_FILE_ACCEPT, FEW_SHOT_FILE_ACCEPT].join(',')}
            style={{ display: 'none' }}
            onChange={(event) => {
              const list = event.target.files;
              const chosen = [...(list ?? [])];
              event.target.value = '';
              if (!chosen.length) return;
              const { root, files: entries } = filesFromInput(chosen);
              adopt(root || 'ファイル', entries);
            }}
          />
        </label>
      </div>

      <label className="ws-filter">
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="ファイル名で絞り込む"
          aria-label="ファイル名で絞り込む"
          data-testid="workspace-filter"
        />
      </label>

      <div className="ws-tree" data-testid="workspace-tree">
        {workspace.rootName ? (
          <>
            <div className="ws-root" data-testid="workspace-project">
              <span>{workspace.rootName}</span>
              <span>{countWorkspaceFiles(workspace.tree)} ファイル</span>
            </div>
            {visible.length ? renderNodes(visible, 0) : <p className="ws-empty">一致するファイルがありません。</p>}
          </>
        ) : (
          <div className="ws-empty" data-testid="workspace-empty">
            <p>フォルダを開くか、下の「例」からサンプルプロジェクトを読み込むと、ここからファイルを開いたり Few-shot 例に追加したりできます。</p>
            <p className="ws-hint">node_modules · .git · dist · build · .next は自動で除外します。</p>
          </div>
        )}
      </div>

      {selected ? (
        <div className="ws-props" data-testid="workspace-props">
          <div className="ws-props-row">
            <span className="ws-props-label">選択中</span>
            <span className="ws-props-path" title={selected.path}>
              {selected.path}
            </span>
          </div>
          <div className="ws-props-row">
            <label className="ws-props-lang">
              言語
              <select
                value={selectedLanguage ?? 'unknown'}
                onChange={(event) => relabel(event.target.value as (typeof OVERRIDE_LANGUAGES)[number])}
                disabled={!canRelabel}
                aria-label="ファイルの言語"
                data-testid="workspace-language"
              >
                {(selectedLanguage && !(OVERRIDE_LANGUAGES as readonly string[]).includes(selectedLanguage)
                  ? [selectedLanguage]
                  : []
                ).map((value) => (
                  <option key={value} value={value} disabled>
                    {value}（拡張子から自動判定）
                  </option>
                ))}
                {OVERRIDE_LANGUAGES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <span className="muted">{Math.max(1, Math.round(selected.file.size / 1024))} KB</span>
          </div>
        </div>
      ) : null}

      <div className="ws-foot">
        <span>クリックで開く · クリップで Few-shot</span>
        <span>閉じても選択状態は保持</span>
      </div>
      {error ? <p className="ws-error">{error}</p> : null}
      {feedback ? <div className="toast">{feedback}</div> : null}
    </aside>
  );
}
