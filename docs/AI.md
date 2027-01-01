# Visual Agentic AI in Lekhini (v2.0)

Lekhini v2.0 uses a **100% Bring-Your-Own-LLM (BYO-LLM)** architecture — **no local LLM runtime, no Ollama daemon, and no gigabytes of local weights**. You authenticate directly with your own LLM account or API key, and your requests go straight from your machine to the provider you choose.

---

## Authentication Options (Settings → AI)

Every API key and OAuth token is encrypted with your operating system's native keychain via Electron `safeStorage` (macOS Keychain, Windows DPAPI, Linux `libsecret`/`kwallet`) inside `<userData>/ai-credentials.json` (`0600`).

| Provider | Auth Methods | Vision | Tool Calling (Visual Canvas Agent) |
| --- | --- | --- | --- |
| **OpenRouter** | **1-Click OAuth 2.0 PKCE** or API Key | Yes | Yes (Gemini, Claude, GPT, etc.) |
| **Google Gemini** | **Google AI Studio API Key** or **Google OAuth 2.0 PKCE** | Yes | Yes (`@google/genai`) |
| **OpenAI** | API Key | Yes | Yes |
| **Anthropic Claude** | API Key | Yes | Yes |
| **DeepSeek** | API Key | Text-only | Yes (`deepseek-chat`) |
| **Sarvam AI** | API Key | Yes (OCR → LLM) | Text response |
| **Custom OpenAI-Compatible** | Base URL + optional API Key | Configurable | Yes (Groq, Azure, Together, Mistral, gateways) |

### OAuth 2.0 PKCE Loopback Flow
Implemented in [`src/main/ai/auth/oauthLoopback.ts`](../src/main/ai/auth/oauthLoopback.ts) following RFC 8252:
1. Generates a 32-byte CSPRNG `code_verifier`, SHA-256 `S256` `code_challenge`, and CSRF `state` nonce.
2. Starts an ephemeral `127.0.0.1` HTTP server on an OS-assigned free port.
3. Opens the provider's official login page in your default system browser.
4. Verifies `state`, exchanges the authorization code + `code_verifier` for a user-scoped key/token, encrypts it in the OS Keychain, and immediately closes the loopback server.

---

## Agentic Capabilities

When you snip a screen region (`C`) or chat inside the **Visual AI Drawer**, Lekhini's agent orchestrator ([`src/main/ai/agent/orchestrator.ts`](../src/main/ai/agent/orchestrator.ts)) gives your connected LLM safe, bounded tools (capped at 4 steps per turn, cancellable at any time):

1. **`draw_annotations` (Visual Canvas Agent)** — The LLM outputs normalized `0..1000` coordinates relative to your snipped region. Lekhini maps them deterministically onto your active display's CSS pixels and draws crisp **highlights**, **arrows**, **numbered callout pills**, or **chart S/R level lines** directly onto your live overlay canvas in a single atomic undoable step. Every response with AI drawings shows an inline **Undo** button (and `⌘Z` reverts the entire batch).
2. **`extract_to_clipboard` (Screen Extractor)** — Extracts clean code, Markdown tables, LaTeX equations, or JSON from any snipped region directly onto your clipboard.
3. **`clear_ai_annotations`** — Clears previous AI-placed items without touching your own hand-drawn annotations.

### One-Click Agentic Presets
- **✦ Annotate** (`Explain & Point`): Explains what is shown while placing numbered callouts and arrows directly on screen.
- **Solve & Highlight**: Solves math/code/error snips and points directly to the error or answer.
- **Extract**: Extracts clean code, tables, LaTeX, or JSON straight to your clipboard.
- **Chart Analyst** (Trader profile): Marks support/resistance zones and invalidation levels directly on the chart.
- **Clean Up Ink**: Converts rough hand-drawn notes/diagrams into tidy callout labels and copies clean text.

---

## Security & Privacy
- **Direct connection:** Lekhini never proxies or logs your prompts or screenshots.
- **XSS-safe Markdown:** All AI responses rendered in [`ChatPanel.tsx`](../src/renderer/toolbar/ChatPanel.tsx) are sanitized with **DOMPurify** (`<script>`, `<iframe>`, `onerror`, and `javascript:` links are stripped), and clicked `https://` links are validated before opening in your system browser.
- **Strict renderer isolation:** All renderer windows run with `sandbox: true`, `contextIsolation: true`, and production CSP `connect-src 'none'` — all LLM network traffic stays strictly in the main process.
