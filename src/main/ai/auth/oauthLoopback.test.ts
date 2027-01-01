import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { on: vi.fn() },
  BrowserWindow: { fromWebContents: vi.fn() },
  shell: { openExternal: vi.fn() },
  session: { defaultSession: { webRequest: { onHeadersReceived: vi.fn() } } },
}));

import { generatePkce, runLoopbackOAuth } from './oauthLoopback';

describe('OAuth 2.0 PKCE loopback engine', () => {
  it('generates RFC 7636 S256 verifier/challenge pairs and unique state', () => {
    const a = generatePkce();
    const b = generatePkce();
    expect(a.verifier.length).toBeGreaterThanOrEqual(43);
    expect(a.state).not.toBe(b.state);
    const expected = crypto.createHash('sha256').update(a.verifier).digest('base64url');
    expect(a.challenge).toBe(expected);
  });

  it('captures authorization code on loopback callback and validates state', async () => {
    const pkce = generatePkce();
    const result = await runLoopbackOAuth({
      expectedState: pkce.state,
      timeoutMs: 5000,
      buildAuthUrl: (cb) => `https://example.test/auth?redirect_uri=${encodeURIComponent(cb)}`,
      openBrowser: async (authUrl) => {
        const cb = new URL(authUrl).searchParams.get('redirect_uri')!;
        const resp = await fetch(`${cb}?code=auth_code_123&state=${pkce.state}`);
        expect(resp.status).toBe(200);
        return true;
      },
    });
    expect(result.code).toBe('auth_code_123');
    expect(result.state).toBe(pkce.state);
  });

  it('rejects callback with mismatched CSRF state', async () => {
    await expect(
      runLoopbackOAuth({
        expectedState: 'expected-state',
        timeoutMs: 5000,
        buildAuthUrl: (cb) => `https://example.test/auth?redirect_uri=${encodeURIComponent(cb)}`,
        openBrowser: async (authUrl) => {
          const cb = new URL(authUrl).searchParams.get('redirect_uri')!;
          const resp = await fetch(`${cb}?code=auth_code_123&state=tampered`);
          expect(resp.status).toBe(400);
          return true;
        },
      }),
    ).rejects.toThrow(/state mismatch/i);
  });
});
