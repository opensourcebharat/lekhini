import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import { CommittedLayer } from './canvas/CommittedLayer';
import { LiveLayer } from './canvas/LiveLayer';
import { HudLayer } from './canvas/HudLayer';
import { attachPointerPipeline } from './canvas/pointerPipeline';
import { cursorFor } from './cursors';
import { store, type SnipRect } from './store';
import { buildRegistry } from './tools/registry';
import { buildTradeAnalysisText } from './canvas/ta';
import { RadialMenu } from './RadialMenu';
import type {
  AgentActionPreset,
  Calibration,
  Item,
  Point,
  ProfileId,
  Theme,
  ToolId,
  ToolSettings,
  Whiteboard,
} from '../../shared/types';
import type { Tool, ToolContext } from './tools/types';

function resolveTheme(theme: Theme): 'dark' | 'light' {
  if (theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return theme;
}

export function OverlayApp() {
  let committedCanvas: HTMLCanvasElement | undefined;
  let liveCanvas: HTMLCanvasElement | undefined;
  let hudCanvas: HTMLCanvasElement | undefined;
  let surface: HTMLDivElement | undefined;

  const [drawMode, setDrawMode] = createSignal(store.getState().drawMode);
  const [activeTool, setActiveToolSignal] = createSignal(store.getState().activeTool);
  const [activeColor, setActiveColor] = createSignal(store.getState().settings.color);
  const [whiteboard, setWhiteboard] = createSignal<Whiteboard>('off');
  const [snipRectSig, setSnipRectSig] = createSignal<SnipRect | null>(null);
  const [aiConfigured, setAiConfigured] = createSignal(false);
  const [activeProfile, setActiveProfile] = createSignal<ProfileId>('general');
  const [defaultFont, setDefaultFont] = createSignal('system-ui, -apple-system, sans-serif');
  const [radial, setRadial] = createSignal<{ x: number; y: number } | null>(null);
  let currentTheme: 'dark' | 'light' = 'dark';
  let currentCalibration: Calibration | null = null;

  const applyCursor = () => {
    if (!surface) return;
    const s = store.getState();
    surface.style.cursor = cursorFor(s.activeTool, s.settings.color, s.settings.width, currentTheme);
  };

  const [prompt, setPrompt] = createSignal<{
    x: number;
    y: number;
    onCommit: (s: string) => void;
  } | null>(null);

  onMount(() => {
    if (!committedCanvas || !liveCanvas || !hudCanvas || !surface) return;
    const committed = new CommittedLayer(committedCanvas);
    const live = new LiveLayer(liveCanvas);
    const hud = new HudLayer(hudCanvas);
    const tools = buildRegistry();

    let currentTool: Tool = tools[store.getState().activeTool];
    let currentSettings: ToolSettings = store.getState().settings;

    committed.render(store.getState().items);
    hud.setOverlayState(null, store.getState().snipRect);

    const ctx: ToolContext = {
      get settings() {
        return currentSettings;
      },
      profile: () => activeProfile(),
      defaultFont: () => defaultFont(),
      items: () => store.getState().items,
      selectedId: () => store.getState().selectedId,
      setDraft(item: Item | null, predicted?: Point[]) {
        live.draft(item, predicted);
      },
      pushLaser(x: number, y: number, color: string) {
        hud.pushLaser(x, y, color);
      },
      commit(item: Item) {
        store.getState().commit(item);
      },
      commitShapeAndSelect(item: Item) {
        store.getState().commit(item);
        store.getState().setSelected(item.id);
        void window.pen.hub.update({ activeTool: 'hand', drawMode: true });
      },
      remove(predicate: (item: Item) => boolean) {
        for (const item of store.getState().items) {
          if (predicate(item)) store.getState().remove(item.id);
        }
      },
      setItem(id: string, next: Item) {
        store.getState().setItem(id, next);
      },
      setSelected(id: string | null) {
        store.getState().setSelected(id);
      },
      snapshot() {
        store.getState().snapshot();
      },
      requestFocus: () => window.pen.overlay.requestFocus(),
      releaseFocus: () => window.pen.overlay.releaseFocus(),
      promptText(at, onCommit) {
        setPrompt({ x: at.x, y: at.y, onCommit });
      },
      drawMode: () => drawMode(),
    };

    let toolbarFlyoutOpen = false;
    const detach = attachPointerPipeline(surface, {
      onDown(s, e) {
        if (!drawMode()) return;
        e.preventDefault();
        setRadial(null);
        if (toolbarFlyoutOpen) {
          toolbarFlyoutOpen = false;
          void window.pen.hub.update({ flyout: null });
        }
        currentTool.onDown(s, ctx);
      },
      onMove(samples, predicted) {
        if (!drawMode()) return;
        currentTool.onMove(samples, ctx, predicted);
      },
      onUp(s) {
        if (!drawMode()) return;
        currentTool.onUp(s, ctx);
      },
      onRadialOpen(at) {
        if (!drawMode()) return;
        setRadial(at);
      },
    });

    applyCursor();
    const unsub = store.subscribe((state, prev) => {
      currentSettings = state.settings;
      if (state.settings.color !== prev.settings.color) {
        setActiveColor(state.settings.color);
      }
      if (state.activeTool !== prev.activeTool) {
        currentTool = tools[state.activeTool];
        setActiveToolSignal(state.activeTool);
        live.clear();
        if (state.activeTool !== 'hand' && state.selectedId) {
          store.getState().setSelected(null);
        }
      }
      if (
        state.activeTool !== prev.activeTool ||
        state.settings.color !== prev.settings.color ||
        state.settings.width !== prev.settings.width
      ) {
        applyCursor();
      }
      if (state.drawMode !== prev.drawMode) {
        setDrawMode(state.drawMode);
        if (!state.drawMode) {
          setRadial(null);
          hud.clearLaser();
        }
      }
      // Static committed layer ONLY re-renders when vector items change!
      if (state.items !== prev.items) {
        committed.render(state.items);
      }
      // HUD layer handles selection & snip independently of CommittedLayer.
      if (
        state.items !== prev.items ||
        state.selectedId !== prev.selectedId ||
        state.snipRect !== prev.snipRect
      ) {
        const sel = state.selectedId
          ? state.items.find((i) => i.id === state.selectedId) ?? null
          : null;
        hud.setOverlayState(sel, state.snipRect);
      }
      if (state.snipRect !== prev.snipRect) setSnipRectSig(state.snipRect);
    });

    const onResize = () => {
      committed.resize();
      live.resize();
      hud.resize();
      committed.render(store.getState().items);
      const s = store.getState();
      const sel = s.selectedId ? s.items.find((i) => i.id === s.selectedId) ?? null : null;
      hud.setOverlayState(sel, s.snipRect);
    };
    window.addEventListener('resize', onResize);

    const unUndo = window.pen.overlay.onUndo(() => store.getState().undo());
    const unRedo = window.pen.overlay.onRedo(() => store.getState().redo());
    const unClear = window.pen.overlay.onClear(() => store.getState().clear());
    const unAnalyze = window.pen.overlay.onAnalyze(() => {
      const text = buildTradeAnalysisText(store.getState().items, currentCalibration);
      if (!text) return;
      void window.pen.chat.startText({ text, profile: activeProfile() });
    });
    const unApplyAi = window.pen.overlay.onApplyAiItems(({ items, replaceExistingAi }) => {
      store.getState().commitMany(items, replaceExistingAi);
    });
    const unClearAi = window.pen.overlay.onClearAiBatch(({ aiBatchId }) => {
      store.getState().clearAiBatch(aiBatchId);
    });
    const unShot = window.pen.overlay.onScreenshot(async ({ png }) => {
      const out = await composite(png, committed.getCanvas());
      await window.pen.overlay.sendScreenshotResult(out);
    });
    const unSnip = window.pen.overlay.onSnip(async ({ png, rect, scaleFactor }) => {
      const out = await compositeAndCrop(png, committed.getCanvas(), rect, scaleFactor);
      await window.pen.overlay.sendSnipResult(out);
    });
    const unSnipSel = window.pen.overlay.onSnipSelection((rect) => {
      store.getState().setSnipRect(rect);
    });

    const applySnapshot = (state: unknown) => {
      const s = state as {
        activeTool?: string;
        drawMode?: boolean;
        settings?: Partial<ToolSettings>;
        whiteboard?: Whiteboard;
        theme?: Theme;
        flyout?: string | null;
        profile?: ProfileId;
        calibration?: Calibration | null;
        aiActiveProvider?: string | null;
        defaultTextFont?: string;
      };
      if ('calibration' in s) currentCalibration = s.calibration ?? null;
      if (s.activeTool) store.getState().setActiveTool(s.activeTool as ToolId);
      if (typeof s.drawMode === 'boolean') store.getState().setDrawMode(s.drawMode);
      if (s.settings) store.getState().setSettings(s.settings);
      if (s.whiteboard !== undefined) setWhiteboard(s.whiteboard);
      if (s.theme) {
        const nextResolved = resolveTheme(s.theme);
        if (nextResolved !== currentTheme) {
          currentTheme = nextResolved;
          applyCursor();
        }
      }
      if ('flyout' in s) toolbarFlyoutOpen = s.flyout != null;
      if ('aiActiveProvider' in s) setAiConfigured(s.aiActiveProvider != null);
      if (typeof s.defaultTextFont === 'string' && s.defaultTextFont.length > 0) {
        setDefaultFont(s.defaultTextFont);
      }
      if (s.profile) setActiveProfile(s.profile);
    };

    const unBroadcast = window.pen.hub.onBroadcast(applySnapshot);
    void window.pen.hub.get().then((s) => {
      applySnapshot(s);
      applyCursor();
    });

    onCleanup(() => {
      detach();
      hud.destroy();
      window.removeEventListener('resize', onResize);
      unsub();
      unUndo();
      unRedo();
      unClear();
      unAnalyze();
      unApplyAi();
      unClearAi();
      unShot();
      unSnip();
      unSnipSel();
      unBroadcast();
    });
  });

  return (
    <div class="overlay-root">
      <Show when={whiteboard() !== 'off'}>
        <div
          class="board"
          style={{ background: whiteboard() === 'white' ? '#ffffff' : '#0f0f12' }}
        />
      </Show>
      <canvas ref={committedCanvas} />
      <canvas ref={liveCanvas} />
      <canvas ref={hudCanvas} />
      <div
        ref={surface}
        class="capture-surface"
        data-draw={drawMode() ? 'true' : 'false'}
        data-tool={activeTool()}
      />
      <Show when={radial()}>
        {(r) => (
          <RadialMenu
            x={r().x}
            y={r().y}
            activeTool={activeTool()}
            activeColor={activeColor()}
            onSelectTool={(t) => void window.pen.hub.update({ activeTool: t, drawMode: true })}
            onSelectColor={(c) => void window.pen.hub.update({ settings: { color: c } })}
            onClose={() => setRadial(null)}
          />
        )}
      </Show>
      <Show when={prompt()}>
        {(p) => (
          <TextPrompt
            x={p().x}
            y={p().y}
            onCommit={(s) => {
              p().onCommit(s);
              setPrompt(null);
            }}
            onCancel={() => {
              p().onCommit('');
              setPrompt(null);
            }}
          />
        )}
      </Show>
      <Show when={drawMode() && activeTool() === 'snip' && snipRectSig()}>
        {(rect) => (
          <SnipActions
            rect={rect()}
            aiConfigured={aiConfigured()}
            profile={activeProfile()}
          />
        )}
      </Show>
    </div>
  );
}

function SnipActions(props: {
  rect: SnipRect;
  aiConfigured: boolean;
  profile: ProfileId;
}) {
  const MENU_W = () => (props.aiConfigured ? 365 : 176);
  const MENU_H = 38;
  const GAP = 10;
  const [busy, setBusy] = createSignal<string | null>(null);

  const clearSnip = (): void => {
    const displayId = window.pen.env.displayId();
    void window.pen.snip.clear({ displayId });
  };
  const exitToIdle = (): void => {
    void window.pen.hub.update({ drawMode: false });
  };
  const onCopy = async (): Promise<void> => {
    if (busy()) return;
    setBusy('copy');
    try {
      await window.pen.snip.copy();
    } finally {
      setBusy(null);
      clearSnip();
      exitToIdle();
    }
  };
  const onSave = (): void => {
    void window.pen.relay.screenshot();
    exitToIdle();
  };
  const onAiPreset = async (preset: AgentActionPreset): Promise<void> => {
    if (busy()) return;
    setBusy(preset);
    try {
      await window.pen.snip.askAi(props.profile, preset);
    } finally {
      setBusy(null);
    }
  };

  const positioned = (): { left: string; top: string } => {
    const r = props.rect;
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const menuW = MENU_W();
    let left = r.x + r.w - menuW;
    let top = r.y + r.h + GAP;
    if (top + MENU_H > winH - 6) top = r.y - MENU_H - GAP;
    if (top < 6) top = Math.min(r.y + r.h - MENU_H - GAP, winH - MENU_H - 6);
    left = Math.max(6, Math.min(left, winW - menuW - 6));
    return { left: `${left}px`, top: `${top}px` };
  };

  return (
    <div
      class="snip-actions"
      style={positioned()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        class="snip-action snip-action-primary"
        onClick={() => void onCopy()}
        disabled={busy() !== null}
        title="Copy selection to clipboard"
      >
        {busy() === 'copy' ? 'Copying…' : 'Copy'}
      </button>
      <button
        class="snip-action"
        onClick={onSave}
        disabled={busy() !== null}
        title="Save selection as PNG"
      >
        Save
      </button>
      <Show when={props.aiConfigured}>
        <span class="snip-divider" />
        <button
          class="snip-action snip-action-ai"
          onClick={() => void onAiPreset('explain_annotate')}
          disabled={busy() !== null}
          title="Explain & draw visual callouts directly on screen"
        >
          {busy() === 'explain_annotate' ? 'Annotating…' : '✦ Annotate'}
        </button>
        <button
          class="snip-action snip-action-ai"
          onClick={() => void onAiPreset('extract')}
          disabled={busy() !== null}
          title="Extract code, table, LaTeX, or text straight to clipboard"
        >
          {busy() === 'extract' ? 'Extracting…' : 'Extract'}
        </button>
        <button
          class="snip-action"
          onClick={() => void onAiPreset('ask')}
          disabled={busy() !== null}
          title="Ask AI about this snip"
        >
          {busy() === 'ask' ? 'Opening…' : 'Ask AI'}
        </button>
      </Show>
      <button
        class="snip-action snip-action-quiet"
        onClick={clearSnip}
        disabled={busy() !== null}
        title="Discard selection"
        aria-label="Cancel"
      >
        ✕
      </button>
    </div>
  );
}

function TextPrompt(props: {
  x: number;
  y: number;
  onCommit: (s: string) => void;
  onCancel: () => void;
}) {
  let input: HTMLInputElement | undefined;
  onMount(() => input?.focus());
  return (
    <input
      ref={input}
      class="text-prompt"
      placeholder="Type annotation… (Enter)"
      style={{ left: `${props.x}px`, top: `${props.y - 16}px` }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') props.onCommit((e.currentTarget as HTMLInputElement).value);
        if (e.key === 'Escape') props.onCancel();
      }}
    />
  );
}

async function composite(
  screenPng: Uint8Array,
  annotationCanvas: HTMLCanvasElement,
): Promise<Uint8Array> {
  const bitmap = await pngToBitmap(screenPng);
  if (!bitmap) return new Uint8Array();
  const off = document.createElement('canvas');
  off.width = bitmap.width;
  off.height = bitmap.height;
  const ctx = off.getContext('2d');
  if (!ctx) return new Uint8Array();
  ctx.drawImage(bitmap, 0, 0);
  ctx.drawImage(annotationCanvas, 0, 0, off.width, off.height);
  bitmap.close();
  return canvasToPng(off);
}

async function compositeAndCrop(
  screenPng: Uint8Array,
  annotationCanvas: HTMLCanvasElement,
  rect: { x: number; y: number; w: number; h: number },
  scaleFactor: number,
): Promise<Uint8Array> {
  const bitmap = await pngToBitmap(screenPng);
  if (!bitmap) return new Uint8Array();

  const full = document.createElement('canvas');
  full.width = bitmap.width;
  full.height = bitmap.height;
  const fctx = full.getContext('2d');
  if (!fctx) {
    bitmap.close();
    return new Uint8Array();
  }
  fctx.drawImage(bitmap, 0, 0);
  fctx.drawImage(annotationCanvas, 0, 0, full.width, full.height);
  bitmap.close();

  const sx = Math.max(0, Math.round(rect.x * scaleFactor));
  const sy = Math.max(0, Math.round(rect.y * scaleFactor));
  const sw = Math.min(Math.round(rect.w * scaleFactor), full.width - sx);
  const sh = Math.min(Math.round(rect.h * scaleFactor), full.height - sy);
  if (sw <= 0 || sh <= 0) return new Uint8Array();

  const off = document.createElement('canvas');
  off.width = sw;
  off.height = sh;
  const ctx = off.getContext('2d');
  if (!ctx) return new Uint8Array();
  ctx.drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvasToPng(off);
}

async function pngToBitmap(png: Uint8Array): Promise<ImageBitmap | null> {
  try {
    const blob = new Blob([png as BlobPart], { type: 'image/png' });
    return await createImageBitmap(blob);
  } catch (err) {
    console.warn('[pen] pngToBitmap failed', err);
    return null;
  }
}

async function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  );
  if (!blob) return new Uint8Array();
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}
