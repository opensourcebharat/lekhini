export type ToolId =
  | 'pencil'
  | 'pen'
  | 'highlighter'
  | 'laser'
  | 'eraser'
  | 'hand'
  | 'line'
  | 'trendline'
  | 'fib'
  | 'region'
  | 'ellipse'
  | 'arrow'
  | 'text'
  | 'snip';

export type Whiteboard = 'off' | 'white' | 'black';

export type GroupId = 'draw' | 'shapes';

export type FlyoutId = GroupId | 'color';

export type Theme = 'system' | 'dark' | 'light';

export type ResolvedTheme = 'dark' | 'light';

export type ProfileId = 'general' | 'teacher' | 'trader';

export type DockEdge = 'left' | 'right' | 'top' | 'bottom' | 'float';

export interface ToolbarAnchor {
  displayId: number | null;
  edge: DockEdge;
  ratio: number; // normalized 0..1 along the anchored edge
  floatX?: number; // normalized 0..1 when floating
  floatY?: number;
}

export interface Point {
  x: number;
  y: number;
  p: number;
  t: number;
  tiltX?: number;
  tiltY?: number;
}

export interface StrokeItem {
  kind: 'stroke';
  id: string;
  tool: 'pencil' | 'pen' | 'highlighter';
  points: Point[];
  color: string;
  width: number;
  opacity: number;
  hasRealPressure?: boolean;
  aiBatchId?: string;
}

export interface LineShape {
  kind: 'line' | 'trendline';
  id: string;
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  color: string;
  width: number;
  opacity: number;
  label?: string;
  aiBatchId?: string;
}

export interface FibShape {
  kind: 'fib';
  id: string;
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  levels: number[];
  color: string;
  opacity: number;
  showLabels: boolean;
  aiBatchId?: string;
}

export interface RegionShape {
  kind: 'region';
  id: string;
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  color: string;
  opacity: number;
  label?: string;
  marchingAnts?: boolean;
  aiBatchId?: string;
}

export interface EllipseShape {
  kind: 'ellipse';
  id: string;
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  color: string;
  width: number;
  opacity: number;
  fill: boolean;
  aiBatchId?: string;
}

export interface ArrowShape {
  kind: 'arrow';
  id: string;
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  color: string;
  width: number;
  aiBatchId?: string;
}

export interface TextShape {
  kind: 'text';
  id: string;
  at: { x: number; y: number };
  text: string;
  color: string;
  fontSize: number;
  fontFamily?: string;
  aiBatchId?: string;
}

export interface CalloutShape {
  kind: 'callout';
  id: string;
  at: { x: number; y: number };
  target?: { x: number; y: number };
  text: string;
  badge?: string;
  color: string;
  aiBatchId?: string;
}

export type Item =
  | StrokeItem
  | LineShape
  | FibShape
  | RegionShape
  | EllipseShape
  | ArrowShape
  | TextShape
  | CalloutShape;

export interface Calibration {
  p1: { pixel: { x: number; y: number }; price: number; timeMs: number };
  p2: { pixel: { x: number; y: number }; price: number; timeMs: number };
}

export interface ToolSettings {
  color: string;
  width: number;
  opacity: number;
}

export interface PerToolWidth {
  pencil: number;
  pen: number;
  eraser: number;
  highlighter: number;
  shape: number;
}

export type Orientation = 'h' | 'v';

// ── BYO-LLM & Agentic AI Types (Zero Local LLM) ─────────────────────

export type ProviderId =
  | 'gemini'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'sarvam'
  | 'custom';

export type AuthMethod = 'oauth' | 'api_key';

export interface CustomProviderConfig {
  name: string;
  baseUrl: string;
  model: string;
  visionSupported: boolean;
}

export interface AiStatus {
  provider: ProviderId;
  configured: boolean;
  authMethod?: AuthMethod;
  accountLabel?: string;
}

