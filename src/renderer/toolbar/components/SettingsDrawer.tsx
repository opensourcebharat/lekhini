import { createSignal, For, Match, Show, Switch } from 'solid-js';
import { PROFILES, PROFILE_ORDER } from '../../../shared/profiles';
import type {
  CustomProviderConfig,
  Orientation,
  PlatformCapabilities,
  ProfileId,
  ProviderId,
  Theme,
  UpdateStatus,
} from '../../../shared/types';
import { Icons, Logo } from '../icons';
import { AiSettingsTab } from './AiSettingsTab';

type TabId = 'general' | 'ai' | 'updates' | 'about';

const TEXT_FONTS: { label: string; value: string }[] = [
  { label: 'System UI', value: 'system-ui, -apple-system, sans-serif' },
  { label: 'Sans', value: 'Helvetica, Arial, sans-serif' },
  { label: 'Serif', value: "Georgia, 'Times New Roman', serif" },
  { label: 'Mono', value: "ui-monospace, Menlo, Consolas, monospace" },
];

interface Props {
  initialTab?: TabId;
  orientation: Orientation;
  theme: Theme;
  profile: ProfileId;
  saveDir: string | null;
  alwaysAskSavePath: boolean;
  defaultTextFont: string;
  autoUpdate: boolean;
  aiActiveProvider: ProviderId | null;
  aiActiveModel: string | null;
  aiProfilePrompts: Partial<Record<ProfileId, string>>;
  aiCustomProvider: CustomProviderConfig | null;
  aiGoogleOAuthClientId: string | null;
  capabilities: PlatformCapabilities;
  appInfo: { name: string; version: string; packaged: boolean };
  updateStatus: UpdateStatus;
  onClose: () => void;
}

