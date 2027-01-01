import type { Item } from '../../../shared/types';
import type { SnipRect } from '../store';
import { drawHandles } from './handles';

interface LaserPoint {
  x: number;
  y: number;
  t: number;
}

const LASER_LIFETIME_MS = 650;

// Dedicated interactive HUD canvas (layer 3):
// Renders selection handles, snip marching-ants, and the fading Laser
// Pointer trail so interacting with selection/laser NEVER triggers a
// CommittedLayer re-render. Sleeps at 0% CPU when no laser trail is active.
export class HudLayer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr: number;
  private selectedItem: Item | null = null;
  private snipRect: SnipRect | null = null;
  private laserPoints: LaserPoint[] = [];
  private laserColor = '#ef4444';
  private rafId: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('HudLayer: 2D context unavailable');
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
    this.redraw();
  }

  setOverlayState(selectedItem: Item | null, snipRect: SnipRect | null): void {
    this.selectedItem = selectedItem;
    this.snipRect = snipRect;
    this.redraw();
  }

  pushLaser(x: number, y: number, color: string): void {
    this.laserColor = color;
    this.laserPoints.push({ x, y, t: performance.now() });
    this.ensureLoop();
  }

  clearLaser(): void {
    this.laserPoints = [];
    this.stopLoop();
    this.redraw();
  }

  destroy(): void {
    this.stopLoop();
  }

  private ensureLoop(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      this.rafId = null;
      const now = performance.now();
      this.laserPoints = this.laserPoints.filter((p) => now - p.t < LASER_LIFETIME_MS);
      this.redraw(now);
      if (this.laserPoints.length > 0) {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private redraw(now = performance.now()): void {
    const { ctx } = this;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);

    if (this.selectedItem) {
      drawHandles(ctx, this.selectedItem);
    }
    if (this.snipRect) {
      drawSnipSelection(ctx, this.snipRect);
    }
    if (this.laserPoints.length > 0) {
      drawLaserTrail(ctx, this.laserPoints, this.laserColor, now);
    }
    ctx.restore();
  }
}

function drawSnipSelection(ctx: CanvasRenderingContext2D, rect: SnipRect): void {
  ctx.save();
  // Soft dim outside / crisp dual-contrast border for legibility on any wallpaper.
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.lineDashOffset = 0;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w, rect.h);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineDashOffset = 5;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w, rect.h);

  // Subtle corner ticks
  const tick = 10;
  ctx.setLineDash([]);
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  const corners = [
    [rect.x, rect.y, 1, 1],
    [rect.x + rect.w, rect.y, -1, 1],
    [rect.x, rect.y + rect.h, 1, -1],
    [rect.x + rect.w, rect.y + rect.h, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * tick, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * tick);
    ctx.stroke();
  }
  ctx.restore();
}

function drawLaserTrail(
  ctx: CanvasRenderingContext2D,
  pts: LaserPoint[],
  color: string,
  now: number,
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const age = (now - b.t) / LASER_LIFETIME_MS;
    const life = Math.max(0, 1 - age);
    if (life <= 0) continue;

    // Outer glow
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.globalAlpha = life * 0.32;
    ctx.lineWidth = 10 * life + 2;
    ctx.stroke();

    // Inner bright core
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = life * 0.92;
    ctx.lineWidth = 3.2 * life + 0.8;
    ctx.stroke();
  }

  // Hot laser dot at tip
  const tip = pts[pts.length - 1];
  const tipLife = Math.max(0, 1 - (now - tip.t) / LASER_LIFETIME_MS);
  if (tipLife > 0.05) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.globalAlpha = tipLife;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
