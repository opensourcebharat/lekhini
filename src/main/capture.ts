import {
  ClipboardItem as ElectronClipboardItem,
  clipboard,
  desktopCapturer,
  dialog,
  ipcMain,
  screen,
  shell,
  BrowserWindow,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { getOverlays } from './windows/overlay';
import { notifyStatus, onFocusRecheck, screenStatus } from './permissions';
import { persisted } from './persistence';
import { patch as patchHub } from './hub';
import { startChatSession } from './ai/ipc';
import { isTrustedIpcSender, openSafeExternalUrl } from './security';
import type { AgentActionPreset, ProfileId } from '../shared/types';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const snipSelections = new Map<number, Rect>();

// Security allowlist: shell:open-path may ONLY reveal files that Lekhini
// itself saved during this session (prevents arbitrary filesystem probing).
const MAX_SAVED_PATHS = 100;
const savedPaths = new Set<string>();

export function recordSavedPath(p: string): void {
  const resolved = path.resolve(p);
  savedPaths.add(resolved);
  if (savedPaths.size > MAX_SAVED_PATHS) {
    const oldest = savedPaths.values().next().value;
    if (oldest) savedPaths.delete(oldest);
  }
}

export function isAllowedSavedPath(p: string): boolean {
  if (typeof p !== 'string' || p.length === 0) return false;
  return savedPaths.has(path.resolve(p));
}

export function getSnipSelection(displayId: number): Rect | undefined {
  return snipSelections.get(displayId);
}

export function setSnipSelection(displayId: number, rect: Rect | null): void {
  if (rect) snipSelections.set(displayId, rect);
  else snipSelections.delete(displayId);
  const overlay = getOverlays().get(displayId);
  if (overlay && !overlay.isDestroyed()) {
    overlay.webContents.send('overlay:snip-selection', rect);
  }
}

export function clearAllSnipSelections(): void {
  for (const id of Array.from(snipSelections.keys())) {
    setSnipSelection(id, null);
  }
}

export function getFocusedDisplayId(): number {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id;
}

type PendingAction = 'capture' | 'clipboard';
let pendingAction: PendingAction | null = null;

function broadcast(channel: string, payload?: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

function needsScreenModal(): boolean {
  if (process.platform !== 'darwin') return false;
  const status = screenStatus();
  return status === 'denied' || status === 'restricted';
}

function gateScreenForCapture(action: PendingAction): boolean {
  if (!needsScreenModal()) return true;
  broadcast('permissions:needed', { reason: 'screen' });
  pendingAction = action;
  onFocusRecheck((result) => {
    notifyStatus(result.screen, result.probeError);
    if (result.screen !== 'granted') return;
    const a = pendingAction;
    pendingAction = null;
    if (a === 'capture') void captureFocusedDisplay();
    else if (a === 'clipboard') void copyFocusedSnipToClipboard();
  });
  return false;
}

export async function copyFocusedSnipToClipboard(): Promise<void> {
  if (!gateScreenForCapture('clipboard')) return;

  const displayId = getFocusedDisplayId();
  const rect = snipSelections.get(displayId);
  if (!rect) return;

  const display = screen.getAllDisplays().find((d) => d.id === displayId);
  if (!display) return;
  const overlay = getOverlays().get(displayId);
  if (!overlay || overlay.isDestroyed()) return;

  setSnipSelection(displayId, null);
  await waitMs(50);

  const png = await captureCroppedComposite(overlay, display, rect);
  if (!png) {
    handleCaptureFailure();
    return;
  }

  const blob = new Blob([new Uint8Array(png)], { type: 'image/png' });
  await clipboard.write([new ElectronClipboardItem({ 'image/png': blob })]);
}

export async function askAiAboutFocusedSnip(
  profile: ProfileId,
  preset: AgentActionPreset = 'ask',
): Promise<void> {
  if (!gateScreenForCapture('clipboard')) return;
  const displayId = getFocusedDisplayId();
  const rect = snipSelections.get(displayId);
  if (!rect) return;
  const display = screen.getAllDisplays().find((d) => d.id === displayId);
  if (!display) return;
  const overlay = getOverlays().get(displayId);
  if (!overlay || overlay.isDestroyed()) return;

  setSnipSelection(displayId, null);
  await waitMs(50);

  const png = await captureCroppedComposite(overlay, display, rect);
  if (!png) {
    handleCaptureFailure();
    return;
  }
  startChatSession(png, 'image/png', profile, {
    displayId,
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h,
  }, preset);
}

export async function captureFocusedDisplay(): Promise<void> {
  if (!gateScreenForCapture('capture')) return;

  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint);
  const overlay = getOverlays().get(display.id);
  const selection = snipSelections.get(display.id) ?? null;

  if (!overlay || overlay.isDestroyed()) {
    const raw = await fullDisplayPng(display);
    if (!raw) {
      handleCaptureFailure();
      return;
    }
    await persistPng(raw);
    return;
  }

  if (selection) {
    setSnipSelection(display.id, null);
    await waitMs(50);
    const png = await captureCroppedComposite(overlay, display, selection);
    if (!png) {
      handleCaptureFailure();
      return;
    }
    await persistPng(png);
    return;
  }

  const screenPng = await fullDisplayPng(display);
  if (!screenPng) {
    handleCaptureFailure();
    return;
  }

  await new Promise<void>((resolve) => {
    const channel = 'capture:screenshot:result';
    const handler = async (_evt: Electron.IpcMainInvokeEvent, png: Uint8Array) => {
      ipcMain.removeHandler(channel);
      await persistPng(Buffer.from(png));
      resolve();
    };
    ipcMain.handle(channel, handler);
    overlay.webContents.send('overlay:screenshot', { png: screenPng });
    setTimeout(() => {
      ipcMain.removeHandler(channel);
      resolve();
    }, 8000);
  });
}

function handleCaptureFailure(): boolean {
  if (needsScreenModal()) {
    broadcast('permissions:needed', { reason: 'screen' });
    pendingAction = 'capture';
    onFocusRecheck((result) => {
      notifyStatus(result.screen, result.probeError);
      if (result.screen === 'granted' && pendingAction === 'capture') {
        pendingAction = null;
        void captureFocusedDisplay();
      }
    });
    return true;
  }
  const isWayland =
    process.platform === 'linux' &&
    (process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY);
  broadcast('capture:error', {
    message: isWayland
      ? "Screen capture was cancelled or blocked by the Wayland portal. Approve the portal share prompt and try again."
      : "Couldn't read the screen — try again.",
    recoverable: true,
  });
  return false;
}

async function fullDisplayPng(display: Electron.Display): Promise<Buffer | null> {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: {
        width: Math.round(display.size.width * display.scaleFactor),
        height: Math.round(display.size.height * display.scaleFactor),
      },
    });
    let matching = sources.find((s) => Number(s.display_id) === display.id);
    if (!matching) {
      const index = screen.getAllDisplays().findIndex((d) => d.id === display.id);
      matching = sources[index] ?? sources[0];
    }
    if (!matching) return null;
    return matching.thumbnail.toPNG();
  } catch (err) {
    console.warn('[capture] desktopCapturer failed:', err);
    return null;
  }
}

