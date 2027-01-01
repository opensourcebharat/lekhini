import { app, BrowserWindow, ipcMain, screen } from 'electron';
import path from 'node:path';
import { getState, patch, subscribe } from '../hub';
import { isTrustedIpcSender } from '../security';
import { placeFlyout } from './positioning';
import { getToolbar } from './toolbar';

const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

let flyout: BrowserWindow | null = null;
let anchor = { x: 8, y: 8, w: 40, h: 40 };
let pendingShow = false;

function createFlyoutWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 240,
    height: 60,
    frame: false,
    transparent: true,
    hasShadow: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    acceptFirstMouse: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver', 3);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (!process.env.LEKHINI_CAPTURE_TOOLBAR) win.setContentProtection(true);

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(`${VITE_DEV_SERVER_URL}src/renderer/flyout/index.html`);
  } else {
    win.loadFile(path.join(__dirname, '../../dist/src/renderer/flyout/index.html'));
  }

  subscribe(win);
  win.once('closed', () => (flyout = null));
  return win;
}

function ensureWindow(): BrowserWindow {
  if (!flyout || flyout.isDestroyed()) flyout = createFlyoutWindow();
  return flyout;
}

function position(w: number, h: number): { x: number; y: number } {
  const tb = getToolbar();
  if (!tb || tb.isDestroyed()) return { x: 8, y: 8 };
  const b = tb.getBounds();
  const display = screen.getDisplayNearestPoint({ x: b.x, y: b.y });
  return placeFlyout(b, anchor, { w, h }, display.workArea, getState().orientation, 10);
}

export function syncFlyoutWindow(open: boolean): void {
  if (open) {
    ensureWindow();
    pendingShow = true;
  } else {
    pendingShow = false;
    if (flyout && !flyout.isDestroyed() && flyout.isVisible()) flyout.hide();
  }
}

export function registerFlyoutIpc(): void {
  app.on('browser-window-blur', () => {
    setTimeout(() => {
      if (getState().flyout === null) return;
      if (BrowserWindow.getFocusedWindow() === null) patch({ flyout: null });
    }, 120);
  });
  ipcMain.handle(
    'flyout:anchor',
    (evt, rect: { x: number; y: number; w: number; h: number }) => {
      if (!isTrustedIpcSender(evt)) return;
      anchor = rect;
    },
  );
  ipcMain.handle('flyout:set-size', (evt, size: { w: number; h: number }) => {
    if (!isTrustedIpcSender(evt)) return;
    if (!flyout || flyout.isDestroyed()) return;
    if (getState().flyout === null) return;
    const w = Math.max(48, Math.min(480, Math.ceil(size.w)));
    const h = Math.max(48, Math.min(480, Math.ceil(size.h)));
    const { x, y } = position(w, h);
    flyout.setBounds({ x, y, width: w, height: h }, false);
    if (pendingShow) {
      pendingShow = false;
      flyout.showInactive();
    }
  });
}
