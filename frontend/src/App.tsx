import { useEffect, useState } from 'react';
import { Ear, EarOff, ListChecks, MessageSquare, Moon, PictureInPicture2, Settings, Sun, Workflow } from 'lucide-react';
import { ChatPanel } from './components/ChatPanel';
import { CompanionOverlay } from './components/CompanionOverlay';
import { LogsPanel } from './components/LogsPanel';
import { RoutinesPanel } from './components/RoutinesPanel';
import { SettingsPanel } from './components/SettingsPanel';
import type { WakeConfig } from './types';

type Tab = 'chat' | 'routines' | 'logs' | 'settings';
type Theme = 'dark' | 'light';

function MadeleineLogo() {
  const [fallback, setFallback] = useState(false);
  if (!fallback) {
    return (
      <img
        src="./madeleine-logo.png"
        alt="Madeleine Logo"
        className="brand-logo-img"
        onError={() => setFallback(true)}
      />
    );
  }
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect width="36" height="36" rx="10" fill="#000000" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx="18" cy="18" r="11" stroke="#ffffff" strokeWidth="1.5" />
      <path d="M13 21c1.5 2 8.5 2 10 0" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

const TAB_TITLES: Record<Tab, string> = {
  chat: 'Chat & Voice — Madeleine',
  routines: 'Routines — Madeleine',
  logs: 'Execution Logs — Madeleine',
  settings: 'Settings — Madeleine',
};

export function App() {
  const isOverlayMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mode') === 'overlay';

  const [tab, setTab] = useState<Tab>('chat');
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('madeleine-theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [wakeConfig, setWakeConfig] = useState<WakeConfig | null>(null);
  const [editingWake, setEditingWake] = useState(false);
  const [wakeInput, setWakeInput] = useState('yo madeleine');

  useEffect(() => {
    if (!isOverlayMode) {
      document.title = TAB_TITLES[tab];
    }
  }, [tab, isOverlayMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('madeleine-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!window.electronAPI || isOverlayMode) return;
    void window.electronAPI.getWakeConfig().then((cfg) => {
      setWakeConfig(cfg);
      setWakeInput(cfg.wakePhrase);
    });
    const unsub = window.electronAPI.onWakeTriggered(() => {
      setTab('chat');
    });
    return unsub;
  }, [isOverlayMode]);

  if (isOverlayMode) {
    return <CompanionOverlay />;
  }

  const toggleWake = async () => {
    if (!window.electronAPI || !wakeConfig) return;
    const updated = await window.electronAPI.setWakeConfig({ enabled: !wakeConfig.enabled });
    setWakeConfig(updated);
  };

  const saveWakePhrase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.electronAPI || !wakeInput.trim()) return;
    const updated = await window.electronAPI.setWakeConfig({ wakePhrase: wakeInput.trim() });
    setWakeConfig(updated);
    setEditingWake(false);
  };

  const cancelWakeEdit = () => {
    setWakeInput(wakeConfig?.wakePhrase ?? 'yo madeleine');
    setEditingWake(false);
  };

  return (
    <div className={`app-shell ${tab === 'chat' ? 'chat-mode' : ''}`}>
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <header className="topbar">
        <div className="brand">
          <MadeleineLogo />
          <div className="brand-text">
            <h1 className="brand-title">Madeleine</h1>
            <span className="brand-sub">Virtual Caretaker</span>
          </div>
        </div>

        <div className="topbar-right">
          {wakeConfig && (
            <div className="wake-controls">
              <button
                type="button"
                className={`pill-toggle ${wakeConfig.enabled ? 'on' : ''}`}
                onClick={toggleWake}
                aria-pressed={wakeConfig.enabled}
                aria-label={wakeConfig.enabled ? `Wake listener active: ${wakeConfig.wakePhrase}` : 'Wake listener off'}
              >
                {wakeConfig.enabled && <span className="wake-live-dot" aria-hidden="true" />}
                {wakeConfig.enabled ? <Ear size={14} aria-hidden="true" /> : <EarOff size={14} aria-hidden="true" />}
                <span className="wake-label-desktop">
                  {wakeConfig.enabled ? `Wake: "${wakeConfig.wakePhrase}"` : 'Wake Off'}
                </span>
                <span className="wake-label-mobile">
                  {wakeConfig.enabled ? 'Wake' : 'Off'}
                </span>
              </button>
              {!editingWake ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm wake-edit-btn"
                  onClick={() => setEditingWake(true)}
                >
                  Edit Phrase
                </button>
              ) : (
                <form className="row-inline" onSubmit={saveWakePhrase}>
                  <input
                    type="text"
                    value={wakeInput}
                    aria-label="Wake phrase"
                    onChange={(e) => setWakeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') cancelWakeEdit();
                    }}
                    className="wake-phrase-input"
                  />
                  <button type="submit" className="btn btn-primary btn-sm">
                    Save
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={cancelWakeEdit}
                  >
                    Cancel
                  </button>
                </form>
              )}
            </div>
          )}

          <nav className="nav-tabs" aria-label="Primary" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'chat'}
              className={`nav-tab ${tab === 'chat' ? 'active' : ''}`}
              onClick={() => setTab('chat')}
            >
              <MessageSquare size={15} aria-hidden="true" />
              <span>Chat &amp; Voice</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'routines'}
              className={`nav-tab ${tab === 'routines' ? 'active' : ''}`}
              onClick={() => setTab('routines')}
            >
              <Workflow size={15} aria-hidden="true" />
              <span>Routines</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'logs'}
              className={`nav-tab ${tab === 'logs' ? 'active' : ''}`}
              onClick={() => setTab('logs')}
            >
              <ListChecks size={15} aria-hidden="true" />
              <span>Logs</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'settings'}
              className={`nav-tab ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
            >
              <Settings size={15} aria-hidden="true" />
              <span>Settings</span>
            </button>
          </nav>

          {window.electronAPI?.showOverlay && (
            <button
              type="button"
              className="icon-btn theme-btn"
              onClick={() => void window.electronAPI?.showOverlay?.()}
              aria-label="Open Mini Companion overlay"
              title="Open Mini Companion overlay"
            >
              <PictureInPicture2 size={15} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            className="icon-btn theme-btn"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <main id="main-content" className="main-content" tabIndex={-1}>
        {tab === 'chat' && <ChatPanel />}
        {tab === 'routines' && <RoutinesPanel />}
        {tab === 'logs' && <LogsPanel />}
        {tab === 'settings' && <SettingsPanel />}
      </main>

      <nav className="mobile-bottom-nav" aria-label="Mobile" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'chat'}
          className={`mobile-nav-btn ${tab === 'chat' ? 'active' : ''}`}
          onClick={() => setTab('chat')}
        >
          <MessageSquare size={18} aria-hidden="true" />
          <span>Chat</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'routines'}
          className={`mobile-nav-btn ${tab === 'routines' ? 'active' : ''}`}
          onClick={() => setTab('routines')}
        >
          <Workflow size={18} aria-hidden="true" />
          <span>Routines</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'logs'}
          className={`mobile-nav-btn ${tab === 'logs' ? 'active' : ''}`}
          onClick={() => setTab('logs')}
        >
          <ListChecks size={18} aria-hidden="true" />
          <span>Logs</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'settings'}
          className={`mobile-nav-btn ${tab === 'settings' ? 'active' : ''}`}
          onClick={() => setTab('settings')}
        >
          <Settings size={18} aria-hidden="true" />
          <span>Settings</span>
        </button>
      </nav>
    </div>
  );
}

export default App;
