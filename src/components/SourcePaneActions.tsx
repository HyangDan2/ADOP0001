import type { ToolId } from '../adapters/types';
import { useShellActions } from '../lib/shellActions';

/**
 * WO-UAT-03 §6 — the source panel header keeps one action.
 *
 * Language, sample, file and clear controls all moved to the places that own
 * them (the Workspace Sample Project Modal, the Workspace explorer and the
 * app menu), so the header is left with the tool's prompt settings: the one
 * control that is genuinely about *this* pane.
 */
export function SourcePaneActions(props: { toolId: ToolId }) {
  const shell = useShellActions();
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={() => shell.openPrompt(props.toolId)}
      title="このツールのプロンプトと Few-shot 例を設定します"
      data-testid={`prompt-open-${props.toolId}`}
    >
      プロンプト
    </button>
  );
}
