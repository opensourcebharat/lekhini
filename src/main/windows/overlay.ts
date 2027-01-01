import { BrowserWindow, Display, ipcMain, screen } from 'electron';
import path from 'node:path';
import { subscribe } from '../hub';
import { isTrustedIpcSender } from '../security';
import type { Item } from '../../shared/types';

const overlays = new Map<number, BrowserWindow>();

const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

export function createOverlayForDisplay(display: Display): BrowserWindow {
  const win = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    show: false,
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

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });

  const displayId = display.id;
  ipcMain.removeHandler(`overlay:display-id:${displayId}`);

  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error(`[pen] overlay ${displayId} did-fail-load`, code, desc, url);
  });
  win.once('ready-to-show', () => {
    win.show();
  });

  if (VITE_DEV_SERVER_URL) {
    const url = `${VITE_DEV_SERVER_URL}src/renderer/overlay/index.html?display=${displayId}`;
    win.loadURL(url);
  } else {
    win.loadFile(path.join(__dirname, '../../dist/src/renderer/overlay/index.html'), {
      query: { display: String(displayId) },
    });
  }

  subscribe(win);
  overlays.set(displayId, win);
  win.once('closed', () => overlays.delete(displayId));

  return win;
}

export function getOverlays(): Map<number, BrowserWindow> {
  return overlays;
}

export function sendAiItemsToDisplay(
  displayId: number,
  items: Item[],
  replaceExistingAi = false,
): boolean {
  const win = overlays.get(displayId) ?? overlays.values().next().value;
  if (!win || win.isDestroyed()) return false;
  win.webContents.send('overlay:apply-ai-items', { items, replaceExistingAi });
  return true;
}

export function clearAiBatchOnOverlays(aiBatchId?: string): void {
  for (const win of overlays.values()) {
    if (!win.isDestroyed()) {
      win.webContents.send('overlay:clear-ai-batch', { aiBatchId });
    }
  }
}

export function setDrawMode(enabled: boolean) {
  for (const win of overlays.values()) {
    if (win.isDestroyed()) continue;
    if (enabled) {
      win.setIgnoreMouseEvents(false);
      if (process.platform !== 'darwin') {
        win.setAlwaysOnTop(true, 'screen-saver');
      }
    } else {
      win.setIgnoreMouseEvents(true, { forward: true });
    }
  }
}

export function syncOverlaysToDisplays() {
  const displays = screen.getAllDisplays();
  const seenIds = new Set<number>();

  for (const display of displays) {
    seenIds.add(display.id);
    if (overlays.has(display.id)) {
      const win = overlays.get(display.id)!;
      if (!win.isDestroyed()) win.setBounds(display.bounds);
    } else {
      createOverlayForDisplay(display);
    }
  }

  for (const [id, win] of overlays) {
    if (!seenIds.has(id) && !win.isDestroyed()) win.close();
  }
}

export function registerOverlayIpc() {
  ipcMain.on('overlay:display-id', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    let foundId = -1;
    if (win) {
      for (const [id, w] of overlays) {
        if (w === win) {
          foundId = id;
          break;
        }
      }
    }
    event.returnValue = foundId;
  });

  ipcMain.handle('overlay:request-focus', (event) => {
    if (!isTrustedIpcSender(event)) return;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) {
      win.setFocusable(true);
      win.focus();
    }
  });

  ipcMain.handle('overlay:release-focus', (event) => {
    if (!isTrustedIpcSender(event)) return;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) win.setFocusable(false);
  });
}
