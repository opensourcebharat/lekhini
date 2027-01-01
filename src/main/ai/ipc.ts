import { BrowserWindow, ipcMain } from 'electron';
import type {
  AgentActionPreset,
  AiStatus,
  AskInput,
  ChatSessionPayload,
  ConnectionTestResult,
  OAuthResult,
  ProfileId,
  ProviderId,
  ScreenRegionContext,
  StreamChunk,
} from '../../shared/types';
import {
  deleteKey,
  getCredential,
  getCredentialMeta,
  setKey,
} from './credentials';
import { defaultModelFor, fetchDynamicModels, getAdapter } from './registry';
import { patch as patchHub, getState as getHubState } from '../hub';
import { isTrustedIpcSender } from '../security';
import { clearAiBatchOnOverlays } from '../windows/overlay';
import { signInWithOpenRouter } from './auth/openrouterAuth';
import { getValidGoogleAccessToken, signInWithGoogle } from './auth/googleAuth';
import { cancelActiveOAuth } from './auth/oauthLoopback';
import { runAgentTurn } from './agent/orchestrator';
import type { ProviderAuth } from './types';

const ALL_PROVIDERS: ProviderId[] = [
  'gemini',
  'openrouter',
  'openai',
  'anthropic',
  'deepseek',
  'sarvam',
  'custom',
];

function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && (ALL_PROVIDERS as string[]).includes(value);
}

type Resolved =
  | { provider: ProviderId; model: string; auth: ProviderAuth }
  | { error: string };

async function resolveAuthForProvider(provider: ProviderId): Promise<ProviderAuth | null> {
  const cred = getCredential(provider);
  if (provider === 'custom') {
    const cfg = getHubState().aiCustomProvider;
    if (!cfg?.baseUrl) return null;
    // Some local/corporate gateways don't require an API key.
    return {
      method: 'api_key',
      secret: cred?.method === 'api_key' ? cred.apiKey : '',
      baseUrl: cfg.baseUrl,
    };
  }
  if (!cred) return null;
  if (provider === 'gemini' && cred.method === 'oauth') {
    const token = await getValidGoogleAccessToken();
    if (!token) return null;
    return { method: 'oauth', secret: token };
  }
  return {
    method: cred.method,
    secret: cred.method === 'api_key' ? cred.apiKey : cred.accessToken,
  };
}

async function resolveProvider(input: AskInput): Promise<Resolved> {
  const hub = getHubState();
  const preferred =
    (input.provider && isProviderId(input.provider) ? input.provider : null) ??
    hub.aiActiveProvider;

  if (preferred) {
    const auth = await resolveAuthForProvider(preferred);
    if (auth) {
      const model =
        (input.model && input.model.trim().length > 0 ? input.model.trim() : null) ??
        (preferred === hub.aiActiveProvider ? hub.aiActiveModel : null) ??
        defaultModelFor(preferred);
      return { provider: preferred, model, auth };
    }
  }

  // Fallback to any connected provider if the active one was disconnected.
  for (const p of ALL_PROVIDERS) {
    const auth = await resolveAuthForProvider(p);
    if (auth) {
      return { provider: p, model: defaultModelFor(p), auth };
    }
  }

  return {
    error: 'No AI provider connected. Connect OpenRouter, Gemini, OpenAI, Claude, or a custom endpoint in Settings → AI.',
  };
}

const inFlight = new Map<string, AbortController>();

// Per-session cache so follow-ups keep both the snipped image AND its screen coordinates.
const sessionCache = new Map<
  string,
  { image?: { mime: string; base64: string }; region?: ScreenRegionContext }
>();

let requestSeq = 0;
function nextRequestId(): string {
  return `ai-${Date.now()}-${++requestSeq}`;
}

function broadcastChunk(chunk: StreamChunk): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('ai:chunk', chunk);
  }
}

