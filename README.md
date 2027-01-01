<p align="center">
  <img src="./build/icon.png" alt="Lekhini" width="128" height="128" />
</p>

<h1 align="center">Lekhini v2.0</h1>

> लेखनी — Sanskrit for *"pen"*. A modern, ultra-responsive, open-source on-screen annotation overlay with BYO-LLM visual agentic AI for macOS, Windows, and Linux. A project of [Open Source Bharat](https://opensourcebharat.org).

> [!IMPORTANT]
> **Version Support:** **Lekhini `v2.0` (`2.x`)** is the latest supported version. All older versions (**`1.x` and earlier**) are **deprecated** and no longer receive updates or security fixes. See [SECURITY.md](./SECURITY.md) and [CHANGELOG.md](./CHANGELOG.md).

---

## What's New in v2.0

- **Low-Latency 3-Layer Rendering & Input Engine:**
  - Native DPR scaling (eliminating forced 2× VRAM bloat on 4K displays).
  - `WeakMap` `ItemCache` caching `Path2D` outlines and tight-cropped offscreen pencil grain bitmaps.
  - Incremental `LiveLayer` drawing with dirty-rect clearing, `pointerrawupdate` + coalesced/predicted events, **1€ (One-Euro) adaptive input filter**, and true hardware stylus pressure support.
  - Dedicated `HudLayer` for selection handles, snip marching-ants, and a glowing fading **Laser Pointer (`Z`)**.
- **Floating Glass Pill, Lucide Icons & Multi-Screen Positioning:**
  - Translucent glassmorphic UI with **System / Light / Dark** themes and crisp **`lucide-solid`** icons.
  - Display-relative anchor positioning with **magnetic edge snapping**, automatic compact density on smaller/scaled laptop displays, and inward-opening flyouts/drawers.
  - **On-Cursor Radial Quick Wheel** — right-click while drawing to switch tools and colors instantly without moving the pointer to the toolbar.
- **BYO-LLM Auth & Visual Canvas Agent (Zero Local LLM):**
  - Removed Ollama/local-RAG completely. Connect your own LLM via **OAuth 2.0 PKCE** (**OpenRouter** 1-click sign-in + **Google Gemini** Desktop OAuth) or **BYO API Keys** (**Gemini**, **OpenAI**, **Anthropic**, **DeepSeek**, **Sarvam AI**, and **Custom OpenAI-Compatible** endpoints).
  - Tool-calling **Visual Canvas Agent** draws numbered callouts, highlights, arrows, and chart levels directly onto your live screen overlay (1-click Undo) and extracts clean code/tables/LaTeX straight to clipboard. See [docs/AI.md](./docs/AI.md).
- **Hardened Security & OS Compliance (macOS, Windows, Linux):**
  - Upgraded to **Electron 45+**, **SolidJS 1.9.21**, **`@google/genai`**, and **0 production vulnerabilities** in `npm audit --omit=dev`.
  - Enforced `sandbox: true`, strict CSP (`connect-src 'none'` in production), DOMPurify Markdown sanitization, IPC sender/path allowlisting, cleaned macOS entitlements, and Linux Wayland/X11 + `.deb`/AppImage support.

---

## Tech Stack

- **Electron 45+** — transparent per-display always-on-top overlays, click-through forwarding, `safeStorage` keychain, async `ClipboardItem`, screen capture
- **SolidJS 1.9** + **Lucide Solid** + **Zustand 5** + **`perfect-freehand`** + **DOMPurify**
- **TypeScript 5.7** + **Vite 6** + **Vitest** automated test suite
- **`electron-builder` 26** (`.dmg`/`.zip` macOS, `nsis` Windows, `AppImage`/`.deb` Linux) + **`electron-updater`**

---

## Running Locally & Testing

```bash
npm install
npm run dev          # Vite + Electron with HMR
npm run typecheck    # TypeScript strict check
npm test             # Run Vitest automated test suite
npm run audit:check  # Verify 0 high/critical production vulnerabilities
npm run build:unpacked
```

---

## Shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘⇧D` / `Ctrl+Shift+D` | Toggle Draw Mode (click-through on/off) |
| `Right-Click` (in draw mode) | Open on-cursor Radial Quick Wheel |
| `Q` / `P` / `H` / `Z` | Pencil / Pen / Highlighter / Laser Pointer |
| `E` / `M` / `X` / `C` | Eraser / Select-Move / Text / Snip & AI |
| `L` / `T` / `A` / `R` / `O` / `F` | Line / Trendline (`Shift`-snap) / Arrow / Rect / Ellipse / Fib |
| `⌘Z` / `⌘⇧Z` / `⌘⇧C` / `⌘⇧S` | Undo / Redo / Clear display / Screenshot |
| `Esc` | Dismiss snip / exit Draw Mode |

---

## License

MIT — see [LICENSE](./LICENSE). Made in India · Open Source Bharat.
