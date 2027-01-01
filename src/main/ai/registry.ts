import type { ProviderId } from '../../shared/types';
import type { ModelOption, ProviderAdapter } from './types';
import { anthropic } from './anthropic';
import { openai } from './openai';
import { gemini } from './gemini';
import { openrouter, OPENROUTER_BASE_URL } from './openrouter';
import { deepseek } from './deepseek';
import { sarvam } from './sarvam';
import { customProvider, isValidCustomBaseUrl } from './custom';
import { getState } from '../hub';
import { getKey } from './credentials';

const ADAPTERS: Record<ProviderId, ProviderAdapter> = {
  gemini,
  openrouter,
  openai,
  anthropic,
  deepseek,
  sarvam,
  custom: customProvider,
};

export function getAdapter(id: ProviderId): ProviderAdapter {
  const adapter = ADAPTERS[id];
  if (!adapter) throw new Error(`Unknown AI provider: ${id}`);
  return adapter;
}

export const MODELS_BY_PROVIDER: Record<ProviderId, ModelOption[]> = {
  gemini: [
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (recommended)', recommended: true, vision: true },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (reasoning)', vision: true },
    { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash', vision: true },
  ],
  openrouter: [
    { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash via OpenRouter', recommended: true, vision: true },
    { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5 via OpenRouter', vision: true },
    { id: 'openai/gpt-4o', label: 'GPT-4o via OpenRouter', vision: true },
    { id: 'openai/gpt-4.1-mini', label: 'GPT-4.1 mini (fast / low-cost)', vision: true },
    { id: 'deepseek/deepseek-chat-v3-0324', label: 'DeepSeek V3 (text)', vision: false },
  ],
  openai: [
    { id: 'gpt-4o', label: 'GPT-4o (recommended)', recommended: true, vision: true },
    { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini (fast / low-cost)', vision: true },
    { id: 'gpt-4.1', label: 'GPT-4.1', vision: true },
  ],
  anthropic: [
    { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5 (recommended)', recommended: true, vision: true },
    { id: 'claude-opus-4-5', label: 'Claude Opus 4.5', vision: true },
    { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5 (fast / low-cost)', vision: true },
  ],
  deepseek: [
    { id: 'deepseek-chat', label: 'DeepSeek V3 (text)', recommended: true, vision: false },
    { id: 'deepseek-reasoner', label: 'DeepSeek R1 (reasoner)', vision: false },
  ],
  sarvam: [
    { id: 'sarvam-m', label: 'Sarvam-M 24B (OCR + solve)', recommended: true, vision: true },
    { id: 'sarvam-30b', label: 'Sarvam-30B', vision: true },
    { id: 'sarvam-105b', label: 'Sarvam-105B (strongest)', vision: true },
  ],
  custom: [{ id: 'custom-model', label: 'Configured custom model', recommended: true, vision: true }],
};

export function defaultModelFor(provider: ProviderId): string {
  if (provider === 'custom') {
    return getState().aiCustomProvider?.model || 'gpt-4o-mini';
  }
  const list = MODELS_BY_PROVIDER[provider];
  return (list.find((m) => m.recommended) ?? list[0]).id;
}

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter (All Models)',
  openai: 'OpenAI',
  anthropic: 'Anthropic Claude',
  deepseek: 'DeepSeek',
  sarvam: 'Sarvam AI',
  custom: 'Custom OpenAI-Compatible',
};

export const PROVIDER_KEY_URLS: Record<ProviderId, string> = {
  gemini: 'https://aistudio.google.com/app/apikey',
  openrouter: 'https://openrouter.ai/keys',
  openai: 'https://platform.openai.com/api-keys',
  anthropic: 'https://console.anthropic.com/settings/keys',
  deepseek: 'https://platform.deepseek.com/api_keys',
  sarvam: 'https://dashboard.sarvam.ai',
  custom: '',
};

// Best-effort dynamic model discovery for OpenRouter and Custom OpenAI-compatible endpoints.
export async function fetchDynamicModels(provider: ProviderId): Promise<{ id: string; label: string }[]> {
  const staticList = MODELS_BY_PROVIDER[provider].map((m) => ({ id: m.id, label: m.label }));
  if (provider !== 'openrouter' && provider !== 'custom') return staticList;

  const baseUrl =
    provider === 'openrouter'
      ? OPENROUTER_BASE_URL
      : getState().aiCustomProvider?.baseUrl ?? '';
  if (!baseUrl || (provider === 'custom' && !isValidCustomBaseUrl(baseUrl))) return staticList;

  const key = getKey(provider);
  try {
    const endpoint = `${baseUrl.replace(/\/+$/, '')}/models`;
    const resp = await fetch(endpoint, {
      headers: key ? { Authorization: `Bearer ${key}` } : undefined,
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) return staticList;
    const data = (await resp.json()) as { data?: { id?: string; name?: string }[] };
    const rows = Array.isArray(data.data)
      ? data.data
          .filter((m): m is { id: string; name?: string } => typeof m?.id === 'string')
          .slice(0, 40)
          .map((m) => ({ id: m.id, label: m.name || m.id }))
      : [];
    return rows.length > 0 ? rows : staticList;
  } catch {
    return staticList;
  }
}
