import type { ToolMeta } from '../adapters/registry';
import { PromptPane } from './PromptPane';

/**
 * WO-UAT-02 §5: the prompt / few-shot settings moved out of the information
 * modal into this one, opened from the tool's own source pane. Only the surface
 * changed — the settings themselves are rendered by the untouched `PromptPane`.
 */
export function PromptModal(props: {
  tool: ToolMeta;
  fewShotVersion: number;
  onOpenFewShotManager: () => void;
  onFewShotChanged: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <div
        className="modal prompt-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${props.tool.japanese}のプロンプト設定`}
        data-testid="prompt-modal"
      >
        <div className="prompt-modal-bar">
          <span className="prompt-modal-tool">
            {props.tool.japanese} — {props.tool.label}
          </span>
          <button
            type="button"
            className="icon-btn modal-close"
            aria-label="プロンプトを閉じる"
            title="プロンプトを閉じる"
            onClick={props.onClose}
            data-testid="prompt-modal-close"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 5l14 14M19 5 5 19" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="prompt-modal-body">
          <PromptPane
            tool={props.tool}
            version={props.fewShotVersion}
            onOpenManager={props.onOpenFewShotManager}
            onChanged={props.onFewShotChanged}
          />
        </div>
      </div>
    </div>
  );
}