export function registerAiIpc(): void {
  ipcMain.handle('ai:set-key', (evt, payload: { provider: ProviderId; key: string }) => {
    if (!isTrustedIpcSender(evt) || !isProviderId(payload?.provider)) return;
    if (typeof payload.key !== 'string' || payload.key.trim().length === 0) {
      deleteKey(payload.provider);
      return;
    }
    setKey(payload.provider, payload.key);
  });

  ipcMain.handle('ai:delete-key', (evt, payload: { provider: ProviderId }) => {
    if (!isTrustedIpcSender(evt) || !isProviderId(payload?.provider)) return;
    deleteKey(payload.provider);
    if (getHubState().aiActiveProvider === payload.provider) {
      patchHub({ aiActiveProvider: null, aiActiveModel: null });
    }
  });

  ipcMain.handle('ai:get-status', async (evt): Promise<AiStatus[]> => {
    if (!isTrustedIpcSender(evt)) return [];
    const customCfg = getHubState().aiCustomProvider;
    return ALL_PROVIDERS.map((provider) => {
      if (provider === 'custom') {
        const meta = getCredentialMeta('custom');
        return {
          provider: 'custom',
          configured: Boolean(customCfg?.baseUrl && customCfg?.model),
          authMethod: meta.authMethod ?? 'api_key',
          accountLabel: customCfg?.name || customCfg?.baseUrl,
        };
      }
      const meta = getCredentialMeta(provider);
      return { provider, ...meta };
    });
  });

  ipcMain.handle(
    'ai:oauth-start',
    async (evt, payload: { provider: 'openrouter' | 'gemini' }): Promise<OAuthResult> => {
      if (!isTrustedIpcSender(evt)) {
        return { ok: false, provider: 'openrouter', error: 'Untrusted sender' };
      }
      const res =
        payload.provider === 'openrouter'
          ? await signInWithOpenRouter()
          : await signInWithGoogle();
      if (res.ok) {
        patchHub({
          aiActiveProvider: res.provider,
          aiActiveModel: defaultModelFor(res.provider),
        });
      }
      return res;
    },
  );

  ipcMain.handle('ai:oauth-cancel', (evt) => {
    if (!isTrustedIpcSender(evt)) return;
    cancelActiveOAuth();
  });

  ipcMain.handle(
    'ai:fetch-models',
    async (evt, payload: { provider: ProviderId }) => {
      if (!isTrustedIpcSender(evt) || !isProviderId(payload?.provider)) return [];
      return fetchDynamicModels(payload.provider);
    },
  );

  ipcMain.handle(
    'ai:test-connection',
    async (
      evt,
      payload: { provider: ProviderId; model: string },
    ): Promise<ConnectionTestResult> => {
      if (!isTrustedIpcSender(evt)) return { ok: false, message: 'Untrusted sender' };
      const provider = payload.provider;
      const model = payload.model || defaultModelFor(provider);
      if (!isProviderId(provider)) return { ok: false, message: 'Unknown provider' };
      const auth = await resolveAuthForProvider(provider);
      if (!auth) return { ok: false, message: 'Not connected yet' };

      const adapter = getAdapter(provider);
      const ctrl = new AbortController();
      const started = Date.now();
      try {
        for await (const ev of adapter.stream(
          {
            model,
            systemPrompt: 'Connection test. Reply with a single dot.',
            messages: [{ role: 'user', content: 'ping' }],
          },
          auth,
          ctrl.signal,
        )) {
          if (ev.type === 'text_delta' && ev.text.length > 0) {
            ctrl.abort();
            break;
          }
        }
        return { ok: true, latencyMs: Date.now() - started };
      } catch (err) {
        const msg = (err as Error)?.message ?? String(err);
        if (msg.toLowerCase().includes('abort')) {
          return { ok: true, latencyMs: Date.now() - started };
        }
        return { ok: false, message: msg };
      }
    },
  );

  ipcMain.handle('ai:ask', async (evt, input: AskInput): Promise<{ requestId: string }> => {
    if (!isTrustedIpcSender(evt)) throw new Error('Untrusted sender');
    const requestId = nextRequestId();

    const sid = input.sessionId;
    if (sid) {
      const existing = sessionCache.get(sid);
      if (input.image || input.region) {
        sessionCache.clear();
        sessionCache.set(sid, {
          image: input.image ?? existing?.image,
          region: input.region ?? existing?.region,
        });
      } else if (existing) {
        if (existing.image) input.image = existing.image;
        if (existing.region) input.region = existing.region;
      }
    }

    const resolved = await resolveProvider(input);
    if ('error' in resolved) {
      broadcastChunk({ requestId, error: resolved.error, done: true });
      return { requestId };
    }

    const adapter = getAdapter(resolved.provider);
    const ctrl = new AbortController();
    inFlight.set(requestId, ctrl);

    void (async () => {
      try {
        await runAgentTurn({
          requestId,
          adapter,
          model: resolved.model,
          auth: resolved.auth,
          input,
          signal: ctrl.signal,
          emit: broadcastChunk,
        });
        broadcastChunk({ requestId, done: true });
      } catch (err) {
        const msg = (err as Error)?.message ?? String(err);
        if (ctrl.signal.aborted || msg.toLowerCase().includes('abort')) {
          broadcastChunk({ requestId, done: true });
        } else {
          broadcastChunk({ requestId, error: msg, done: true });
        }
      } finally {
        inFlight.delete(requestId);
      }
    })();

    return { requestId };
  });

  ipcMain.handle('ai:cancel', (evt, payload: { requestId: string }) => {
    if (!isTrustedIpcSender(evt)) return;
    const ctrl = inFlight.get(payload.requestId);
    if (ctrl) {
      ctrl.abort();
      inFlight.delete(payload.requestId);
    }
  });

  ipcMain.handle('ai:undo-batch', (evt, payload: { aiBatchId?: string }) => {
    if (!isTrustedIpcSender(evt)) return;
    clearAiBatchOnOverlays(payload?.aiBatchId);
  });

  ipcMain.handle(
    'chat:start',
    (
      evt,
      payload: {
        png: Uint8Array;
        mime: string;
        profile: ProfileId;
        region?: ScreenRegionContext;
        preset?: AgentActionPreset;
      },
    ): { sessionId: string } => {
      if (!isTrustedIpcSender(evt)) throw new Error('Untrusted sender');
      const sessionId = startChatSession(
        payload.png,
        payload.mime,
        payload.profile,
        payload.region,
        payload.preset,
      );
      return { sessionId };
    },
  );

  ipcMain.handle(
    'chat:start-text',
    (evt, payload: { text: string; profile: ProfileId }): { sessionId: string } => {
      if (!isTrustedIpcSender(evt)) throw new Error('Untrusted sender');
      const sessionId = startTextChatSession(payload.text, payload.profile);
      return { sessionId };
    },
  );
}

let sessionSeq = 0;

export function startChatSession(
  png: Uint8Array,
  mime: string,
  profile: ProfileId,
  region?: ScreenRegionContext,
  preset: AgentActionPreset = 'ask',
): string {
  const sessionId = `chat-${Date.now()}-${++sessionSeq}`;
  const payload: ChatSessionPayload = {
    sessionId,
    png,
    mime,
    profile,
    region,
    preset,
  };
  patchHub({ chatOpen: true, minimized: false });
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('chat:session', payload);
  }
  return sessionId;
}

export function startTextChatSession(initialText: string, profile: ProfileId): string {
  const sessionId = `chat-${Date.now()}-${++sessionSeq}`;
  const payload: ChatSessionPayload = { sessionId, initialText, profile };
  patchHub({ chatOpen: true, minimized: false });
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('chat:session', payload);
  }
  return sessionId;
}
