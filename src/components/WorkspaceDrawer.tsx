import type { ToolId } from '../adapters/types';
import type { OpenedFile } from '../lib/fileBus';
import { WorkspacePanel } from './WorkspacePanel';

/**
 * WO-UAT-01 §3 — the left workspace drawer.
 *
 * One entry point for the file explorer, the Sample Project Modal, the artifact
 * workspace and the project intelligence panel.
 *
 * WO-UAT-03 §2 — the drawer is an *overlay* at every width: it slides over the
 * input panel instead of pushing the split. The workspace therefore never
 * moves when it opens, so the input/output ratio, the output panel's size and
 * every selection in it are untouched by a close/open cycle. The panel stays
 * mounted while closed, so the folder, its tree, the filter text and the
 * selected file survive too.
 */
export function WorkspaceDrawer(props: {
  open: boolean;
  activeToolId: ToolId;
  onOpenFile: (targetTool: ToolId, payload: OpenedFile) => void;
  onOpenStart: (targetTool: ToolId) => void;
  onFewShotAdded: () => void;
  onClose: () => void;
  onOpenSamples: () => void;
  onOpenArtifacts: () => void;
  onOpenProject: () => void;
  onOpenShioriLatest: () => void;
  shioriLatestAvailable: boolean;
}) {
  return (
    <>
      {props.open ? (
        <div
          className="drawer-backdrop"
          role="presentation"
          onMouseDown={props.onClose}
          data-testid="drawer-backdrop"
        />
      ) : null}
      <div
        className={`workspace-drawer${props.open ? ' open' : ' closed'}`}
        data-testid="workspace-drawer"
        data-state={props.open ? 'open' : 'closed'}
        aria-hidden={!props.open}
      >
        <div className="drawer-inner">
          <WorkspacePanel
            activeToolId={props.activeToolId}
            onOpenFile={props.onOpenFile}
            onOpenStart={props.onOpenStart}
            onFewShotAdded={props.onFewShotAdded}
            onCollapse={props.onClose}
          />
          <div className="drawer-entries">
            {/* WO-UAT-03 §1: the single sample entry point of the whole app. */}
            <button
              type="button"
              className="drawer-entry drawer-entry-sample"
              onClick={() => {
                props.onOpenSamples();
              }}
              tabIndex={props.open ? 0 : -1}
              data-testid="drawer-samples"
            >
              <span className="drawer-entry-jp">例</span>
              <span>サンプルプロジェクト</span>
            </button>
            <button
              type="button"
              className="drawer-entry"
              onClick={() => {
                props.onClose();
                props.onOpenArtifacts();
              }}
              tabIndex={props.open ? 0 : -1}
              data-testid="drawer-artifacts"
            >
              <span className="drawer-entry-jp">成果物</span>
              <span>成果物ワークスペース</span>
            </button>
            <button
              type="button"
              className="drawer-entry"
              onClick={() => {
                props.onClose();
                props.onOpenProject();
              }}
              tabIndex={props.open ? 0 : -1}
              data-testid="drawer-project"
            >
              <span className="drawer-entry-jp">解析</span>
              <span>プロジェクト分析</span>
            </button>
            {/* The source header no longer carries the 枝織 → 貴音 hand-off. */}
            <button
              type="button"
              className="drawer-entry"
              onClick={() => {
                props.onOpenShioriLatest();
              }}
              tabIndex={props.open ? 0 : -1}
              data-testid="drawer-shiori-latest"
              title="枝織が最後に生成した仕様書を貴音の入力として開きます"
            >
              <span className="drawer-entry-jp">枝織</span>
              <span>{props.shioriLatestAvailable ? '最新の仕様書を開く' : '最新の仕様書（まだありません）'}</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
