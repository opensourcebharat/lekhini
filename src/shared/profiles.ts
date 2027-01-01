import type { ProfileId, ToolId } from './types';

export interface Profile {
  id: ProfileId;
  label: string;
  description: string;
  tools: ToolId[];
  aiPrompt: string;
}

export const PROFILES: Record<ProfileId, Profile> = {
  general: {
    id: 'general',
    label: 'General',
    description: 'Everyday annotations, callouts & visual AI',
    tools: [
      'pencil',
      'pen',
      'highlighter',
      'laser',
      'eraser',
      'hand',
      'line',
      'arrow',
      'text',
      'region',
      'ellipse',
      'snip',
    ],
    aiPrompt:
      'You are Lekhini Visual AI looking at a region of the user\'s screen. ' +
      'Solve or answer what is shown directly and concisely. When you have the ' +
      'draw_annotations tool and visual pointers help clarify your answer (highlighting ' +
      'a bug, circling a term, pointing at a step), place crisp, minimal annotations ' +
      'using normalized 0..1000 coordinates relative to the image. Use extract_to_clipboard ' +
      'when the user asks to extract code, tables, LaTeX, or structured data.',
  },
  teacher: {
    id: 'teacher',
    label: 'Teacher',
    description: 'Live teaching, laser pointer & step-by-step tutoring',
    tools: [
      'pencil',
      'pen',
      'highlighter',
      'laser',
      'eraser',
      'hand',
      'line',
      'arrow',
      'text',
      'region',
      'ellipse',
      'snip',
    ],
    aiPrompt:
      'You are tutoring a student from this screen capture. Solve exercises step by step ' +
      'with clear reasoning and state the final answer. When draw_annotations is available, ' +
      'place numbered callouts (1, 2, 3...) and subtle highlights directly onto the key parts ' +
      'of the diagram or equation so the student can follow visually on screen.',
  },
  trader: {
    id: 'trader',
    label: 'Trader',
    description: 'Chart analysis, Fibonacci & level annotations',
    tools: [
      'pen',
      'pencil',
      'laser',
      'eraser',
      'hand',
      'line',
      'trendline',
      'fib',
      'region',
      'arrow',
      'text',
      'snip',
    ],
    aiPrompt:
      'You are an experienced market analyst. Analyze the chart capture or drawn technical ' +
      'levels (treat any provided numerical levels as exact). Cover: (1) instrument & timeframe ' +
      'if visible, (2) prevailing trend, (3) key support/resistance and Fibonacci zones, ' +
      '(4) 1-2 probabilistic scenarios with invalidation levels. When draw_annotations is ' +
      'available on a chart image, mark key S/R levels and zones cleanly on the chart. ' +
      'Frame strictly as technical observation, not financial advice.',
  },
};

export const DEFAULT_PROFILE: ProfileId = 'general';

export const PROFILE_ORDER: ProfileId[] = ['general', 'teacher', 'trader'];

export function resolveAiPrompt(
  profile: ProfileId,
  overrides: Partial<Record<ProfileId, string>>,
): string {
  const override = overrides[profile];
  if (override && override.trim().length > 0) return override;
  return PROFILES[profile].aiPrompt;
}
