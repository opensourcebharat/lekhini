import { describe, expect, it } from 'vitest';
import type { CalloutShape, StrokeItem } from '../../../shared/types';
import {
  effectiveStrokeAlpha,
  effectiveStrokeWidth,
  getCachedStroke,
  getItemBBox,
} from './ItemCache';

describe('ItemCache', () => {
  const sampleStroke: StrokeItem = {
    kind: 'stroke',
    id: 'pen-1',
    tool: 'pen',
    color: '#3b82f6',
    width: 4,
    opacity: 1,
    points: [
      { x: 10, y: 20, p: 0.5, t: 0 },
      { x: 50, y: 40, p: 0.5, t: 16 },
      { x: 110, y: 80, p: 0.5, t: 32 },
    ],
  };

  it('reuses cached stroke geometry for identical item references', () => {
    const a = getCachedStroke(sampleStroke, 2);
    const b = getCachedStroke(sampleStroke, 2);
    expect(a).toBe(b);
    expect(a.bounds.w).toBeGreaterThan(80);
    expect(a.bounds.h).toBeGreaterThan(40);
  });

  it('applies tool-specific effective widths and alphas', () => {
    const pencil: StrokeItem = { ...sampleStroke, tool: 'pencil', width: 4, opacity: 1 };
    const hi: StrokeItem = { ...sampleStroke, tool: 'highlighter', width: 6, opacity: 1 };
    expect(effectiveStrokeWidth(pencil)).toBe(3);
    expect(effectiveStrokeAlpha(pencil)).toBeCloseTo(0.88);
    expect(effectiveStrokeWidth(hi)).toBe(14);
    expect(effectiveStrokeAlpha(hi)).toBeLessThanOrEqual(0.36);
  });

  it('computes tight bounding boxes for callouts including pointer target', () => {
    const callout: CalloutShape = {
      kind: 'callout',
      id: 'c-1',
      at: { x: 200, y: 100 },
      target: { x: 120, y: 180 },
      text: 'Check loop condition',
      badge: '1',
      color: '#ef4444',
    };
    const box = getItemBBox(callout);
    expect(box.x).toBeLessThanOrEqual(120);
    expect(box.y).toBeLessThanOrEqual(100);
    expect(box.x + box.w).toBeGreaterThanOrEqual(290);
    expect(box.y + box.h).toBeGreaterThanOrEqual(180);
  });
});
