import { useState } from 'react';
import {
  connectionSettingsStore,
  normalizeConnectionSettings,
  sessionApiKey,
  testConnection,
  validateConnectionSettings,
  type ConnectionField,
  type ConnectionSettings,
  type ConnectionTestResult,
} from '../engine/hybrid/settings';
import {
  embeddingSettingsStore,
  sessionEmbeddingApiKey,
  testEmbeddingConnection,
  validateEmbeddingSettings,
  type EmbeddingSettings,
} from '../engine/hybrid/embedding';

/**
 * WO-UAT-04 §3 — AI connection settings, simplified.
 *
 * Two independent cards, each with the same three fields:
 *
 *   LLM        Base URL · Model · API key
 *   Embedding  Base URL · Model · API key
 *
 * Ten generation controls that used to live here are gone (temperature, context
 * window, input/output limits, few-shot budget, provider-profile editor, request
 * timeout, streaming, structured output, prompt strategy, redaction-policy
 * editor). Their old stored values are not applied to any request — the fixed
 * request policy in `settings.ts` is what the body uses — so removing the
 * controls cannot silently change what a provider receives from an older value.
 *
 * The key fields are the only secrets: they start empty, are masked by default,
 * can be revealed for the length of one look, and are cleared with one button.
 * Each is held in this tab's memory, separately, and the panel says so.
 */

interface Props {
  onClose: () => void;
  onSaved?: (settings: ConnectionSettings) => void;
}

