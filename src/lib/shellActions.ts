import { createContext, useContext } from 'react';
import type { ToolId } from '../adapters/types';

/**
 * WO-UAT-02 §5: the prompt / few-shot settings are opened from the tool's own
 * source pane, but the modal and its few-shot counter stay owned by the shell so
 * a change made here refreshes the header count exactly as before.
 */
export interface ShellActions {
  openPrompt: (toolId: ToolId) => void;
}

const INERT: ShellActions = {
  openPrompt: () => undefined,
};

export const ShellActionsContext = createContext<ShellActions>(INERT);

export function useShellActions(): ShellActions {
  return useContext(ShellActionsContext);
}
