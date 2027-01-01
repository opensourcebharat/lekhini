import { BrowserWindow, app, ipcMain, screen } from 'electron';
import path from 'node:path';
import { SETTINGS_EXTRA, TOOLBAR_SIZES } from '../../shared/constants';
import { getState, subscribe } from '../hub';
import { persisted, save } from '../persistence';
import { encryptionAvailable } from '../ai/credentials';
import { isTrustedIpcSender } from '../security';
import {
  clamp,
  isCompactScreen,
  projectAnchorToBounds,
  snapBoundsToAnchor,
} from './positioning';
import type { Orientation, PlatformCapabilities, ToolbarAnchor } from '../../shared/types';

const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

let toolbar: BrowserWindow | null = null;
let anchorPos: { x: number; y: number } | null = null;
let moveDebounce: ReturnType<typeof setTimeout> | null = null;
let programmaticMove = false;

const MIN_SIZE = { w: 56, h: 56 };

export type DockKind = 'none' | 'panel';

export function sizeFor(orientation: Orientation, minimized: boolean, dock: DockKind) {
  if (minimized) return MIN_SIZE;
  const base = TOOLBAR_SIZES[orientation];
  if (dock === 'none') return { w: base.w, h: base.h };
  const extra = SETTINGS_EXTRA[orientation];
  return { w: base.w + extra.w, h: base.h + extra.h };
}

function resolveDisplayForAnchor(anchor: ToolbarAnchor): Electron.Display {
  const displays = screen.getAllDisplays();
  if (anchor.displayId != null) {
    const match = displays.find((d) => d.id === anchor.displayId);
    if (match) return match;
  }
  return screen.getPrimaryDisplay();
}

function defaultAnchorFor(orientation: Orientation): ToolbarAnchor {
  return orientation === 'h'
    ? { displayId: screen.getPrimaryDisplay().id, edge: 'top', ratio: 0.5 }
    : { displayId: screen.getPrimaryDisplay().id, edge: 'right', ratio: 0.5 };
}

function setToolbarBoundsSafe(bounds: Electron.Rectangle): void {
  if (!toolbar || toolbar.isDestroyed()) return;
  programmaticMove = true;
  toolbar.setBounds(bounds, false);
  setTimeout(() => {
    programmaticMove = false;
  }, 80);
}

export function createToolbar(orientation: Orientation = 'v'): BrowserWindow {
  const savedAnchor = persisted().toolbarAnchor ?? defaultAnchorFor(orientation);
  const display = resolveDisplayForAnchor(savedAnchor);
  const sized = sizeFor(orientation, false, 'none');
  const pos = projectAnchorToBounds(savedAnchor, display.workArea, sized);

  const opts: Electron.BrowserWindowConstructorOptions = {
    x: pos.x,
    y: pos.y,
    width: pos.width,
    height: pos.height,
    frame: false,
    transparent: true,
    hasShadow: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: true,
    acceptFirstMouse: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  };

  toolbar = new BrowserWindow(opts);
  toolbar.setAlwaysOnTop(true, 'screen-saver', 2);
  toolbar.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  if (process.platform !== 'darwin') {
    toolbar.on('blur', () => {
      if (toolbar && !toolbar.isDestroyed()) {
        toolbar.setAlwaysOnTop(true, 'screen-saver', 2);
      }
    });
  }

  if (!process.env.LEKHINI_CAPTURE_TOOLBAR) toolbar.setContentProtection(true);

  // Magnetic edge snapping + relative anchor persistence after user drags.
  toolbar.on('moved', () => {
    if (programmaticMove || !toolbar || toolbar.isDestroyed()) return;
    const st = getState();
    // Don't snap while a side panel is docked open (bounds include panel width).
    if (st.settingsOpen || st.statusPanelOpen || st.chatOpen) return;
    if (moveDebounce) clearTimeout(moveDebounce);
    moveDebounce = setTimeout(() => {
      if (!toolbar || toolbar.isDestroyed()) return;
      const b = toolbar.getBounds();
      const disp = screen.getDisplayNearestPoint({
        x: b.x + Math.round(b.width / 2),
        y: b.y + Math.round(b.height / 2),
      });
      const { anchor, snappedBounds } = snapBoundsToAnchor(b, disp.id, disp.workArea);
      save('toolbarAnchor', anchor);
      if (snappedBounds.x !== b.x || snappedBounds.y !== b.y) {
        setToolbarBoundsSafe(snappedBounds);
      }
    }, 180);
  });

  if (VITE_DEV_SERVER_URL) {
    toolbar.loadURL(`${VITE_DEV_SERVER_URL}src/renderer/toolbar/index.html`);
  } else {
    toolbar.loadFile(path.join(__dirname, '../../dist/src/renderer/toolbar/index.html'));
  }

  subscribe(toolbar);
  toolbar.once('closed', () => (toolbar = null));

  return toolbar;
}

