import Anthropic from '@anthropic-ai/sdk';
import type {
  AgentStreamEvent,
  AgentToolDef,
  ProviderAdapter,
  ProviderAuth,
  ProviderRequest,
} from './types';

const MAX_TOKENS = 2400;

function normaliseMime(mime: string): 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' {
  if (mime === 'image/jpeg' || mime === 'image/gif' || mime === 'image/webp') return mime;
  return 'image/png';
}

function buildMessages(req: ProviderRequest): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const msg of req.messages) {
    if (msg.role === 'user') {
      if (msg.image) {
        out.push({
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: normaliseMime(msg.image.mime),
                data: msg.image.base64,
              },
            },
            { type: 'text', text: msg.content },
          ],
        });
      } else {
        out.push({ role: 'user', content: msg.content });
      }
    } else if (msg.role === 'assistant') {
      const blocks: Anthropic.ContentBlockParam[] = [];
      if (msg.content) blocks.push({ type: 'text', text: msg.content });
      if (msg.toolCalls) {
        for (const tc of msg.toolCalls) {
          blocks.push({
            type: 'tool_use',
            id: tc.id,
            name: tc.name,
            input: tc.args,
          });
        }
      }
      out.push({ role: 'assistant', content: blocks });
    } else if (msg.role === 'tool') {
      out.push({
        role: 'user',
        content: msg.results.map((r) => ({
          type: 'tool_result' as const,
          tool_use_id: r.id,
          content: r.output,
          is_error: r.isError,
        })),
      });
    }
  }
  return out;
}

function buildTools(tools?: AgentToolDef[]): Anthropic.Tool[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters as Anthropic.Tool.InputSchema,
  }));
}

export const anthropic: ProviderAdapter = {
  id: 'anthropic',
  supportsTools: true,
  supportsVision: true,
  async *stream(
    req: ProviderRequest,
    auth: ProviderAuth,
    signal: AbortSignal,
  ): AsyncIterable<AgentStreamEvent> {
    const client = new Anthropic({ apiKey: auth.secret });
    const tools = buildTools(req.tools);

    const stream = client.messages.stream(
      {
        model: req.model,
        max_tokens: MAX_TOKENS,
        system: req.systemPrompt,
        messages: buildMessages(req),
        ...(tools ? { tools } : {}),
      },
      { signal },
    );

    const activeTools = new Map<number, { id: string; name: string; inputRaw: string }>();

    for await (const event of stream) {
      if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') {
        activeTools.set(event.index, {
          id: event.content_block.id,
          name: event.content_block.name,
          inputRaw: '',
        });
      } else if (event.type === 'content_block_delta') {
        if (event.delta.type === 'text_delta') {
          yield { type: 'text_delta', text: event.delta.text };
        } else if (event.delta.type === 'input_json_delta') {
          const entry = activeTools.get(event.index);
          if (entry) entry.inputRaw += event.delta.partial_json;
        }
      } else if (event.type === 'content_block_stop') {
        const entry = activeTools.get(event.index);
        if (entry) {
          activeTools.delete(event.index);
          let args: Record<string, unknown> = {};
          try {
            const parsed = JSON.parse(entry.inputRaw || '{}');
            if (parsed && typeof parsed === 'object') args = parsed;
          } catch {
            args = {};
          }
          yield {
            type: 'tool_call',
            call: { id: entry.id, name: entry.name, args },
          };
        }
      }
    }
  },
};
