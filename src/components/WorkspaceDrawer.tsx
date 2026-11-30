import type { ToolId } from '../adapters/types';
import type { OpenedFile } from '../lib/fileBus';
import { WorkspacePanel } from './WorkspacePanel';

/**
 * WO-UAT-01 §3 — the left workspace drawer.
 *
 * One entry point for the file explorer plus the artifact workspace and the
 * project intelligence panel. The drawer pushes the workspace on desktop and
 * overlays it on mobile. The panel stays mounted while closed, so the opened
 * folder, its tree, the filter text and every selection survive a close/open
 * cycle.
 */
export function WorkspaceDrawer(props: {
  open: boolean;
  activeToolId: ToolId;
  onOpenFile: (targetTool: ToolId, payload: OpenedFile) => void;
  onFewShotAdded: () => void;
  onClose: () => void;
  onOpenArtifacts: () => void;
  onOpenProject: () => void;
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
            onFewShotAdded={props.onFewShotAdded}
            onCollapse={props.onClose}
          />
          <div className="drawer-entries">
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
          </div>
        </div>
      </div>
    </>
  );
}
