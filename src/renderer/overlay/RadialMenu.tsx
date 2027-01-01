import { For } from 'solid-js';
import { PINNED_COLORS } from '../../shared/constants';
import type { ToolId } from '../../shared/types';
import { TOOL_BY_ID } from '../toolbar/toolDefs';

interface Props {
  x: number;
  y: number;
  activeTool: ToolId;
  activeColor: string;
  onSelectTool: (tool: ToolId) => void;
  onSelectColor: (color: string) => void;
  onClose: () => void;
}

const RADIAL_TOOLS: ToolId[] = [
  'pen',
  'highlighter',
  'laser',
  'arrow',
  'region',
  'text',
  'eraser',
  'snip',
];

// Sleek on-cursor Radial Quick Wheel: right-click anywhere while drawing
// to switch tools or colors with zero mouse travel to the toolbar.
export function RadialMenu(props: Props) {
  const RADIUS = 68;
  const SIZE = 184;
  const half = SIZE / 2;

  const clampedX = () => Math.max(half + 12, Math.min(props.x, window.innerWidth - half - 12));
  const clampedY = () => Math.max(half + 12, Math.min(props.y, window.innerHeight - half - 28));

  return (
    <div
      class="radial-backdrop"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div
        class="radial-wheel"
        style={{
          left: `${clampedX() - half}px`,
          top: `${clampedY() - half}px`,
          width: `${SIZE}px`,
          height: `${SIZE}px`,
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div class="radial-ring" />
        <For each={RADIAL_TOOLS}>
          {(toolId, idx) => {
            const angle = (idx() / RADIAL_TOOLS.length) * Math.PI * 2 - Math.PI / 2;
            const bx = half + Math.cos(angle) * RADIUS - 19;
            const by = half + Math.sin(angle) * RADIUS - 19;
            const def = TOOL_BY_ID[toolId];
            return (
              <button
                type="button"
                class={`radial-node ${props.activeTool === toolId ? 'active' : ''}`}
                style={{ left: `${bx}px`, top: `${by}px` }}
                title={`${def.label} (${def.hint})`}
                onClick={() => {
                  props.onSelectTool(toolId);
                  props.onClose();
                }}
              >
                {def.icon()}
              </button>
            );
          }}
        </For>

        <div class="radial-center">
          <div class="radial-colors">
            <For each={PINNED_COLORS}>
              {(c) => (
                <button
                  type="button"
                  class={`radial-swatch ${props.activeColor.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
                  style={{ background: c }}
                  title={c}
                  onClick={() => {
                    props.onSelectColor(c);
                    props.onClose();
                  }}
                />
              )}
            </For>
          </div>
        </div>
      </div>
    </div>
  );
}
