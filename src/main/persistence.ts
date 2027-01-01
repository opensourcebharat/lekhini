import { GRAPHITE_COLOR } from '../shared/constants';
import { GROUP_DEFAULTS } from '../shared/toolGroups';
import type {
  CustomProviderConfig,
  GroupId,
  Orientation,
  ProfileId,
  ProviderId,
  Theme,
  ToolbarAnchor,
  ToolId,
} from '../shared/types';

export interface PersistedState {
  orientation: Orientation;
  theme: Theme;
  profile: ProfileId;
  perToolWidth: { pencil: number; pen: number; eraser: number; highlighter: number; shape: number };
  color: string;
  activeTool: ToolId;
  groupLastTool: Partial<Record<GroupId, ToolId>>;
  toolbarAnchor: ToolbarAnchor;
  saveDir: string | null;
  alwaysAskSavePath: boolean;
  // BYO-LLM cloud provider config (API keys & OAuth tokens live ONLY
  // in OS Keychain via src/main/ai/credentials.ts).
  aiActiveProvider: ProviderId | null;
  aiActiveModel: string | null;
  aiProfilePrompts: Partial<Record<ProfileId, string>>;
  aiCustomProvider: CustomProviderConfig | null;
  aiGoogleOAuthClientId: string | null;
  defaultTextFont: string;
  autoUpdate: boolean;
}

export const PERSISTED_DEFAULTS: PersistedState = {
  orientation: 'v',
  theme: 'system',
  profile: 'general',
  perToolWidth: { pencil: 2, pen: 4, eraser: 20, highlighter: 18, shape: 2 },
  color: GRAPHITE_COLOR,
  activeTool: 'pen',
  groupLastTool: { ...GROUP_DEFAULTS },
  toolbarAnchor: { displayId: null, edge: 'right', ratio: 0.5 },
  saveDir: null,
  alwaysAskSavePath: false,
  aiActiveProvider: null,
  aiActiveModel: null,
  aiProfilePrompts: {},
  aiCustomProvider: null,
  aiGoogleOAuthClientId: null,
  defaultTextFont: 'system-ui, -apple-system, sans-serif',
  autoUpdate: true,
};

interface MinimalStore {
  get<K extends keyof PersistedState>(key: K): PersistedState[K];
  set<K extends keyof PersistedState>(key: K, value: PersistedState[K]): void;
  store: PersistedState;
}

let store: MinimalStore | null = null;
let pending: PersistedState = { ...PERSISTED_DEFAULTS };
let ready = false;

export async function initPersistence(): Promise<PersistedState> {
  try {
    const mod = await import('electron-store');
    const Ctor = (mod.default ?? mod) as new (opts: {
      name?: string;
      defaults: PersistedState;
    }) => MinimalStore;
    store = new Ctor({ defaults: PERSISTED_DEFAULTS });
    pending = { ...PERSISTED_DEFAULTS, ...store.store };
    ready = true;
    return pending;
  } catch (err) {
    console.warn('[pen] persistence init failed; running in-memory only', err);
    ready = true;
    return pending;
  }
}

export function persisted(): PersistedState {
  return pending;
}

export function save<K extends keyof PersistedState>(key: K, value: PersistedState[K]): void {
  pending = { ...pending, [key]: value };
  if (!ready || !store) return;
  store.set(key, value);
}
