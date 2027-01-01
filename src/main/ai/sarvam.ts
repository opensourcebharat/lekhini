import OpenAI from 'openai';
import JSZip from 'jszip';
import { SarvamAIClient } from 'sarvamai';
import type {
  AgentStreamEvent,
  ProviderAdapter,
  ProviderAuth,
  ProviderRequest,
} from './types';

const MAX_TOKENS = 2048;
const CHAT_BASE_URL = 'https://api.sarvam.ai/v1';
const OCR_POLL_INTERVAL_MS = 1500;
const OCR_MAX_POLLS = 30;

const ocrCache = new Map<string, string>();

function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function collectStrings(node: unknown, out: string[]): void {
  if (typeof node === 'string') {
    if (node.trim().length > 0) out.push(node);
  } else if (Array.isArray(node)) {
    for (const v of node) collectStrings(v, out);
  } else if (node && typeof node === 'object') {
    for (const v of Object.values(node)) collectStrings(v, out);
  }
}

async function textFromPayload(bytes: Uint8Array): Promise<string> {
  if (!isZip(bytes)) return new TextDecoder().decode(bytes);
  const zip = await JSZip.loadAsync(bytes);
  const files = Object.values(zip.files).filter((f) => !f.dir);
  const pick = (exts: string[]) =>
    files
      .filter((f) => exts.some((e) => f.name.toLowerCase().endsWith(e)))
      .sort((a, b) => a.name.localeCompare(b.name));

  const md = pick(['.md', '.markdown', '.txt']);
  if (md.length) return (await Promise.all(md.map((f) => f.async('string')))).join('\n\n');

  const html = pick(['.html', '.htm']);
  if (html.length) {
    return (await Promise.all(html.map((f) => f.async('string').then(stripHtml)))).join('\n\n');
  }

  const json = pick(['.json']);
  if (json.length) {
    const texts: string[] = [];
    for (const f of json) {
      try {
        collectStrings(JSON.parse(await f.async('string')), texts);
      } catch {
        /* ignore */
      }
    }
    return texts.join('\n');
  }
  return '';
}

async function runOcr(
  image: { mime: string; base64: string },
  apiKey: string,
  signal: AbortSignal,
): Promise<string> {
  const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });
  const zip = new JSZip();
  zip.file('snip.png', Buffer.from(image.base64, 'base64'));
  const zipBuf = await zip.generateAsync({ type: 'arraybuffer' });
  const zipFile = new File([zipBuf], 'snip.zip', { type: 'application/zip' });

  const job = await client.documentIntelligence.createJob({
    language: 'en-IN',
    outputFormat: 'md',
    pollingIntervalMs: OCR_POLL_INTERVAL_MS,
    maxPollingAttempts: OCR_MAX_POLLS,
  });
  if (signal.aborted) throw new Error('aborted');

  await job.uploadFile(zipFile);
  await job.start();
  const status = await job.waitUntilComplete();
  if (signal.aborted) throw new Error('aborted');
  if (status.job_state !== 'Completed' && status.job_state !== 'PartiallyCompleted') {
    throw new Error(`Sarvam OCR ${status.job_state}: ${status.error_message ?? 'failed'}`);
  }

  const links = await job.getDownloadLinks();
  const urls = Object.values(links.download_urls ?? {})
    .map((d) => d.file_url)
    .filter((u): u is string => typeof u === 'string' && u.length > 0);
  if (urls.length === 0) throw new Error('Sarvam OCR returned no output files');

  const parts: string[] = [];
  for (const url of urls) {
    const res = await fetch(url, { signal });
    if (!res.ok) continue;
    const text = await textFromPayload(new Uint8Array(await res.arrayBuffer()));
    if (text.trim().length > 0) parts.push(text);
  }
  return parts.join('\n\n');
}

export const sarvam: ProviderAdapter = {
  id: 'sarvam',
  supportsTools: false,
  supportsVision: true,
  async *stream(
    req: ProviderRequest,
    auth: ProviderAuth,
    signal: AbortSignal,
  ): AsyncIterable<AgentStreamEvent> {
    const firstImgMsg = req.messages.find((m) => m.role === 'user' && m.image);
    let ocrText: string | null = null;
    if (firstImgMsg && firstImgMsg.role === 'user' && firstImgMsg.image) {
      const sid = req.sessionId;
      if (sid && ocrCache.has(sid)) {
        ocrText = ocrCache.get(sid) ?? null;
      } else {
        ocrText = await runOcr(firstImgMsg.image, auth.secret, signal);
        if (sid) {
          ocrCache.clear();
          ocrCache.set(sid, ocrText);
        }
      }
    }

    const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
      { role: 'system', content: req.systemPrompt },
    ];
    let attachedOcr = false;
    for (const m of req.messages) {
      if (m.role === 'user') {
        if (!attachedOcr && ocrText && ocrText.trim().length > 0) {
          attachedOcr = true;
          messages.push({
            role: 'user',
            content: `Text extracted from the image:\n\n${ocrText.trim()}\n\n${m.content}`,
          });
        } else {
          messages.push({ role: 'user', content: m.content });
        }
      } else if (m.role === 'assistant') {
        messages.push({ role: 'assistant', content: m.content });
      }
    }

    const client = new OpenAI({ apiKey: auth.secret, baseURL: CHAT_BASE_URL });
    const stream = await client.chat.completions.create(
      {
        model: req.model,
        max_tokens: MAX_TOKENS,
        messages,
        stream: true,
      },
      { signal },
    );
    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta.length > 0) {
        yield { type: 'text_delta', text: delta };
      }
    }
  },
};
