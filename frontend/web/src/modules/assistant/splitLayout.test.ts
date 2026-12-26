import { describe, expect, it } from 'vitest';
import { DEFAULT_OPEN_VIEWPORT, MIN_PANEL_WIDTH, SPLIT_THRESHOLD, defaultOpenForViewport, resolveSplitState } from './splitLayout';

describe('splitLayout', () => {
  it('uses 380px minimum width per side', () => {
    expect(MIN_PANEL_WIDTH).toBe(380);
    expect(SPLIT_THRESHOLD).toBe(780);
  });

  it('splits 50/50 and shows the full toggle when wide enough', () => {
    expect(resolveSplitState(SPLIT_THRESHOLD, true, false)).toEqual({
      canSplit: true,
      mode: 'split',
      showFullToggle: true,
    });
  });

  it('allows toggling to full width while keeping the toggle visible on wide screens', () => {
    expect(resolveSplitState(1000, true, true)).toEqual({
      canSplit: true,
      mode: 'full',
      showFullToggle: true,
    });
  });

  it('forces full width and hides the split toggle on narrow/mobile screens', () => {
    expect(resolveSplitState(SPLIT_THRESHOLD - 1, true, false)).toEqual({
      canSplit: false,
      mode: 'full',
      showFullToggle: false,
    });
    expect(resolveSplitState(390, true, false)).toEqual({
      canSplit: false,
      mode: 'full',
      showFullToggle: false,
    });
  });

  it('returns closed and hides the full toggle when chatbot is closed', () => {
    expect(resolveSplitState(1200, false, false)).toEqual({
      canSplit: true,
      mode: 'closed',
      showFullToggle: false,
    });
  });

  it('opens by default on desktop and closes by default on mobile/narrow screens', () => {
    expect(defaultOpenForViewport(DEFAULT_OPEN_VIEWPORT)).toBe(true);
    expect(defaultOpenForViewport(1440)).toBe(true);
    expect(defaultOpenForViewport(DEFAULT_OPEN_VIEWPORT - 1)).toBe(false);
    expect(defaultOpenForViewport(390)).toBe(false);
  });
});
