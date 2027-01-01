import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { PROFILES, resolveAiPrompt } from '../../shared/profiles';
import type {
  AgentActionPreset,
  ChatSessionPayload,
  ChatTurn,
  ProfileId,
  ProviderId,
  ToolProgressEvent,
} from '../../shared/types';
import { Icons } from './icons';
import { renderSafeMarkdown } from './safeMarkdown';

interface Props {
  provider: ProviderId | null;
  model: string | null;
  aiReady: boolean;
  session: ChatSessionPayload | null;
  promptOverrides: Partial<Record<ProfileId, string>>;
  onOpenSettings: () => void;
  onClose: () => void;
}

interface DisplayTurn extends ChatTurn {
  pending?: boolean;
  error?: string;
  toolEvents?: ToolProgressEvent[];
}

const IS_MAC = /mac/i.test(navigator.platform);
const SEND_SHORTCUT = IS_MAC ? '⌘↩' : 'Ctrl+Enter';

const QUICK_PRESETS: { id: AgentActionPreset; label: string }[] = [
  { id: 'explain_annotate', label: '✦ Explain & Point' },
  { id: 'solve_point', label: 'Solve & Highlight' },
  { id: 'extract', label: 'Extract to Clipboard' },
  { id: 'cleanup_ink', label: 'Clean Up Ink' },
];

