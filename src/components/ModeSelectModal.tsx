import type { ToolId } from '../adapters/types';
import { TOOLS } from '../adapters/registry';

/**
 * WO-UAT-04 §2 — the mode (tool) selection modal.
 *
 * The header no longer shows six tool chips, and the kebab menu no longer
 * repeats the same list. One button next to the brand title names the mode that
 * is active; pressing it shows this modal, and choosing a mode routes to it
 * immediately. The registry is the only source of the six entries, so a tool
 * added there appears here with no second list to maintain.
 *
 * Switching keeps everything that belongs to a tool: its draft (APP-001), its
 * file name, its options and its few-shot selection are stored per tool and are
 * re-read when the tool mounts. The modal only navigates; it never clears state.
 */
export function ModeSelectModal(props: {
  open: boolean;
  current: ToolId;
  onSelect: (id: ToolId) => void;
  onClose: () => void;
}) {
  if (!props.open) return null;
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <div
        className="modal mode-modal"
        role="dialog"
        aria-modal="true"
        aria-label="ツール（モード）を選択"
        data-testid="mode-modal"
      >
        <button type="button" className="icon-btn modal-close" aria-label="モード選択を閉じる" onClick={props.onClose} data-testid="mode-close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 5l14 14M19 5 5 19" strokeLinecap="round" />
          </svg>
        </button>
        <h2>
          <span className="jp">モード</span>
          <span>ツールを選択</span>
        </h2>
        <p className="connection-lead">
          選ぶとすぐに切り替わります。各ツールの入力・選択・下書きはツールごとに保持され、戻ると元の状態で開きます。
        </p>

        <div className="mode-grid" role="listbox" aria-label="ツール一覧">
          {TOOLS.map((item) => {
            const active = item.id === props.current;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                aria-current={active}
                className={`mode-option${active ? ' active' : ''}`}
                onClick={() => props.onSelect(item.id)}
                data-testid={`mode-option-${item.id}`}
                data-tool={item.id}
              >
                {/* The old chip test id stays on the option's name row so existing
                    gates keep addressing one stable element per tool. */}
                <span className="mode-option-head" data-testid={`tab-${item.id}`}>
                  <span className="mode-option-jp">{item.japanese}</span>
                  <span className="mode-option-en">{item.label}</span>
                </span>
                <span className="mode-option-cap">{item.adapter.providerMode === 'hybrid-ai' ? 'ハイブリッド対応' : 'ローカル静的解析'}</span>
                {active ? <span className="mode-option-current">選択中</span> : null}
              </button>
            );
          })}
        </div>

        <div className="connection-actions">
          <button type="button" className="btn btn-ghost" onClick={props.onClose} data-testid="mode-cancel">
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
