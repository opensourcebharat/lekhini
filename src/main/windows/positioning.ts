import type { DockEdge, Orientation, ToolbarAnchor } from '../../shared/types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  w: number;
  h: number;
}

export const EDGE_MARGIN = 12;
export const SNAP_THRESHOLD = 28;

export function clamp(v: number, lo: number, hi: number): number {
  if (hi < lo) return lo;
  return Math.max(lo, Math.min(hi, v));
}

// Screens with tight vertical or horizontal workAreas (e.g. 13" laptops or
// 1080p @ 150% scaling) automatically switch to compact density so the bar
// never clips vertically or collides with OS docks/taskbars.
export function isCompactScreen(workArea: Rect): boolean {
  return workArea.height < 820 || workArea.width < 1280;
}

// Project a display-relative ToolbarAnchor onto concrete clamped screen coordinates.
export function projectAnchorToBounds(
  anchor: ToolbarAnchor,
  workArea: Rect,
  size: Size,
): { x: number; y: number; width: number; height: number } {
  const w = Math.min(size.w, Math.max(60, workArea.width - EDGE_MARGIN * 2));
  const h = Math.min(size.h, Math.max(60, workArea.height - EDGE_MARGIN * 2));
  const minX = workArea.x + EDGE_MARGIN;
  const maxX = workArea.x + workArea.width - w - EDGE_MARGIN;
  const minY = workArea.y + EDGE_MARGIN;
  const maxY = workArea.y + workArea.height - h - EDGE_MARGIN;
  const r = clamp(anchor.ratio ?? 0.5, 0, 1);

  let x: number;
  let y: number;

  switch (anchor.edge) {
    case 'left':
      x = minX;
      y = Math.round(minY + (maxY - minY) * r);
      break;
    case 'right':
      x = maxX;
      y = Math.round(minY + (maxY - minY) * r);
      break;
    case 'top':
      x = Math.round(minX + (maxX - minX) * r);
      y = minY;
      break;
    case 'bottom':
      x = Math.round(minX + (maxX - minX) * r);
      y = maxY;
      break;
    case 'float': {
      const fx = clamp(anchor.floatX ?? 0.5, 0, 1);
      const fy = clamp(anchor.floatY ?? 0.1, 0, 1);
      x = Math.round(minX + (maxX - minX) * fx);
      y = Math.round(minY + (maxY - minY) * fy);
      break;
    }
  }

  return {
    x: clamp(x, minX, maxX),
    y: clamp(y, minY, maxY),
    width: w,
    height: h,
  };
}

// Derive a normalized anchor after a user drags the toolbar, snapping
// magnetically when the window finishes within SNAP_THRESHOLD of any edge.
export function snapBoundsToAnchor(
  bounds: Rect,
  displayId: number,
  workArea: Rect,
): { anchor: ToolbarAnchor; snappedBounds: Rect } {
  const minX = workArea.x + EDGE_MARGIN;
  const maxX = workArea.x + workArea.width - bounds.width - EDGE_MARGIN;
  const minY = workArea.y + EDGE_MARGIN;
  const maxY = workArea.y + workArea.height - bounds.height - EDGE_MARGIN;

  const distLeft = Math.abs(bounds.x - minX);
  const distRight = Math.abs(bounds.x - maxX);
  const distTop = Math.abs(bounds.y - minY);
  const distBottom = Math.abs(bounds.y - maxY);

  const candidates: { edge: DockEdge; dist: number }[] = (
    [
      { edge: 'left', dist: distLeft },
      { edge: 'right', dist: distRight },
      { edge: 'top', dist: distTop },
      { edge: 'bottom', dist: distBottom },
    ] as { edge: DockEdge; dist: number }[]
  ).sort((a, b) => a.dist - b.dist);

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const normX = clamp((bounds.x - minX) / spanX, 0, 1);
  const normY = clamp((bounds.y - minY) / spanY, 0, 1);

  let anchor: ToolbarAnchor;
  if (candidates[0].dist <= SNAP_THRESHOLD) {
    const edge = candidates[0].edge;
    const ratio = edge === 'left' || edge === 'right' ? normY : normX;
    anchor = { displayId, edge, ratio };
  } else {
    anchor = { displayId, edge: 'float', ratio: normY, floatX: normX, floatY: normY };
  }

  const projected = projectAnchorToBounds(anchor, workArea, {
    w: bounds.width,
    h: bounds.height,
  });

  return { anchor, snappedBounds: projected };
}

// Compute flyout placement beside the anchor button, always opening inward
// toward screen center and never overflowing the display workArea.
export function placeFlyout(
  toolbarBounds: Rect,
  anchorRect: { x: number; y: number; w: number; h: number },
  flyoutSize: Size,
  workArea: Rect,
  orientation: Orientation,
  gap = 10,
): { x: number; y: number } {
  const minX = workArea.x + 8;
  const maxX = workArea.x + workArea.width - flyoutSize.w - 8;
  const minY = workArea.y + 8;
  const maxY = workArea.y + workArea.height - flyoutSize.h - 8;

  if (orientation === 'v') {
    const barCenterX = toolbarBounds.x + toolbarBounds.width / 2;
    const screenCenterX = workArea.x + workArea.width / 2;
    const growLeft = barCenterX > screenCenterX;
    const x = growLeft
      ? toolbarBounds.x - gap - flyoutSize.w
      : toolbarBounds.x + toolbarBounds.width + gap;
    const y = toolbarBounds.y + anchorRect.y + anchorRect.h / 2 - flyoutSize.h / 2;
    return { x: Math.round(clamp(x, minX, maxX)), y: Math.round(clamp(y, minY, maxY)) };
  }

  // Horizontal mode: open below if room, else flip above the bar.
  const spaceBelow = workArea.y + workArea.height - (toolbarBounds.y + toolbarBounds.height + gap);
  const openAbove = spaceBelow < flyoutSize.h + 8;
  const x = toolbarBounds.x + anchorRect.x + anchorRect.w / 2 - flyoutSize.w / 2;
  const y = openAbove
    ? toolbarBounds.y - gap - flyoutSize.h
    : toolbarBounds.y + toolbarBounds.height + gap;

  return { x: Math.round(clamp(x, minX, maxX)), y: Math.round(clamp(y, minY, maxY)) };
}
