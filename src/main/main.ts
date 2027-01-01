import { app, screen } from 'electron';
import { getState, hydrateFromPersistence, onChange, registerHubIpc } from './hub';
import { initPersistence } from './persistence';
import { initSecurity } from './security';
import {
  createOverlayForDisplay,
  registerOverlayIpc,
  setDrawMode,
  syncOverlaysToDisplays,
} from './windows/overlay';
import {
  createToolbar,
  getToolbar,
  registerToolbarIpc,
  repositionToolbarForDisplays,
  resizeToolbar,
} from './windows/toolbar';
import { registerFlyoutIpc, syncFlyoutWindow } from './windows/flyout';
import { registerPermissionsIpc } from './permissions';
import { registerCaptureIpc } from './capture';
import { registerAiIpc } from './ai/ipc';
import { cancelActiveOAuth } from './ai/auth/oauthLoopback';
import { initAutoUpdates, registerUpdaterIpc } from './updater';
import {
  registerDrawingHotkeys,
  registerEscapeWhileDrawing,
  registerHotkeys,
  unregisterHotkeys,
} from './hotkeys';

app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

// Linux transparency support across X11 / Wayland compositors.
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
}

const isDev = !!process.env.VITE_DEV_SERVER_URL;

// Security: CDP remote debugging is strictly opt-in (never opened unconditionally).
if (isDev && process.env.LEKHINI_DEBUG_CDP === '1') {
  app.commandLine.appendSwitch('remote-debugging-port', '9222');
}

if (process.platform === 'darwin' && !isDev) {
  app.dock?.hide();
}

app.whenReady().then(async () => {
  initSecurity();
  await initPersistence();
  hydrateFromPersistence();

  registerHubIpc();
  registerOverlayIpc();
  registerPermissionsIpc();
  registerCaptureIpc();
  registerToolbarIpc();
  registerFlyoutIpc();
  registerAiIpc();
  registerUpdaterIpc();

  for (const display of screen.getAllDisplays()) {
    createOverlayForDisplay(display);
  }
  createToolbar(getState().orientation);

  const onDisplayChange = () => {
    syncOverlaysToDisplays();
    repositionToolbarForDisplays();
  };
  screen.on('display-added', onDisplayChange);
  screen.on('display-removed', onDisplayChange);
  screen.on('display-metrics-changed', onDisplayChange);

  registerHotkeys();
  initAutoUpdates();

  onChange((state, changed) => {
    if (changed.has('drawMode')) {
      setDrawMode(state.drawMode);
      const tb = getToolbar();
      if (tb && !tb.isDestroyed()) tb.moveTop();
      registerEscapeWhileDrawing(state.drawMode);
      registerDrawingHotkeys(state.drawMode);
    }
    if (changed.has('flyout')) {
      syncFlyoutWindow(state.flyout !== null);
    }
    const dock =
      state.settingsOpen || state.statusPanelOpen || state.chatOpen
        ? ('panel' as const)
        : ('none' as const);
    if (changed.has('orientation')) {
      resizeToolbar(state.orientation, state.minimized, dock, 'default');
    } else if (
      changed.has('minimized') ||
      changed.has('settingsOpen') ||
      changed.has('statusPanelOpen') ||
      changed.has('chatOpen')
    ) {
      resizeToolbar(state.orientation, state.minimized, dock, 'keep');
    }
  });
});

app.on('will-quit', () => {
  unregisterHotkeys();
  cancelActiveOAuth();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