export function ChatPanel(props: Props) {
  const [session, setSession] = createSignal<ChatSessionPayload | null>(null);
  const [turns, setTurns] = createSignal<DisplayTurn[]>([]);
  const [composer, setComposer] = createSignal('');
  const [activeRequest, setActiveRequest] = createSignal<string | null>(null);
  const [thumbUrl, setThumbUrl] = createSignal<string | null>(null);
  const [undoneBatches, setUndoneBatches] = createSignal<Set<string>>(new Set());

  let scrollEl: HTMLDivElement | undefined;
  let composerEl: HTMLTextAreaElement | undefined;

  // Properly create and revoke ObjectURLs when the session image changes.
  createEffect(() => {
    const s = session();
    if (!s?.png) {
      setThumbUrl(null);
      return;
    }
    const blob = new Blob([s.png as BlobPart], { type: s.mime ?? 'image/png' });
    const url = URL.createObjectURL(blob);
    setThumbUrl(url);
    onCleanup(() => URL.revokeObjectURL(url));
  });

  let lastSessionId: string | null = null;
  createEffect(() => {
    const s = props.session;
    if (!s || s.sessionId === lastSessionId) return;
    lastSessionId = s.sessionId;
    setSession(s);
    setTurns([]);
    setActiveRequest(null);
    setUndoneBatches(new Set<string>());
    void runTurn(s.initialText ?? '', s, s.preset);
  });

  onMount(() => {
    const offChunk = window.pen.ai.onChunk((c) => {
      if (c.requestId !== activeRequest()) return;
      setTurns((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (!last || last.role !== 'assistant') return prev;
        let updated = { ...last };
        if (c.error) {
          updated = { ...updated, error: c.error, pending: false };
        }
        if (c.delta) {
          updated = { ...updated, content: updated.content + c.delta };
        }
        if (c.toolEvent) {
          const evs = [...(updated.toolEvents ?? [])];
          const idx = evs.findIndex((e) => e.id === c.toolEvent!.id);
          if (idx >= 0) evs[idx] = c.toolEvent;
          else evs.push(c.toolEvent);
          updated = { ...updated, toolEvents: evs };
        }
        if (c.done) {
          updated = { ...updated, pending: false };
        }
        next[next.length - 1] = updated;
        return next;
      });
      if (c.done) {
        setActiveRequest(null);
        queueMicrotask(() => composerEl?.focus());
      }
    });
    onCleanup(offChunk);
  });

  createEffect(() => {
    void turns();
    if (!scrollEl) return;
    queueMicrotask(() => {
      if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
    });
  });

  const runTurn = async (
    userMessage: string,
    forSession?: ChatSessionPayload,
    preset?: AgentActionPreset,
  ): Promise<void> => {
    const s = forSession ?? session();
    if (!props.aiReady) {
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: '',
          error: 'No AI provider connected yet. Connect OpenRouter, Gemini, OpenAI, Claude, or a custom endpoint in Settings → AI.',
        },
      ]);
      return;
    }

    const history: ChatTurn[] = turns()
      .filter((t) => !t.pending && !t.error)
      .map((t) => ({ role: t.role, content: t.content }));
    const isFirstTurn = !history.some((h) => h.role === 'user');

    setTurns((prev) => [
      ...prev,
      { role: 'user', content: userMessage },
      { role: 'assistant', content: '', pending: true, toolEvents: [] },
    ]);

    const profile = s?.profile ?? 'general';
    const systemPrompt = resolveAiPrompt(profile, props.promptOverrides);
    const image =
      isFirstTurn && s?.png
        ? { mime: s.mime ?? 'image/png', base64: uint8ToBase64(s.png) }
        : undefined;

    try {
      const { requestId } = await window.pen.ai.ask({
        provider: props.provider ?? undefined,
        model: props.model ?? undefined,
        systemPrompt,
        image,
        history,
        userMessage,
        profile,
        sessionId: s?.sessionId,
        region: s?.region,
        preset,
        enableAgentTools: true,
      });
      setActiveRequest(requestId);
    } catch (err) {
      const msg = (err as Error)?.message ?? String(err);
      setTurns((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.role === 'assistant') {
          next[next.length - 1] = { ...last, error: msg, pending: false };
        }
        return next;
      });
    }
  };

  const onSend = (): void => {
    const text = composer().trim();
    if (text.length === 0 || activeRequest() !== null) return;
    setComposer('');
    void runTurn(text);
  };

  const onQuickPreset = (preset: AgentActionPreset): void => {
    if (activeRequest() !== null || !session()) return;
    const label = QUICK_PRESETS.find((p) => p.id === preset)?.label ?? preset;
    void runTurn(label, undefined, preset);
  };

  const onCancel = (): void => {
    const id = activeRequest();
    if (id) void window.pen.ai.cancel(id);
    setActiveRequest(null);
    setTurns((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];
      if (last && last.role === 'assistant' && last.pending) {
        next[next.length - 1] = { ...last, pending: false };
      }
      return next;
    });
  };

  const onUndoAiBatch = (batchId: string): void => {
    void window.pen.ai.undoBatch(batchId);
    setUndoneBatches((prev) => new Set([...prev, batchId]));
  };

  // Intercept any sanitized <a> click inside markdown and route through hardened shell.openExternal.
  const onMarkdownClick = (e: MouseEvent): void => {
    const anchor = (e.target as HTMLElement | null)?.closest('a');
    if (!anchor) return;
    e.preventDefault();
    const href = anchor.getAttribute('href');
    if (href) void window.pen.shell.openExternal(href);
  };

  const onComposerKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      onSend();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      props.onClose();
    }
  };

  return (
    <div class="drawer-panel chat-panel">
      <div class="drawer-header">
        <div class="chat-header-meta">
          <span class="drawer-title">
            <span class="ai-sparkle-icon">{Icons.sparkles()}</span>
            Visual AI
          </span>
          <Show
            when={props.provider && props.model}
            fallback={
              <button class="chip-link" onClick={props.onOpenSettings}>
                Connect LLM
              </button>
            }
          >
            <span class="provider-pill" title={`${props.provider} · ${props.model}`}>
              {props.provider} · {props.model}
            </span>
          </Show>
        </div>
        <button class="winctl" onClick={props.onClose} title="Close AI drawer">
          {Icons.close()}
        </button>
      </div>

      <Show when={thumbUrl()}>
        {(url) => (
          <div class="chat-thumb-wrap">
            <img class="chat-thumb" src={url()} alt="Captured region" />
            <span class="chat-thumb-meta">
              {session() ? PROFILES[session()!.profile].label : ''}
            </span>
          </div>
        )}
      </Show>

      <Show when={session()?.png && props.aiReady && activeRequest() === null}>
        <div class="agent-presets">
          <For each={QUICK_PRESETS}>
            {(p) => (
              <button class="preset-chip" onClick={() => onQuickPreset(p.id)}>
                {p.label}
              </button>
            )}
          </For>
        </div>
      </Show>

      <Show when={!props.aiReady}>
        <div class="chat-empty-card">
          <p class="chat-empty-title">Bring Your Own LLM</p>
          <p class="chat-empty-copy">
            Sign in with <strong>OpenRouter</strong> or connect your own{' '}
            <strong>Gemini, OpenAI, Claude</strong>, or custom endpoint key to annotate
            your screen and extract content with AI.
          </p>
          <button class="btn-primary" onClick={props.onOpenSettings}>
            Connect AI Provider
          </button>
        </div>
      </Show>

      <Show when={props.aiReady && !session() && turns().length === 0}>
        <div class="chat-empty">
          Snip any region with <strong>C</strong> for visual annotations &amp; extraction, or
          ask a question below.
        </div>
      </Show>

      <div class="chat-messages scroll-area" ref={scrollEl} onClick={onMarkdownClick}>
        <For each={turns().filter((t) => t.role !== 'user' || t.content.length > 0)}>
          {(turn) => (
            <div class={`chat-bubble chat-bubble-${turn.role}`}>
              <Show when={turn.toolEvents && turn.toolEvents.length > 0}>
                <div class="tool-events">
                  <For each={turn.toolEvents}>
                    {(ev) => (
                      <div class={`tool-chip tool-chip-${ev.status}`}>
                        <span>{ev.summary ?? ev.name}</span>
                        <Show when={ev.aiBatchId && !undoneBatches().has(ev.aiBatchId)}>
                          <button
                            class="tool-undo-btn"
                            onClick={() => onUndoAiBatch(ev.aiBatchId!)}
                            title="Undo these AI annotations"
                          >
                            {Icons.undoSmall()} Undo
                          </button>
                        </Show>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              <Show
                when={
                  turn.role === 'assistant' &&
                  turn.pending &&
                  turn.content.length === 0 &&
                  (turn.toolEvents?.length ?? 0) === 0
                }
              >
                <span class="chat-typing">Thinking…</span>
              </Show>

              <Show when={turn.error}>
                <span class="chat-error">⚠ {turn.error}</span>
              </Show>

              <Show when={turn.content.length > 0}>
                <div
                  class="chat-markdown"
                  innerHTML={renderSafeMarkdown(turn.content)}
                />
              </Show>
            </div>
          )}
        </For>
      </div>

      <div class="chat-composer">
        <textarea
          ref={composerEl}
          class="chat-input"
          placeholder={
            props.aiReady
              ? `Ask AI or say "annotate the bug"… (${SEND_SHORTCUT})`
              : 'Connect a provider in Settings → AI first'
          }
          value={composer()}
          onInput={(e) => setComposer((e.currentTarget as HTMLTextAreaElement).value)}
          onKeyDown={onComposerKey}
          disabled={!props.aiReady}
          rows={2}
        />
        <Show
          when={activeRequest() === null}
          fallback={
            <button class="chat-send chat-cancel" onClick={onCancel}>
              Stop
            </button>
          }
        >
          <button
            class="chat-send"
            onClick={onSend}
            disabled={!props.aiReady || composer().trim().length === 0}
            title={`Send (${SEND_SHORTCUT})`}
          >
            {Icons.send()}
          </button>
        </Show>
      </div>
    </div>
  );
}

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let s = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode.apply(
      null,
      bytes.subarray(i, i + CHUNK) as unknown as number[],
    );
  }
  return btoa(s);
}
