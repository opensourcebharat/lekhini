import { GoogleGenAI, type Content, type Part } from '@google/genai';
import type {
  AgentStreamEvent,
  AgentToolDef,
  ProviderAdapter,
  ProviderAuth,
  ProviderRequest,
} from './types';

function buildGeminiContents(req: ProviderRequest): Content[] {
  const contents: Content[] = [];
  for (const msg of req.messages) {
    if (msg.role === 'user') {
      const parts: Part[] = [];
      if (msg.image) {
        parts.push({ inlineData: { data: msg.image.base64, mimeType: msg.image.mime } });
      }
      parts.push({ text: msg.content });
      contents.push({ role: 'user', parts });
    } else if (msg.role === 'assistant') {
      const parts: Part[] = [];
      if (msg.content) parts.push({ text: msg.content });
      if (msg.toolCalls) {
        for (const tc of msg.toolCalls) {
          parts.push({ functionCall: { name: tc.name, args: tc.args } });
        }
      }
      contents.push({ role: 'model', parts });
    } else if (msg.role === 'tool') {
      const parts: Part[] = msg.results.map((r) => ({
        functionResponse: {
          name: r.name,
          response: { result: r.output, isError: Boolean(r.isError) },
        },
      }));
      contents.push({ role: 'user', parts });
    }
  }
  return contents;
}

function buildGeminiTools(tools?: AgentToolDef[]) {
  if (!tools || tools.length === 0) return undefined;
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        parameters: t.parameters as any,
      })),
    },
  ];
}

// REST SSE stream path for Google OAuth 2.0 Bearer tokens (since @google/genai
// expects apiKey directly on the client for AI Studio calls).
async function* streamGeminiOAuth(
  req: ProviderRequest,
  accessToken: string,
  signal: AbortSignal,
): AsyncIterable<AgentStreamEvent> {
  const modelPath = req.model.startsWith('models/') ? req.model : `models/${req.model}`;
  const url = `https://generativelanguage.googleapis.com/v1beta/${modelPath}:streamGenerateContent?alt=sse`;

  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: req.systemPrompt }] },
    contents: buildGeminiContents(req),
  };
  const tools = buildGeminiTools(req.tools);
  if (tools) body.tools = tools;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!resp.ok || !resp.body) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini OAuth request failed (${resp.status}): ${errText.slice(0, 220)}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let callSeq = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr) as {
          candidates?: {
            content?: {
              parts?: { text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }[];
            };
          }[];
        };
        const parts = parsed.candidates?.[0]?.content?.parts ?? [];
        for (const p of parts) {
          if (typeof p.text === 'string' && p.text.length > 0) {
            yield { type: 'text_delta', text: p.text };
          }
          if (p.functionCall?.name) {
            yield {
              type: 'tool_call',
              call: {
                id: `gem-${Date.now()}-${++callSeq}`,
                name: p.functionCall.name,
                args: p.functionCall.args ?? {},
              },
            };
          }
        }
      } catch {
        /* skip incomplete chunk */
      }
    }
  }
}

export const gemini: ProviderAdapter = {
  id: 'gemini',
  supportsTools: true,
  supportsVision: true,
  async *stream(
    req: ProviderRequest,
    auth: ProviderAuth,
    signal: AbortSignal,
  ): AsyncIterable<AgentStreamEvent> {
    if (auth.method === 'oauth') {
      yield* streamGeminiOAuth(req, auth.secret, signal);
      return;
    }

    const ai = new GoogleGenAI({ apiKey: auth.secret });
    const tools = buildGeminiTools(req.tools);

    const response = await ai.models.generateContentStream({
      model: req.model,
      contents: buildGeminiContents(req),
      config: {
        systemInstruction: req.systemPrompt,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(tools ? { tools: tools as any } : {}),
        abortSignal: signal,
      },
    });

    let callSeq = 0;
    for await (const chunk of response) {
      if (signal.aborted) break;
      const text = chunk.text;
      if (typeof text === 'string' && text.length > 0) {
        yield { type: 'text_delta', text };
      }
      const fcs = chunk.functionCalls;
      if (Array.isArray(fcs)) {
        for (const fc of fcs) {
          if (!fc.name) continue;
          yield {
            type: 'tool_call',
            call: {
              id: fc.id || `gem-${Date.now()}-${++callSeq}`,
              name: fc.name,
              args: (fc.args as Record<string, unknown>) ?? {},
            },
          };
        }
      }
    }
  },
};
