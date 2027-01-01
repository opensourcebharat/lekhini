import type { JSX } from 'solid-js';
import {
  ArrowRight,
  Camera,
  Check,
  Circle,
  Copy,
  Crop,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  GripHorizontal,
  Hand,
  Highlighter,
  KeyRound,
  Layers,
  Minimize2,
  Minus,
  Monitor,
  Moon,
  PenTool,
  Pencil,
  Presentation,
  Redo2,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  SlidersHorizontal,
  Sparkles,
  SquareDashed,
  Sun,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  X,
} from 'lucide-solid';

const ICON_PROPS = { size: 19, strokeWidth: 1.75 } as const;

export const Icons = {
  pencil: () => <Pencil {...ICON_PROPS} />,
  pen: () => <PenTool {...ICON_PROPS} />,
  highlighter: () => <Highlighter {...ICON_PROPS} />,
  laser: () => <Flame {...ICON_PROPS} />,
  eraser: () => <Eraser {...ICON_PROPS} />,
  hand: () => <Hand {...ICON_PROPS} />,
  line: () => <Minus {...ICON_PROPS} />,
  trendline: () => <TrendingUp {...ICON_PROPS} />,
  fib: () => <Layers {...ICON_PROPS} />,
  region: () => <SquareDashed {...ICON_PROPS} />,
  snip: () => <Crop {...ICON_PROPS} />,
  ellipse: () => <Circle {...ICON_PROPS} />,
  whiteboard: () => <Presentation {...ICON_PROPS} />,
  arrow: () => <ArrowRight {...ICON_PROPS} />,
  text: () => <Type {...ICON_PROPS} />,
  undo: () => <Undo2 {...ICON_PROPS} />,
  redo: () => <Redo2 {...ICON_PROPS} />,
  clear: () => <Trash2 {...ICON_PROPS} />,
  camera: () => <Camera {...ICON_PROPS} />,
  orient: () => <GripHorizontal {...ICON_PROPS} />,
  close: () => <X size={15} strokeWidth={2} />,
  minus: () => <Minus size={15} strokeWidth={2} />,
  sun: () => <Sun size={16} strokeWidth={1.8} />,
  moon: () => <Moon size={16} strokeWidth={1.8} />,
  system: () => <Monitor size={16} strokeWidth={1.8} />,
  gear: () => <Settings {...ICON_PROPS} />,
  check: () => <Check size={14} strokeWidth={2.2} />,
  thickness: () => <SlidersHorizontal size={16} strokeWidth={1.8} />,
  collapse: () => <Minimize2 size={15} strokeWidth={1.8} />,
  eye: () => <Eye {...ICON_PROPS} />,
  eyeOff: () => <EyeOff {...ICON_PROPS} />,
  sparkles: () => <Sparkles {...ICON_PROPS} />,
  send: () => <Send size={15} strokeWidth={1.9} />,
  key: () => <KeyRound size={15} strokeWidth={1.8} />,
  external: () => <ExternalLink size={13} strokeWidth={1.8} />,
  refresh: () => <RefreshCw size={14} strokeWidth={1.8} />,
  copy: () => <Copy size={13} strokeWidth={1.8} />,
  undoSmall: () => <RotateCcw size={13} strokeWidth={1.9} />,
};

const _logoMods = import.meta.glob('../../../build/icon.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const LOGO_PNG_URL: string | undefined = Object.values(_logoMods)[0];

export const Logo = (): JSX.Element => {
  if (LOGO_PNG_URL) {
    return (
      <img
        src={LOGO_PNG_URL}
        alt="Lekhini"
        width="24"
        height="24"
        style={{ 'border-radius': '7px', display: 'block' }}
      />
    );
  }
  return (
    <svg width="24" height="24" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="lg2" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#60a5fa" />
          <stop offset="100%" stop-color="#8b5cf6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#lg2)" />
      <path
        d="M9.5 22.5l1.2-3.6L20 9.6l2.4 2.4-9.3 9.3-3.6 1.2z"
        fill="#ffffff"
        stroke="#ffffff"
        stroke-width="0.6"
        stroke-linejoin="round"
      />
    </svg>
  );
};