export function getToolbar(): BrowserWindow | null {
  return toolbar;
}

export function repositionToolbarForDisplays(): void {
  if (!toolbar || toolbar.isDestroyed()) return;
  const st = getState();
  const dock: DockKind =
    st.settingsOpen || st.statusPanelOpen || st.chatOpen ? 'panel' : 'none';
  const anchor = persisted().toolbarAnchor ?? defaultAnchorFor(st.orientation);
  const disp = resolveDisplayForAnchor(anchor);
  const [curW, curH] = toolbar.getSize();
  const projected = projectAnchorToBounds(
    anchor,
    disp.workArea,
    dock === 'none' ? { w: curW, h: curH } : sizeFor(st.orientation, st.minimized, dock),
  );
  setToolbarBoundsSafe(projected);
  invalidateShadow();
}

export function resizeToolbar(
  orientation: Orientation,
  minimized: boolean,
  dock: DockKind,
  reposition: 'keep' | 'default' = 'keep',
) {
  if (!toolbar || toolbar.isDestroyed()) return;
  const sized = sizeFor(orientation, minimized, dock);
  const open = dock !== 'none';

  if (reposition === 'default') {
    anchorPos = null;
    const nextAnchor = defaultAnchorFor(orientation);
    save('toolbarAnchor', nextAnchor);
    const disp = resolveDisplayForAnchor(nextAnchor);
    const pos = projectAnchorToBounds(nextAnchor, disp.workArea, sized);
    setToolbarBoundsSafe(pos);
    if (open) {
      const closed = projectAnchorToBounds(
        nextAnchor,
        disp.workArea,
        sizeFor(orientation, minimized, 'none'),
      );
      anchorPos = { x: closed.x, y: closed.y };
    }
    invalidateShadow();
    return;
  }

  const [curX, curY] = toolbar.getPosition();
  const [curW, curH] = toolbar.getSize();
  const display = screen.getDisplayNearestPoint({ x: curX, y: curY });
  const wa = display.workArea;

  const wasPill = curW === MIN_SIZE.w && curH === MIN_SIZE.h;
  let w: number;
  let h: number;
  if (minimized) {
    ({ w, h } = MIN_SIZE);
  } else if (orientation === 'v') {
    w = sized.w;
    h = wasPill ? sized.h : Math.min(curH, wa.height - 24);
  } else {
    if (!wasPill && !open) {
      w = curW;
      h = sized.h;
    } else if (!wasPill && open) {
      w = curW;
      h = sized.h;
    } else {
      ({ w, h } = sized);
    }
  }

  if (!open && anchorPos) {
    const nextX = clamp(anchorPos.x, wa.x + 12, wa.x + wa.width - w - 12);
    const nextY = clamp(anchorPos.y, wa.y + 12, wa.y + wa.height - h - 12);
    anchorPos = null;
    setToolbarBoundsSafe({ x: nextX, y: nextY, width: w, height: h });
    invalidateShadow();
    return;
  }

  if (open && !anchorPos) {
    anchorPos = { x: curX, y: curY };
  }

  let nextX = curX;
  let nextY = curY;

  if (orientation === 'v' && open) {
    const toolbarCenterX = curX + curW / 2;
    const screenCenterX = wa.x + wa.width / 2;
    if (toolbarCenterX > screenCenterX) {
      nextX = curX + curW - w;
    }
  }

  if (orientation === 'h' && open) {
    const toolbarCenterY = curY + curH / 2;
    const screenCenterY = wa.y + wa.height / 2;
    if (toolbarCenterY > screenCenterY) {
      nextY = curY + curH - h;
    }
  }

  if (nextX === curX && nextY === curY && w === curW && h === curH) return;
  nextX = clamp(nextX, wa.x + 12, wa.x + wa.width - w - 12);
  nextY = clamp(nextY, wa.y + 12, wa.y + wa.height - h - 12);
  setToolbarBoundsSafe({ x: nextX, y: nextY, width: w, height: h });
  invalidateShadow();
}

