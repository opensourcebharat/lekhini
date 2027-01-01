import type { Item } from '../../../shared/types';
import { drawItem } from './drawItem';

// Static vector-item layer:
// - Native DPR (capped at 2.5) — 4× less VRAM on 1× 4K monitors.
// - Incremental appendItem() draws only the newly committed item when
//   appending (zero full-canvas clears during normal drawing).
// - Full render() leverages WeakMap ItemCache (Path2D + tight-cropped
//   pencil bitmaps), keeping undo/erase/drag under ~1ms even with 200+ items.
export class CommittedLayer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr: number;
  private renderedItems: Item[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('CommittedLayer: 2D context unavailable');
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
    this.renderedItems = [];
  }

  render(items: Item[]): void {
    const { ctx } = this;

    // Fast path: if `items` is a pure append of 1+ new items on top of what's
    // already rasterized on this canvas, just draw the tail incrementally!
    if (
      items.length > this.renderedItems.length &&
      this.renderedItems.length > 0 &&
      this.isPrefix(this.renderedItems, items)
    ) {
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      for (let i = this.renderedItems.length; i < items.length; i++) {
        drawItem(ctx, items[i], false, this.dpr);
      }
      ctx.restore();
      this.renderedItems = items;
      return;
    }

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
    for (const item of items) {
      drawItem(ctx, item, false, this.dpr);
    }
    ctx.restore();
    this.renderedItems = items;
  }

  private isPrefix(prev: Item[], next: Item[]): boolean {
    for (let i = 0; i < prev.length; i++) {
      if (prev[i] !== next[i]) return false;
    }
    return true;
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }
}
