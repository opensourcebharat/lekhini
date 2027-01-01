import { FIB_LEVELS, fibColor } from '../../../shared/constants';
import type { CalloutShape, Item, StrokeItem } from '../../../shared/types';
import {
  effectiveStrokeAlpha,
  effectiveStrokeWidth,
  getCachedStroke,
} from './ItemCache';

export function drawItem(
  ctx: CanvasRenderingContext2D,
  item: Item,
  live = false,
  dpr = 1,
): void {
  switch (item.kind) {
    case 'stroke':
      drawStroke(ctx, item, live, dpr);
      break;
    case 'line':
    case 'trendline':
      drawLine(ctx, item);
      break;
    case 'fib':
      drawFib(ctx, item);
      break;
    case 'region':
      drawRegion(ctx, item);
      break;
    case 'ellipse':
      drawEllipse(ctx, item);
      break;
    case 'arrow':
      drawArrow(ctx, item);
      break;
    case 'text':
      drawText(ctx, item);
      break;
    case 'callout':
      drawCallout(ctx, item);
      break;
  }
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  item: StrokeItem,
  live: boolean,
  dpr: number,
): void {
  if (item.points.length === 0) return;
  const isHi = item.tool === 'highlighter';
  const effectiveWidth = effectiveStrokeWidth(item);
  const effectiveAlpha = effectiveStrokeAlpha(item);

  // Fast quadratic live stroke path (used when full stroke fallback is needed).
  if (live) {
    ctx.save();
    if (isHi) ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = effectiveAlpha;
    ctx.strokeStyle = item.color;
    ctx.fillStyle = item.color;
    ctx.lineWidth = effectiveWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const pts = item.points;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, effectiveWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Committed path: pull precomputed Path2D (and tight-cropped pencil bitmap) from cache.
  const cached = getCachedStroke(item, dpr);
  if (!cached.path) return;

  // Pencil fast blit from tight bounding-box offscreen bitmap (eliminates full-screen fills).
  if (item.tool === 'pencil' && cached.grainCanvas) {
    const pad = 4;
    ctx.drawImage(
      cached.grainCanvas as CanvasImageSource,
      cached.bounds.x - pad,
      cached.bounds.y - pad,
      Math.ceil(cached.bounds.w + pad * 2),
      Math.ceil(cached.bounds.h + pad * 2),
    );
    return;
  }

  ctx.save();
  if (isHi) ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = effectiveAlpha;
  ctx.fillStyle = item.color;
  ctx.fill(cached.path);
  ctx.restore();
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  item: Extract<Item, { kind: 'line' | 'trendline' }>,
): void {
  ctx.save();
  ctx.globalAlpha = item.opacity;
  ctx.strokeStyle = item.color;
  ctx.lineWidth = item.width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(item.p1.x, item.p1.y);
  ctx.lineTo(item.p2.x, item.p2.y);
  ctx.stroke();

  if (item.label) {
    ctx.font = '600 11px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    const padX = 7;
    const chipH = 20;
    const textW = ctx.measureText(item.label).width;
    const chipW = textW + padX * 2;
    const cx = Math.max(item.p1.x, item.p2.x) - chipW;
    const cy = item.p2.y - chipH - 4;
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(cx, cy, chipW, chipH, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(item.label, cx + padX, cy + chipH / 2);
  }
  ctx.restore();
}

function formatFibLevel(L: number): string {
  return String(L);
}

function formatFibPct(L: number): string {
  const p = L * 100;
  return `${Number.isInteger(p) ? p : Number(p.toFixed(1))}%`;
}

function drawFib(ctx: CanvasRenderingContext2D, item: Extract<Item, { kind: 'fib' }>): void {
  const levels = (item.levels.length ? item.levels : FIB_LEVELS).slice().sort((a, b) => a - b);
  if (levels.length === 0) return;

  const left = Math.min(item.p1.x, item.p2.x);
  const right = Math.max(item.p1.x, item.p2.x);
  const MIN_FIB_W = 16;
  const DEFAULT_FIB_W = 220;
  const xLeft = left;
  const xRight = right - left >= MIN_FIB_W ? right : left + DEFAULT_FIB_W;
  const yAt = (L: number): number => item.p2.y + (item.p1.y - item.p2.y) * L;

  ctx.save();
  for (let i = 0; i < levels.length - 1; i++) {
    const yA = yAt(levels[i]);
    const yB = yAt(levels[i + 1]);
    ctx.globalAlpha = item.opacity * 0.1;
    ctx.fillStyle = fibColor(levels[i + 1]);
    ctx.fillRect(xLeft, Math.min(yA, yB), xRight - xLeft, Math.abs(yB - yA));
  }

  ctx.font = '11px -apple-system, system-ui, sans-serif';
  ctx.textBaseline = 'middle';

  for (const L of levels) {
    const y = yAt(L);
    const col = fibColor(L);
    const key = L === 0.5 || L === 0.618;

    ctx.globalAlpha = item.opacity;
    ctx.strokeStyle = col;
    ctx.lineWidth = key ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(xLeft, y + 0.5);
    ctx.lineTo(xRight, y + 0.5);
    ctx.stroke();

    if (!item.showLabels) continue;

    const label = `${formatFibLevel(L)}  ${formatFibPct(L)}`;
    const padX = 5;
    const chipH = 16;
    const chipW = ctx.measureText(label).width + padX * 2;
    let chipX = xLeft - chipW - 6;
    let textX = chipX + padX;
    if (chipX < 2) {
      chipX = xLeft + 6;
      textX = chipX + padX;
    }

    ctx.globalAlpha = item.opacity;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(chipX, y - chipH / 2, chipW, chipH, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, textX, y);
  }
  ctx.restore();
}

function drawRegion(
  ctx: CanvasRenderingContext2D,
  item: Extract<Item, { kind: 'region' }>,
): void {
  const x = Math.min(item.p1.x, item.p2.x);
  const y = Math.min(item.p1.y, item.p2.y);
  const w = Math.abs(item.p2.x - item.p1.x);
  const h = Math.abs(item.p2.y - item.p1.y);
  ctx.save();
  if (item.marchingAnts) {
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#000000';
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineDashOffset = 5;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  } else {
    ctx.globalAlpha = item.opacity * 0.14;
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.globalAlpha = item.opacity;
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.stroke();

    if (item.label) {
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      const padX = 7;
      const chipH = 20;
      const chipW = ctx.measureText(item.label).width + padX * 2;
      const ly = Math.max(4, y - chipH - 4);
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.roundRect(x, ly, chipW, chipH, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(item.label, x + padX, ly + chipH / 2);
    }
  }
  ctx.restore();
}

function drawEllipse(
  ctx: CanvasRenderingContext2D,
  item: Extract<Item, { kind: 'ellipse' }>,
): void {
  const cx = (item.p1.x + item.p2.x) / 2;
  const cy = (item.p1.y + item.p2.y) / 2;
  const rx = Math.abs(item.p2.x - item.p1.x) / 2;
  const ry = Math.abs(item.p2.y - item.p1.y) / 2;
  ctx.save();
  ctx.globalAlpha = item.opacity;
  ctx.strokeStyle = item.color;
  ctx.lineWidth = item.width;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  if (item.fill) {
    ctx.fillStyle = item.color;
    ctx.fill();
  }
  ctx.stroke();
  ctx.restore();
}

function drawArrow(ctx: CanvasRenderingContext2D, item: Extract<Item, { kind: 'arrow' }>): void {
  const dx = item.p2.x - item.p1.x;
  const dy = item.p2.y - item.p1.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  const angle = Math.atan2(dy, dx);

  const widthBoost = 1 + item.width / 30;
  const headLen = Math.max(12, Math.min(length * 0.22 * widthBoost, length * 0.45));
  const headHalfW = headLen * 0.36;
  const notchDepth = headLen * 0.22;

  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const perpX = -sinA;
  const perpY = cosA;

  const tipX = item.p2.x;
  const tipY = item.p2.y;
  const backX = item.p2.x - headLen * cosA;
  const backY = item.p2.y - headLen * sinA;
  const notchX = backX + notchDepth * cosA;
  const notchY = backY + notchDepth * sinA;
  const wingLX = backX + headHalfW * perpX;
  const wingLY = backY + headHalfW * perpY;
  const wingRX = backX - headHalfW * perpX;
  const wingRY = backY - headHalfW * perpY;

  ctx.save();
  ctx.strokeStyle = item.color;
  ctx.fillStyle = item.color;
  ctx.lineWidth = item.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(item.p1.x, item.p1.y);
  ctx.lineTo(notchX, notchY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(wingLX, wingLY);
  ctx.lineTo(notchX, notchY);
  ctx.lineTo(wingRX, wingRY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawText(ctx: CanvasRenderingContext2D, item: Extract<Item, { kind: 'text' }>): void {
  ctx.save();
  ctx.fillStyle = item.color;
  const family = item.fontFamily ?? 'system-ui, -apple-system, sans-serif';
  ctx.font = `${item.fontSize}px ${family}`;
  ctx.textBaseline = 'top';
  const lines = item.text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], item.at.x, item.at.y + i * item.fontSize * 1.2);
  }
  ctx.restore();
}

function drawCallout(ctx: CanvasRenderingContext2D, item: CalloutShape): void {
  ctx.save();
  const font = '600 12px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.font = font;
  ctx.textBaseline = 'middle';

  const padX = 10;
  const badgeSize = item.badge ? 20 : 0;
  const gap = item.badge ? 7 : 0;
  const textW = Math.min(240, ctx.measureText(item.text).width);
  const pillW = padX * 2 + badgeSize + gap + textW;
  const pillH = 30;
  const px = item.at.x;
  const py = item.at.y;

  // Optional crisp pointer arrow from pill center toward target.
  if (item.target) {
    const startX = px + pillW / 2;
    const startY = py + pillH / 2;
    drawArrow(ctx, {
      kind: 'arrow',
      id: `${item.id}-ptr`,
      p1: { x: startX, y: startY },
      p2: item.target,
      color: item.color,
      width: 2.2,
    });
    // Subtle target ring
    ctx.beginPath();
    ctx.arc(item.target.x, item.target.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = item.color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Dark glass pill with colored accent ring for universal readability on light/dark screens.
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = 'rgba(18, 18, 22, 0.90)';
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 10);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = item.color;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  let cursorX = px + padX;
  if (item.badge) {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(cursorX + badgeSize / 2, py + pillH / 2, badgeSize / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(item.badge, cursorX + badgeSize / 2, py + pillH / 2 + 0.5);
    ctx.textAlign = 'left';
    cursorX += badgeSize + gap;
  }

  ctx.font = font;
  ctx.fillStyle = '#f4f4f5';
  ctx.fillText(item.text, cursorX, py + pillH / 2 + 0.5, 240);
  ctx.restore();
}
