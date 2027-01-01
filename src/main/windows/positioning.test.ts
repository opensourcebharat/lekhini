import { describe, expect, it } from 'vitest';
import {
  EDGE_MARGIN,
  isCompactScreen,
  placeFlyout,
  projectAnchorToBounds,
  snapBoundsToAnchor,
} from './positioning';

describe('positioning engine', () => {
  const workArea = { x: 0, y: 25, width: 1920, height: 1055 };

  it('projects a right-edge anchor cleanly with margin', () => {
    const bounds = projectAnchorToBounds(
      { displayId: 1, edge: 'right', ratio: 0.5 },
      workArea,
      { w: 56, h: 520 },
    );
    expect(bounds.x).toBe(1920 - 56 - EDGE_MARGIN);
    expect(bounds.y).toBeGreaterThan(workArea.y);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(workArea.y + workArea.height - EDGE_MARGIN);
  });

  it('magnetically snaps drags near an edge and preserves normalized ratio', () => {
    const dragged = { x: 18, y: 400, width: 56, height: 480 };
    const { anchor, snappedBounds } = snapBoundsToAnchor(dragged, 42, workArea);
    expect(anchor.displayId).toBe(42);
    expect(anchor.edge).toBe('left');
    expect(snappedBounds.x).toBe(EDGE_MARGIN);
    expect(anchor.ratio).toBeGreaterThan(0);
    expect(anchor.ratio).toBeLessThan(1);
  });

  it('keeps floating anchor when released in screen interior', () => {
    const dragged = { x: 700, y: 300, width: 56, height: 480 };
    const { anchor } = snapBoundsToAnchor(dragged, 1, workArea);
    expect(anchor.edge).toBe('float');
    expect(anchor.floatX).toBeGreaterThan(0.2);
    expect(anchor.floatX).toBeLessThan(0.8);
  });

  it('detects compact density on 13-inch / high-DPI scaled displays', () => {
    expect(isCompactScreen({ x: 0, y: 0, width: 1280, height: 760 })).toBe(true);
    expect(isCompactScreen({ x: 0, y: 0, width: 2560, height: 1400 })).toBe(false);
  });

  it('opens vertical flyout inward toward screen center', () => {
    const rightBar = { x: 1852, y: 200, width: 56, height: 500 };
    const pos = placeFlyout(
      rightBar,
      { x: 8, y: 120, w: 38, h: 38 },
      { w: 200, h: 56 },
      workArea,
      'v',
      10,
    );
    expect(pos.x).toBe(1852 - 10 - 200);
  });

  it('flips horizontal flyout above bar when docked at bottom of screen', () => {
    const bottomBar = { x: 600, y: 1015, width: 700, height: 52 };
    const pos = placeFlyout(
      bottomBar,
      { x: 200, y: 6, w: 38, h: 38 },
      { w: 220, h: 120 },
      workArea,
      'h',
      10,
    );
    expect(pos.y).toBe(1015 - 10 - 120);
  });
});
