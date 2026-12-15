import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Emblem } from './components/Emblem';
import { InfoModal, type InfoTab } from './components/InfoModal';
import { FewShotModal } from './components/FewShotModal';
import { PromptModal } from './components/PromptModal';
import { ShellActionsContext } from './lib/shellActions';
import { WorkspaceDrawer } from './components/WorkspaceDrawer';
import { SampleProjectModal } from './components/SampleProjectModal';
import { ModeSelectModal } from './components/ModeSelectModal';
import { StatusDropdown } from './components/StatusDropdown';
import { ConnectionSettingsModal } from './components/ConnectionSettingsModal';
import { TOOLS, toolFromHash, type ToolMeta } from './adapters/registry';
import type { ToolId } from './adapters/types';
import { publishClearInput, publishOpenedFile, publishOpenStart, type OpenedFile } from './lib/fileBus';
import { readShioriRecord, shioriRecordFile } from './lib/shioriHandoff';
import type { LoadSampleResult } from './lib/sampleLoader';
import type { SampleProject } from './lib/sampleProjects';
import { activeExampleCounts } from './lib/fewShotStore';
import { resetAllDrafts } from './lib/drafts';
import { ShioriTool } from './tools/shiori/ShioriTool';
import { YayoiTool } from './tools/yayoi/YayoiTool';
import { KozueTool } from './tools/kozue/KozueTool';
import { HaruhiTool } from './tools/haruhi/HaruhiTool';
import { KotohaTool } from './tools/kotoha/KotohaTool';
import { clearKotohaDocument } from './tools/kotoha';
import { clearEngineCache } from './engine/core/runner';
import { TakaneTool } from './tools/takane/TakaneTool';
import { ArtifactWorkspace } from './components/artifacts/ArtifactWorkspace';
import { ProjectIntelligencePanel } from './components/project/ProjectIntelligencePanel';
import { storageKey } from './lib/channel';
import { enabled, product } from './product';
import { shellText } from './i18n';

type Theme = 'dark' | 'light';
const THEME_KEY = storageKey('adop0001.theme');
const DRAWER_KEY = storageKey('adop0001.workspace.drawer');

const ZERO_COUNTS: Record<ToolId, number> = { shiori: 0, yayoi: 0, kozue: 0, haruhi: 0, kotoha: 0, takane: 0 };

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* storage unavailable */
  }
  return 'dark';
}

/** WO-UAT-01 §3: the drawer starts closed on first entry. */
function initialDrawer(): boolean {
  try {
    // Below the desktop breakpoint the drawer is an overlay, so a state restored
    // from a wider window would cover the panes until it is dismissed.
    if (window.innerWidth < 1024) return false;
    return localStorage.getItem(DRAWER_KEY) === 'open';
  } catch {
    /* storage unavailable */
  }
  return false;
}

