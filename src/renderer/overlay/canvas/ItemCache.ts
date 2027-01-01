import { getStroke } from 'perfect-freehand';
import type { Item, StrokeItem } from '../../../shared/types';

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CachedStroke {
  path: Path2D | null;
  bounds: BBox;
  // Tight-cropped bitmap for textured pencil strokes so grain rendering
  // happens ONCE instead of filling the entire viewport on every redraw.
  grainCanvas?: HTMLCanvasElement | OffscreenCanvas;
  grainDpr?: number;
}

const strokeCache = new WeakMap<StrokeItem, CachedStroke>();
const bboxCache = new WeakMap<Item, BBox>();

// Deterministic LCG noise tiles for graphite texture (built once).
const GRAIN_SIZE = 96;
let _darkGrain: HTMLCanvasElement | null = null;
let _lightGrain: HTMLCanvasElement | null = null;

function buildNoiseTile(seed: number, threshold: number, scale: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = GRAIN_SIZE;
  c.height = GRAIN_SIZE;
  const cx = c.getContext('2d');
  if (!cx) return c;
  const img = cx.createImageData(GRAIN_SIZE, GRAIN_SIZE);
  let state = seed | 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const r = rand();
    const a = r > threshold ? Math.floor((r - threshold) * scale) : 0;
    img.data[i] = 0;
    img.data[i + 1] = 0;
    img.data[i + 2] = 0;
    img.data[i + 3] = a;
  }
  cx.putImageData(img, 0, 0);
  return c;
}

function getDarkGrain(): HTMLCanvasElement | null {
  if (!_darkGrain) _darkGrain = buildNoiseTile(0x6d2b79f5, 0.68, 520);
  return _darkGrain;
}

function getLightGrain(): HTMLCanvasElement | null {
  if (!_lightGrain) _lightGrain = buildNoiseTile(0x1f83d9ab, 0.82, 380);
  return _lightGrain;
}

export function effectiveStrokeWidth(item: StrokeItem): number {
  if (item.tool === 'highlighter') return Math.max(item.width, 14);
  if (item.tool === 'pencil') return item.width * 0.75;
  return item.width;
}

export function effectiveStrokeAlpha(item: StrokeItem): number {
  const base = item.tool === 'highlighter' ? Math.min(item.opacity, 0.36) : item.opacity;
  return item.tool === 'pencil' ? base * 0.88 : base;
}

export function strokeOutlinePoints(item: StrokeItem): number[][] {
  const isHi = item.tool === 'highlighter';
  const isPencil = item.tool === 'pencil';
  const size = effectiveStrokeWidth(item);

  // Real hardware stylus gets subtle, expressive pressure thinning;
  // mice/trackpads stay uniform and crisp without velocity ballooning.
  const usePressure = !isHi && Boolean(item.hasRealPressure);

  const opts = isHi
    ? {
        thinning: 0,
        smoothing: 0.5,
        streamline: 0.32,
        easing: (t: number) => t,
        simulatePressure: false,
        start: { taper: 0, cap: true },
        end: { taper: 0, cap: true },
      }
    : isPencil
      ? {
          thinning: usePressure ? 0.25 : 0,
          smoothing: 0.28,
          streamline: 0.18,
          easing: (t: number) => t,
          simulatePressure: false,
          start: { taper: 0, cap: true },
          end: { taper: 0, cap: true },
        }
      : {
          thinning: usePressure ? 0.42 : 0,
          smoothing: 0.42,
          streamline: 0.34,
          easing: (t: number) => t,
          simulatePressure: false,
          start: { taper: usePressure ? 4 : 0, cap: true },
          end: { taper: usePressure ? 6 : 0, cap: true },
        };

  return getStroke(
    item.points.map((p) => [p.x, p.y, p.p]),
    { size, ...opts, last: true },
  );
}

