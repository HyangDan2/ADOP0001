import { useEffect, useRef, useState } from 'react';
import { ENGINE_MODE_SHORT, setEngineMode, useEngineMode } from '../lib/engineMode';
import { connectionSettingsStore, validateConnectionSettings } from '../engine/hybrid/settings';
import { BUILD_COMMIT, BUILD_TIME, BUILD_VERSION, IS_BETA_BUILD } from '../lib/channel';

/**
 * WO-UAT-01 §5 — every status badge consolidated into one dropdown.
 *
 * The closed button keeps the compact essentials (engine mode, gateway state,
 * BETA channel) always visible; an error or an incomplete gateway setup adds a
 * red marker that is never hidden by the closed state. Secret material (the API
 * key) is never read or displayed — only whether the gateway is configured.
 */
export function StatusDropdown(props: { onOpenConnection: () => void }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const engineMode = useEngineMode();
  const [settings, setSettings] = useState(() => connectionSettingsStore.read());

  useEffect(() => {
    if (!open) return;
    // Refresh whenever the panel opens so a save in the connection modal shows up.
    setSettings(connectionSettingsStore.read());
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const validation = validateConnectionSettings(settings);
  const configured = Boolean(settings.baseUrl.trim() && settings.model.trim());
  const issues = validation.messages.length;
  const attention = !configured || !validation.ok;

  return (
    <div className="status-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`status-chip${attention ? ' attn' : ''}`}
        aria-expanded={open}
        aria-label="ステータス"
        title="ステータスを表示"
        onClick={() => setOpen((value) => !value)}
        data-testid="status-dropdown"
        data-state={open ? 'open' : 'closed'}
      >
        <span className="status-dot" data-ok={!attention} aria-hidden="true" />
        <span data-testid="engine-mode-current" data-engine-mode={engineMode}>
          {ENGINE_MODE_SHORT[engineMode]}
        </span>
        <span className="status-gateway">{configured ? 'Gateway 設定済み' : 'Gateway 未設定'}</span>
        {IS_BETA_BUILD ? (
          <span
            className="beta-badge"
            data-testid="beta-badge"
            title={`BETA ビルド · ${BUILD_VERSION} · ${BUILD_COMMIT} · ${BUILD_TIME}`}
          >
            BETA
            <small>
              v{BUILD_VERSION} · {BUILD_COMMIT.slice(0, 7)}
            </small>
          </span>
        ) : null}
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d={open ? 'm6 14 6-6 6 6' : 'm6 10 6 6 6-6'} />
        </svg>
      </button>

      {open ? (
        <div className="status-menu" role="menu" data-testid="status-menu">
          <div className="status-mode" role="group" aria-label="解析モード">
            <button
              type="button"
              className="status-mode-chip"
              aria-pressed={engineMode === 'local'}
              title="Mode A · ローカル解析（完全オフライン）"
              onClick={() => setEngineMode('local')}
              data-testid="engine-mode-a"
            >
              A ローカル
            </button>
            <button
              type="button"
              className="status-mode-chip"
              aria-pressed={engineMode === 'hybrid'}
              title="Mode B · AI ハイブリッド解析（送信は毎回承認）"
              onClick={() => setEngineMode('hybrid')}
              data-testid="engine-mode-b"
            >
              B ハイブリッド
            </button>
          </div>
          <dl>
            <div className="status-row">
              <dt>エンジン</dt>
              <dd data-testid="status-engine">{ENGINE_MODE_SHORT[engineMode]}</dd>
            </div>
            <div className="status-row">
              <dt>Gateway</dt>
              <dd data-testid="status-gateway" data-configured={configured}>
                {configured ? settings.baseUrl : '未設定'}
                {attention ? <span className="status-flag">要確認</span> : null}
              </dd>
            </div>
            <div className="status-row">
              <dt>Model</dt>
              <dd data-testid="status-model">{settings.model.trim() || '未設定'}</dd>
            </div>
            <div className="status-row">
              <dt>検証</dt>
              <dd data-testid="status-validation" data-ok={!attention}>
                {configured && issues === 0 ? '設定は有効' : `${issues > 0 ? `${issues} 件のエラー` : '未設定'}`}
              </dd>
            </div>
            <div className="status-row">
              <dt>成果物</dt>
              <dd data-testid="status-artifacts">この端末に保存（IndexedDB）</dd>
            </div>
            <div className="status-row">
              <dt>チャンネル</dt>
              <dd data-testid="status-channel">{IS_BETA_BUILD ? `BETA · v${BUILD_VERSION}` : `Production · v${BUILD_VERSION}`}</dd>
            </div>
            <div className="status-row">
              <dt>Version</dt>
              <dd data-testid="status-version">
                {BUILD_COMMIT}
                {BUILD_TIME ? <small> · {BUILD_TIME}</small> : null}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            className="btn btn-sm status-conn"
            onClick={() => {
              setOpen(false);
              props.onOpenConnection();
            }}
            data-testid="status-open-connection"
          >
            AI 接続設定を開く
          </button>
        </div>
      ) : null}
    </div>
  );
}
