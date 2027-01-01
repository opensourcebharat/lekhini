// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { on: vi.fn() },
  BrowserWindow: { fromWebContents: vi.fn() },
  shell: { openExternal: vi.fn() },
  session: { defaultSession: { webRequest: { onHeadersReceived: vi.fn() } } },
}));

import { buildContentSecurityPolicy, isAllowedExternalUrl } from './security';
import { isValidCustomBaseUrl } from './ai/custom';
import { renderSafeMarkdown } from '../renderer/toolbar/safeMarkdown';

describe('Security hardening', () => {
  it('allows only http/https external URLs and blocks dangerous schemes', () => {
    expect(isAllowedExternalUrl('https://openrouter.ai/auth')).toBe(true);
    expect(isAllowedExternalUrl('http://127.0.0.1:8080/callback')).toBe(true);
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedExternalUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isAllowedExternalUrl('')).toBe(false);
  });

  it('enforces strict connect-src none in production CSP', () => {
    const prodCsp = buildContentSecurityPolicy(false);
    expect(prodCsp).toContain("connect-src 'none'");
    expect(prodCsp).toContain("object-src 'none'");
    expect(prodCsp).toContain("frame-ancestors 'none'");
    expect(prodCsp).not.toContain('unsafe-eval');
  });

  it('validates custom OpenAI-compatible base URLs safely', () => {
    expect(isValidCustomBaseUrl('https://api.groq.com/openai/v1')).toBe(true);
    expect(isValidCustomBaseUrl('http://127.0.0.1:4000/v1')).toBe(true);
    expect(isValidCustomBaseUrl('http://evil.example.com/v1')).toBe(false);
    expect(isValidCustomBaseUrl('file:///tmp')).toBe(false);
  });

  it('neutralizes XSS payloads in LLM Markdown via defense-in-depth renderSafeMarkdown', () => {
    const malicious =
      'Hello <script>alert(1)</script> <img src="x" onerror="fetch(\'https://evil.test\')"> [click](javascript:alert(2)) [ok](https://opensourcebharat.org)';
    const clean = renderSafeMarkdown(malicious);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<img');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('href="https://opensourcebharat.org"');
  });
});