function buildPath2DFromOutline(pts: number[][]): { path: Path2D | null; bounds: BBox } {
  if (pts.length < 2) {
    return { path: null, bounds: { x: 0, y: 0, w: 0, h: 0 } };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  let path: Path2D | null = null;
  if (typeof Path2D !== 'undefined') {
    path = new Path2D();
    path.moveTo(pts[0][0], pts[0][1]);
    // Smooth quadratic midpoint spline through polygon contour.
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    path.closePath();
  }

  return {
    path,
    bounds: {
      x: minX,
      y: minY,
      w: Math.max(1, maxX - minX),
      h: Math.max(1, maxY - minY),
    },
  };
}

function rasterizeTightPencil(
  item: StrokeItem,
  path: Path2D,
  bounds: BBox,
  dpr: number,
): HTMLCanvasElement | OffscreenCanvas | undefined {
  const pad = 4;
  const w = Math.ceil(bounds.w + pad * 2);
  const h = Math.ceil(bounds.h + pad * 2);
  if (w <= 0 || h <= 0 || w * h > 4096 * 4096) return undefined;

  let c: HTMLCanvasElement | OffscreenCanvas;
  if (typeof OffscreenCanvas !== 'undefined') {
    c = new OffscreenCanvas(Math.ceil(w * dpr), Math.ceil(h * dpr));
  } else if (typeof document !== 'undefined') {
    const el = document.createElement('canvas');
    el.width = Math.ceil(w * dpr);
    el.height = Math.ceil(h * dpr);
    c = el;
  } else {
    return undefined;
  }

  const ctx = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) return undefined;

  const alpha = effectiveStrokeAlpha(item);
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.translate(-(bounds.x - pad), -(bounds.y - pad));
  ctx.globalAlpha = alpha;
  ctx.fillStyle = item.color;
  ctx.fill(path);

  if (effectiveStrokeWidth(item) <= 14) {
    ctx.clip(path);
    const dark = getDarkGrain();
    if (dark) {
      const darkPat = ctx.createPattern(dark, 'repeat');
      if (darkPat) {
        ctx.globalAlpha = Math.min(alpha, 1) * 0.55;
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = darkPat;
        ctx.fillRect(bounds.x - pad, bounds.y - pad, w, h);
      }
    }
    const light = getLightGrain();
    if (light) {
      const lightPat = ctx.createPattern(light, 'repeat');
      if (lightPat) {
        ctx.globalAlpha = 0.35;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = lightPat;
        ctx.fillRect(bounds.x - pad, bounds.y - pad, w, h);
      }
    }
  }
  ctx.restore();
  return c;
}

export function getCachedStroke(item: StrokeItem, dpr = 1): CachedStroke {
  const existing = strokeCache.get(item);
  if (existing && (!existing.grainCanvas || existing.grainDpr === dpr)) {
    return existing;
  }
  const outline = strokeOutlinePoints(item);
  const { path, bounds } = buildPath2DFromOutline(outline);
  const cached: CachedStroke = { path, bounds };

  if (item.tool === 'pencil' && path) {
    const grain = rasterizeTightPencil(item, path, bounds, dpr);
    if (grain) {
      cached.grainCanvas = grain;
      cached.grainDpr = dpr;
    }
  }
  strokeCache.set(item, cached);
  return cached;
}

export function getItemBBox(item: Item): BBox {
  const cached = bboxCache.get(item);
  if (cached) return cached;

  let box: BBox;
  switch (item.kind) {
    case 'stroke': {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of item.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const pad = effectiveStrokeWidth(item) + 4;
      box =
        item.points.length === 0
          ? { x: 0, y: 0, w: 0, h: 0 }
          : { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
      break;
    }
    case 'line':
    case 'trendline':
    case 'arrow': {
      const pad = Math.max(12, item.width * 2);
      const minX = Math.min(item.p1.x, item.p2.x);
      const minY = Math.min(item.p1.y, item.p2.y);
      const maxX = Math.max(item.p1.x, item.p2.x);
      const maxY = Math.max(item.p1.y, item.p2.y);
      box = { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
      break;
    }
    case 'region':
    case 'ellipse':
    case 'fib': {
      const minX = Math.min(item.p1.x, item.p2.x);
      const minY = Math.min(item.p1.y, item.p2.y);
      const maxX = Math.max(item.p1.x, item.p2.x);
      const maxY = Math.max(item.p1.y, item.p2.y);
      box = { x: minX - 8, y: minY - 8, w: maxX - minX + 16, h: maxY - minY + 16 };
      break;
    }
    case 'text': {
      const lines = item.text.split('\n');
      const maxChars = Math.max(1, ...lines.map((l) => l.length));
      const w = maxChars * item.fontSize * 0.62 + 8;
      const h = lines.length * item.fontSize * 1.25 + 4;
      box = { x: item.at.x, y: item.at.y, w, h };
      break;
    }
    case 'callout': {
      const estW = Math.max(90, Math.min(300, item.text.length * 7.2 + (item.badge ? 36 : 20)));
      const estH = 34;
      const minX = item.target ? Math.min(item.at.x, item.target.x) : item.at.x;
      const minY = item.target ? Math.min(item.at.y, item.target.y) : item.at.y;
      const maxX = item.target ? Math.max(item.at.x + estW, item.target.x) : item.at.x + estW;
      const maxY = item.target ? Math.max(item.at.y + estH, item.target.y) : item.at.y + estH;
      box = { x: minX - 8, y: minY - 8, w: maxX - minX + 16, h: maxY - minY + 16 };
      break;
    }
  }

  bboxCache.set(item, box);
  return box;
}