export function ConnectionSettingsModal({ onClose, onSaved }: Props) {
  const [settings, setSettings] = useState<ConnectionSettings>(() => connectionSettingsStore.read());
  const [apiKey, setApiKey] = useState<string>(() => sessionApiKey.get() ?? '');
  const [revealKey, setRevealKey] = useState(false);
  const [saveState, setSaveState] = useState<{ ok: boolean; message: string } | null>(null);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [testing, setTesting] = useState(false);

  const [embedding, setEmbedding] = useState<EmbeddingSettings>(() => embeddingSettingsStore.read());
  const [embeddingKey, setEmbeddingKey] = useState<string>(() => sessionEmbeddingApiKey.get() ?? '');
  const [revealEmbeddingKey, setRevealEmbeddingKey] = useState(false);
  const [embeddingState, setEmbeddingState] = useState<{ ok: boolean; message: string } | null>(null);
  const [embeddingTest, setEmbeddingTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [embeddingTesting, setEmbeddingTesting] = useState(false);

  const validation = validateConnectionSettings(settings);
  const embeddingValidation = validateEmbeddingSettings(embedding);

  const patch = <K extends ConnectionField>(field: K, value: ConnectionSettings[K]) => {
    setSettings((current) => ({ ...current, [field]: value }));
    setSaveState(null);
    setTestResult(null);
  };

  const save = () => {
    if (!validation.ok) {
      setSaveState({ ok: false, message: '入力を確認してください。' });
      return;
    }
    sessionApiKey.set(apiKey);
    const written = connectionSettingsStore.write(settings);
    const next = normalizeConnectionSettings(settings);
    setSaveState(
      written.ok
        ? { ok: true, message: '接続設定を保存しました。API キーはこのタブのメモリにのみ保持しています。' }
        : { ok: false, message: written.error ?? '保存できませんでした。' },
    );
    if (written.ok) onSaved?.(next);
  };

  const saveEmbedding = () => {
    if (!embeddingValidation.ok) {
      setEmbeddingState({ ok: false, message: '入力を確認してください。' });
      return;
    }
    sessionEmbeddingApiKey.set(embeddingKey);
    const written = embeddingSettingsStore.write(embedding);
    setEmbeddingState(
      written.ok
        ? { ok: true, message: 'Embedding 設定を保存しました。API キーはこのタブのメモリにのみ保持しています。' }
        : { ok: false, message: written.error ?? '保存できませんでした。' },
    );
  };

  const clearKey = () => {
    sessionApiKey.clear();
    setApiKey('');
    setRevealKey(false);
    setSaveState({ ok: true, message: 'API キーをこのタブのメモリから消去しました。' });
  };

  const clearEmbeddingKey = () => {
    sessionEmbeddingApiKey.clear();
    setEmbeddingKey('');
    setRevealEmbeddingKey(false);
    setEmbeddingState({ ok: true, message: 'Embedding の API キーをこのタブのメモリから消去しました。' });
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testConnection({ settings, apiKey: apiKey.trim() ? apiKey : null });
      setTestResult(result);
    } finally {
      setTesting(false);
    }
  };

  const runEmbeddingTest = async () => {
    setEmbeddingTesting(true);
    setEmbeddingTest(null);
    try {
      const result = await testEmbeddingConnection({ settings: embedding, apiKey: embeddingKey.trim() ? embeddingKey : null });
      setEmbeddingTest(result);
    } finally {
      setEmbeddingTesting(false);
    }
  };

  const fieldError = (field: ConnectionField) => validation.fields[field];

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal connection-modal"
        role="dialog"
        aria-modal="true"
        aria-label="AI 接続設定"
        data-testid="connection-modal"
      >
        <button type="button" className="icon-btn modal-close" aria-label="接続設定を閉じる" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 5l14 14M19 5 5 19" strokeLinecap="round" />
          </svg>
        </button>
        <h2>
          <span className="jp">接続</span>
          <span>AI 接続設定</span>
        </h2>
        <p className="connection-lead">
          OpenAI 互換のエンドポイントを指定します。LLM と Embedding は独立した設定です。オプション A（ローカル静的解析）はこの設定に関係なく、これまでどおり完全にオフラインで動作します。送信は、リクエストごとの確認画面で承認したときだけ行われます。
        </p>

        <h3>LLM（チャット）</h3>
        <div className="connection-grid">
          <label className="connection-field">
            <span>Base URL</span>
            <input
              type="url"
              value={settings.baseUrl}
              placeholder="https://api.example.com/v1"
              spellCheck={false}
              autoComplete="off"
              data-testid="connection-base-url"
              aria-invalid={Boolean(fieldError('baseUrl'))}
              onChange={(event) => patch('baseUrl', event.target.value)}
            />
            <small>https のみ（localhost は http 可）。<code>/chat/completions</code> は自動で付きます。</small>
            {fieldError('baseUrl') ? <em className="field-error">{fieldError('baseUrl')}</em> : null}
          </label>

          <label className="connection-field">
            <span>モデル ID</span>
            <input
              type="text"
              value={settings.model}
              placeholder="gpt-4o-mini"
              spellCheck={false}
              autoComplete="off"
              data-testid="connection-model"
              aria-invalid={Boolean(fieldError('model'))}
              onChange={(event) => patch('model', event.target.value)}
            />
            <small>プロバイダのモデル名をそのまま入力します。</small>
            {fieldError('model') ? <em className="field-error">{fieldError('model')}</em> : null}
          </label>

          <div className="connection-field connection-key">
            <span>API キー</span>
            <div className="connection-key-row">
              <input
                type={revealKey ? 'text' : 'password'}
                value={apiKey}
                placeholder="sk-…"
                spellCheck={false}
                autoComplete="off"
                data-testid="connection-api-key"
                onChange={(event) => {
                  setApiKey(event.target.value);
                  setSaveState(null);
                  setTestResult(null);
                }}
              />
              <button type="button" className="btn btn-sm" onClick={() => setRevealKey((value) => !value)} data-testid="connection-key-reveal">
                {revealKey ? '隠す' : '表示'}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={clearKey} data-testid="connection-key-clear">
                クリア
              </button>
            </div>
            <small data-testid="connection-key-note">
              このタブのメモリにのみ保持し、保存・書き出し・ログ出力は行いません。再読み込みすると消えます。
            </small>
          </div>
        </div>

        <div className="connection-test-row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void runTest()}
            disabled={testing || !apiKey.trim()}
            data-testid="connection-test"
          >
            {testing ? '確認中…' : '接続テスト'}
          </button>
          <span className="connection-test-note">最小のメッセージだけを送信します。ソースや例は含まれません。</span>
        </div>

        {testResult ? (
          <p
            className={`connection-status ${testResult.ok ? 'ok' : 'err'}`}
            role="status"
            data-testid="connection-status"
            data-state={testResult.ok ? 'ok' : 'error'}
          >
            {testResult.ok ? '接続OK' : `接続できません${testResult.status ? `（HTTP ${testResult.status}）` : ''}`}
            {' · '}
            応答 {testResult.latencyMs.toLocaleString('ja-JP')} ms
            {' · '}
            {testResult.message}
          </p>
        ) : null}

        {!validation.ok ? (
          <p className="connection-status err" role="alert" data-testid="connection-validation">
            {validation.messages.join(' ')}
          </p>
        ) : null}

        <h3>Embedding（意味検索）</h3>
        <p className="connection-lead">
          プロジェクトの意味検索にだけ使います。未設定でも、シンボル・依存によるローカル検索で動作します。送信は、プロジェクト画面で対象を確認して承認したときだけ行われます。
        </p>
        <div className="connection-grid">
          <label className="connection-field">
            <span>Base URL</span>
            <input
              type="url"
              value={embedding.baseUrl}
              placeholder="https://api.example.com/v1"
              spellCheck={false}
              autoComplete="off"
              data-testid="embedding-base-url"
              aria-invalid={Boolean(embeddingValidation.fields.baseUrl)}
              onChange={(event) => {
                setEmbedding({ ...embedding, baseUrl: event.target.value });
                setEmbeddingState(null);
                setEmbeddingTest(null);
              }}
            />
            <small>https のみ（localhost は http 可）。<code>/embeddings</code> は自動で付きます。</small>
            {embeddingValidation.fields.baseUrl ? <em className="field-error">{embeddingValidation.fields.baseUrl}</em> : null}
          </label>

          <label className="connection-field">
            <span>モデル ID</span>
            <input
              type="text"
              value={embedding.model}
              placeholder="text-embedding-3-small"
              spellCheck={false}
              autoComplete="off"
              data-testid="embedding-model"
              aria-invalid={Boolean(embeddingValidation.fields.model)}
              onChange={(event) => {
                setEmbedding({ ...embedding, model: event.target.value });
                setEmbeddingState(null);
                setEmbeddingTest(null);
              }}
            />
            <small>プロバイダの埋め込みモデル名をそのまま入力します。</small>
            {embeddingValidation.fields.model ? <em className="field-error">{embeddingValidation.fields.model}</em> : null}
          </label>

          <div className="connection-field connection-key">
            <span>API キー</span>
            <div className="connection-key-row">
              <input
                type={revealEmbeddingKey ? 'text' : 'password'}
                value={embeddingKey}
                placeholder="sk-…"
                spellCheck={false}
                autoComplete="off"
                data-testid="embedding-api-key"
                onChange={(event) => {
                  setEmbeddingKey(event.target.value);
                  setEmbeddingState(null);
                  setEmbeddingTest(null);
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setRevealEmbeddingKey((value) => !value)}
                data-testid="embedding-key-reveal"
              >
                {revealEmbeddingKey ? '隠す' : '表示'}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={clearEmbeddingKey} data-testid="embedding-key-clear">
                クリア
              </button>
            </div>
            <small data-testid="embedding-key-note">
              LLM とは別に、このタブのメモリにのみ保持します。保存・書き出し・ログ出力は行いません。
            </small>
          </div>
        </div>

        <div className="connection-test-row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void runEmbeddingTest()}
            disabled={embeddingTesting || !embeddingKey.trim()}
            data-testid="embedding-test"
          >
            {embeddingTesting ? '確認中…' : 'Embedding 接続テスト'}
          </button>
          <span className="connection-test-note">短い文字列 1 件だけを送信します。ソースは含まれません。</span>
        </div>

        {embeddingTest ? (
          <p
            className={`connection-status ${embeddingTest.ok ? 'ok' : 'err'}`}
            role="status"
            data-testid="embedding-status"
            data-state={embeddingTest.ok ? 'ok' : 'error'}
          >
            {embeddingTest.message}
          </p>
        ) : null}

        {!embeddingValidation.ok ? (
          <p className="connection-status err" role="alert" data-testid="embedding-validation">
            {embeddingValidation.messages.join(' ')}
          </p>
        ) : null}

        <div className="connection-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} data-testid="connection-close">
            閉じる
          </button>
          <button type="button" className="btn btn-sm" onClick={saveEmbedding} data-testid="embedding-save">
            Embedding を保存
          </button>
          <button type="button" className="btn btn-primary" onClick={save} data-testid="connection-save">
            保存
          </button>
        </div>

        {saveState ? (
          <p className={saveState.ok ? 'connection-status ok' : 'connection-status err'} role="status" data-testid="connection-save-state">
            {saveState.message}
          </p>
        ) : null}
        {embeddingState ? (
          <p className={embeddingState.ok ? 'connection-status ok' : 'connection-status err'} role="status" data-testid="embedding-save-state">
            {embeddingState.message}
          </p>
        ) : null}

        <p className="connection-footnote">
          固定の送信ポリシー: Temperature 0.2 · 出力上限 4,096 tokens（モデル上限でクランプ）· ストリーミング。これらは画面から変更しません。
        </p>
      </div>
    </div>
  );
}
