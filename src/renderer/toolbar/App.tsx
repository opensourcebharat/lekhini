import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { PINNED_COLORS } from '../../shared/constants';
import { PROFILES } from '../../shared/profiles';
import { groupOf, groupToolsForProfile, GROUP_IDS } from '../../shared/toolGroups';
import type {
  ChatSessionPayload,
  CustomProviderConfig,
  FlyoutId,
  GroupId,
  Orientation,
  PlatformCapabilities,
  ProfileId,
  ProviderId,
  Theme,
  ToolId,
  ToolSettings,
  UpdateStatus,
  Whiteboard,
} from '../../shared/types';
import { Icons, Logo } from './icons';
import { ChatPanel } from './ChatPanel';
import { ToolButton } from './ToolButton';
import { GroupButton } from './GroupButton';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TOOL_BY_ID, toolHint } from './toolDefs';

type PanelKind = 'permission' | 'error';

interface HubSnapshot {
  activeTool: ToolId;
  drawMode: boolean;
  settings: ToolSettings;
  orientation: Orientation;
  minimized: boolean;
  whiteboard: Whiteboard;
  theme: Theme;
  profile: ProfileId;
  settingsOpen: boolean;
  flyout: FlyoutId | null;
  groupLastTool: Partial<Record<GroupId, ToolId>>;
  perToolWidth: { pencil: number; pen: number; eraser: number; highlighter: number; shape: number };
  saveDir: string | null;
  alwaysAskSavePath: boolean;
  statusPanelOpen: boolean;
  chatOpen: boolean;
  aiActiveProvider: ProviderId | null;
  aiActiveModel: string | null;
  aiProfilePrompts: Partial<Record<ProfileId, string>>;
  aiCustomProvider: CustomProviderConfig | null;
  aiGoogleOAuthClientId: string | null;
  defaultTextFont: string;
  autoUpdate: boolean;
}

type ToolSlot =
  | { kind: 'tool'; tool: ToolId }
  | { kind: 'group'; group: GroupId; tools: ToolId[] };

const SLOT_ORDER: (ToolId | GroupId)[] = ['draw', 'eraser', 'hand', 'shapes', 'text', 'snip'];
const GROUP_LABELS: Record<GroupId, string> = { draw: 'Drawing & Laser', shapes: 'Shapes' };

function resolveTheme(theme: Theme, systemDark: boolean): 'dark' | 'light' {
  if (theme === 'system') return systemDark ? 'dark' : 'light';
  return theme;
}

