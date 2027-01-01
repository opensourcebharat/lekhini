import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { groupToolsForProfile } from '../../shared/toolGroups';
import type {
  FlyoutId,
  GroupId,
  ProfileId,
  Theme,
  ToolId,
  ToolSettings,
} from '../../shared/types';
import { ToolButton } from '../toolbar/ToolButton';
import { ColorFlyout } from '../toolbar/ColorFlyout';
import { TOOL_BY_ID, toolHint } from '../toolbar/toolDefs';

interface Snapshot {
  flyout: FlyoutId | null;
  activeTool: ToolId;
  settings: ToolSettings;
  theme: Theme;
  profile: ProfileId;
}

const GROUP_LABELS: Record<GroupId, string> = { draw: 'Drawing tools', shapes: 'Shapes' };

function resolveTheme(t: Theme): 'dark' | 'light' {
  if (t === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return t;
}

export function FlyoutWindowApp() {
  const [hub, setHub] = createSignal<Snapshot | null>(null);
  let cardEl: HTMLDivElement | undefined;

  onMount(() => {
    void window.pen.hub.get().then((s) => setHub(s as Snapshot));
    const off = window.pen.hub.onBroadcast((s) => setHub(s as Snapshot));
    onCleanup(off);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void window.pen.hub.update({ flyout: null });
    };
    window.addEventListener('keydown', onKey);
    onCleanup(() => window.removeEventListener('keydown', onKey));
  });

  createEffect(() => {
    const s = hub();
    if (!s || s.flyout === null) return;
    void s.profile;
    void s.activeTool;
    if (!cardEl) return;
    void window.pen.flyout.setSize({
      w: Math.ceil(cardEl.offsetWidth),
      h: Math.ceil(cardEl.offsetHeight),
    });
  });

  const setTool = (id: ToolId) =>
    void window.pen.hub.update({ activeTool: id, drawMode: true, flyout: null });
  const setColor = (c: string) => void window.pen.hub.update({ settings: { color: c } });
  const setWidth = (n: number) => void window.pen.hub.update({ settings: { width: n } });

  return (
    <Show when={hub()?.flyout} keyed>
      {(fid) => {
        const s = hub()!;
        return (
          <div class="bar flyout-window" data-theme={resolveTheme(s.theme)}>
            <div
              ref={cardEl}
              class="flyout-card is-window"
              role="menu"
              aria-label={fid === 'color' ? 'Color and thickness' : GROUP_LABELS[fid as GroupId]}
            >
              <Show
                when={fid === 'color'}
                fallback={
                  <For each={groupToolsForProfile(fid as GroupId, s.profile)}>
                    {(t) => (
                      <ToolButton
                        active={hub()!.activeTool === t}
                        title={`${TOOL_BY_ID[t].label} · ${toolHint(TOOL_BY_ID[t].hint)}`}
                        label={TOOL_BY_ID[t].label}
                        onClick={() => setTool(t)}
                      >
                        {TOOL_BY_ID[t].icon()}
                      </ToolButton>
                    )}
                  </For>
                }
              >
                <ColorFlyout
                  color={hub()!.settings.color}
                  width={hub()!.settings.width}
                  tool={hub()!.activeTool}
                  onColor={setColor}
                  onWidth={setWidth}
                />
              </Show>
            </div>
          </div>
        );
      }}
    </Show>
  );
}