export function SettingsDrawer(props: Props) {
  const [tab, setTab] = createSignal<TabId>(props.initialTab ?? 'general');

  const pickSaveDir = async () => {
    const dir = await window.pen.settings.pickSaveDir();
    if (dir) void window.pen.hub.update({ saveDir: dir });
  };

  return (
    <div class="drawer-panel settings-drawer">
      <div class="drawer-header">
        <span class="drawer-title">Settings</span>
        <button class="winctl" onClick={props.onClose} title="Close settings">
          {Icons.close()}
        </button>
      </div>

      <div class="drawer-tabs" role="tablist">
        <button
          class={`drawer-tab ${tab() === 'general' ? 'active' : ''}`}
          onClick={() => setTab('general')}
        >
          General
        </button>
        <button
          class={`drawer-tab ${tab() === 'ai' ? 'active' : ''}`}
          onClick={() => setTab('ai')}
        >
          ✦ AI
        </button>
        <button
          class={`drawer-tab ${tab() === 'updates' ? 'active' : ''}`}
          onClick={() => setTab('updates')}
        >
          Updates
        </button>
        <button
          class={`drawer-tab ${tab() === 'about' ? 'active' : ''}`}
          onClick={() => setTab('about')}
        >
          About
        </button>
      </div>

      <div class="drawer-body scroll-area">
        <Switch>
          <Match when={tab() === 'general'}>
            <div class="settings-section-stack">
              <div class="field-group">
                <label class="field-label">Appearance</label>
                <div class="segmented">
                  {(['system', 'light', 'dark'] as Theme[]).map((t) => (
                    <button
                      type="button"
                      class={`seg-btn ${props.theme === t ? 'active' : ''}`}
                      onClick={() => void window.pen.hub.update({ theme: t })}
                    >
                      {t === 'system' ? Icons.system() : t === 'light' ? Icons.sun() : Icons.moon()}
                      <span>{t[0].toUpperCase() + t.slice(1)}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div class="field-group">
                <label class="field-label">Toolbar Orientation</label>
                <div class="segmented">
                  <button
                    type="button"
                    class={`seg-btn ${props.orientation === 'v' ? 'active' : ''}`}
                    onClick={() => void window.pen.hub.update({ orientation: 'v' })}
                  >
                    Vertical
                  </button>
                  <button
                    type="button"
                    class={`seg-btn ${props.orientation === 'h' ? 'active' : ''}`}
                    onClick={() => void window.pen.hub.update({ orientation: 'h' })}
                  >
                    Horizontal
                  </button>
                </div>
                <p class="helper-note">
                  Drag the bar near any monitor edge to snap automatically across screens.
                </p>
              </div>

              <div class="field-group">
                <label class="field-label">Workspace Profile</label>
                <div class="profile-list">
                  <For each={PROFILE_ORDER}>
                    {(pid) => (
                      <button
                        type="button"
                        class={`profile-option ${props.profile === pid ? 'active' : ''}`}
                        onClick={() => void window.pen.hub.update({ profile: pid })}
                      >
                        <strong>{PROFILES[pid].label}</strong>
                        <span>{PROFILES[pid].description}</span>
                      </button>
                    )}
                  </For>
                </div>
              </div>

              <div class="field-group">
                <label class="field-label">Default Text Font</label>
                <select
                  class="select-input"
                  value={props.defaultTextFont}
                  onChange={(e) =>
                    void window.pen.hub.update({
                      defaultTextFont: (e.currentTarget as HTMLSelectElement).value,
                    })
                  }
                >
                  <For each={TEXT_FONTS}>
                    {(f) => <option value={f.value}>{f.label}</option>}
                  </For>
                </select>
              </div>

              <div class="field-group">
                <label class="field-label">Screenshot Folder</label>
                <div class="btn-row">
                  <span class="path-pill" title={props.saveDir ?? 'Ask on first save'}>
                    {props.saveDir ?? 'Ask on first save'}
                  </span>
                  <button type="button" class="btn-secondary" onClick={() => void pickSaveDir()}>
                    Change…
                  </button>
                </div>
                <label class="checkbox-row">
                  <input
                    type="checkbox"
                    checked={props.alwaysAskSavePath}
                    onChange={(e) =>
                      void window.pen.hub.update({
                        alwaysAskSavePath: (e.currentTarget as HTMLInputElement).checked,
                      })
                    }
                  />
                  <span>Always ask where to save</span>
                </label>
              </div>

              <Show when={props.capabilities.isWayland}>
                <div class="notice-banner">
                  Linux Wayland detected: screen capture is mediated by your desktop portal, and
                  global hotkeys may require compositor shortcut bindings.
                </div>
              </Show>
            </div>
          </Match>

          <Match when={tab() === 'ai'}>
            <AiSettingsTab
              activeProvider={props.aiActiveProvider}
              activeModel={props.aiActiveModel}
              profile={props.profile}
              profilePrompts={props.aiProfilePrompts}
              customProvider={props.aiCustomProvider}
              googleOAuthClientId={props.aiGoogleOAuthClientId}
              encryptionAvailable={props.capabilities.encryptionAvailable}
            />
          </Match>

          <Match when={tab() === 'updates'}>
            <div class="settings-section-stack">
              <div class="config-card">
                <div class="field-row-between">
                  <strong>Version {props.appInfo.version}</strong>
                  <span class="status-tag">{props.updateStatus.state}</span>
                </div>
                <Show when={props.updateStatus.message}>
                  <p class="helper-note">{props.updateStatus.message}</p>
                </Show>
                <Show when={props.updateStatus.state === 'downloading'}>
                  <p class="helper-note">Downloading update… {props.updateStatus.percent ?? 0}%</p>
                </Show>
                <label class="checkbox-row">
                  <input
                    type="checkbox"
                    checked={props.autoUpdate}
                    onChange={(e) =>
                      void window.pen.hub.update({
                        autoUpdate: (e.currentTarget as HTMLInputElement).checked,
                      })
                    }
                  />
                  <span>Download updates automatically</span>
                </label>
                <div class="btn-row">
                  <button
                    type="button"
                    class="btn-secondary"
                    onClick={() => void window.pen.updater.check()}
                  >
                    Check now
                  </button>
                  <Show when={props.updateStatus.state === 'downloaded'}>
                    <button
                      type="button"
                      class="btn-primary"
                      onClick={() => void window.pen.updater.install()}
                    >
                      Restart to update
                    </button>
                  </Show>
                  <button
                    type="button"
                    class="link-btn"
                    onClick={() => void window.pen.updater.openReleases()}
                  >
                    Releases {Icons.external()}
                  </button>
                </div>
              </div>
            </div>
          </Match>

          <Match when={tab() === 'about'}>
            <div class="about-card">
              <Logo />
              <h3>{props.appInfo.name}</h3>
              <p class="helper-note">v{props.appInfo.version} · Open Source Bharat</p>
              <p class="about-copy">
                Cross-platform low-latency screen annotation overlay with BYO-LLM visual AI.
                Right-click while drawing to open the Radial Quick Wheel.
              </p>
              <div class="shortcut-grid">
                <div><kbd>⌘⇧D</kbd> Toggle Draw Mode</div>
                <div><kbd>Right-Click</kbd> Radial Wheel</div>
                <div><kbd>C</kbd> Snip &amp; Ask AI</div>
                <div><kbd>Z</kbd> Laser Pointer</div>
                <div><kbd>⌘Z</kbd> Undo / <kbd>⌘⇧Z</kbd> Redo</div>
                <div><kbd>Esc</kbd> Exit Draw Mode</div>
              </div>
              <button
                type="button"
                class="link-btn"
                onClick={() =>
                  void window.pen.shell.openExternal('https://github.com/opensourcebharat/lekhini')
                }
              >
                github.com/opensourcebharat/lekhini {Icons.external()}
              </button>
            </div>
          </Match>
        </Switch>
      </div>
    </div>
  );
}
