/** Minimum width (px) for each side when the repair page and chatbot are shown side by side. */
export const MIN_PANEL_WIDTH = 380;
export const SPLIT_GAP = 20;
export const SPLIT_THRESHOLD = MIN_PANEL_WIDTH * 2 + SPLIT_GAP;
/** Desktop viewport width at which the chatbot opens by default alongside the repair UI. */
export const DEFAULT_OPEN_VIEWPORT = 1120;

export type AssistantViewMode = 'closed' | 'split' | 'full';

export interface SplitLayoutState {
  canSplit: boolean;
  mode: AssistantViewMode;
  showFullToggle: boolean;
}

export function resolveSplitState(containerWidth: number, open: boolean, preferFull: boolean): SplitLayoutState {
  const canSplit = containerWidth >= SPLIT_THRESHOLD;
  if (!open) {
    return { canSplit, mode: 'closed', showFullToggle: false };
  }
  const mode: AssistantViewMode = canSplit && !preferFull ? 'split' : 'full';
  return { canSplit, mode, showFullToggle: canSplit };
}

export function defaultOpenForViewport(viewportWidth: number): boolean {
  return viewportWidth >= DEFAULT_OPEN_VIEWPORT;
}
