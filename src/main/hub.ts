import { BrowserWindow, ipcMain } from 'electron';
import { DEFAULT_SETTINGS, GRAPHITE_COLOR, SHAPE_WIDTH_TOOLS } from '../shared/constants';
import { DEFAULT_PROFILE } from '../shared/profiles';
import { GROUPS, GROUP_DEFAULTS, GROUP_IDS, groupOf } from '../shared/toolGroups';
import { persisted, PERSISTED_DEFAULTS, save } from './persistence';
import { isTrustedIpcSender } from './security';
import type {
  Calibration,
  CustomProviderConfig,
  FlyoutId,
  GroupId,
  HubStateUpdate,
  Orientation,
  PerToolWidth,
  ProfileId,
  ProviderId,
  Theme,
  ToolId,
  ToolSettings,
  Whiteboard,
} from '../shared/types';

export interface HubState {
  activeTool: ToolId;
  drawMode: boolean;
  settings: ToolSettings;
  calibration: Calibration | null;
  orientation: Orientation;
  minimized: boolean;
  whiteboard: Whiteboard;
  theme: Theme;
  profile: ProfileId;
  settingsOpen: boolean;
  flyout: FlyoutId | null;
  groupLastTool: Partial<Record<GroupId, ToolId>>;
  perToolWidth: PerToolWidth;
  saveDir: string | null;
  alwaysAskSavePath: boolean;
  statusPanelOpen: boolean;
  chatOpen: boolean;
  aiActiveProvider: ProviderId | null;
  aiActiveModel: string | null;
  aiProfilePrompts: Partial<Record<ProfileId, string>>;
  aiCustomProvider: CustomProviderConfig | null;
  aiGoogleOAuthClientId: string | null;
  defaultTextFont: string;
  autoUpdate: boolean;
}

const state: HubState = {
  activeTool: 'pen',
  drawMode: false,
  settings: { ...DEFAULT_SETTINGS },
  calibration: null,
  orientation: 'v',
  minimized: false,
  whiteboard: 'off',
  theme: 'system',
  profile: DEFAULT_PROFILE,
  settingsOpen: false,
  flyout: null,
  groupLastTool: { ...GROUP_DEFAULTS },
  perToolWidth: { pencil: 2, pen: 4, eraser: 20, highlighter: 18, shape: 2 },
  saveDir: null,
  alwaysAskSavePath: false,
  statusPanelOpen: false,
  chatOpen: false,
  aiActiveProvider: null,
  aiActiveModel: null,
  aiProfilePrompts: {},
  aiCustomProvider: null,
  aiGoogleOAuthClientId: null,
  defaultTextFont: 'system-ui, -apple-system, sans-serif',
  autoUpdate: true,
};

const subscribers = new Set<BrowserWindow>();
const listeners = new Set<(state: HubState, changed: Set<keyof HubState>) => void>();

const TRACKED_TOOLS = new Set<ToolId>(['pencil', 'pen', 'eraser', 'highlighter']);
type TrackedTool = 'pencil' | 'pen' | 'eraser' | 'highlighter';

function widthSlot(tool: ToolId): keyof PerToolWidth | null {
  if (TRACKED_TOOLS.has(tool)) return tool as TrackedTool;
  if (SHAPE_WIDTH_TOOLS.has(tool)) return 'shape';
  return null;
}

export function subscribe(win: BrowserWindow) {
  subscribers.add(win);
  win.once('closed', () => subscribers.delete(win));
}

