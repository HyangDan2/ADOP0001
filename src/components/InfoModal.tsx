import { useEffect, useState } from 'react';
import type { ToolMeta } from '../adapters/registry';
import { TOOLS } from '../adapters/registry';
import { PromptPane } from './PromptPane';
import { BUILD_CHANNEL, BUILD_COMMIT, BUILD_TIME, BUILD_VERSION, IS_BETA_BUILD } from '../lib/channel';

export type InfoTab = 'overview' | 'prompt' | 'about';

const TABS: { id: InfoTab; label: string }[] = [
  { id: 'overview', label: '概要' },
  { id: 'prompt', label: 'プロンプト' },
  { id: 'about', label: 'About' },
];

/**
 * WO-UAT-01 §4 — one information modal that consolidates the old hero
 * introduction, the footer details and the prompt / few-shot settings.
 * The prompt tab hosts the unchanged PromptPane, so editing behaviour and
 * stored settings are exactly as they were in the main-screen pane.
 */
export function InfoModal(props: {
  tool: ToolMeta;
  initialTab?: InfoTab;
  fewShotVersion: number;
  onOpenFewShotManager: () => void;
  onFewShotChanged: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<InfoTab>(props.initialTab ?? 'overview');

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') props.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <div className="modal info-modal" role="dialog" aria-modal="true" aria-label="情報" data-testid="help-modal">
        <div className="info-tabs" role="tablist" aria-label="情報のカテゴリ">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`info-tab${tab === item.id ? ' active' : ''}`}
              onClick={() => setTab(item.id)}
              data-testid={`info-tab-${item.id}`}
            >
              {item.label}
            </button>
          ))}
          <button type="button" className="icon-btn modal-close" aria-label="情報を閉じる" onClick={props.onClose} data-testid="info-close">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 5l14 14M19 5 5 19" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {tab === 'overview' ? (
          <div className="modal-body info-overview" role="tabpanel" data-testid="info-overview">
            <h2>
              <span className="jp">青松館</span>
              <span>概要</span>
            </h2>
            <p>
              100% ブラウザ完結。青松館（Aomatsukan）は、このブラウザタブの中だけで動作する6つの開発・文書ツールです。
              ソースコード・文書・スタイルバンドルが端末の外へ出ることはなく、サーバーへの送信も一切ありません。
            </p>

            <h3>{props.tool.japanese} — {props.tool.label}</h3>
            <p>{props.tool.longDescription}</p>
            <ul>
              {props.tool.adapter.capabilities.map((capability) => (
                <li key={capability}>{capability}</li>
              ))}
            </ul>

            <h3>操作のしかた</h3>
            <ul>
              <li>上部バーのツール名、または <code>⋮</code> メニューでツールを切り替えます。各ツールには固有のアドレスがあります（<code>#/shiori</code>、<code>#/yayoi</code>、<code>#/kozue</code>、<code>#/haruhi</code>、<code>#/kotoha</code>、<code>#/takane</code>）。</li>
              <li>左上のボタンでワークスペース（ファイルツリー・成果物・プロジェクト分析）を開閉します。選択状態は閉じても保持されます。</li>
              <li>コードを貼り付けるか、ファイルをドロップするか、サンプルのボタンを押して開始します。ファイルがブラウザの外へ出ることはありません。</li>
              <li>ヘッダーのステータスで、エンジン・Gateway・モデル・チャンネル・バージョンを確認できます。</li>
              <li><code>?</code> または <code>Ctrl</code>／<code>Cmd</code> + <code>K</code> でこの画面を開き、<code>Esc</code> で閉じます。</li>
            </ul>

            <h3>ワークスペース（PC・1024px 以上）</h3>
            <ul>
              <li>左上のボタンでワークスペースを開くと、フォルダ内のファイルをツリーで一覧できます。<code>node_modules</code>、<code>.git</code>、<code>dist</code>、<code>build</code>、<code>.next</code> は自動で除外します。</li>
              <li>ファイル名で絞り込み、ファイルをクリックすると、種類に応じて入力側のパネルへ読み込みます。コードは選択中のコードツール、仕様書（<code>.md</code>／<code>.txt</code>）は貴音、<code>.docx</code> は琴葉が受け取ります。</li>
              <li>ツリーのクリップ・アイコンで、そのファイルをそのまま Few-shot 例に追加できます。</li>
            </ul>

            <h3>プロンプト · Few-shot例</h3>
            <ul>
              <li>この画面の「プロンプト」タブで、このツールへの追加指示と Few-shot 例を管理します。指示はこの端末に保存されます。</li>
              <li>入力ファイルと出力ファイルを1組にして保存するか、出力だけの参照例として保存できます。トークン数は概算で表示します。</li>
              <li>「プロンプト合成プレビュー」では、オプションBで送信される組み立て（システム指示 → 追加指示 → 有効な例 → 対象ソース）を確認できます。現在は<strong>ローカル保存のみ・送信なし</strong>です。</li>
              <li>例の一式は <code>.fewshot.json</code> として書き出し・読み込みできます。</li>
            </ul>

            <h3>エクスポート</h3>
            <ul>
              <li>各ツールの出力欄にある「エクスポート」から、ファイル名を確かめて必要な形式を書き出せます。コピーもそこにまとまっています。</li>
              <li>貴音は Python・C・C++・MCU の4言語を、その場で生成して書き出せます（MCU は <code>&lt;stdint.h&gt;</code> の固定幅整数と <code>MCU_ERR_*</code> 状態コードを使います）。</li>
            </ul>

            <h3>6つのツール</h3>
            <ul>
              {TOOLS.map((item) => (
                <li key={item.id}>
                  <strong>{item.japanese}</strong>（{item.label}）: {item.tagline}
                </li>
              ))}
            </ul>

            <h3>プライバシー</h3>
            <p>
              オプションAのエンジンは、同じ入力からは常に同じ結果を返すローカル処理です。琴葉はスタイルバンドルをこのブラウザの
              IndexedDB に保持し、必要なら <code>.kotoha.json</code> として書き出すこともできます。
              Few-shot 例とプロンプトの追加指示もこのブラウザにだけ保存され、オプションAでは送信しません。
              将来のハイブリッド AI モード（オプションB）はリクエストごとの明示的な同意を前提とし、有効な例だけを秘匿情報の伏字とトークン上限つきで送信します。
              詳しくは <code>ARCHITECTURE.md</code> に記載しています。
            </p>
          </div>
        ) : null}

        {tab === 'prompt' ? (
          <div className="modal-body info-prompt" role="tabpanel" data-testid="info-prompt">
            <PromptPane
              tool={props.tool}
              version={props.fewShotVersion}
              onOpenManager={props.onOpenFewShotManager}
              onChanged={props.onFewShotChanged}
            />
          </div>
        ) : null}

        {tab === 'about' ? (
          <div className="modal-body info-about" role="tabpanel" data-testid="info-about">
            <h2>
              <span className="jp">青松館</span>
              <span>About</span>
            </h2>
            <dl className="about-list">
              <div>
                <dt>バージョン</dt>
                <dd data-testid="about-version">v{BUILD_VERSION}</dd>
              </div>
              <div>
                <dt>チャンネル</dt>
                <dd data-testid="about-channel">{IS_BETA_BUILD ? `BETA（${BUILD_CHANNEL}）` : 'Production'}</dd>
              </div>
              <div>
                <dt>Commit</dt>
                <dd data-testid="about-commit">{BUILD_COMMIT}</dd>
              </div>
              <div>
                <dt>ビルド時刻</dt>
                <dd>{BUILD_TIME || '不明'}</dd>
              </div>
              <div>
                <dt>ライセンス</dt>
                <dd>MIT License · © 2026 HyangDan2 (HD2Lab)</dd>
              </div>
            </dl>
            <p>
              100% ブラウザ完結の6-in-1スイート。ソースコード・文書・スタイルバンドルが端末の外へ出ることはなく、
              サーバーへの送信も一切ありません（オプションBの明示承認送信を除く）。
            </p>
            <ul>
              <li>
                <a href="https://hyangdan2.github.io/" target="_blank" rel="noreferrer">HD2Lab Web-HQ</a>
              </li>
              <li>
                <a href="https://hyangdan2.github.io/ApplicationHub/" target="_blank" rel="noreferrer">ApplicationHub</a>
              </li>
              <li>
                <a href="https://github.com/HyangDan2/ADOP0001" target="_blank" rel="noreferrer">GitHub リポジトリ</a>
              </li>
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
