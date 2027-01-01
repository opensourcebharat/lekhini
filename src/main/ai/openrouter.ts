import type { ProviderAdapter, ProviderAuth, ProviderRequest } from './types';
import { streamOpenAICompatible } from './openai';

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export const openrouter: ProviderAdapter = {
  id: 'openrouter',
  supportsTools: true,
  supportsVision: true,
  stream(req: ProviderRequest, auth: ProviderAuth, signal: AbortSignal) {
    return streamOpenAICompatible(
      req,
      {
        apiKey: auth.secret,
        baseURL: OPENROUTER_BASE_URL,
        defaultHeaders: {
          'HTTP-Referer': 'https://opensourcebharat.org/lekhini',
          'X-Title': 'Lekhini',
        },
        supportsVision: true,
        supportsTools: true,
      },
      signal,
    );
  },
};
