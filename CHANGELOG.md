# Changelog

All notable changes to Lekhini are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.0.2] — 2027-01-02

### Fixed
- Set `linux.executableName` and Linux `.deb` packaging metadata (`author.email`, `deb.packageName`, `deb.artifactName`) for AppImage and `.deb` builds.
- Switched GitHub Actions macOS runner to `macos-15-intel` to avoid macOS arm64 runner pool starvation.

## [2.0.0] — 2027-01-02

> **Note:** `v2.0.0` is now the **latest supported version**. All older versions (`1.x` and earlier) are **deprecated** and no longer maintained.

### Breaking changes & Deprecations
- **Deprecated `1.x` line** — `2.x` is the sole actively supported release line (see [SECURITY.md](./SECURITY.md)).
- **Removed Ollama / local-RAG runtime completely** — replaced with a 100% Bring-Your-Own-LLM (BYO-LLM) architecture using OAuth 2.0 PKCE or API keys stored in the OS keychain (`safeStorage`).

### Rendering & Input Engine (new)
- **Low-latency 3-layer canvas architecture** (`CommittedLayer`, `LiveLayer`, `HudLayer`) with native DPR scaling.
- `WeakMap`-backed `ItemCache` for `Path2D` outlines and tight-cropped offscreen pencil grain bitmaps.
- Incremental `LiveLayer` drawing with dirty-rect clearing, `pointerrawupdate` + coalesced/predicted pointer events, **1€ (One-Euro) adaptive input filter**, and hardware stylus pressure support.
- Dedicated `HudLayer` for selection handles, snip marching-ants, and a glowing fading **Laser Pointer (`Z`)**.

### UI & Multi-Screen Positioning (new)
- Translucent floating glassmorphic toolbar with **System / Light / Dark** themes and **`lucide-solid`** icons.
- Display-relative anchor positioning with **magnetic edge snapping**, automatic compact density on smaller/scaled displays, and inward-opening flyouts/drawers.
- **On-Cursor Radial Quick Wheel** — right-click in draw mode to switch tools and colors instantly.

### BYO-LLM Auth & Visual Canvas Agent (new)
- **OAuth 2.0 PKCE** loopback sign-in for **OpenRouter** and **Google Gemini**, plus **BYO API Keys** for **Gemini**, **OpenAI**, **Anthropic**, **DeepSeek**, **Sarvam AI**, and **Custom OpenAI-Compatible** endpoints.
- Tool-calling **Visual Canvas Agent** (`draw_annotations`, `extract_to_clipboard`, `clear_ai_annotations`) that draws numbered callouts, highlights, arrows, and chart levels directly onto the live overlay (with 1-click Undo) and extracts clean code/tables/LaTeX to clipboard. See [docs/AI.md](./docs/AI.md).

### Security & Platform Compliance
- Upgraded to **Electron 45+**, **SolidJS 1.9.21**, and **`@google/genai`** with 0 high/critical production vulnerabilities (`npm run audit:check`).
- Enforced `sandbox: true`, `contextIsolation: true`, strict production CSP (`connect-src 'none'`), DOMPurify Markdown sanitization, IPC sender/path allowlisting, hardened macOS entitlements, and Vitest automated test suite.
- Upgraded GitHub Actions CI & Release workflows to `actions/checkout@v6`, `actions/setup-node@v6`, and `actions/setup-python@v6` (SHA-256 repository and Node.js 24 support).

## [1.2.0] — 2026-07-08

### Toolbar redesign (new)
- **Epic Pen-style toolbar** — clean, light-first single-column bar
  (single-row in horizontal mode) with large flat buttons and one vivid
  accent marking the active tool. Dark theme kept as a variant.
- **Tool groups** — draw (pencil / pen / highlighter) and shapes (line /
  trendline / arrow / rectangle / ellipse / fibonacci) collapse behind
  corner-triangle buttons showing your last-used tool (remembered across
  restarts). Click the icon to use it; click the corner, re-click, or
  long-press to open the group's submenu.
- **Submenus open in their own floating card** beside the bar — the
  toolbar itself never moves or resizes, and the card never steals
  focus from the app you're annotating.
- **Color cluster** — a current-color dot opens the palette + thickness
  card; six quick swatches stay pinned on the bar.
- **Simpler chrome** — an eye button toggles drawing on/off, native
  tooltips replace the footer hint strip, saves confirm via a small
  click-to-reveal toast, and the settings gear is pinned at the end.

### Fixed
- Shapes (line / trendline / arrow / ellipse) no longer inherit the fat
  draw-tool widths — they keep their own thin stroke width (default
  2px) with a matching preset scale.
- First click on the toolbar or a submenu now always registers (macOS
  no longer swallows it for window activation).

## [1.1.1] — 2026-07-08

### Fixed
- **Linux/Wayland capture** — screenshots on multi-monitor Wayland could
  grab the wrong display (`display_id` is empty under the PipeWire
  portal); capture now falls back to positional display matching.
- Capture failures on Windows/Linux now surface an error message instead
  of failing silently (the permission panel only exists on macOS).
- Overlay and toolbar re-assert always-on-top on Windows/Linux, where
  the macOS-only `screen-saver` window level doesn't apply and other
  topmost windows could cover them.
