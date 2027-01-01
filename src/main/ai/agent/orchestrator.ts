import { clipboard } from 'electron';
import type {
  AskInput,
  ScreenRegionContext,
  StreamChunk,
} from '../../../shared/types';
import { clearAiBatchOnOverlays, sendAiItemsToDisplay } from '../../windows/overlay';
import { assembleTurns } from '../messages';
import type {
  AgentMessage,
  ProviderAdapter,
  ProviderAuth,
  ToolCallRequest,
  ToolCallResult,
} from '../types';
import {
  AGENT_TOOL_DEFS,
  buildItemsFromAnnotationArgs,
  PRESET_USER_PROMPTS,
} from './tools';

const MAX_AGENT_STEPS = 4;

let batchSeq = 0;
function nextBatchId(): string {
  batchSeq += 1;
  return `batch-${Date.now().toString(36)}-${batchSeq}`;
}

export interface AgentRunContext {
  requestId: string;
  adapter: ProviderAdapter;
  model: string;
  auth: ProviderAuth;
  input: AskInput;
  signal: AbortSignal;
  emit: (chunk: StreamChunk) => void;
}

function buildInitialMessages(input: AskInput): AgentMessage[] {
  const effectiveUserMessage =
    input.userMessage.trim().length > 0
      ? input.userMessage
      : input.preset
        ? PRESET_USER_PROMPTS[input.preset]
        : '';

  const { turns, firstUserIdx } = assembleTurns({
    ...input,
    userMessage: effectiveUserMessage,
  });

  return turns.map((t, i): AgentMessage => {
    if (t.role === 'user') {
      return {
        role: 'user',
        content: t.content,
        image: i === firstUserIdx ? input.image : undefined,
      };
    }
    return { role: 'assistant', content: t.content };
  });
}

function executeToolCall(
  call: ToolCallRequest,
  region: ScreenRegionContext | undefined,
  emit: (chunk: StreamChunk) => void,
  requestId: string,
): ToolCallResult {
  if (call.name === 'draw_annotations') {
    if (!region) {
      return {
        id: call.id,
        name: call.name,
        isError: true,
        output: 'No screen region is bound to this conversation; explain in text instead.',
      };
    }
    const aiBatchId = nextBatchId();
    const { items, replaceExistingAi } = buildItemsFromAnnotationArgs(
      call.args,
      region,
      aiBatchId,
    );
    if (items.length === 0) {
      return {
        id: call.id,
        name: call.name,
        isError: true,
        output: 'No valid annotations were provided.',
      };
    }
    const applied = sendAiItemsToDisplay(region.displayId, items, replaceExistingAi);
    if (!applied) {
      return {
        id: call.id,
        name: call.name,
        isError: true,
        output: 'Overlay window unavailable on target display.',
      };
    }
    const summary = `Placed ${items.length} annotation${items.length === 1 ? '' : 's'} on screen`;
    emit({
      requestId,
      toolEvent: { id: call.id, name: call.name, status: 'done', summary, aiBatchId },
    });
    return {
      id: call.id,
      name: call.name,
      output: `${summary} (batch ${aiBatchId}). Now summarize briefly for the user.`,
    };
  }

  if (call.name === 'extract_to_clipboard') {
    const content = typeof call.args.content === 'string' ? call.args.content : '';
    const kind = typeof call.args.kind === 'string' ? call.args.kind : 'text';
    const label = typeof call.args.label === 'string' ? call.args.label : kind;
    if (!content.trim()) {
      return {
        id: call.id,
        name: call.name,
        isError: true,
        output: 'Extracted content was empty.',
      };
    }
    clipboard.writeText(content);
    const summary = `Copied ${label} (${content.length} chars) to clipboard`;
    emit({
      requestId,
      toolEvent: { id: call.id, name: call.name, status: 'done', summary },
    });
    return {
      id: call.id,
      name: call.name,
      output: summary,
    };
  }

  if (call.name === 'clear_ai_annotations') {
    clearAiBatchOnOverlays();
    const summary = 'Cleared previous AI annotations';
    emit({
      requestId,
      toolEvent: { id: call.id, name: call.name, status: 'done', summary },
    });
    return { id: call.id, name: call.name, output: summary };
  }

  return {
    id: call.id,
    name: call.name,
    isError: true,
    output: `Unknown tool: ${call.name}`,
  };
}

export async function runAgentTurn(ctx: AgentRunContext): Promise<void> {
  const { requestId, adapter, model, auth, input, signal, emit } = ctx;
  const messages = buildInitialMessages(input);

  // Expose agent tools when the adapter supports function calling and the caller didn't disable them.
  const canUseTools = adapter.supportsTools && input.enableAgentTools !== false;
  const tools = canUseTools
    ? input.region
      ? AGENT_TOOL_DEFS
      : AGENT_TOOL_DEFS.filter((t) => t.name === 'extract_to_clipboard')
    : undefined;

  for (let step = 0; step < MAX_AGENT_STEPS; step++) {
    if (signal.aborted) return;

    let assistantText = '';
    const toolCalls: ToolCallRequest[] = [];

    for await (const ev of adapter.stream(
      {
        model,
        systemPrompt: input.systemPrompt,
        messages,
        tools,
        sessionId: input.sessionId,
      },
      auth,
      signal,
    )) {
      if (signal.aborted) return;
      if (ev.type === 'text_delta') {
        assistantText += ev.text;
        emit({ requestId, delta: ev.text });
      } else if (ev.type === 'tool_call') {
        toolCalls.push(ev.call);
      }
    }

    if (toolCalls.length === 0) {
      return;
    }

    // Record the assistant's tool call message and execute each tool safely.
    messages.push({ role: 'assistant', content: assistantText, toolCalls });
    const results: ToolCallResult[] = [];

    for (const call of toolCalls) {
      if (signal.aborted) return;
      emit({
        requestId,
        toolEvent: {
          id: call.id,
          name: call.name,
          status: 'running',
          summary:
            call.name === 'draw_annotations'
              ? 'Drawing visual annotations on screen…'
              : call.name === 'extract_to_clipboard'
                ? 'Extracting content to clipboard…'
                : 'Updating overlay…',
        },
      });
      const res = executeToolCall(call, input.region, emit, requestId);
      if (res.isError) {
        emit({
          requestId,
          toolEvent: { id: call.id, name: call.name, status: 'error', summary: res.output },
        });
      }
      results.push(res);
    }

    messages.push({ role: 'tool', results });
  }
}
