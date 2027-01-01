import type {
  AgentActionPreset,
  AiStatus,
  AskInput,
  ChatSessionPayload,
  ConnectionTestResult,
  HubStateUpdate,
  Item,
  OAuthResult,
  PlatformCapabilities,
  ProfileId,
  ProviderId,
  ScreenPermissionStatus,
  StreamChunk,
  UpdateStatus,
} from '../shared/types';

declare global {
  interface Window {
    pen: {
      hub: {
        get(): Promise<unknown>;
        update(patch: HubStateUpdate): Promise<unknown>;
        onBroadcast(cb: (state: unknown) => void): () => void;
      };
      overlay: {
        onUndo(cb: () => void): () => void;
        onRedo(cb: () => void): () => void;
        onClear(cb: () => void): () => void;
        onAnalyze(cb: () => void): () => void;
        onScreenshot(cb: (payload: { png: Uint8Array }) => void): () => void;
        onSnip(
          cb: (payload: {
            png: Uint8Array;
            rect: { x: number; y: number; w: number; h: number };
            scaleFactor: number;
          }) => void,
        ): () => void;
        onSnipSelection(
          cb: (rect: { x: number; y: number; w: number; h: number } | null) => void,
        ): () => void;
        onApplyAiItems(
          cb: (payload: { items: Item[]; replaceExistingAi?: boolean }) => void,
        ): () => void;
        onClearAiBatch(cb: (payload: { aiBatchId?: string }) => void): () => void;
        requestFocus(): Promise<void>;
        releaseFocus(): Promise<void>;
        sendScreenshotResult(png: Uint8Array): Promise<void>;
        sendSnipResult(png: Uint8Array): Promise<void>;
      };
      snip: {
        set(payload: {
          rect: { x: number; y: number; w: number; h: number };
          displayId: number;
        }): Promise<void>;
        clear(payload: { displayId: number }): Promise<void>;
        copy(): Promise<void>;
        askAi(profile: ProfileId, preset?: AgentActionPreset): Promise<void>;
      };
      relay: {
        undo(): Promise<void>;
        redo(): Promise<void>;
        clear(): Promise<void>;
        analyze(): Promise<void>;
        screenshot(): Promise<void>;
      };
      win: {
        close(): Promise<void>;
        minimize(): Promise<void>;
        platform(): Promise<NodeJS.Platform>;
        capabilities(): Promise<PlatformCapabilities>;
        toolbarOnRightSide(): Promise<boolean>;
        setContentSize(payload: { axis: 'h' | 'v'; size: number }): Promise<void>;
      };
      permissions: {
        check(): Promise<{ screen: ScreenPermissionStatus; accessibility: boolean }>;
        deepCheck(): Promise<{ screen: ScreenPermissionStatus; probeError: boolean }>;
        open(which: 'screen' | 'accessibility'): Promise<void>;
        onNeeded(cb: (payload: { reason: 'screen' }) => void): () => void;
        onStatus(
          cb: (payload: { screen: ScreenPermissionStatus; probeError?: boolean }) => void,
        ): () => void;
      };
      capture: {
        onSaved(cb: (payload: { path: string }) => void): () => void;
        onError(cb: (payload: { message: string; recoverable: boolean }) => void): () => void;
      };
      flyout: {
        setAnchor(rect: { x: number; y: number; w: number; h: number }): Promise<void>;
        setSize(size: { w: number; h: number }): Promise<void>;
      };
      settings: {
        pickSaveDir(): Promise<string | null>;
      };
      shell: {
        openPath(p: string): Promise<void>;
        openExternal(url: string): Promise<boolean>;
      };
      ai: {
        setKey(provider: ProviderId, key: string): Promise<void>;
        deleteKey(provider: ProviderId): Promise<void>;
        getStatus(): Promise<AiStatus[]>;
        startOAuth(provider: 'openrouter' | 'gemini'): Promise<OAuthResult>;
        cancelOAuth(): Promise<void>;
        testConnection(provider: ProviderId, model: string): Promise<ConnectionTestResult>;
        fetchModels(provider: ProviderId): Promise<{ id: string; label: string }[]>;
        ask(input: AskInput): Promise<{ requestId: string }>;
        cancel(requestId: string): Promise<void>;
        undoBatch(aiBatchId?: string): Promise<void>;
        onChunk(cb: (c: StreamChunk) => void): () => void;
      };
      chat: {
        start(payload: {
          png: Uint8Array;
          mime: string;
          profile: ProfileId;
          preset?: AgentActionPreset;
        }): Promise<{ sessionId: string }>;
        startText(payload: { text: string; profile: ProfileId }): Promise<{ sessionId: string }>;
        onSession(cb: (s: ChatSessionPayload) => void): () => void;
      };
      app: {
        info(): Promise<{ name: string; version: string; packaged: boolean }>;
        relaunch(): Promise<void>;
      };
      updater: {
        get(): Promise<UpdateStatus>;
        check(): Promise<UpdateStatus>;
        install(): Promise<void>;
        openReleases(): Promise<void>;
        onStatus(cb: (s: UpdateStatus) => void): () => void;
      };
      env: {
        displayId(): number;
      };
    };
  }
}

export {};
