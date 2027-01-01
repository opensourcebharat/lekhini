import { describe, expect, it } from 'vitest';
import { buildItemsFromAnnotationArgs } from './tools';

describe('Visual Canvas Agent annotation mapping', () => {
  const region = { displayId: 1, x: 100, y: 200, w: 800, h: 400 };

  it('maps normalized 0..1000 coordinates accurately into display CSS pixels', () => {
    const { items, replaceExistingAi } = buildItemsFromAnnotationArgs(
      {
        replace_existing_ai: true,
        annotations: [
          { type: 'highlight', x1: 250, y1: 500, x2: 750, y2: 1000, label: 'Bug', color: '#ef4444' },
          { type: 'callout', x1: 100, y1: 100, x2: 500, y2: 500, badge: '1', label: 'Fix null check', color: '#3b82f6' },
          { type: 'level', x1: 0, y1: 250, label: 'Resistance $150', color: '#22c55e' },
          { type: 'arrow', x1: 0, y1: 0, x2: 1000, y2: 1000, color: '#f97316' },
        ],
      },
      region,
      'batch-test',
    );

    expect(replaceExistingAi).toBe(true);
    expect(items).toHaveLength(4);
    expect(items.every((i) => i.aiBatchId === 'batch-test')).toBe(true);

    const hi = items[0];
    expect(hi.kind).toBe('region');
    if (hi.kind === 'region') {
      expect(hi.p1).toEqual({ x: 300, y: 400 });
      expect(hi.p2).toEqual({ x: 700, y: 600 });
      expect(hi.label).toBe('Bug');
    }

    const callout = items[1];
    expect(callout.kind).toBe('callout');
    if (callout.kind === 'callout') {
      expect(callout.at).toEqual({ x: 180, y: 240 });
      expect(callout.target).toEqual({ x: 500, y: 400 });
      expect(callout.badge).toBe('1');
    }

    const level = items[2];
    expect(level.kind).toBe('line');
    if (level.kind === 'line') {
      expect(level.p1).toEqual({ x: 100, y: 300 });
      expect(level.p2).toEqual({ x: 900, y: 300 });
      expect(level.label).toBe('Resistance $150');
    }
  });

  it('clamps out-of-range coordinates and sanitizes invalid hex colors', () => {
    const { items } = buildItemsFromAnnotationArgs(
      {
        annotations: [
          {
            type: 'callout',
            x1: -500,
            y1: 2500,
            label: 'Clamped',
            color: 'javascript:alert(1)',
          },
        ],
      },
      region,
      'batch-safe',
    );
    expect(items).toHaveLength(1);
    const c = items[0];
    if (c.kind === 'callout') {
      expect(c.at).toEqual({ x: 100, y: 600 });
      expect(c.color).toBe('#8b5cf6');
    }
  });
});
