import type { ProviderAdapter, ProviderAuth, ProviderRequest } from './types';
import { streamOpenAICompatible } from './openai';
import { getState } from '../hub';

// Validate that custom endpoint URLs use https:// (or loopback http:// for enterprise local proxies).
export function isValidCustomBaseUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:') return true;
    if (
      u.protocol === 'http:' &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export const customProvider: ProviderAdapter = {
  id: 'custom',
  supportsTools: true,
  supportsVision: true,
  stream(req: ProviderRequest, auth: ProviderAuth, signal: AbortSignal) {
    const cfg = getState().aiCustomProvider;
    const baseURL = auth.baseUrl ?? cfg?.baseUrl ?? '';
    if (!isValidCustomBaseUrl(baseURL)) {
      throw new Error('Custom provider Base URL must be a valid https:// endpoint');
    }
    return streamOpenAICompatible(
      req,
      {
        apiKey: auth.secret,
        baseURL,
        supportsVision: cfg?.visionSupported ?? true,
        supportsTools: true,
      },
      signal,
    );
  },
};
