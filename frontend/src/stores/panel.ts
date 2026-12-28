import { create } from 'zustand';
import type { ToolId } from '@/features/projects/tools';

/** What the open chat's right side can do, for the app menu. Values are read when they are used. */
export interface SessionPanel {
  tools: readonly ToolId[];
  open: (tool: ToolId) => void;
  /** Closes the tab in front; undefined when there is none. */
  closeActive?: () => void;
  /** Asks for a file of this chat's folder and shows it. */
  openFile?: () => void;
}

export const usePanelStore = create<{ panel: (() => SessionPanel) | null }>(() => ({ panel: null }));