function invalidateShadow(): void {
  if (process.platform !== 'darwin') return;
  if (toolbar && !toolbar.isDestroyed()) toolbar.invalidateShadow();
}

export function isToolbarOnRightSide(): boolean {
  if (!toolbar || toolbar.isDestroyed()) return false;
  const [curX, curY] = toolbar.getPosition();
  const [curW] = toolbar.getSize();
  const display = screen.getDisplayNearestPoint({ x: curX, y: curY });
  return curX + curW / 2 > display.workArea.x + display.workArea.width / 2;
}

export function getPlatformCapabilities(): PlatformCapabilities {
  const disp = toolbar && !toolbar.isDestroyed()
    ? screen.getDisplayNearestPoint(toolbar.getBounds())
    : screen.getPrimaryDisplay();
  const isWayland =
    process.platform === 'linux' &&
    (process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY));
  return {
    platform: process.platform,
    isWayland,
    encryptionAvailable: encryptionAvailable(),
    compactDensity: isCompactScreen(disp.workArea),
  };
}

export function registerToolbarIpc() {
  ipcMain.handle('window:close', (evt) => {
    if (!isTrustedIpcSender(evt)) return;
    app.quit();
  });
  ipcMain.handle('window:minimize', () => {
    // handled via hub state
  });
  ipcMain.handle('window:platform', () => process.platform);
  ipcMain.handle('window:capabilities', () => getPlatformCapabilities());
  ipcMain.handle('toolbar:on-right-side', () => isToolbarOnRightSide());
  ipcMain.handle('app:info', () => ({
    name: app.getName(),
    version: app.getVersion(),
    packaged: app.isPackaged,
  }));
  ipcMain.handle(
    'toolbar:set-content-size',
    (evt, payload: { axis: 'h' | 'v'; size: number }) => {
      if (!isTrustedIpcSender(evt)) return;
      if (!toolbar || toolbar.isDestroyed()) return;
      if (!payload || typeof payload.size !== 'number' || !Number.isFinite(payload.size)) return;

      const [curX, curY] = toolbar.getPosition();
      const [curW, curH] = toolbar.getSize();
      const display = screen.getDisplayNearestPoint({ x: curX, y: curY });
      const wa = display.workArea;

      if (payload.axis === 'v') {
        const nextH = clamp(Math.round(payload.size), 56, wa.height - 24);
        if (nextH === curH) return;
        const centerY = curY + curH / 2;
        const nextY = clamp(Math.round(centerY - nextH / 2), wa.y + 12, wa.y + wa.height - nextH - 12);
        setToolbarBoundsSafe({ x: curX, y: nextY, width: curW, height: nextH });
      } else {
        const nextW = clamp(Math.round(payload.size), 56, wa.width - 24);
        if (nextW === curW) return;
        const centerX = curX + curW / 2;
        const nextX = clamp(Math.round(centerX - nextW / 2), wa.x + 12, wa.x + wa.width - nextW - 12);
        setToolbarBoundsSafe({ x: nextX, y: curY, width: nextW, height: curH });
      }
    },
  );
}
