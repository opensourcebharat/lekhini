import type { Item, Point, StrokeItem } from '../../../shared/types';
import { drawItem } from './drawItem';
import { effectiveStrokeAlpha, effectiveStrokeWidth } from './ItemCache';

interface DirtyRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

// High-speed LiveLayer:
// - Uses native DPR (capped at 2.5) instead of forcing 2× on 1× monitors.
// - Draws strokes INCREMENTALLY (only newly arrived quadratic segments = O(1)
//   per pointer frame instead of clearing and redrawing points 0..N).
// - Tracks dirty bounding box so clearing on commit touches only the painted
//   region rather than wiping the entire viewport.
export class LiveLayer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr: number;
  private activeStrokeId: string | null = null;
  private lastDrawnIndex = 0;
  private dirty: DirtyRect | null = null;
  private hadPrediction = false;
  private lastPredDirty: DirtyRect | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('LiveLayer: 2D context unavailable');
    this.ctx = ctx;
    this.dpr = this.computeDpr();
    this.resize();
  }

  private computeDpr(): number {
    return Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);
  }

  resize(): void {
    const { innerWidth: w, innerHeight: h } = window;
    this.dpr = this.computeDpr();
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.activeStrokeId = null;
    this.lastDrawnIndex = 0;
    this.dirty = null;
  }

  private expandDirty(x: number, y: number, pad: number): void {
    if (!this.dirty) {
      this.dirty = { minX: x - pad, minY: y - pad, maxX: x + pad, maxY: y + pad };
    } else {
      if (x - pad < this.dirty.minX) this.dirty.minX = x - pad;
      if (y - pad < this.dirty.minY) this.dirty.minY = y - pad;
      if (x + pad > this.dirty.maxX) this.dirty.maxX = x + pad;
      if (y + pad > this.dirty.maxY) this.dirty.maxY = y + pad;
    }
  }

  private clearDirty(): void {
    const { ctx } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.dirty) {
      const x = Math.max(0, Math.floor(this.dirty.minX) - 2);
      const y = Math.max(0, Math.floor(this.dirty.minY) - 2);
      const w = Math.ceil(this.dirty.maxX - x) + 4;
      const h = Math.ceil(this.dirty.maxY - y) + 4;
      ctx.clearRect(x, y, w, h);
    } else {
      ctx.clearRect(0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
    }
    this.dirty = null;
    this.lastPredDirty = null;
    this.hadPrediction = false;
  }

  // Incremental draw for live strokes; full dirty-rect redraw for shapes.
  draft(item: Item | null, predicted: Point[] = []): void {
    const { ctx } = this;
    if (!item) {
      this.clear();
      return;
    }

    // Incremental fast path for opaque strokes (pen & pencil).
    // Highlighter uses multiply/alpha and cannot overdraw overlapping segments
    // without darkening joins, so it redraws cleanly within its dirty rect.
    if (item.kind === 'stroke' && item.tool !== 'highlighter') {
      this.draftStrokeIncremental(item, predicted);
      return;
    }

    // Shapes & highlighter: clear previous dirty region and render fresh.
    this.clearDirty();
    this.activeStrokeId = null;
    this.lastDrawnIndex = 0;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    drawItem(ctx, item, true, this.dpr);
    ctx.restore();

    // Mark full screen dirty for shapes (lines/fib/etc. can project labels outside p1..p2).
    this.dirty = {
      minX: 0,
      minY: 0,
      maxX: this.canvas.width / this.dpr,
      maxY: this.canvas.height / this.dpr,
    };
  }

  private draftStrokeIncremental(item: StrokeItem, predicted: Point[]): void {
    const { ctx } = this;
    const pts = item.points;
    if (pts.length === 0) return;

    const width = effectiveStrokeWidth(item);
    const alpha = effectiveStrokeAlpha(item);
    const pad = width + 8;

    // If we previously painted a predicted tip, clear ONLY the tiny tip region
    // and back up 2 points so the real points replace the prediction cleanly.
    if (this.activeStrokeId === item.id && this.hadPrediction && this.lastPredDirty) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const pd = this.lastPredDirty;
      ctx.clearRect(pd.minX, pd.minY, pd.maxX - pd.minX, pd.maxY - pd.minY);
      this.lastDrawnIndex = Math.max(0, this.lastDrawnIndex - 2);
      this.hadPrediction = false;
      this.lastPredDirty = null;
    }

    // Starting a brand-new stroke? Clear any prior residue first.
    if (this.activeStrokeId !== item.id) {
      this.clearDirty();
      this.activeStrokeId = item.id;
      this.lastDrawnIndex = 0;
    }

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = item.color;
    ctx.fillStyle = item.color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (pts.length === 1 && this.lastDrawnIndex === 0) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, width / 2, 0, Math.PI * 2);
      ctx.fill();
      this.expandDirty(pts[0].x, pts[0].y, pad);
      this.lastDrawnIndex = 1;
    } else if (pts.length > this.lastDrawnIndex) {
      const start = Math.max(1, this.lastDrawnIndex);
      ctx.beginPath();
      if (start === 1) {
        ctx.moveTo(pts[0].x, pts[0].y);
        this.expandDirty(pts[0].x, pts[0].y, pad);
      } else {
        const prevMidX = (pts[start - 2].x + pts[start - 1].x) / 2;
        const prevMidY = (pts[start - 2].y + pts[start - 1].y) / 2;
        ctx.moveTo(prevMidX, prevMidY);
      }

      for (let i = start; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const midX = (prev.x + curr.x) / 2;
        const midY = (prev.y + curr.y) / 2;
        ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
        this.expandDirty(curr.x, curr.y, pad);
      }
      ctx.stroke();
      this.lastDrawnIndex = pts.length;
    }

    // Draw subtle zero-latency predicted tip (replaced on next frame).
    if (predicted.length > 0 && pts.length > 0) {
      const anchor = pts[pts.length - 1];
      let minX = anchor.x - pad;
      let minY = anchor.y - pad;
      let maxX = anchor.x + pad;
      let maxY = anchor.y + pad;

      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      for (const pp of predicted) {
        ctx.lineTo(pp.x, pp.y);
        if (pp.x - pad < minX) minX = pp.x - pad;
        if (pp.y - pad < minY) minY = pp.y - pad;
        if (pp.x + pad > maxX) maxX = pp.x + pad;
        if (pp.y + pad > maxY) maxY = pp.y + pad;
        this.expandDirty(pp.x, pp.y, pad);
      }
      ctx.stroke();
      this.hadPrediction = true;
      this.lastPredDirty = { minX, minY, maxX, maxY };
    }

    ctx.restore();
  }

  clear(): void {
    this.activeStrokeId = null;
    this.lastDrawnIndex = 0;
    this.clearDirty();
  }
}