export function ToolbarApp() {
  const [hub, setHub] = createSignal<HubSnapshot>({
    activeTool: 'pen',
    drawMode: false,
    settings: { color: '#3a3a3c', width: 4, opacity: 1 },
    orientation: 'v',
    minimized: false,
    whiteboard: 'off',
    theme: 'system',
    profile: 'general',
    settingsOpen: false,
    flyout: null,
    groupLastTool: {},
    perToolWidth: { pencil: 2, pen: 4, eraser: 20, highlighter: 18, shape: 2 },
    saveDir: null,
    alwaysAskSavePath: false,
    statusPanelOpen: false,
    chatOpen: false,
    aiActiveProvider: null,
    aiActiveModel: null,
    aiProfilePrompts: {},
    aiCustomProvider: null,
    aiGoogleOAuthClientId: null,
    defaultTextFont: 'system-ui, -apple-system, sans-serif',
    autoUpdate: true,
  });

  const [systemDark, setSystemDark] = createSignal(
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const [capabilities, setCapabilities] = createSignal<PlatformCapabilities>({
    platform: 'darwin',
    isWayland: false,
    encryptionAvailable: true,
    compactDensity: false,
  });
  const [settingsOnLeft, setSettingsOnLeft] = createSignal(false);
  const [settingsTab, setSettingsTab] = createSignal<'general' | 'ai' | 'updates' | 'about'>('general');
  const [panelKind, setPanelKind] = createSignal<PanelKind | null>(null);
  const [panelError, setPanelError] = createSignal<string | null>(null);
  const [permStuck, setPermStuck] = createSignal(false);
  const [savedToast, setSavedToast] = createSignal<string | null>(null);
  const [chatSession, setChatSession] = createSignal<ChatSessionPayload | null>(null);
  const [appInfo, setAppInfo] = createSignal({ name: 'Lekhini', version: '2.0.0', packaged: false });
  const [updateStatus, setUpdateStatus] = createSignal<UpdateStatus>({
    state: 'idle',
    currentVersion: '2.0.0',
  });

  let barMainEl: HTMLDivElement | undefined;
  let toastTimer: number | null = null;

  const resolvedTheme = createMemo(() => resolveTheme(hub().theme, systemDark()));
  const aiReady = createMemo(() => hub().aiActiveProvider !== null);

  const slots = createMemo<ToolSlot[]>(() => {
    const profile = hub().profile;
    const allowed = new Set(PROFILES[profile].tools);
    const out: ToolSlot[] = [];
    for (const id of SLOT_ORDER) {
      if ((GROUP_IDS as string[]).includes(id)) {
        const gid = id as GroupId;
        const members = groupToolsForProfile(gid, profile);
        if (members.length === 1) out.push({ kind: 'tool', tool: members[0] });
        else if (members.length > 1) out.push({ kind: 'group', group: gid, tools: members });
      } else if (allowed.has(id as ToolId)) {
        out.push({ kind: 'tool', tool: id as ToolId });
      }
    }
    return out;
  });

  const measureBarSize = () => {
    const s = hub();
    if (s.minimized || !barMainEl) return;
    if (s.orientation === 'v') {
      const h = Math.ceil(barMainEl.scrollHeight + 4);
      if (h > 40) void window.pen.win.setContentSize({ axis: 'v', size: h });
    } else {
      const w = Math.ceil(barMainEl.scrollWidth + 4);
      if (w > 40) void window.pen.win.setContentSize({ axis: 'h', size: w });
    }
  };

  createEffect(() => {
    const s = hub();
    void s.orientation;
    void s.minimized;
    void s.profile;
    void s.settingsOpen;
    void s.chatOpen;
    void s.statusPanelOpen;
    if (s.settingsOpen || s.chatOpen || s.statusPanelOpen) {
      void window.pen.win.toolbarOnRightSide().then(setSettingsOnLeft);
    }
    queueMicrotask(measureBarSize);
  });

  onMount(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onMq);

    void window.pen.hub.get().then((s) => setHub(s as HubSnapshot));
    void window.pen.win.capabilities().then(setCapabilities);
    void window.pen.app.info().then(setAppInfo);
    void window.pen.updater.get().then(setUpdateStatus);

    const offHub = window.pen.hub.onBroadcast((s) => setHub(s as HubSnapshot));
    const offUpdate = window.pen.updater.onStatus(setUpdateStatus);
    const offSession = window.pen.chat.onSession((payload) => setChatSession(payload));

    const offPermNeed = window.pen.permissions.onNeeded(() => {
      setPanelKind('permission');
      setPermStuck(false);
      void window.pen.hub.update({ statusPanelOpen: true });
    });
    const offPermStatus = window.pen.permissions.onStatus((st) => {
      if (st.screen === 'granted') {
        setPanelKind(null);
        void window.pen.hub.update({ statusPanelOpen: false });
      } else if (st.probeError) {
        setPermStuck(true);
      }
    });
    const offSaved = window.pen.capture.onSaved(({ path }) => {
      setSavedToast(path);
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setSavedToast(null), 5000);
    });
    const offErr = window.pen.capture.onError(({ message }) => {
      setPanelKind('error');
      setPanelError(message);
      void window.pen.hub.update({ statusPanelOpen: true });
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const s = hub();
        if (s.flyout) void window.pen.hub.update({ flyout: null });
        else if (s.settingsOpen) void window.pen.hub.update({ settingsOpen: false });
        else if (s.chatOpen) void window.pen.hub.update({ chatOpen: false });
        else if (s.statusPanelOpen) void window.pen.hub.update({ statusPanelOpen: false });
      }
    };
    window.addEventListener('keydown', onKey);

    onCleanup(() => {
      mq.removeEventListener('change', onMq);
      window.removeEventListener('keydown', onKey);
      offHub();
      offUpdate();
      offSession();
      offPermNeed();
      offPermStatus();
      offSaved();
      offErr();
      if (toastTimer) clearTimeout(toastTimer);
    });
  });

  const openFlyout = async (fid: FlyoutId, el: HTMLElement) => {
    if (hub().flyout === fid) {
      void window.pen.hub.update({ flyout: null });
      return;
    }
    const r = el.getBoundingClientRect();
    await window.pen.flyout.setAnchor({ x: r.left, y: r.top, w: r.width, h: r.height });
    void window.pen.hub.update({ flyout: fid });
  };

  const selectTool = (t: ToolId) =>
    void window.pen.hub.update({ activeTool: t, drawMode: true, flyout: null });

  const toggleDraw = () => void window.pen.hub.update({ drawMode: !hub().drawMode });

  const cycleWhiteboard = () => {
    const cur = hub().whiteboard;
    const next: Whiteboard = cur === 'off' ? 'white' : cur === 'white' ? 'black' : 'off';
    void window.pen.hub.update({ whiteboard: next, drawMode: next !== 'off' ? true : hub().drawMode });
  };

  const openSettings = (tab: 'general' | 'ai' | 'updates' | 'about' = 'general') => {
    setSettingsTab(tab);
    const shouldOpen = !hub().settingsOpen || settingsTab() !== tab;
    void window.pen.hub.update({ settingsOpen: shouldOpen });
  };

  const dockOpen = () => hub().settingsOpen || hub().chatOpen || hub().statusPanelOpen;
  const isMac = () => capabilities().platform === 'darwin';

  return (
    <Show
      when={!hub().minimized}
      fallback={
        <div class="pill-wrap" data-theme={resolvedTheme()}>
          <button
            class={`collapsed-pill ${hub().drawMode ? 'is-drawing' : ''}`}
            onClick={() => void window.pen.hub.update({ minimized: false })}
            title="Expand Lekhini toolbar"
          >
            <Logo />
          </button>
        </div>
      }
    >
      <div
        class="bar"
        data-theme={resolvedTheme()}
        data-orient={hub().orientation}
        data-compact={capabilities().compactDensity ? 'true' : 'false'}
        data-settings-open={dockOpen() ? 'true' : 'false'}
        data-settings-side={settingsOnLeft() ? 'left' : 'right'}
      >
        <div class="bar-main" ref={barMainEl}>
          <div class="bar-row">
            {/* Drag strip + window controls */}
            <div class="strip">
              <Show
                when={isMac()}
                fallback={
                  <div class="winctls">
                    <button
                      class="winctl"
                      onClick={() => void window.pen.hub.update({ minimized: true })}
                      title="Collapse to pill"
                    >
                      {Icons.collapse()}
                    </button>
                    <button
                      class="winctl danger"
                      onClick={() => void window.pen.win.close()}
                      title="Quit Lekhini"
                    >
                      {Icons.close()}
                    </button>
                  </div>
                }
              >
                <div class="mac-traffic">
                  <button
                    class="mac-light close"
                    onClick={() => void window.pen.win.close()}
                    title="Quit Lekhini"
                  >
                    ×
                  </button>
                  <button
                    class="mac-light min"
                    onClick={() => void window.pen.hub.update({ minimized: true })}
                    title="Collapse to pill"
                  >
                    −
                  </button>
                </div>
              </Show>
            </div>

            {/* Brand / drag grip */}
            <div class="brand" title="Drag to move · Snaps to screen edges">
              <Logo />
            </div>

            {/* Draw mode live toggle */}
            <button
              class={`draw-toggle ${hub().drawMode ? 'is-on' : ''}`}
              onClick={toggleDraw}
              title={
                hub().drawMode
                  ? 'Drawing active — click to pause (⌘⇧D)'
                  : 'Click-through idle — click to start drawing (⌘⇧D)'
              }
            >
              <span class="draw-dot" />
              {hub().drawMode ? Icons.eye() : Icons.eyeOff()}
            </button>

            <div class="sep" />

            {/* Primary tool slots */}
            <div class="tool-group">
              <For each={slots()}>
                {(slot) =>
                  slot.kind === 'tool' ? (
                    <ToolButton
                      active={hub().drawMode && hub().activeTool === slot.tool}
                      title={`${TOOL_BY_ID[slot.tool].label} · ${toolHint(TOOL_BY_ID[slot.tool].hint)}`}
                      label={TOOL_BY_ID[slot.tool].label}
                      onClick={() => selectTool(slot.tool)}
                    >
                      {TOOL_BY_ID[slot.tool].icon()}
                    </ToolButton>
                  ) : (
                    (() => {
                      const shown = () => {
                        const last = hub().groupLastTool[slot.group];
                        return last && slot.tools.includes(last) ? last : slot.tools[0];
                      };
                      const isGroupActive = () =>
                        hub().drawMode && groupOf(hub().activeTool) === slot.group;
                      return (
                        <GroupButton
                          active={isGroupActive()}
                          open={hub().flyout === slot.group}
                          title={`${TOOL_BY_ID[shown()].label} (${GROUP_LABELS[slot.group]})`}
                          label={GROUP_LABELS[slot.group]}
                          onSelect={(el) => {
                            if (isGroupActive()) {
                              void openFlyout(slot.group, el);
                            } else {
                              selectTool(shown());
                            }
                          }}
                          onOpenFlyout={(el) => void openFlyout(slot.group, el)}
                        >
                          {TOOL_BY_ID[shown()].icon()}
                        </GroupButton>
                      );
                    })()
                  )
                }
              </For>
            </div>

            <div class="sep" />

            {/* Color orb + quick swatches */}
            <div class="color-cluster">
              <button
                type="button"
                class={`color-orb ${hub().flyout === 'color' ? 'open' : ''}`}
                title="Colors & Stroke Width"
                onClick={(e) => void openFlyout('color', e.currentTarget)}
              >
                <span class="color-orb-fill" style={{ background: hub().settings.color }} />
              </button>
              <Show when={hub().orientation === 'h'}>
                <div class="quick-swatches">
                  <For each={PINNED_COLORS}>
                    {(c) => (
                      <button
                        type="button"
                        class={`mini-swatch ${hub().settings.color.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
                        style={{ background: c }}
                        onClick={() => void window.pen.hub.update({ settings: { color: c } })}
                        title={c}
                      />
                    )}
                  </For>
                </div>
              </Show>
            </div>

            <div class="sep" />

            {/* Canvas & utility actions */}
            <div class="action-group">
              <ToolButton
                title="Undo (⌘Z)"
                label="Undo"
                onClick={() => void window.pen.relay.undo()}
              >
                {Icons.undo()}
              </ToolButton>
              <ToolButton
                title="Redo (⌘⇧Z)"
                label="Redo"
                onClick={() => void window.pen.relay.redo()}
              >
                {Icons.redo()}
              </ToolButton>
              <ToolButton
                title="Clear display (⌘⇧C)"
                label="Clear"
                onClick={() => void window.pen.relay.clear()}
              >
                {Icons.clear()}
              </ToolButton>
              <ToolButton
                active={hub().whiteboard !== 'off'}
                title={`Whiteboard (${hub().whiteboard})`}
                label="Whiteboard"
                onClick={cycleWhiteboard}
              >
                {Icons.whiteboard()}
              </ToolButton>
              <ToolButton
                title="Screenshot (⌘⇧S)"
                label="Screenshot"
                onClick={() => void window.pen.relay.screenshot()}
              >
                {Icons.camera()}
              </ToolButton>
              <ToolButton
                active={hub().chatOpen}
                title={aiReady() ? 'Visual AI Drawer' : 'Connect your LLM (BYO AI)'}
                label="Visual AI"
                onClick={() => void window.pen.hub.update({ chatOpen: !hub().chatOpen })}
              >
                {Icons.sparkles()}
              </ToolButton>
              <ToolButton
                active={hub().settingsOpen}
                title="Settings"
                label="Settings"
                onClick={() => openSettings('general')}
              >
                {Icons.gear()}
              </ToolButton>
            </div>
          </div>

          <Show when={savedToast()}>
            {(p) => (
              <button
                class="saved-toast"
                onClick={() => void window.pen.shell.openPath(p())}
                title={p()}
              >
                Saved · Reveal
              </button>
            )}
          </Show>
        </div>

        {/* Mutually-exclusive docked drawer slot */}
        <Show when={hub().settingsOpen}>
          <SettingsDrawer
            initialTab={settingsTab()}
            orientation={hub().orientation}
            theme={hub().theme}
            profile={hub().profile}
            saveDir={hub().saveDir}
            alwaysAskSavePath={hub().alwaysAskSavePath}
            defaultTextFont={hub().defaultTextFont}
            autoUpdate={hub().autoUpdate}
            aiActiveProvider={hub().aiActiveProvider}
            aiActiveModel={hub().aiActiveModel}
            aiProfilePrompts={hub().aiProfilePrompts}
            aiCustomProvider={hub().aiCustomProvider}
            aiGoogleOAuthClientId={hub().aiGoogleOAuthClientId}
            capabilities={capabilities()}
            appInfo={appInfo()}
            updateStatus={updateStatus()}
            onClose={() => void window.pen.hub.update({ settingsOpen: false })}
          />
        </Show>

        <Show when={hub().chatOpen}>
          <ChatPanel
            provider={hub().aiActiveProvider}
            model={hub().aiActiveModel}
            aiReady={aiReady()}
            session={chatSession()}
            promptOverrides={hub().aiProfilePrompts}
            onOpenSettings={() => openSettings('ai')}
            onClose={() => void window.pen.hub.update({ chatOpen: false })}
          />
        </Show>

        <Show when={hub().statusPanelOpen && panelKind()}>
          <div class="drawer-panel status-drawer">
            <div class="drawer-header">
              <span class="drawer-title">
                {panelKind() === 'permission' ? 'Screen Recording Needed' : 'Capture Error'}
              </span>
              <button
                class="winctl"
                onClick={() => void window.pen.hub.update({ statusPanelOpen: false })}
              >
                {Icons.close()}
              </button>
            </div>
            <div class="drawer-body">
              <Show
                when={panelKind() === 'permission'}
                fallback={<p class="about-copy">{panelError()}</p>}
              >
                <p class="about-copy">
                  macOS requires Screen Recording permission to capture screenshots or snips for AI.
                </p>
                <div class="btn-row">
                  <button
                    class="btn-primary"
                    onClick={() => void window.pen.permissions.open('screen')}
                  >
                    Open Settings
                  </button>
                  <Show
                    when={permStuck()}
                    fallback={
                      <button
                        class="btn-secondary"
                        onClick={() => void window.pen.permissions.deepCheck()}
                      >
                        Recheck
                      </button>
                    }
                  >
                    <button
                      class="btn-secondary"
                      onClick={() => void window.pen.app.relaunch()}
                    >
                      Relaunch
                    </button>
                  </Show>
                </div>
              </Show>
            </div>
          </div>
        </Show>
      </div>
    </Show>
  );
}