export type AgentActionPreset =
  | 'ask'
  | 'explain_annotate'
  | 'solve_point'
  | 'extract'
  | 'chart_analyst'
  | 'cleanup_ink';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ScreenRegionContext {
  displayId: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AskInput {
  provider?: ProviderId;
  model?: string;
  systemPrompt: string;
  image?: { mime: string; base64: string };
  history: ChatTurn[];
  userMessage: string;
  profile?: ProfileId;
  sessionId?: string;
  region?: ScreenRegionContext;
  preset?: AgentActionPreset;
  enableAgentTools?: boolean;
}

export interface ToolProgressEvent {
  id: string;
  name: string;
  status: 'running' | 'done' | 'error';
  summary?: string;
  aiBatchId?: string;
}

export interface StreamChunk {
  requestId: string;
  delta?: string;
  toolEvent?: ToolProgressEvent;
  done?: boolean;
  error?: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  message?: string;
  latencyMs?: number;
}

export interface OAuthResult {
  ok: boolean;
  provider: ProviderId;
  accountLabel?: string;
  error?: string;
}

export interface ChatSessionPayload {
  sessionId: string;
  png?: Uint8Array;
  mime?: string;
  initialText?: string;
  profile: ProfileId;
  region?: ScreenRegionContext;
  preset?: AgentActionPreset;
}

export interface PlatformCapabilities {
  platform: NodeJS.Platform;
  isWayland: boolean;
  encryptionAvailable: boolean;
  compactDensity: boolean;
}

export type HubStateUpdate = {
  activeTool?: ToolId;
  drawMode?: boolean;
  settings?: Partial<ToolSettings>;
  calibration?: Calibration | null;
  orientation?: Orientation;
  minimized?: boolean;
  whiteboard?: Whiteboard;
  theme?: Theme;
  profile?: ProfileId;
  settingsOpen?: boolean;
  flyout?: FlyoutId | null;
  perToolWidth?: Partial<PerToolWidth>;
  saveDir?: string | null;
  alwaysAskSavePath?: boolean;
  statusPanelOpen?: boolean;
  chatOpen?: boolean;
  aiActiveProvider?: ProviderId | null;
  aiActiveModel?: string | null;
  aiProfilePrompts?: Partial<Record<ProfileId, string>>;
  aiCustomProvider?: CustomProviderConfig | null;
  aiGoogleOAuthClientId?: string | null;
  defaultTextFont?: string;
  autoUpdate?: boolean;
};

export interface UpdateStatus {
  state:
    | 'idle'
    | 'checking'
    | 'available'
    | 'downloading'
    | 'downloaded'
    | 'none'
    | 'error'
    | 'unsupported';
  currentVersion: string;
  version?: string;
  percent?: number;
  message?: string;
}

export type IpcChannel =
  | 'hub:state:get'
  | 'hub:state:update'
  | 'hub:state:broadcast'
  | 'overlay:undo'
  | 'overlay:redo'
  | 'overlay:clear'
  | 'overlay:screenshot'
  | 'overlay:snip'
  | 'overlay:snip-selection'
  | 'overlay:apply-ai-items'
  | 'overlay:clear-ai-batch'
  | 'overlay:request-focus'
  | 'overlay:release-focus'
  | 'capture:screenshot:result'
  | 'capture:snip:result'
  | 'capture:trigger'
  | 'capture:saved'
  | 'capture:error'
  | 'snip:set'
  | 'snip:clear'
  | 'snip:copy'
  | 'snip:ask-ai'
  | 'relay:undo'
  | 'relay:redo'
  | 'relay:clear'
  | 'relay:analyze'
  | 'overlay:analyze'
  | 'window:close'
  | 'window:minimize'
  | 'window:platform'
  | 'window:capabilities'
  | 'toolbar:on-right-side'
  | 'toolbar:set-content-size'
  | 'flyout:anchor'
  | 'flyout:set-size'
  | 'app:info'
  | 'app:relaunch'
  | 'updater:get'
  | 'updater:check'
  | 'updater:install'
  | 'updater:open-releases'
  | 'updater:status'
  | 'permissions:check'
  | 'permissions:open'
  | 'permissions:needed'
  | 'permissions:status'
  | 'permissions:deep-recheck'
  | 'settings:save-dir:pick'
  | 'shell:open-path'
  | 'shell:open-external'
  | 'ai:set-key'
  | 'ai:delete-key'
  | 'ai:get-status'
  | 'ai:oauth-start'
  | 'ai:oauth-cancel'
  | 'ai:test-connection'
  | 'ai:fetch-models'
  | 'ai:ask'
  | 'ai:cancel'
  | 'ai:chunk'
  | 'ai:undo-batch'
  | 'chat:start'
  | 'chat:start-text'
  | 'chat:session';

export interface CaptureSaved {
  path: string;
}

export interface CaptureError {
  message: string;
  recoverable: boolean;
}

export type PermissionReason = 'screen';

export interface PermissionNeeded {
  reason: PermissionReason;
}

export type ScreenPermissionStatus =
  | 'granted'
  | 'denied'
  | 'not-determined'
  | 'restricted'
  | 'unknown';

export interface PermissionStatus {
  screen: ScreenPermissionStatus;
}
