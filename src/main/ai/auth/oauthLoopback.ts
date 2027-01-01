import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { openSafeExternalUrl } from '../../security';

export interface PkcePair {
  verifier: string;
  challenge: string;
  state: string;
}

export function generatePkce(): PkcePair {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('base64url');
  return { verifier, challenge, state };
}

export interface LoopbackCallbackResult {
  code: string;
  state: string | null;
  callbackUrl: string;
}

let activeAbort: (() => void) | null = null;

export function cancelActiveOAuth(): void {
  if (activeAbort) {
    activeAbort();
    activeAbort = null;
  }
}

const SUCCESS_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Lekhini Connected</title>
<style>
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
         background:#0f1014; color:#f4f4f5; font-family:system-ui,-apple-system,sans-serif; }
  .card { background:#181920; border:1px solid rgba(255,255,255,0.12); border-radius:16px;
          padding:32px 36px; text-align:center; max-width:380px; box-shadow:0 20px 50px rgba(0,0,0,0.45); }
  h1 { margin:0 0 8px; font-size:20px; }
  p { margin:0; color:#a1a1aa; font-size:14px; line-height:1.5; }
  .ok { width:44px; height:44px; border-radius:50%; background:rgba(34,197,94,0.16); color:#4ade80;
        display:inline-flex; align-items:center; justify-content:center; font-size:22px; margin-bottom:14px; }
</style></head>
<body><div class="card"><div class="ok">✓</div><h1>Connected to Lekhini</h1>
<p>Authentication succeeded. You can close this browser tab and return to Lekhini.</p></div></body></html>`;

const ERROR_HTML = (reason: string) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Lekhini Auth Failed</title>
<style>
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
         background:#0f1014; color:#f4f4f5; font-family:system-ui,-apple-system,sans-serif; }
  .card { background:#181920; border:1px solid rgba(239,68,68,0.3); border-radius:16px;
          padding:32px 36px; text-align:center; max-width:380px; }
  h1 { margin:0 0 8px; font-size:18px; color:#f87171; }
  p { margin:0; color:#a1a1aa; font-size:13px; }
</style></head>
<body><div class="card"><h1>Authentication Failed</h1><p>${reason.replace(/[<>&"']/g, '')}</p></div></body></html>`;

// RFC 8252 desktop loopback OAuth flow:
// Starts an ephemeral 127.0.0.1 HTTP server on an OS-assigned port, opens the
// user's system browser to buildAuthUrl(callbackUrl), verifies optional CSRF
// state, returns the authorization code, and tears down the server immediately.
export async function runLoopbackOAuth(opts: {
  buildAuthUrl: (callbackUrl: string) => string;
  expectedState?: string;
  timeoutMs?: number;
  openBrowser?: (url: string) => Promise<boolean>;
}): Promise<LoopbackCallbackResult> {
  cancelActiveOAuth();

  const timeoutMs = opts.timeoutMs ?? 180_000;

  return new Promise<LoopbackCallbackResult>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = (server: http.Server) => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (activeAbort) activeAbort = null;
      try {
        server.close();
      } catch {
        /* ignore */
      }
    };

    const fail = (server: http.Server, err: Error) => {
      if (settled) return;
      settled = true;
      cleanup(server);
      reject(err);
    };

    const server = http.createServer((req, res) => {
      if (!req.url) {
        res.writeHead(400);
        res.end();
        return;
      }
      const parsed = new URL(req.url, 'http://127.0.0.1');
      if (parsed.pathname !== '/callback') {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const error = parsed.searchParams.get('error');
      const code = parsed.searchParams.get('code');
      const state = parsed.searchParams.get('state');

      if (error) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(ERROR_HTML(error));
        fail(server, new Error(`OAuth cancelled or denied: ${error}`));
        return;
      }

      if (opts.expectedState && state !== opts.expectedState) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(ERROR_HTML('State mismatch (CSRF protection).'));
        fail(server, new Error('OAuth state mismatch'));
        return;
      }

      if (!code) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(ERROR_HTML('Missing authorization code.'));
        fail(server, new Error('OAuth callback missing code'));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(SUCCESS_HTML);

      if (!settled) {
        settled = true;
        const addr = server.address() as AddressInfo;
        const callbackUrl = `http://127.0.0.1:${addr.port}/callback`;
        cleanup(server);
        resolve({ code, state, callbackUrl });
      }
    });

    activeAbort = () => {
      fail(server, new Error('Sign-in cancelled'));
    };

    server.on('error', (err) => fail(server, err));

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      const callbackUrl = `http://127.0.0.1:${addr.port}/callback`;
      const authUrl = opts.buildAuthUrl(callbackUrl);

      timer = setTimeout(() => {
        fail(server, new Error('Sign-in timed out after 3 minutes'));
      }, timeoutMs);

      const opener = opts.openBrowser ?? openSafeExternalUrl;
      void opener(authUrl).then((ok) => {
        if (!ok) fail(server, new Error('Failed to open browser for sign-in'));
      });
    });
  });
}
