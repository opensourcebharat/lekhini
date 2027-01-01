import { createEffect, createSignal, For, onMount, Show } from 'solid-js';
import { PROFILES, PROFILE_ORDER, resolveAiPrompt } from '../../../shared/profiles';
import type {
  AiStatus,
  ConnectionTestResult,
  CustomProviderConfig,
  ProfileId,
  ProviderId,
} from '../../../shared/types';
import { Icons } from '../icons';

interface Props {
  activeProvider: ProviderId | null;
  activeModel: string | null;
  profile: ProfileId;
  profilePrompts: Partial<Record<ProfileId, string>>;
  customProvider: CustomProviderConfig | null;
  googleOAuthClientId: string | null;
  encryptionAvailable: boolean;
}

const PROVIDER_META: Record<
  ProviderId,
  { label: string; badge: string; keyUrl: string; supportsOAuth?: boolean; models: { id: string; label: string }[] }
> = {
  openrouter: {
    label: 'OpenRouter',
    badge: '1-Click OAuth · All Models',
    keyUrl: 'https://openrouter.ai/keys',
    supportsOAuth: true,
    models: [
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5' },
      { id: 'openai/gpt-4o', label: 'GPT-4o' },
      { id: 'openai/gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'deepseek/deepseek-chat-v3-0324', label: 'DeepSeek V3' },
    ],
  },
  gemini: {
    label: 'Google Gemini',
    badge: 'API Key or Google OAuth',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    supportsOAuth: true,
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (recommended)' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    ],
  },
  openai: {
    label: 'OpenAI',
    badge: 'BYO API Key',
    keyUrl: 'https://platform.openai.com/api-keys',
    models: [
      { id: 'gpt-4o', label: 'GPT-4o (recommended)' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' },
    ],
  },
  anthropic: {
    label: 'Anthropic Claude',
    badge: 'BYO API Key',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    models: [
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5 (recommended)' },
      { id: 'claude-opus-4-5', label: 'Claude Opus 4.5' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    ],
  },
  deepseek: {
    label: 'DeepSeek',
    badge: 'Text / Reasoning',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek V3' },
      { id: 'deepseek-reasoner', label: 'DeepSeek R1' },
    ],
  },
  sarvam: {
    label: 'Sarvam AI',
    badge: 'Indic OCR + Chat',
    keyUrl: 'https://dashboard.sarvam.ai',
    models: [
      { id: 'sarvam-m', label: 'Sarvam-M 24B' },
      { id: 'sarvam-30b', label: 'Sarvam-30B' },
      { id: 'sarvam-105b', label: 'Sarvam-105B' },
    ],
  },
  custom: {
    label: 'Custom OpenAI-Compatible',
    badge: 'Groq · Azure · Together · Proxy',
    keyUrl: '',
    models: [],
  },
};

const PROVIDER_ORDER: ProviderId[] = [
  'openrouter',
  'gemini',
  'openai',
  'anthropic',
  'deepseek',
  'sarvam',
  'custom',
];

export function AiSettingsTab(props: Props) {
  const [statuses, setStatuses] = createSignal<AiStatus[]>([]);
  const [selected, setSelected] = createSignal<ProviderId>(props.activeProvider ?? 'openrouter');
  const [apiKeyInput, setApiKeyInput] = createSignal('');
  const [modelInput, setModelInput] = createSignal('');
  const [dynamicModels, setDynamicModels] = createSignal<{ id: string; label: string }[]>([]);
  const [oauthBusy, setOauthBusy] = createSignal(false);
  const [oauthMsg, setOauthMsg] = createSignal<string | null>(null);
  const [testBusy, setTestBusy] = createSignal(false);
  const [testResult, setTestResult] = createSignal<ConnectionTestResult | null>(null);

  // Custom provider fields
  const [customName, setCustomName] = createSignal(props.customProvider?.name ?? 'Custom LLM');
  const [customBaseUrl, setCustomBaseUrl] = createSignal(props.customProvider?.baseUrl ?? '');
  const [customModel, setCustomModel] = createSignal(props.customProvider?.model ?? '');
  const [customVision, setCustomVision] = createSignal(props.customProvider?.visionSupported ?? true);
  const [googleClientId, setGoogleClientId] = createSignal(props.googleOAuthClientId ?? '');

  // Profile prompt editor
  const [promptProfile, setPromptProfile] = createSignal<ProfileId>(props.profile);
  const [promptDraft, setPromptDraft] = createSignal('');

  const refreshStatus = async () => {
    const list = await window.pen.ai.getStatus();
    setStatuses(list);
  };

  onMount(() => {
    void refreshStatus();
  });

  createEffect(() => {
    const p = selected();
    const meta = PROVIDER_META[p];
    const defaultM = p === 'custom'
      ? (props.customProvider?.model ?? '')
      : (props.activeProvider === p && props.activeModel ? props.activeModel : meta.models[0]?.id ?? '');
    setModelInput(defaultM);
    setDynamicModels(meta.models);
    setTestResult(null);
    setOauthMsg(null);
  });

  createEffect(() => {
    setPromptDraft(resolveAiPrompt(promptProfile(), props.profilePrompts));
  });

  const currentStatus = () => statuses().find((s) => s.provider === selected());

  const onSignInOAuth = async () => {
    const p = selected();
    if (p !== 'openrouter' && p !== 'gemini') return;
    if (p === 'gemini' && googleClientId().trim()) {
      await window.pen.hub.update({ aiGoogleOAuthClientId: googleClientId().trim() });
    }
    setOauthBusy(true);
    setOauthMsg('Opening browser… finish sign-in there.');
    try {
      const res = await window.pen.ai.startOAuth(p);
      if (res.ok) {
        setOauthMsg(`Connected${res.accountLabel ? ` as ${res.accountLabel}` : ''}!`);
        await refreshStatus();
      } else {
        setOauthMsg(res.error ?? 'Sign-in failed');
      }
    } finally {
      setOauthBusy(false);
    }
  };

  const onSaveKey = async () => {
    const p = selected();
    if (p === 'custom') {
      const cfg: CustomProviderConfig = {
        name: customName().trim() || 'Custom LLM',
        baseUrl: customBaseUrl().trim(),
        model: customModel().trim(),
        visionSupported: customVision(),
      };
      if (!cfg.baseUrl || !cfg.model) {
        setTestResult({ ok: false, message: 'Base URL and Model ID are required.' });
        return;
      }
      await window.pen.hub.update({
        aiCustomProvider: cfg,
        aiActiveProvider: 'custom',
        aiActiveModel: cfg.model,
      });
      if (apiKeyInput().trim()) {
        await window.pen.ai.setKey('custom', apiKeyInput().trim());
        setApiKeyInput('');
      }
      await refreshStatus();
      setTestResult({ ok: true, message: 'Custom endpoint saved & activated.' });
      return;
    }

    if (apiKeyInput().trim()) {
      await window.pen.ai.setKey(p, apiKeyInput().trim());
      setApiKeyInput('');
    }
    const chosenModel = modelInput().trim() || PROVIDER_META[p].models[0]?.id || '';
    await window.pen.hub.update({ aiActiveProvider: p, aiActiveModel: chosenModel });
    await refreshStatus();
    setTestResult({ ok: true, message: 'Saved to OS Keychain & set active.' });
  };

  const onActivateModel = async (model: string) => {
    setModelInput(model);
    if (currentStatus()?.configured) {
      await window.pen.hub.update({ aiActiveProvider: selected(), aiActiveModel: model });
    }
  };

  const onDisconnect = async () => {
    const p = selected();
    await window.pen.ai.deleteKey(p);
    if (p === 'custom') {
      await window.pen.hub.update({ aiCustomProvider: null });
    }
    await refreshStatus();
    setTestResult(null);
    setOauthMsg('Disconnected.');
  };

  const onTest = async () => {
    setTestBusy(true);
    setTestResult(null);
    try {
      const m = selected() === 'custom' ? customModel().trim() : modelInput().trim();
      const res = await window.pen.ai.testConnection(selected(), m);
      setTestResult(res);
    } finally {
      setTestBusy(false);
    }
  };

  const onRefreshModels = async () => {
    const list = await window.pen.ai.fetchModels(selected());
    if (list.length > 0) setDynamicModels(list);
  };

  return (
    <div class="settings-section-stack">
      <Show when={!props.encryptionAvailable}>
        <div class="notice-banner">
          OS Keyring unavailable (install <code>libsecret</code> or <code>kwallet</code>). Keys stay in memory for this session only.
        </div>
      </Show>

      <div class="field-group">
        <label class="field-label">Your LLM Provider (Zero Local Models)</label>
        <div class="provider-grid">
          <For each={PROVIDER_ORDER}>
            {(pid) => {
              const st = () => statuses().find((s) => s.provider === pid);
              const isActive = () => props.activeProvider === pid;
              return (
                <button
                  type="button"
                  class={`provider-card ${selected() === pid ? 'selected' : ''} ${isActive() ? 'active-provider' : ''}`}
                  onClick={() => setSelected(pid)}
                >
                  <div class="provider-card-top">
                    <span class="provider-name">{PROVIDER_META[pid].label}</span>
                    <Show when={st()?.configured}>
                      <span class="status-dot-ok" title="Connected" />
                    </Show>
                  </div>
                  <span class="provider-sub">{PROVIDER_META[pid].badge}</span>
                </button>
              );
            }}
          </For>
        </div>
      </div>

      {/* Selected Provider Configuration Card */}
      <div class="config-card">
        <div class="config-card-header">
          <div>
            <strong>{PROVIDER_META[selected()].label}</strong>
            <Show when={currentStatus()?.configured}>
              <span class="connected-badge">
                ✓ {currentStatus()?.authMethod === 'oauth' ? 'OAuth' : 'Key'}
                {currentStatus()?.accountLabel ? ` · ${currentStatus()?.accountLabel}` : ''}
              </span>
            </Show>
          </div>
          <Show when={PROVIDER_META[selected()].keyUrl}>
            <button
              type="button"
              class="link-btn"
              onClick={() => void window.pen.shell.openExternal(PROVIDER_META[selected()].keyUrl)}
            >
              Get key {Icons.external()}
            </button>
          </Show>
        </div>

        {/* OAuth 2.0 PKCE Browser Sign-In */}
        <Show when={PROVIDER_META[selected()].supportsOAuth}>
          <div class="oauth-box">
            <Show when={selected() === 'gemini'}>
              <input
                type="text"
                class="text-input"
                placeholder="Optional: Google Cloud Desktop OAuth Client ID"
                value={googleClientId()}
                onInput={(e) => setGoogleClientId((e.currentTarget as HTMLInputElement).value)}
              />
            </Show>
            <div class="btn-row">
              <button
                type="button"
                class="btn-primary flex-1"
                disabled={oauthBusy()}
                onClick={() => void onSignInOAuth()}
              >
                {oauthBusy()
                  ? 'Waiting for browser…'
                  : selected() === 'openrouter'
                    ? 'Sign in with OpenRouter (OAuth PKCE)'
                    : 'Sign in with Google (OAuth PKCE)'}
              </button>
              <Show when={oauthBusy()}>
                <button
                  type="button"
                  class="btn-secondary"
                  onClick={() => void window.pen.ai.cancelOAuth()}
                >
                  Cancel
                </button>
              </Show>
            </div>
            <Show when={oauthMsg()}>
              <p class="helper-note">{oauthMsg()}</p>
            </Show>
          </div>
        </Show>

        {/* Custom OpenAI-Compatible Endpoint Fields */}
        <Show
          when={selected() === 'custom'}
          fallback={
            <>
              <label class="field-label">
                {PROVIDER_META[selected()].supportsOAuth ? 'Or paste API Key' : 'API Key'} (stored in OS Keychain)
              </label>
              <input
                type="password"
                class="text-input"
                placeholder={currentStatus()?.configured ? '•••••••• (saved — paste to replace)' : 'Paste your API key…'}
                value={apiKeyInput()}
                onInput={(e) => setApiKeyInput((e.currentTarget as HTMLInputElement).value)}
              />

              <div class="field-row-between">
                <label class="field-label">Model</label>
                <Show when={selected() === 'openrouter'}>
                  <button type="button" class="link-btn" onClick={() => void onRefreshModels()}>
                    {Icons.refresh()} Refresh list
                  </button>
                </Show>
              </div>
              <select
                class="select-input"
                value={modelInput()}
                onChange={(e) => void onActivateModel((e.currentTarget as HTMLSelectElement).value)}
              >
                <For each={dynamicModels()}>
                  {(m) => <option value={m.id}>{m.label}</option>}
                </For>
              </select>
            </>
          }
        >
          <label class="field-label">Display Name</label>
          <input
            type="text"
            class="text-input"
            placeholder="e.g., Groq, Azure OpenAI, Corporate Gateway"
            value={customName()}
            onInput={(e) => setCustomName((e.currentTarget as HTMLInputElement).value)}
          />
          <label class="field-label">Base URL (OpenAI-compatible /v1)</label>
          <input
            type="url"
            class="text-input"
            placeholder="https://api.groq.com/openai/v1"
            value={customBaseUrl()}
            onInput={(e) => setCustomBaseUrl((e.currentTarget as HTMLInputElement).value)}
          />
          <label class="field-label">Model ID</label>
          <input
            type="text"
            class="text-input"
            placeholder="e.g., llama-3.2-90b-vision-preview"
            value={customModel()}
            onInput={(e) => setCustomModel((e.currentTarget as HTMLInputElement).value)}
          />
          <label class="field-label">API Key (optional for local gateways)</label>
          <input
            type="password"
            class="text-input"
            placeholder="sk-…"
            value={apiKeyInput()}
            onInput={(e) => setApiKeyInput((e.currentTarget as HTMLInputElement).value)}
          />
          <label class="checkbox-row">
            <input
              type="checkbox"
              checked={customVision()}
              onChange={(e) => setCustomVision((e.currentTarget as HTMLInputElement).checked)}
            />
            <span>Endpoint supports vision (image snips)</span>
          </label>
        </Show>

        <div class="btn-row">
          <button type="button" class="btn-primary" onClick={() => void onSaveKey()}>
            Save &amp; Use
          </button>
          <Show when={currentStatus()?.configured}>
            <button
              type="button"
              class="btn-secondary"
              disabled={testBusy()}
              onClick={() => void onTest()}
            >
              {testBusy() ? 'Testing…' : 'Test'}
            </button>
            <button type="button" class="btn-danger-ghost" onClick={() => void onDisconnect()}>
              Disconnect
            </button>
          </Show>
        </div>

        <Show when={testResult()}>
          {(r) => (
            <p class={r().ok ? 'status-ok' : 'status-err'}>
              {r().ok
                ? `✓ ${r().message ?? 'Connected'}${r().latencyMs ? ` (${r().latencyMs}ms)` : ''}`
                : `⚠ ${r().message ?? 'Connection failed'}`}
            </p>
          )}
        </Show>
      </div>

      {/* Per-Profile System Prompt Override */}
      <div class="config-card">
        <div class="field-row-between">
          <label class="field-label">Agent System Prompt</label>
          <select
            class="select-mini"
            value={promptProfile()}
            onChange={(e) => setPromptProfile((e.currentTarget as HTMLSelectElement).value as ProfileId)}
          >
            <For each={PROFILE_ORDER}>
              {(pid) => <option value={pid}>{PROFILES[pid].label}</option>}
            </For>
          </select>
        </div>
        <textarea
          class="textarea-input"
          rows={3}
          value={promptDraft()}
          onInput={(e) => setPromptDraft((e.currentTarget as HTMLTextAreaElement).value)}
        />
        <div class="btn-row">
          <button
            type="button"
            class="btn-secondary"
            onClick={() =>
              void window.pen.hub.update({
                aiProfilePrompts: { [promptProfile()]: promptDraft().trim() },
              })
            }
          >
            Save Prompt
          </button>
          <button
            type="button"
            class="link-btn"
            onClick={() =>
              void window.pen.hub.update({
                aiProfilePrompts: { [promptProfile()]: '' },
              })
            }
          >
            Reset default
          </button>
        </div>
      </div>
    </div>
  );
}
