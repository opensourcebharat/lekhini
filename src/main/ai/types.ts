import type { ProviderId } from '../../shared/types';

export type { ProviderId, AskInput } from '../../shared/types';

export interface ProviderAuth {
  method: 'api_key' | 'oauth';
  secret: string; // API key or OAuth Bearer token
  baseUrl?: string; // used by 'custom' OpenAI-compatible provider
}

export interface AgentToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCallRequest {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolCallResult {
  id: string;
  name: string;
  output: string;
  isError?: boolean;
}

export type AgentMessage =
  | { role: 'user'; content: string; image?: { mime: string; base64: string } }
  | { role: 'assistant'; content: string; toolCalls?: ToolCallRequest[] }
  | { role: 'tool'; results: ToolCallResult[] };

export type AgentStreamEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call'; call: ToolCallRequest };

export interface ProviderRequest {
  model: string;
  systemPrompt: string;
  messages: AgentMessage[];
  tools?: AgentToolDef[];
  sessionId?: string;
}

export interface ProviderAdapter {
  id: ProviderId;
  supportsTools: boolean;
  supportsVision: boolean;
  stream(
    req: ProviderRequest,
    auth: ProviderAuth,
    signal: AbortSignal,
  ): AsyncIterable<AgentStreamEvent>;
}

export interface ModelOption {
  id: string;
  label: string;
  recommended?: boolean;
  vision?: boolean;
}
