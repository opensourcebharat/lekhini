import OpenAI from 'openai';
import type {
  AgentMessage,
  AgentStreamEvent,
  AgentToolDef,
  ProviderAdapter,
  ProviderAuth,
  ProviderRequest,
} from './types';

const MAX_TOKENS = 2400;

function toOpenAIMessages(req: ProviderRequest, supportsVision: boolean): unknown[] {
  const out: unknown[] = [{ role: 'system', content: req.systemPrompt }];

  for (const msg of req.messages) {
    if (msg.role === 'user') {
      if (msg.image && supportsVision) {
        out.push({
          role: 'user',
          content: [
            {
              type: 'image_url',
              image_url: { url: `data:${msg.image.mime};base64,${msg.image.base64}` },
            },
            { type: 'text', text: msg.content },
          ],
        });
      } else {
        out.push({ role: 'user', content: msg.content });
      }
    } else if (msg.role === 'assistant') {
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        out.push({
          role: 'assistant',
          content: msg.content || null,
          tool_calls: msg.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: { name: tc.name, arguments: JSON.stringify(tc.args) },
          })),
        });
      } else {
        out.push({ role: 'assistant', content: msg.content });
      }
    } else if (msg.role === 'tool') {
      for (const r of msg.results) {
        out.push({
          role: 'tool',
          tool_call_id: r.id,
          content: r.output,
        });
      }
    }
  }
  return out;
}

function toOpenAITools(tools?: AgentToolDef[]): unknown[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

export async function* streamOpenAICompatible(
  req: ProviderRequest,
  opts: {
    apiKey: string;
    baseURL?: string;
    defaultHeaders?: Record<string, string>;
    supportsVision: boolean;
    supportsTools: boolean;
  },
  signal: AbortSignal,
): AsyncIterable<AgentStreamEvent> {
  const client = new OpenAI({
    apiKey: opts.apiKey || 'not-required',
    baseURL: opts.baseURL,
    defaultHeaders: opts.defaultHeaders,
  });

  const tools = opts.supportsTools ? toOpenAITools(req.tools) : undefined;

  const stream = await client.chat.completions.create(
    {
      model: req.model,
      max_tokens: MAX_TOKENS,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      messages: toOpenAIMessages(req, opts.supportsVision) as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(tools ? { tools: tools as any, tool_choice: 'auto' } : {}),
      stream: true,
    },
    { signal },
  );

  // Assemble streamed tool calls indexed by delta.index.
  const pendingTools = new Map<number, { id: string; name: string; argsRaw: string }>();

  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;

    if (typeof delta.content === 'string' && delta.content.length > 0) {
      yield { type: 'text_delta', text: delta.content };
    }

    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index ?? 0;
        const entry = pendingTools.get(idx) ?? {
          id: tc.id || `call_${idx}_${Date.now()}`,
          name: '',
          argsRaw: '',
        };
        if (tc.id) entry.id = tc.id;
        if (tc.function?.name) entry.name += tc.function.name;
        if (tc.function?.arguments) entry.argsRaw += tc.function.arguments;
        pendingTools.set(idx, entry);
      }
    }
  }

  for (const [, entry] of [...pendingTools.entries()].sort((a, b) => a[0] - b[0])) {
    if (!entry.name) continue;
    let parsedArgs: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(entry.argsRaw || '{}');
      if (parsed && typeof parsed === 'object') parsedArgs = parsed;
    } catch {
      parsedArgs = {};
    }
    yield {
      type: 'tool_call',
      call: { id: entry.id, name: entry.name, args: parsedArgs },
    };
  }
}

export const openai: ProviderAdapter = {
  id: 'openai',
  supportsTools: true,
  supportsVision: true,
  stream(req: ProviderRequest, auth: ProviderAuth, signal: AbortSignal) {
    return streamOpenAICompatible(
      req,
      {
        apiKey: auth.secret,
        supportsVision: true,
        supportsTools: true,
      },
      signal,
    );
  },
};

export type { AgentMessage };
