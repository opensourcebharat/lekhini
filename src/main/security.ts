import { app, BrowserWindow, shell, session, type IpcMainInvokeEvent } from 'electron';

const isDev = !!process.env.VITE_DEV_SERVER_URL;

// Safe URL schemes allowed to open in the user's default system browser.
// macOS System Settings deep links are handled separately in permissions.ts.
const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:', 'http:']);

export function isAllowedExternalUrl(raw: string): boolean {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return false;
  try {
    const parsed = new URL(raw);
    return ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

export async function openSafeExternalUrl(raw: string): Promise<boolean> {
  if (!isAllowedExternalUrl(raw)) {
    console.warn('[security] Blocked unsafe external URL:', raw);
    return false;
  }
  await shell.openExternal(raw);
  return true;
}

export function buildContentSecurityPolicy(devMode: boolean): string {
  if (devMode) {
    // Allow Vite dev server & HMR websocket only during local development.
    return [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' http://localhost:* http://127.0.0.1:*",
      "style-src 'self' 'unsafe-inline' http://localhost:* http://127.0.0.1:*",
      "img-src 'self' data: blob: http://localhost:* http://127.0.0.1:*",
      "font-src 'self' data:",
      "connect-src 'self' http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ].join('; ');
  }
  // Production: all network/AI traffic happens in the main process, so
  // renderers never need outbound network access (connect-src 'none').
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function isTrustedIpcSender(event: IpcMainInvokeEvent): boolean {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return false;
  const url = event.senderFrame?.url ?? '';
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    return url.startsWith(process.env.VITE_DEV_SERVER_URL);
  }
  return url.startsWith('file://');
}

// Install process-wide Electron security guards once after app.whenReady().
export function initSecurity(): void {
  const csp = buildContentSecurityPolicy(isDev);

  // Inject strict CSP header on every document response served to our windows.
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...(details.responseHeaders ?? {}) };
    // Remove any weaker existing CSP header before setting ours.
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === 'content-security-policy') delete headers[key];
    }
    headers['Content-Security-Policy'] = [csp];
    callback({ responseHeaders: headers });
  });

  // Deny unexpected browser permission prompts from renderers (mic,
  // camera, geolocation, notifications, etc.). Screen capture is
  // mediated in the main process via desktopCapturer.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  // Harden every BrowserWindow created now or in the future.
  app.on('web-contents-created', (_event, contents) => {
    // Never allow a renderer to navigate away to an external origin.
    contents.on('will-navigate', (event, targetUrl) => {
      if (isDev && process.env.VITE_DEV_SERVER_URL && targetUrl.startsWith(process.env.VITE_DEV_SERVER_URL)) {
        return;
      }
      if (!isDev && targetUrl.startsWith('file://')) return;
      console.warn('[security] Blocked renderer navigation:', targetUrl);
      event.preventDefault();
    });

    // Block popup windows; open legitimate https:// links in the OS browser.
    contents.setWindowOpenHandler(({ url }) => {
      if (isAllowedExternalUrl(url)) {
        void shell.openExternal(url);
      } else {
        console.warn('[security] Blocked window.open:', url);
      }
      return { action: 'deny' };
    });
  });
}
