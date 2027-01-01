import type { Point, StrokeItem } from '../../../shared/types';
import type { Tool, ToolContext } from './types';
import { nextId } from './types';
import type { PointerSample } from '../canvas/pointerPipeline';
import { OneEuroPointFilter } from '../canvas/oneEuroFilter';

type StrokeTool = 'pencil' | 'pen' | 'highlighter';

function makeStroke(
  tool: StrokeTool,
  ctx: ToolContext,
  points: Point[],
  hasRealPressure: boolean,
): StrokeItem {
  const { color, width, opacity } = ctx.settings;
  return {
    kind: 'stroke',
    id: nextId(tool),
    tool,
    points,
    color,
    width,
    opacity,
    hasRealPressure,
  };
}

function toPoint(s: PointerSample, x = s.x, y = s.y): Point {
  return {
    x,
    y,
    p: s.p,
    t: s.t,
    tiltX: s.tiltX || undefined,
    tiltY: s.tiltY || undefined,
  };
}

export function makePen(tool: StrokeTool): Tool {
  let working: StrokeItem | null = null;
  // Adaptive 1€ filter: crisp at slow handwriting speeds, near-zero lag on fast strokes.
  const filter = new OneEuroPointFilter(
    tool === 'pencil'
      ? { minCutoff: 3.0, beta: 0.016, dCutoff: 1.0 }
      : { minCutoff: 2.2, beta: 0.012, dCutoff: 1.0 },
  );
  const useFilter = tool !== 'highlighter';

  const process = (s: PointerSample): Point => {
    if (!useFilter) return toPoint(s);
    const out = filter.filter(s.x, s.y, s.t);
    return toPoint(s, out.x, out.y);
  };

  return {
    id: tool,
    onDown(sample, ctx) {
      filter.reset();
      const first = process(sample);
      working = makeStroke(tool, ctx, [first], sample.hasRealPressure);
      ctx.setDraft(working);
    },
    onMove(samples, ctx, predicted = []) {
      if (!working) return;
      for (const s of samples) {
        if (s.hasRealPressure) working.hasRealPressure = true;
        const pt = process(s);
        // Skip zero-distance duplicates so perfect-freehand stays crisp.
        const prev = working.points[working.points.length - 1];
        if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.4) {
          working.points.push(pt);
        }
      }
      const predPts = predicted.map((s) => toPoint(s));
      ctx.setDraft(working, predPts);
    },
    onUp(sample, ctx) {
      if (!working) return;
      const last = process(sample);
      working.points.push(last);
      const final: StrokeItem = { ...working, points: [...working.points] };
      working = null;
      ctx.setDraft(null);
      if (final.points.length >= 2) {
        ctx.commit(final);
      } else if (final.points.length === 1) {
        // Allow crisp single-tap dots (periods, i-dots, bullet points).
        const p = final.points[0];
        final.points.push({ ...p, x: p.x + 0.5, y: p.y + 0.5 });
        ctx.commit(final);
      }
    },
  };
}