export default function App() {
  // ADOP-WO-0002 B04: brand and UI copy come from the active product profile.
  const brand = product().brand;
  const [tool, setTool] = useState<ToolMeta>(() => toolFromHash(window.location.hash));
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoTab, setInfoTab] = useState<InfoTab>('overview');
  const [fewShotOpen, setFewShotOpen] = useState(false);
  /** WO-UAT-02 §5: which tool's prompt settings are open, `null` when closed. */
  const [promptTool, setPromptTool] = useState<ToolId | null>(null);
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [artifactWorkspaceOpen, setArtifactWorkspaceOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(initialDrawer);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [shioriLatestAvailable, setShioriLatestAvailable] = useState(false);
  const [counts, setCounts] = useState<Record<ToolId, number>>(ZERO_COUNTS);
  const [fewShotVersion, setFewShotVersion] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [sampleNotice, setSampleNotice] = useState<string | null>(null);

  const [resetBusy, setResetBusy] = useState(false);
  /** Bumped after an explicit draft reset so the open tool re-reads empty storage. */
  const [draftEpoch, setDraftEpoch] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const refreshCounts = useCallback(() => {
    setFewShotVersion((value) => value + 1);
    void activeExampleCounts().then((next) => setCounts(next));
  }, []);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);

  useEffect(() => {
    const root = document.documentElement;
    let release = 0;
    if (root.dataset.theme !== theme) {
      // Swap the palette in one paint. Left to the CSS transitions, the button
      // and icon fills would still be the light theme's near-white for one to
      // two frames while their ink is already the dark theme's near-white, so
      // the labels vanish (QA-002 dark-mode capture, 2026-11-23).
      root.dataset.themeSwitch = 'instant';
      root.dataset.theme = theme;
      release = window.setTimeout(() => {
        delete root.dataset.themeSwitch;
      }, 60);
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage unavailable */
    }
    return () => {
      window.clearTimeout(release);
      delete root.dataset.themeSwitch;
    };
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAWER_KEY, drawerOpen ? 'open' : 'closed');
    } catch {
      /* storage unavailable */
    }
  }, [drawerOpen]);

  useEffect(() => {
    const onHash = () => setTool(toolFromHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    if (!window.location.hash) window.location.replace(`${window.location.pathname}#/shiori`);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    // The drawer's 枝織 entry is only worded as available when a record exists.
    if (drawerOpen) setShioriLatestAvailable(Boolean(readShioriRecord()));
  }, [drawerOpen, tool.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setInfoOpen(false);
        setFewShotOpen(false);
        setPromptTool(null);
        setConnectionOpen(false);
        setArtifactWorkspaceOpen(false);
        setProjectOpen(false);
        setSampleOpen(false);
        setModeOpen(false);
      }
      if (event.key === '?' && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
        setInfoTab('overview');
        setInfoOpen((open) => !open);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setInfoTab('overview');
        setInfoOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const body = useMemo(() => {
    switch (tool.id) {
      case 'shiori':
        return <ShioriTool />;
      case 'yayoi':
        return <YayoiTool />;
      case 'kozue':
        return <KozueTool />;
      case 'haruhi':
        return <HaruhiTool />;
      case 'kotoha':
        return <KotohaTool />;
      case 'takane':
        return <TakaneTool />;
      default:
        return <ShioriTool />;
    }
  }, [tool.id]);

  const go = (id: string) => {
    window.location.hash = `#/${id}`;
    setTool(toolFromHash(`#/${id}`));
    setMenuOpen(false);
  };

  const resetDrafts = async () => {
    if (resetBusy) return;
    setResetBusy(true);
    setResetError(null);
    try {
      const kotohaReset = await clearKotohaDocument();
      if (!kotohaReset.ok) {
        setResetError('Kotoha のメモリ上の文書は破棄しましたが、保存領域の削除を確認できませんでした。他の下書きは変更していません。再試行してください。');
        return;
      }
      const resetAll = await resetAllDrafts(TOOLS.map((item) => item.id));
      // Remount after the global epoch advances so partial failures retain working autosaves.
      setDraftEpoch((value) => value + 1);
      if (!resetAll.ok) {
        setResetError(`Kotoha 文書は削除済みです。${resetAll.error ?? '下書きの一部を削除できませんでした。'}`);
        return;
      }
      clearEngineCache();
      setMenuOpen(false);
      // Remounting is not enough: a tool that still holds its document in memory
      // re-saves it on unmount, so "init" could keep showing the old file. A hard
      // reload starts every tool from the cleared store; the hash keeps the tool.
      window.location.reload();
    } finally {
      setResetBusy(false);
    }
  };

  const openFromWorkspace = (targetTool: ToolId, payload: OpenedFile) => {
    if (targetTool !== tool.id) go(targetTool);
    publishOpenedFile(targetTool, payload);
  };

  /** WO-UAT-03 §5: the 枝織 → 貴音 hand-off lives in the drawer now. */
  const openShioriLatest = () => {
    const record = readShioriRecord();
    if (!record) {
      setDrawerOpen(true);
      return;
    }
    openFromWorkspace('takane', shioriRecordFile(record));
    setDrawerOpen(false);
  };

  const sampleLoaded = (result: LoadSampleResult, project: SampleProject) => {
    setSampleOpen(false);
    setDrawerOpen(true);
    setSampleNotice(
      shellText('sampleLoaded', {
        root: project.root,
        files: result.files,
        indexed: result.indexedFiles,
        symbols: result.symbols,
      }),
    );
  };

  const openInfo = (tab: InfoTab) => {
    setInfoTab(tab);
    setInfoOpen(true);
  };

  const shellActions = useMemo(() => ({ openPrompt: (id: ToolId) => setPromptTool(id) }), []);
  const promptMeta = promptTool ? TOOLS.find((item) => item.id === promptTool) : undefined;

  return (
    <div className={`app-shell ${drawerOpen ? 'drawer-open' : 'drawer-closed'}`}>
      <header className="topbar">
        <button
          type="button"
          className="icon-btn drawer-toggle"
          aria-pressed={drawerOpen}
          aria-label={drawerOpen ? shellText('drawerClose') : shellText('drawerOpen')}
          title={drawerOpen ? shellText('drawerClose') : shellText('drawerOpen')}
          onClick={() => setDrawerOpen((open) => !open)}
          data-testid="workspace-toggle"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M9 5v14" />
          </svg>
        </button>
        <a
          className="brand"
          href="#/shiori"
          onClick={() => go('shiori')}
          aria-label={shellText('brandHome', { displayName: brand.displayName })}
        >
          <span style={{ color: 'var(--accent)' }}>
            <Emblem size={24} />
          </span>
          <span className="brand-title">
            <b>{brand.displayName}</b>
          </span>
        </a>
        {/* WO-UAT-04 §2: one mode button next to the brand replaces the six-chip
            switcher; choosing a mode opens the six-entry modal. */}
        <button
          type="button"
          className="mode-button"
          aria-haspopup="dialog"
          aria-expanded={modeOpen}
          aria-label={shellText('modeAria', { japanese: tool.japanese, label: tool.label })}
          title={shellText('modeTitle')}
          onClick={() => setModeOpen(true)}
          data-testid="mode-button"
          data-tool={tool.id}
        >
          <span className="jp">{tool.japanese}</span>
          <span className="mode-button-label">{tool.label}</span>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="m6 10 6 6 6-6" />
          </svg>
        </button>
        <div className="topbar-actions">
          <StatusDropdown onOpenConnection={() => setConnectionOpen(true)} />
          <div className="menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="icon-btn"
              aria-label={shellText('menuOpen')}
              aria-expanded={menuOpen}
              title={shellText('menuTitle')}
              onClick={() => {
                setResetError(null);
                setMenuOpen((open) => !open);
              }}
              data-testid="kebab-button"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="5" r="1.7" />
                <circle cx="12" cy="12" r="1.7" />
                <circle cx="12" cy="19" r="1.7" />
              </svg>
            </button>
            {menuOpen ? (
              <div className="menu" role="menu" data-testid="kebab-menu">
                <div className="menu-group">表示</div>
                <div className="menu-row">
                  <span className="menu-jp">テーマ</span>
                  <span>{theme === 'dark' ? 'Deep Cedar' : 'Mist Pine'}</span>
                  <button
                    type="button"
                    className="theme-switch"
                    role="switch"
                    aria-checked={theme === 'light'}
                    aria-label={theme === 'dark' ? shellText('themeToLight') : shellText('themeToDark')}
                    title={theme === 'dark' ? shellText('themeToLight') : shellText('themeToDark')}
                    onClick={() => {
                      setMenuOpen(false);
                      setTheme(theme === 'dark' ? 'light' : 'dark');
                    }}
                    data-testid="theme-toggle"
                  >
                    <svg className="theme-switch-icon moon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                      <path d="M20 14.2A8.4 8.4 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2Z" />
                    </svg>
                    <svg className="theme-switch-icon sun" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="4.2" />
                      <path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4 17 7M7 17l-1.6 1.6" />
                    </svg>
                    <span className="theme-switch-knob" aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setFewShotOpen(true);
                  }}
                  data-testid="fewshot-button"
                >
                  <span className="menu-jp">Few-shot例</span>
                  <span>
                    Few-shot 管理 <span data-testid="fewshot-count">({counts[tool.id] ?? 0})</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    openInfo('overview');
                  }}
                  data-testid="help-button"
                >
                  <span className="menu-jp">情報</span>
                  <span>概要 · About</span>
                </button>
                <div className="menu-sep" />
                <div className="menu-group">AI</div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setConnectionOpen(true);
                  }}
                  data-testid="connection-settings"
                >
                  <span className="menu-jp">接続</span>
                  <span>AI 接続設定</span>
                </button>
                <div className="menu-sep" />
                {/* WO-UAT-02 §1: the artifact workspace and project analysis are reachable
                    from the drawer only, so the menu no longer duplicates those entries. */}
                <div className="menu-group">作業データ</div>
                {/* WO-UAT-03 §6: clearing is still an edit — it just lives in the
                    app menu now that the source header keeps only the prompt button. */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    publishClearInput(tool.id);
                  }}
                  data-testid="clear-input"
                >
                  <span className="menu-jp">クリア</span>
                  <span>このツールの入力をクリア</span>
                </button>
                <button type="button" role="menuitem" onClick={() => void resetDrafts()} disabled={resetBusy} data-testid="reset-drafts">
                  <span className="menu-jp">初期化</span>
                  <span>{resetBusy ? '初期化しています…' : resetError ? '下書きの破棄を再試行' : '下書きをすべて破棄'}</span>
                </button>
                {resetError ? (
                  <p className="menu-error" role="alert" data-testid="reset-error">
                    {resetError}
                  </p>
                ) : null}
                <div className="menu-sep" />
                <div className="menu-group">HD2Lab</div>
                <a href="https://hyangdan2.github.io/" role="menuitem" target="_blank" rel="noreferrer">
                  <span className="menu-jp">HQ</span>
                  <span>HD2Lab Web-HQ</span>
                </a>
                <a
                  href="https://hyangdan2.github.io/ApplicationHub/"
                  role="menuitem"
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="menu-jp">Hub</span>
                  <span>ApplicationHub</span>
                </a>
                <div className="menu-sep" />
                <a href="https://github.com/HyangDan2/ADOP0001" role="menuitem" target="_blank" rel="noreferrer">
                  <span className="menu-jp">GitHub</span>
                  <span>GitHub リポジトリ</span>
                </a>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="app-body">
        <WorkspaceDrawer
          open={drawerOpen}
          activeToolId={tool.id}
          onOpenFile={openFromWorkspace}
          onOpenStart={publishOpenStart}
          onFewShotAdded={refreshCounts}
          onClose={() => setDrawerOpen(false)}
          onOpenSamples={() => setSampleOpen(true)}
          onOpenArtifacts={() => setArtifactWorkspaceOpen(true)}
          onOpenProject={() => setProjectOpen(true)}
          onOpenShioriLatest={openShioriLatest}
          shioriLatestAvailable={shioriLatestAvailable}
        />

        <main className="workspace" key={`${tool.id}:${draftEpoch}`}>
          <ShellActionsContext.Provider value={shellActions}>{body}</ShellActionsContext.Provider>
        </main>
      </div>

      {infoOpen ? (
        <InfoModal tool={tool} initialTab={infoTab} onClose={() => setInfoOpen(false)} />
      ) : null}
      {promptMeta ? (
        <PromptModal
          tool={promptMeta}
          fewShotVersion={fewShotVersion}
          onOpenFewShotManager={() => setFewShotOpen(true)}
          onFewShotChanged={refreshCounts}
          onClose={() => setPromptTool(null)}
        />
      ) : null}
      {fewShotOpen ? (
        <FewShotModal tool={tool} onClose={() => setFewShotOpen(false)} onChanged={refreshCounts} />
      ) : null}
      {/* B04: a capability a profile switches off is not rendered at all — the shared
          component is the only implementation, so hiding it is the whole policy. */}
      {connectionOpen && enabled('hybridAi') ? <ConnectionSettingsModal onClose={() => setConnectionOpen(false)} /> : null}
      <ModeSelectModal
        open={modeOpen}
        current={tool.id}
        onSelect={(id) => {
          go(id);
          setModeOpen(false);
        }}
        onClose={() => setModeOpen(false)}
      />
      {enabled('artifactWorkspace') ? (
        <ArtifactWorkspace open={artifactWorkspaceOpen} onClose={() => setArtifactWorkspaceOpen(false)} />
      ) : null}
      {enabled('projectIntelligence') ? (
        <ProjectIntelligencePanel open={projectOpen} onClose={() => setProjectOpen(false)} />
      ) : null}
      <SampleProjectModal
        open={sampleOpen}
        activeToolId={tool.id}
        onClose={() => setSampleOpen(false)}
        onLoaded={sampleLoaded}
      />
      {sampleNotice ? (
        <div className="toast toast-wide" role="status" data-testid="sample-notice">
          {sampleNotice}
          <button type="button" className="btn btn-sm" onClick={() => setSampleNotice(null)}>
            {shellText('close')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