- Saved-path hint now shortens Windows home folders (`C:\Users\…`) too.

### Changed
- Keyboard-shortcut hints adapt to the platform — `Ctrl+Z`, `Ctrl+Enter`
  etc. on Windows/Linux instead of hardcoded macOS glyphs (`⌘⇧Z`).
- Native-looking fonts on every OS (system-ui first: SF Pro / Segoe UI /
  Ubuntu…), with a matching cross-platform monospace stack.
- Settings and chat panels use thin, theme-tinted scrollbars.
- Hairline borders rounded to whole pixels so they survive 125%/150%
  display scaling on Windows.
- AI chat answers, saved file paths, and error messages are now
  selectable/copyable.

### Accessibility (new)
- Keyboard focus rings on all toolbar controls (`:focus-visible`).
- Color swatches are real buttons, keyboard-reachable with ARIA labels;
  icon-only buttons gained ARIA labels.
- `prefers-reduced-motion` disables pulse animations and transitions.

## [1.1.0] — 2026-05-29

### AI (new)
- **Ask AI on a snip** — capture a region and get it *solved/answered*
  (math, code, questions, errors), not just described. A dockable chat
  panel streams the response.
- **Local-first routing** — on-device models via [Ollama](https://ollama.com)
  with a first-run setup wizard; optional cloud providers as fallback.
- **Providers**: Ollama (local), Anthropic Claude, OpenAI, Google Gemini,
  DeepSeek (text), and Sarvam AI (Indic-strong Vision OCR → LLM solve).
- **Autocorrect** for typed text and recognized handwriting (per-kind
  toggles), **handwriting recognition** (drawn ink → text via a vision
  model), and **trader chart analysis** from drawn levels.
- **On-device learning (RAG)** — accepted corrections are remembered
  locally to personalize suggestions; nothing leaves the machine.
- **Per-profile** system prompts and model overrides in Settings → AI.
- Follow-up questions retain full conversation context (image/OCR carried
  across turns) until a new snip starts a fresh conversation.

### Auto-update (new)
- Background auto-update from GitHub Releases via `electron-updater`:
  downloads in the background and applies on quit. Settings → Updates adds
  an automatic-updates toggle, a manual check, and restart-to-update.
  (macOS auto-update activates once the build is signed + notarized.)

### Build & release (new)
- Tag-driven release automation: `npm run release[:minor|:major]` bumps
  the version, rolls the changelog, commits, tags, and pushes.
- GitHub Actions builds macOS / Windows / Linux on a `v*` tag and
  publishes installers + update manifests to GitHub Releases.
- macOS builds now also emit a `.zip` (for Squirrel.Mac auto-update).

## [1.0.0] — 2026-05-20

Initial open-source release of Lekhini, by
[Open Source Bharat](https://opensourcebharat.org). MIT licensed.
Made in India.

### Drawing tools
- Pencil — graphite-textured stroke with hard tip, uniform width, pressure-free.
  Graphite color is the tool's identity; changing color auto-promotes to pen.
- Pen — clean inked stroke with pressure-driven thinning and soft tapers.
- Highlighter — flat-width marker with multiply blend.
- Eraser — width-aware ring cursor, size persists per-tool.
- Shapes — H/V line, trendline (Shift snap to common angles), Fibonacci
  retracement, rectangle, ellipse, arrow, text.
- Hand tool — select, move, and edit committed strokes/shapes.
- Snip — region capture with annotations baked into the saved PNG.

### Toolbar
- Vertical (default) and horizontal layouts. Layout choice persists.
- Tool-aware dynamic cursors (pencil, pen, highlighter, eraser ring).
- Per-tool thickness memory; inline thickness popup with 4 preset chips.
- Status dot indicator (green = drawing, red = idle), click to toggle.
- Profile selector: General, Teacher, Trader.
- Theme: dark / light. Settings panel with profile + appearance options.
- Dynamic window sizing — toolbar shrinks/grows to its content.
- Collapse icon to minimize toolbar to a single pill.

### Engine
- Transparent always-on-top overlay with one BrowserWindow per display.
- Click-through by default; toggles to drawing surface via `⌘⇧D`.
- `perfect-freehand` strokes with input pre-smoothing tuned per tool.
- Two-canvas rendering (committed + live) for sub-frame stroke updates.
- Snapshot-based undo/redo (capped at 100 entries).

### Persistence
- Orientation, theme, profile, active tool, color, and per-tool widths
  persist across restarts via `electron-store` with schema-tolerant
  hydration (older installs auto-migrate).

### Platform
- macOS (signed/notarized .dmg via electron-builder).
- Windows and Linux build targets are wired but unsigned.

[Unreleased]: https://github.com/opensourcebharat/lekhini/compare/v2.0.2...HEAD
[2.0.2]: https://github.com/opensourcebharat/lekhini/releases/tag/v2.0.2
[2.0.0]: https://github.com/opensourcebharat/lekhini/releases/tag/v2.0.0
[1.2.0]: https://github.com/opensourcebharat/lekhini/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/opensourcebharat/lekhini/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/opensourcebharat/lekhini/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/opensourcebharat/lekhini/releases/tag/v1.0.0
