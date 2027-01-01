import type { ProviderAdapter, ProviderAuth, ProviderRequest } from './types';
import { streamOpenAICompatible } from './openai';

const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';

export const deepseek: ProviderAdapter = {
  id: 'deepseek',
  supportsTools: true,
  supportsVision: false,
  stream(req: ProviderRequest, auth: ProviderAuth, signal: AbortSignal) {
    return streamOpenAICompatible(
      req,
      {
        apiKey: auth.secret,
        baseURL: DEEPSEEK_BASE_URL,
        supportsVision: false,
        supportsTools: req.model !== 'deepseek-reasoner',
      },
      signal,
    );
  },
};
