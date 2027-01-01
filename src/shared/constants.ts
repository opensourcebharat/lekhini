import type { ToolId, ToolSettings } from './types';

export const GRAPHITE_COLOR = '#3a3a3c';

export const DEFAULT_SETTINGS: ToolSettings = {
  color: GRAPHITE_COLOR,
  width: 2,
  opacity: 1,
};

export const HIGHLIGHTER_DEFAULT: ToolSettings = {
  color: '#facc15',
  width: 18,
  opacity: 0.36,
};

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0];

export const FIB_COLORS: Record<string, string> = {
  '0': '#9598a1',
  '0.236': '#f23645',
  '0.382': '#ff9800',
  '0.5': '#4caf50',
  '0.618': '#089981',
  '0.786': '#2962ff',
  '1': '#9598a1',
};

export function fibColor(level: number): string {
  return FIB_COLORS[String(level)] ?? '#9598a1';
}

export const SNAP_ANGLES_DEG = [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180];

export const SOLVE_FIRST_TURN =
  'Solve or answer whatever is shown in this image. If it contains a ' +
  'problem, question, equation, or task, work it out and give the final ' +
  'answer with the key steps — do not just describe what you see.';

// Initial glass-pill dimensions before renderer reports measured content size.
export const TOOLBAR_SIZES = {
  h: { w: 740, h: 58 },
  v: { w: 60, h: 580 },
};

// Docked drawer dimensions (AI Agent Drawer / Settings Drawer / Status).
export const SETTINGS_EXTRA = {
  h: { w: 0, h: 360 },
  v: { w: 340, h: 0 },
};

export const TOOLBAR_W = TOOLBAR_SIZES.h.w;
export const TOOLBAR_H = TOOLBAR_SIZES.h.h;

export const HISTORY_LIMIT = 100;

export const HOTKEYS = {
  toggleDrawMode: 'CommandOrControl+Shift+D',
  screenshot: 'CommandOrControl+Shift+S',
  clear: 'CommandOrControl+Shift+C',
  undo: 'CommandOrControl+Z',
  redo: 'CommandOrControl+Shift+Z',
  copySnip: 'CommandOrControl+C',
};

export const TOOL_HOTKEYS: Record<string, ToolId> = {
  q: 'pencil',
  p: 'pen',
  h: 'highlighter',
  z: 'laser',
  e: 'eraser',
  m: 'hand',
  l: 'line',
  t: 'trendline',
  f: 'fib',
  r: 'region',
  o: 'ellipse',
  a: 'arrow',
  x: 'text',
  c: 'snip',
};

export const THICKNESS_PRESETS: Record<
  'pencil' | 'pen' | 'eraser' | 'highlighter' | 'shape',
  number[]
> = {
  pencil: [0.8, 1.5, 2.5, 4, 6],
  pen: [2, 4, 7, 12, 18],
  eraser: [12, 20, 32, 48, 64],
  highlighter: [14, 20, 28, 36, 48],
  shape: [1.5, 2.5, 4, 6],
};

export const SHAPE_WIDTH_TOOLS = new Set<ToolId>([
  'line',
  'trendline',
  'arrow',
  'ellipse',
]);

// Curated modern high-contrast annotation palette.
export const COLOR_PRESETS = [
  '#18181b', // Ink Black
  '#ffffff', // Crisp White
  '#ef4444', // Crimson
  '#f97316', // Amber Orange
  '#eab308', // Highlighter Yellow
  '#22c55e', // Emerald
  '#06b6d4', // Cyan
  '#3b82f6', // Electric Blue
  '#8b5cf6', // Violet
  '#ec4899', // Rose
  '#64748b', // Slate
  '#14b8a6', // Teal
];

export const PINNED_COLORS = [
  '#18181b',
  '#ef4444',
  '#3b82f6',
  '#22c55e',
  '#eab308',
  '#8b5cf6',
];