export function onChange(fn: (state: HubState, changed: Set<keyof HubState>) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getState(): HubState {
  return state;
}

const VALID_TOOLS = new Set<ToolId>([
  'pencil',
  'pen',
  'highlighter',
  'laser',
  'eraser',
  'hand',
  'line',
  'trendline',
  'fib',
  'region',
  'ellipse',
  'arrow',
  'text',
  'snip',
]);

const VALID_PROVIDERS = new Set<ProviderId>([
  'gemini',
  'openrouter',
  'openai',
  'anthropic',
  'deepseek',
  'sarvam',
  'custom',
]);

function isValidProvider(v: unknown): v is ProviderId {
  return typeof v === 'string' && VALID_PROVIDERS.has(v as ProviderId);
}

function isValidTheme(v: unknown): v is Theme {
  return v === 'system' || v === 'light' || v === 'dark';
}

export function hydrateFromPersistence(): void {
  const p = persisted();
  state.orientation = p.orientation === 'h' || p.orientation === 'v' ? p.orientation : 'v';
  state.theme = isValidTheme(p.theme) ? p.theme : 'system';
  state.profile =
    p.profile === 'general' || p.profile === 'teacher' || p.profile === 'trader'
      ? p.profile
      : DEFAULT_PROFILE;

  const storedW = (p.perToolWidth ?? {}) as Partial<PerToolWidth>;
  state.perToolWidth = {
    pencil: typeof storedW.pencil === 'number' ? storedW.pencil : PERSISTED_DEFAULTS.perToolWidth.pencil,
    pen: typeof storedW.pen === 'number' ? storedW.pen : PERSISTED_DEFAULTS.perToolWidth.pen,
    eraser: typeof storedW.eraser === 'number' ? storedW.eraser : PERSISTED_DEFAULTS.perToolWidth.eraser,
    highlighter: typeof storedW.highlighter === 'number' ? storedW.highlighter : PERSISTED_DEFAULTS.perToolWidth.highlighter,
    shape: typeof storedW.shape === 'number' ? storedW.shape : PERSISTED_DEFAULTS.perToolWidth.shape,
  };

  state.activeTool = VALID_TOOLS.has(p.activeTool) ? p.activeTool : 'pen';

  const storedG = (p.groupLastTool ?? {}) as Partial<Record<GroupId, ToolId>>;
  const validG: Partial<Record<GroupId, ToolId>> = { ...GROUP_DEFAULTS };
  for (const gid of GROUP_IDS) {
    const t = storedG[gid];
    if (t && GROUPS[gid].includes(t)) validG[gid] = t;
  }
  state.groupLastTool = validG;

  state.saveDir = typeof p.saveDir === 'string' ? p.saveDir : null;
  state.alwaysAskSavePath = typeof p.alwaysAskSavePath === 'boolean' ? p.alwaysAskSavePath : false;

  // Migrate cleanly from legacy v1 configs that may have stored 'ollama'.
  state.aiActiveProvider = isValidProvider(p.aiActiveProvider) ? p.aiActiveProvider : null;
  state.aiActiveModel = typeof p.aiActiveModel === 'string' ? p.aiActiveModel : null;
  state.aiProfilePrompts =
    p.aiProfilePrompts && typeof p.aiProfilePrompts === 'object' ? p.aiProfilePrompts : {};
  state.aiCustomProvider =
    p.aiCustomProvider &&
    typeof p.aiCustomProvider === 'object' &&
    typeof p.aiCustomProvider.baseUrl === 'string'
      ? p.aiCustomProvider
      : null;
  state.aiGoogleOAuthClientId =
    typeof p.aiGoogleOAuthClientId === 'string' && p.aiGoogleOAuthClientId.trim().length > 0
      ? p.aiGoogleOAuthClientId.trim()
      : null;

  state.defaultTextFont =
    typeof p.defaultTextFont === 'string' && p.defaultTextFont.length > 0
      ? p.defaultTextFont
      : PERSISTED_DEFAULTS.defaultTextFont;
  state.autoUpdate = typeof p.autoUpdate === 'boolean' ? p.autoUpdate : true;

  const colorForTool = state.activeTool === 'pencil' ? GRAPHITE_COLOR : p.color;
  const hydratedSlot = widthSlot(state.activeTool);
  const restoredWidth = hydratedSlot ? state.perToolWidth[hydratedSlot] : undefined;
  state.settings = {
    ...state.settings,
    color: colorForTool,
    width: restoredWidth ?? state.settings.width,
  };
}

export function patch(update: HubStateUpdate) {
  const changed = new Set<keyof HubState>();

  if (update.activeTool !== undefined && VALID_TOOLS.has(update.activeTool) && update.activeTool !== state.activeTool) {
    state.activeTool = update.activeTool;
    changed.add('activeTool');
    save('activeTool', state.activeTool);

    const slot = widthSlot(state.activeTool);
    if (slot) {
      const saved = state.perToolWidth[slot];
      if (typeof saved === 'number' && saved !== state.settings.width) {
        state.settings = { ...state.settings, width: saved };
        changed.add('settings');
      }
    }

    const group = groupOf(state.activeTool);
    if (group && state.groupLastTool[group] !== state.activeTool) {
      state.groupLastTool = { ...state.groupLastTool, [group]: state.activeTool };
      changed.add('groupLastTool');
      save('groupLastTool', state.groupLastTool);
    }

    if (state.flyout === 'draw' || state.flyout === 'shapes') {
      state.flyout = null;
      changed.add('flyout');
    }

    if (state.activeTool === 'pencil' && state.settings.color !== GRAPHITE_COLOR) {
      state.settings = { ...state.settings, color: GRAPHITE_COLOR };
      changed.add('settings');
      save('color', GRAPHITE_COLOR);
    }
  }

  if (update.drawMode !== undefined && update.drawMode !== state.drawMode) {
    state.drawMode = update.drawMode;
    changed.add('drawMode');
  }

  if (update.settings) {
    const colorChanged =
      update.settings.color !== undefined && update.settings.color !== state.settings.color;
    state.settings = { ...state.settings, ...update.settings };
    changed.add('settings');

    const widthSlotForActive = widthSlot(state.activeTool);
    if (update.settings.width !== undefined && widthSlotForActive) {
      if (state.perToolWidth[widthSlotForActive] !== update.settings.width) {
        state.perToolWidth = {
          ...state.perToolWidth,
          [widthSlotForActive]: update.settings.width,
        };
        changed.add('perToolWidth');
        save('perToolWidth', state.perToolWidth);
      }
    }
    if (update.settings.color !== undefined) {
      save('color', state.settings.color);
    }

    if (colorChanged && state.activeTool === 'pencil' && state.settings.color !== GRAPHITE_COLOR) {
      state.activeTool = 'pen';
      changed.add('activeTool');
      save('activeTool', 'pen');
      const w = state.perToolWidth.pen;
      if (typeof w === 'number' && w !== state.settings.width) {
        state.settings = { ...state.settings, width: w };
      }
    }
  }

  if (update.perToolWidth) {
    state.perToolWidth = { ...state.perToolWidth, ...update.perToolWidth };
    changed.add('perToolWidth');
    save('perToolWidth', state.perToolWidth);
    const slot2 = widthSlot(state.activeTool);
    if (slot2) {
      const w = state.perToolWidth[slot2];
      if (typeof w === 'number' && w !== state.settings.width) {
        state.settings = { ...state.settings, width: w };
        changed.add('settings');
      }
    }
  }

  if (update.calibration !== undefined) {
    state.calibration = update.calibration;
    changed.add('calibration');
  }

  if (update.orientation !== undefined && update.orientation !== state.orientation) {
    state.orientation = update.orientation;
    changed.add('orientation');
    save('orientation', state.orientation);
  }

  if (update.minimized !== undefined && update.minimized !== state.minimized) {
    state.minimized = update.minimized;
    changed.add('minimized');
    if (state.minimized && state.flyout !== null) {
      state.flyout = null;
      changed.add('flyout');
    }
  }

  if (update.whiteboard !== undefined && update.whiteboard !== state.whiteboard) {
    state.whiteboard = update.whiteboard;
    changed.add('whiteboard');
  }

  if (update.theme !== undefined && isValidTheme(update.theme) && update.theme !== state.theme) {
    state.theme = update.theme;
    changed.add('theme');
    save('theme', state.theme);
  }

  if (update.profile !== undefined && update.profile !== state.profile) {
    state.profile = update.profile;
    changed.add('profile');
    save('profile', state.profile);
  }

  if (update.settingsOpen !== undefined && update.settingsOpen !== state.settingsOpen) {
    state.settingsOpen = update.settingsOpen;
    changed.add('settingsOpen');
    if (state.settingsOpen) {
      if (state.flyout !== null) {
        state.flyout = null;
        changed.add('flyout');
      }
      if (state.statusPanelOpen) {
        state.statusPanelOpen = false;
        changed.add('statusPanelOpen');
      }
      if (state.chatOpen) {
        state.chatOpen = false;
        changed.add('chatOpen');
      }
    }
  }

  if (update.flyout !== undefined && update.flyout !== state.flyout) {
    state.flyout = update.flyout;
    changed.add('flyout');
    if (state.flyout !== null) {
      if (state.settingsOpen) {
        state.settingsOpen = false;
        changed.add('settingsOpen');
      }
      if (state.statusPanelOpen) {
        state.statusPanelOpen = false;
        changed.add('statusPanelOpen');
      }
      if (state.chatOpen) {
        state.chatOpen = false;
        changed.add('chatOpen');
      }
    }
  }

  if (update.saveDir !== undefined && update.saveDir !== state.saveDir) {
    state.saveDir = update.saveDir;
    changed.add('saveDir');
    save('saveDir', state.saveDir);
  }

  if (update.alwaysAskSavePath !== undefined && update.alwaysAskSavePath !== state.alwaysAskSavePath) {
    state.alwaysAskSavePath = update.alwaysAskSavePath;
    changed.add('alwaysAskSavePath');
    save('alwaysAskSavePath', state.alwaysAskSavePath);
  }

  if (update.statusPanelOpen !== undefined && update.statusPanelOpen !== state.statusPanelOpen) {
    state.statusPanelOpen = update.statusPanelOpen;
    changed.add('statusPanelOpen');
    if (state.statusPanelOpen) {
      if (state.settingsOpen) {
        state.settingsOpen = false;
        changed.add('settingsOpen');
      }
      if (state.chatOpen) {
        state.chatOpen = false;
        changed.add('chatOpen');
      }
      if (state.flyout !== null) {
        state.flyout = null;
        changed.add('flyout');
      }
    }
  }

  if (update.chatOpen !== undefined && update.chatOpen !== state.chatOpen) {
    state.chatOpen = update.chatOpen;
    changed.add('chatOpen');
    if (state.chatOpen) {
      if (state.settingsOpen) {
        state.settingsOpen = false;
        changed.add('settingsOpen');
      }
      if (state.statusPanelOpen) {
        state.statusPanelOpen = false;
        changed.add('statusPanelOpen');
      }
      if (state.flyout !== null) {
        state.flyout = null;
        changed.add('flyout');
      }
    }
  }

  if (update.aiActiveProvider !== undefined) {
    const next = update.aiActiveProvider === null ? null : isValidProvider(update.aiActiveProvider) ? update.aiActiveProvider : state.aiActiveProvider;
    if (next !== state.aiActiveProvider) {
      state.aiActiveProvider = next;
      changed.add('aiActiveProvider');
      save('aiActiveProvider', state.aiActiveProvider);
    }
  }

  if (update.aiActiveModel !== undefined && update.aiActiveModel !== state.aiActiveModel) {
    state.aiActiveModel = update.aiActiveModel;
    changed.add('aiActiveModel');
    save('aiActiveModel', state.aiActiveModel);
  }

  if (update.aiProfilePrompts !== undefined) {
    const merged = { ...state.aiProfilePrompts, ...update.aiProfilePrompts };
    for (const key of Object.keys(merged) as ProfileId[]) {
      const v = merged[key];
      if (typeof v !== 'string' || v.length === 0) delete merged[key];
    }
    state.aiProfilePrompts = merged;
    changed.add('aiProfilePrompts');
    save('aiProfilePrompts', state.aiProfilePrompts);
  }

  if (update.aiCustomProvider !== undefined) {
    state.aiCustomProvider = update.aiCustomProvider;
    changed.add('aiCustomProvider');
    save('aiCustomProvider', state.aiCustomProvider);
  }

  if (update.aiGoogleOAuthClientId !== undefined) {
    const cleaned =
      typeof update.aiGoogleOAuthClientId === 'string' && update.aiGoogleOAuthClientId.trim().length > 0
        ? update.aiGoogleOAuthClientId.trim()
        : null;
    if (cleaned !== state.aiGoogleOAuthClientId) {
      state.aiGoogleOAuthClientId = cleaned;
      changed.add('aiGoogleOAuthClientId');
      save('aiGoogleOAuthClientId', state.aiGoogleOAuthClientId);
    }
  }

  if (
    update.defaultTextFont !== undefined &&
    update.defaultTextFont !== state.defaultTextFont &&
    update.defaultTextFont.length > 0
  ) {
    state.defaultTextFont = update.defaultTextFont;
    changed.add('defaultTextFont');
    save('defaultTextFont', state.defaultTextFont);
  }

  if (update.autoUpdate !== undefined && update.autoUpdate !== state.autoUpdate) {
    state.autoUpdate = update.autoUpdate;
    changed.add('autoUpdate');
    save('autoUpdate', state.autoUpdate);
  }

  broadcast(changed);
}

function broadcast(changed: Set<keyof HubState>) {
  for (const win of subscribers) {
    if (!win.isDestroyed()) win.webContents.send('hub:state:broadcast', state);
  }
  for (const fn of listeners) fn(state, changed);
}

export function registerHubIpc() {
  ipcMain.handle('hub:state:get', (evt) => {
    if (!isTrustedIpcSender(evt)) throw new Error('Untrusted IPC sender');
    return state;
  });
  ipcMain.handle('hub:state:update', (evt, update: HubStateUpdate) => {
    if (!isTrustedIpcSender(evt)) throw new Error('Untrusted IPC sender');
    if (update && typeof update === 'object') patch(update);
    return state;
  });
}
