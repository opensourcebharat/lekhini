import type { Item } from '../../../shared/types';
import { getItemBBox } from './ItemCache';

export type HandleId = 'p1' | 'p2' | 'tl' | 'tr' | 'bl' | 'br';

export interface Handle {
  id: HandleId;
  x: number;
  y: number;
}

export function getHandles(item: Item): Handle[] {
  switch (item.kind) {
    case 'line':
    case 'trendline':
    case 'arrow':
      return [
        { id: 'p1', x: item.p1.x, y: item.p1.y },
        { id: 'p2', x: item.p2.x, y: item.p2.y },
      ];
    case 'region':
    case 'ellipse': {
      const minX = Math.min(item.p1.x, item.p2.x);
      const maxX = Math.max(item.p1.x, item.p2.x);
      const minY = Math.min(item.p1.y, item.p2.y);
      const maxY = Math.max(item.p1.y, item.p2.y);
      return [
        { id: 'tl', x: minX, y: minY },
        { id: 'tr', x: maxX, y: minY },
        { id: 'bl', x: minX, y: maxY },
        { id: 'br', x: maxX, y: maxY },
      ];
    }
    case 'fib':
      return [
        { id: 'p1', x: item.p1.x, y: item.p1.y },
        { id: 'p2', x: item.p2.x, y: item.p2.y },
      ];
    case 'callout':
      return item.target ? [{ id: 'p2', x: item.target.x, y: item.target.y }] : [];
    case 'stroke':
    case 'text':
      return [];
  }
}

export function applyHandle(original: Item, hid: HandleId, x: number, y: number): Item {
  switch (original.kind) {
    case 'line':
    case 'trendline':
    case 'arrow':
      if (hid === 'p1') return { ...original, p1: { x, y } };
      if (hid === 'p2') return { ...original, p2: { x, y } };
      return original;
    case 'region':
    case 'ellipse': {
      const minX = Math.min(original.p1.x, original.p2.x);
      const maxX = Math.max(original.p1.x, original.p2.x);
      const minY = Math.min(original.p1.y, original.p2.y);
      const maxY = Math.max(original.p1.y, original.p2.y);
      let nl = minX, nr = maxX, nt = minY, nb = maxY;
      if (hid === 'tl') { nl = x; nt = y; }
      else if (hid === 'tr') { nr = x; nt = y; }
      else if (hid === 'bl') { nl = x; nb = y; }
      else if (hid === 'br') { nr = x; nb = y; }
      else return original;
      return { ...original, p1: { x: nl, y: nt }, p2: { x: nr, y: nb } };
    }
    case 'fib':
      if (hid === 'p1') return { ...original, p1: { x, y } };
      if (hid === 'p2') return { ...original, p2: { x, y } };
      return original;
    case 'callout':
      if (hid === 'p2') return { ...original, target: { x, y } };
      return original;
    case 'stroke':
    case 'text':
      return original;
  }
}

export function hitHandle(item: Item, x: number, y: number, radius = 10): HandleId | null {
  for (const h of getHandles(item)) {
    if (Math.hypot(h.x - x, h.y - y) <= radius) return h.id;
  }
  return null;
}

export function drawHandles(ctx: CanvasRenderingContext2D, item: Item): void {
  const handles = getHandles(item);
  drawBoundingHint(ctx, item);
  ctx.save();
  for (const h of handles) {
    ctx.beginPath();
    ctx.arc(h.x, h.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#18181b';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(h.x, h.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#3b82f6';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(h.x, h.y, 6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBoundingHint(ctx: CanvasRenderingContext2D, item: Item): void {
  if (item.kind === 'stroke' || item.kind === 'text' || item.kind === 'callout') {
    const box = getItemBBox(item);
    ctx.save();
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.78)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.2;
    ctx.strokeRect(box.x - 4, box.y - 4, box.w + 8, box.h + 8);
    ctx.restore();
  }
}
