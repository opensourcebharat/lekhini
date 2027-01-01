import type { Item, Point, ProfileId, ToolSettings } from '../../../shared/types';
import type { PointerSample } from '../canvas/pointerPipeline';

export interface ToolContext {
  settings: ToolSettings;
  items(): Item[];
  selectedId(): string | null;
  setDraft(item: Item | null, predicted?: Point[]): void;
  pushLaser(x: number, y: number, color: string): void;
  commit(item: Item): void;
  commitShapeAndSelect(item: Item): void;
  remove(predicate: (item: Item) => boolean): void;
  setItem(id: string, next: Item): void;
  setSelected(id: string | null): void;
  snapshot(): void;
  requestFocus(): Promise<void>;
  releaseFocus(): Promise<void>;
  promptText(at: { x: number; y: number }, onCommit: (text: string) => void): void;
  drawMode(): boolean;
  profile(): ProfileId;
  defaultFont(): string;
}

export interface Tool {
  id: string;
  onDown(sample: PointerSample, ctx: ToolContext): void;
  onMove(samples: PointerSample[], ctx: ToolContext, predicted?: PointerSample[]): void;
  onUp(sample: PointerSample, ctx: ToolContext): void;
}

let counter = 0;
export function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}
