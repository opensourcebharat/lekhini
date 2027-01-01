import type {
  AgentActionPreset,
  ArrowShape,
  CalloutShape,
  Item,
  LineShape,
  RegionShape,
  ScreenRegionContext,
} from '../../../shared/types';
import type { AgentToolDef } from '../types';

export const AGENT_TOOL_DEFS: AgentToolDef[] = [
  {
    name: 'draw_annotations',
    description:
      'Draw crisp visual annotations directly onto the user\'s live screen overlay inside the captured region. ' +
      'Use normalized 0..1000 coordinates where (0,0) is top-left of the image and (1000,1000) is bottom-right. ' +
      'Keep annotations minimal, well-spaced, and high-signal (typically 1-6 items).',
    parameters: {
      type: 'object',
      properties: {
        replace_existing_ai: {
          type: 'boolean',
          description: 'If true, clear previous AI annotations before placing these new ones.',
        },
        annotations: {
          type: 'array',
          description: 'List of visual annotations to place on screen.',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: ['highlight', 'arrow', 'callout', 'level'],
                description:
                  'highlight: translucent box around [x1,y1,x2,y2]; ' +
                  'arrow: pointer from [x1,y1] to [x2,y2]; ' +
                  'callout: floating pill badge+label at [x1,y1] optionally pointing to [x2,y2]; ' +
                  'level: horizontal reference line across the region at y=y1 with label.',
              },
              x1: { type: 'number', description: 'Normalized X (0..1000)' },
              y1: { type: 'number', description: 'Normalized Y (0..1000)' },
              x2: { type: 'number', description: 'Optional second normalized X (0..1000)' },
              y2: { type: 'number', description: 'Optional second normalized Y (0..1000)' },
              label: { type: 'string', description: 'Short concise text (max ~48 chars)' },
              badge: { type: 'string', description: 'Optional 1-2 char badge e.g. "1", "2", "!"' },
              color: {
                type: 'string',
                description: 'Hex color e.g. "#ef4444" (red), "#3b82f6" (blue), "#22c55e" (green), "#f59e0b" (amber), "#8b5cf6" (violet)',
              },
            },
            required: ['type', 'x1', 'y1'],
          },
        },
      },
      required: ['annotations'],
    },
  },
  {
    name: 'extract_to_clipboard',
    description:
      'Copy cleanly extracted structured content (code, markdown table, LaTeX equation, JSON, or plain text) straight to the user\'s clipboard.',
    parameters: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['code', 'markdown', 'latex', 'json', 'text'],
        },
        label: {
          type: 'string',
          description: 'Short label describing what was copied, e.g. "TypeScript snippet" or "Markdown table".',
        },
        content: {
          type: 'string',
          description: 'The clean extracted content to place on the clipboard (no wrapping code fences unless markdown).',
        },
      },
      required: ['kind', 'content'],
    },
  },
  {
    name: 'clear_ai_annotations',
    description: 'Remove previous AI-drawn annotations from the screen without touching user drawings.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
];

export const PRESET_USER_PROMPTS: Record<AgentActionPreset, string> = {
  ask:
    'Solve or answer whatever is shown in this image. Give the direct answer and concise steps. ' +
    'If visual callouts on screen would make the answer much clearer, use draw_annotations.',
  explain_annotate:
    'Explain what is shown in this screen region clearly and concisely. ' +
    'Use draw_annotations to place 2–5 numbered callouts, arrows, or highlights directly on the key elements you reference.',
  solve_point:
    'Solve the problem, bug, or question shown in this image step by step. ' +
    'Use draw_annotations to highlight the key error/equation and point directly to the answer or fix.',
  extract:
    'Extract the primary structured content from this image (code, table as Markdown, math as LaTeX, JSON, or clean text). ' +
    'Call extract_to_clipboard with the clean result, then confirm concisely what was copied.',
  chart_analyst:
    'Analyze this price chart: identify trend, key support/resistance zones, and probabilistic scenarios with invalidation levels. ' +
    'Use draw_annotations (type "level" and "callout") to mark the key S/R levels directly on the chart.',
  cleanup_ink:
    'Transcribe and organize the hand-drawn notes or rough diagram in this image into crisp, clean text/callouts. ' +
    'Use draw_annotations to place tidy callout labels and also call extract_to_clipboard with the clean text.',
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function safeColor(raw: unknown, fallback = '#3b82f6'): string {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim()) ? raw.trim() : fallback;
}