async function captureCroppedComposite(
  overlay: BrowserWindow,
  display: Electron.Display,
  rect: Rect,
): Promise<Buffer | null> {
  const screenPng = await fullDisplayPng(display);
  if (!screenPng) return null;

  return new Promise<Buffer | null>((resolve) => {
    const channel = 'capture:snip:result';
    const handler = (_evt: Electron.IpcMainInvokeEvent, png: Uint8Array) => {
      ipcMain.removeHandler(channel);
      resolve(png && png.byteLength > 0 ? Buffer.from(png) : null);
    };
    ipcMain.handle(channel, handler);
    overlay.webContents.send('overlay:snip', {
      png: screenPng,
      rect,
      scaleFactor: display.scaleFactor,
    });
    setTimeout(() => {
      ipcMain.removeHandler(channel);
      resolve(null);
    }, 8000);
  });
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultFilename(): string {
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return (
    `lekhini-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`
  );
}

function defaultSaveDir(): string {
  return path.join(os.homedir(), 'Pictures', 'Lekhini');
}

async function persistPng(buf: Buffer): Promise<void> {
  const state = persisted();
  const shouldPrompt = state.alwaysAskSavePath || !state.saveDir;

  let target: string;
  if (shouldPrompt) {
    const seedDir = state.saveDir ?? defaultSaveDir();
    try {
      fs.mkdirSync(seedDir, { recursive: true });
    } catch {
      // non-fatal
    }
    const result = await dialog.showSaveDialog({
      title: 'Save annotated screenshot',
      defaultPath: path.join(seedDir, defaultFilename()),
      filters: [{ name: 'PNG', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) return;
    target = result.filePath;
    patchHub({ saveDir: path.dirname(target) });
  } else {
    const dir = state.saveDir!;
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (err) {
      broadcast('capture:error', {
        message: `Couldn't create save folder ${dir}: ${(err as Error).message}`,
        recoverable: true,
      });
      return;
    }
    target = path.join(dir, defaultFilename());
  }

  try {
    fs.writeFileSync(target, buf);
    recordSavedPath(target);
    broadcast('capture:saved', { path: target });
  } catch (err) {
    broadcast('capture:error', {
      message: `Couldn't save to ${target}: ${(err as Error).message}`,
      recoverable: true,
    });
  }
}

export function registerCaptureIpc() {
  ipcMain.handle('snip:set', (evt, payload: { displayId: number; rect: Rect }) => {
    if (!isTrustedIpcSender(evt)) return;
    setSnipSelection(payload.displayId, payload.rect);
  });
  ipcMain.handle('snip:clear', (evt, payload: { displayId: number }) => {
    if (!isTrustedIpcSender(evt)) return;
    setSnipSelection(payload.displayId, null);
  });
  ipcMain.handle(
    'snip:ask-ai',
    async (evt, payload: { profile: ProfileId; preset?: AgentActionPreset }) => {
      if (!isTrustedIpcSender(evt)) return;
      await askAiAboutFocusedSnip(payload.profile, payload.preset ?? 'ask');
    },
  );
  ipcMain.handle('settings:save-dir:pick', async (evt) => {
    if (!isTrustedIpcSender(evt)) return null;
    const state = persisted();
    const result = await dialog.showOpenDialog({
      title: 'Choose save folder for screenshots',
      defaultPath: state.saveDir ?? defaultSaveDir(),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });
  ipcMain.handle('shell:open-path', async (evt, p: string) => {
    if (!isTrustedIpcSender(evt)) return;
    if (!isAllowedSavedPath(p)) {
      console.warn('[security] Blocked shell:open-path for unapproved path:', p);
      return;
    }
    try {
      shell.showItemInFolder(p);
    } catch {
      void shell.openPath(path.dirname(p));
    }
  });
  ipcMain.handle('shell:open-external', async (evt, url: string) => {
    if (!isTrustedIpcSender(evt)) return false;
    return openSafeExternalUrl(url);
  });
}