function clampNorm(v: unknown, fallback = 500): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1000, v));
}

function mapCoord(
  nx: number,
  ny: number,
  region: ScreenRegionContext,
): { x: number; y: number } {
  return {
    x: Math.round(region.x + (nx / 1000) * region.w),
    y: Math.round(region.y + (ny / 1000) * region.h),
  };
}

let aiItemSeq = 0;
function nextAiId(prefix: string): string {
  aiItemSeq += 1;
  return `ai-${prefix}-${Date.now().toString(36)}-${aiItemSeq}`;
}

// Convert validated LLM tool arguments into concrete overlay vector Items
// mapped accurately onto the snipped display region.
export function buildItemsFromAnnotationArgs(
  args: Record<string, unknown>,
  region: ScreenRegionContext,
  aiBatchId: string,
): { items: Item[]; replaceExistingAi: boolean } {
  const rawList = Array.isArray(args.annotations) ? args.annotations.slice(0, 12) : [];
  const replaceExistingAi = Boolean(args.replace_existing_ai);
  const items: Item[] = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const type = rec.type;
    const color = safeColor(rec.color, '#8b5cf6');
    const label =
      typeof rec.label === 'string' ? rec.label.trim().slice(0, 64) : undefined;
    const badge =
      typeof rec.badge === 'string' ? rec.badge.trim().slice(0, 3) : undefined;

    const p1 = mapCoord(clampNorm(rec.x1, 100), clampNorm(rec.y1, 100), region);

    if (type === 'highlight') {
      const p2 = mapCoord(
        clampNorm(rec.x2, Math.min(1000, clampNorm(rec.x1, 100) + 200)),
        clampNorm(rec.y2, Math.min(1000, clampNorm(rec.y1, 100) + 120)),
        region,
      );
      const item: RegionShape = {
        kind: 'region',
        id: nextAiId('hi'),
        p1,
        p2,
        color,
        opacity: 0.92,
        label,
        aiBatchId,
      };
      items.push(item);
    } else if (type === 'arrow') {
      const p2 = mapCoord(
        clampNorm(rec.x2, Math.min(1000, clampNorm(rec.x1, 100) + 150)),
        clampNorm(rec.y2, clampNorm(rec.y1, 100)),
        region,
      );
      const item: ArrowShape = {
        kind: 'arrow',
        id: nextAiId('arr'),
        p1,
        p2,
        color,
        width: 3,
        aiBatchId,
      };
      items.push(item);
    } else if (type === 'level') {
      const left = mapCoord(0, clampNorm(rec.y1, 500), region);
      const right = mapCoord(1000, clampNorm(rec.y1, 500), region);
      const item: LineShape = {
        kind: 'line',
        id: nextAiId('lvl'),
        p1: left,
        p2: right,
        color,
        width: 2,
        opacity: 0.92,
        label: label || 'Level',
        aiBatchId,
      };
      items.push(item);
    } else if (type === 'callout') {
      const hasTarget = typeof rec.x2 === 'number' && typeof rec.y2 === 'number';
      const target = hasTarget
        ? mapCoord(clampNorm(rec.x2), clampNorm(rec.y2), region)
        : undefined;
      const item: CalloutShape = {
        kind: 'callout',
        id: nextAiId('call'),
        at: p1,
        target,
        text: label || 'Note',
        badge,
        color,
        aiBatchId,
      };
      items.push(item);
    }
  }

  return { items, replaceExistingAi };
}
