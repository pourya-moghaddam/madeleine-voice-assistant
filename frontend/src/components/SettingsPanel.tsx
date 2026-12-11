import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Cloud,
  Cpu,
  Download,
  Globe,
  Heart,
  ImagePlus,
  Mic,
  Plus,
  Save,
  Search,
  Shield,
  Square,
  Terminal,
  Trash2,
  Upload,
  Users,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import {
  buildCharacterConfig,
  getAllCharacterPresets,
  getCharacterPreset,
  imageUrlToDataUrl,
  PIPER_VOICE_OPTIONS,
  publishActiveCharacter,
  resizeImageToPortraitDataUrl,
  resolveActiveCharacter,
} from '../avatars';
import type { AssistantSettings, CharacterConfig, CharacterPack, UserMemory } from '../types';
import { startWavRecording, type WavRecordingSession } from '../utils/wavRecorder';

type SettingsTab = 'characters' | 'memory' | 'llm';

export function SettingsPanel() {
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('characters');
  const [memories, setMemories] = useState<UserMemory[]>([]);
  const [memoryInput, setMemoryInput] = useState('');
  const [memoryCategory, setMemoryCategory] = useState<'fact' | 'preference' | 'workflow' | 'relationship'>('fact');
  const [memorySearch, setMemorySearch] = useState('');
  const [memoryCharacterFilter, setMemoryCharacterFilter] = useState<string>('ALL');
  const [settings, setSettings] = useState<AssistantSettings>({
    activeProvider: 'GEMINI',
    geminiApiKey: '',
    geminiModel: 'gemini-3.5-flash-lite',
    ollamaBaseUrl: 'http://localhost:11434',
    ollamaModel: 'qwen2.5:7b',
    groqApiKey: '',
    groqModel: 'llama-3.3-70b-versatile',
    openrouterApiKey: '',
    openrouterModel: 'openrouter/free',
    opencodeApiKey: '',
    opencodeModel: 'big-pickle',
    ttsEnabled: true,
    ttsEngine: 'PIPER',
    ttsVoice: 'en_US-amy-medium',
    customVoice: '',
    ttsSpeed: 1.0,
    activeCharacterId: 'amy',
    language: 'auto',
    characterConfigs: {},
  });
  const [saving, setSaving] = useState(false);
  const [testingVoice, setTestingVoice] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [customVoices, setCustomVoices] = useState<string[]>([]);
  const [newVoiceName, setNewVoiceName] = useState('');
  const [newVoiceFile, setNewVoiceFile] = useState<File | null>(null);
  const [uploadingVoice, setUploadingVoice] = useState(false);

  // In-browser voice cloning recorder
  const [recordingSample, setRecordingSample] = useState(false);
  const [sampleSeconds, setSampleSeconds] = useState(0);
  const sampleSessionRef = useRef<WavRecordingSession | null>(null);
  const sampleTimerRef = useRef<number | null>(null);

  // Mouth calibration preview
  const [editingCharOpen, setEditingCharOpen] = useState(false);
  const [calibratingMouth, setCalibratingMouth] = useState(false);
  const [previewMouthOpen, setPreviewMouthOpen] = useState(false);
  const packInputRef = useRef<HTMLInputElement | null>(null);
  const portraitInputRef = useRef<HTMLInputElement | null>(null);

  const [ttsVolume, setTtsVolume] = useState<number>(() => {
    const raw = localStorage.getItem('madeleine-tts-volume');
    if (raw === null) return 0.85;
    const saved = Number(raw);
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
  });

  const loadCustomVoices = async () => {
    try {
      setCustomVoices(await api.listCustomVoices());
    } catch {
      // OpenVoice container may still be initializing
    }
  };

  const loadMemories = async () => {
    try {
      setMemories(await api.listMemories());
    } catch {
      // Ignore if backend unavailable
    }
  };

  const handleAddMemory = async () => {
    const trimmed = memoryInput.trim();
    if (!trimmed) return;
    const targetCharId =
      memoryCharacterFilter !== 'ALL' && memoryCharacterFilter !== 'GLOBAL'
        ? memoryCharacterFilter
        : null;
    try {
      await api.createMemory(trimmed, memoryCategory, targetCharId);
      setMemoryInput('');
      setStatus('Memory saved.');
      await loadMemories();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to save memory');
    }
  };

  const handleDeleteMemory = async (id: string) => {
    try {
      await api.deleteMemory(id);
      setMemories((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to delete memory');
    }
  };

  const handleClearMemories = async () => {
    try {
      await api.clearMemories();
      setMemories([]);
      setStatus('All memories cleared.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to clear memories');
    }
  };

  useEffect(() => {
    void api.getSettings().then((s) => {
      const merged: AssistantSettings = {
        ...s,
        groqApiKey: s.groqApiKey || '',
        groqModel: s.groqModel || 'llama-3.3-70b-versatile',
        openrouterApiKey: s.openrouterApiKey || '',
        openrouterModel: s.openrouterModel || 'openrouter/free',
        opencodeApiKey: s.opencodeApiKey || '',
        opencodeModel: s.opencodeModel || 'big-pickle',
        ttsEngine: s.ttsEngine || 'PIPER',
        ttsVoice: s.ttsVoice || 'en_US-amy-medium',
        customVoice: s.customVoice || '',
        ttsSpeed: s.ttsSpeed || 1.0,
        activeCharacterId: s.activeCharacterId || 'amy',
        characterConfigs: s.characterConfigs || {},
      };
      setSettings(merged);
      publishActiveCharacter(resolveActiveCharacter(merged));
    });
    void loadCustomVoices();
    void loadMemories();
  }, []);

  const allPresets = getAllCharacterPresets(settings.characterConfigs);
  const activeCharId = settings.activeCharacterId || 'amy';
  const activePreset = getCharacterPreset(activeCharId, settings.characterConfigs);
  const activeCharConfig = buildCharacterConfig(activePreset, settings.characterConfigs?.[activePreset.id]);

  const updateActiveCharacterConfig = (patch: Partial<CharacterConfig>) => {
    const nextCfg: CharacterConfig = { ...activeCharConfig, ...patch };
    const nextSettings: AssistantSettings = {
      ...settings,
      ttsEngine: nextCfg.ttsEngine,
      ttsVoice: nextCfg.piperVoice,
      customVoice: nextCfg.customVoice,
      ttsSpeed: nextCfg.ttsSpeed,
      characterConfigs: {
        ...(settings.characterConfigs || {}),
        [activePreset.id]: nextCfg,
      },
    };
    setSettings(nextSettings);
    publishActiveCharacter(resolveActiveCharacter(nextSettings));
  };

  const selectCharacter = async (charId: string, customConfigs?: Record<string, CharacterConfig>) => {
    setEditingCharOpen(true);
    const configs = customConfigs ?? settings.characterConfigs;
    const preset = getCharacterPreset(charId, configs);
    const cfg = buildCharacterConfig(preset, configs?.[preset.id]);
    const nextSettings: AssistantSettings = {
      ...settings,
      activeCharacterId: preset.id,
      ttsEngine: cfg.ttsEngine,
      ttsVoice: cfg.piperVoice,
      customVoice: cfg.customVoice,
      ttsSpeed: cfg.ttsSpeed,
      characterConfigs: {
        ...(configs || {}),
        [preset.id]: cfg,
      },
    };
    setSettings(nextSettings);
    publishActiveCharacter(resolveActiveCharacter(nextSettings));

    try {
      const saved = await api.updateSettings(nextSettings);
      setSettings(saved);
    } catch {
      // User can still click Save Settings manually
    }
  };

  const createCustomCharacter = async () => {
    const id = `custom-${Date.now().toString(36)}`;
    const newCfg: CharacterConfig = {
      name: 'New Persona',
      vibe: 'Custom Character',
      ttsEngine: 'PIPER',
      piperVoice: 'en_US-amy-medium',
      customVoice: '',
      ttsSpeed: 1.0,
      systemPrompt: '',
      avatarDataUrl: '',
      mouthTop: '45.0%',
      custom: true,
    };
    const nextConfigs = { ...(settings.characterConfigs || {}), [id]: newCfg };
    setCalibratingMouth(true);
    await selectCharacter(id, nextConfigs);
    setStatus('Created new custom character. Upload a portrait, set personality, and click Save Settings.');
  };

  const deleteCustomCharacter = async (id: string) => {
    const nextConfigs = { ...(settings.characterConfigs || {}) };
    delete nextConfigs[id];
    const nextActiveId = activeCharId === id ? 'amy' : activeCharId;
    const preset = getCharacterPreset(nextActiveId, nextConfigs);
    const cfg = buildCharacterConfig(preset, nextConfigs[preset.id]);
    const nextSettings: AssistantSettings = {
      ...settings,
      activeCharacterId: preset.id,
      ttsEngine: cfg.ttsEngine,
      ttsVoice: cfg.piperVoice,
      customVoice: cfg.customVoice,
      ttsSpeed: cfg.ttsSpeed,
      characterConfigs: nextConfigs,
    };
    setSettings(nextSettings);
    publishActiveCharacter(resolveActiveCharacter(nextSettings));
    try {
      const saved = await api.updateSettings(nextSettings);
      setSettings(saved);
    } catch {
      // Ignore transient error
    }
  };

  const handlePortraitUpload = async (file: File) => {
    try {
      const dataUrl = await resizeImageToPortraitDataUrl(file);
      updateActiveCharacterConfig({ avatarDataUrl: dataUrl });
      setCalibratingMouth(true);
      setStatus('Portrait updated. Click on the mouth in the calibrator below to align lip-sync.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to load portrait image');
    }
  };

  const handleExportPack = async () => {
    try {
      const portraitUrl = activeCharConfig.avatarDataUrl || activePreset.src;
      const avatarDataUrl = await imageUrlToDataUrl(portraitUrl);
      const pack: CharacterPack = {
        version: 1,
        id: activePreset.id,
        vibe: activeCharConfig.vibe || activePreset.vibe,
        mouthTop: activeCharConfig.mouthTop || activePreset.mouthTop,
        avatarDataUrl,
        config: {
          ...activeCharConfig,
          avatarDataUrl,
          mouthTop: activeCharConfig.mouthTop || activePreset.mouthTop,
          vibe: activeCharConfig.vibe || activePreset.vibe,
        },
      };
      const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(activeCharConfig.name || activePreset.id).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-pack.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus(`Exported "${activeCharConfig.name}" character pack.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to export character pack');
    }
  };

  const handleImportPack = async (file: File) => {
    try {
      const text = await file.text();
      const pack = JSON.parse(text) as CharacterPack;
      if (!pack || !pack.config || !pack.config.name) {
        throw new Error('Invalid character pack file');
      }
      const id = `pack-${Date.now().toString(36)}`;
      const importedCfg: CharacterConfig = {
        ...pack.config,
        avatarDataUrl: pack.avatarDataUrl || pack.config.avatarDataUrl || '',
        mouthTop: pack.mouthTop || pack.config.mouthTop || '45.0%',
        vibe: pack.vibe || pack.config.vibe || 'Imported Pack',
        custom: true,
      };
      const nextConfigs = { ...(settings.characterConfigs || {}), [id]: importedCfg };
      await selectCharacter(id, nextConfigs);
      setStatus(`Imported character "${importedCfg.name}".`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to import character pack');
    }
  };

  const updateVolume = (val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    setTtsVolume(clamped);
    localStorage.setItem('madeleine-tts-volume', String(clamped));
    window.dispatchEvent(new CustomEvent('madeleine-volume-change', { detail: clamped }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const updated = await api.updateSettings(settings);
      setSettings(updated);
      publishActiveCharacter(resolveActiveCharacter(updated));
      setStatus('Settings saved.');
      window.setTimeout(() => setStatus(null), 3000);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadVoice = async () => {
    if (!newVoiceName.trim() || !newVoiceFile) return;
    setUploadingVoice(true);
    setStatus(null);
    try {
      const res = await api.uploadCustomVoice(newVoiceName.trim(), newVoiceFile);
      await loadCustomVoices();
      updateActiveCharacterConfig({
        ttsEngine: 'OPENVOICE',
        customVoice: res.name,
      });
      setNewVoiceName('');
      setNewVoiceFile(null);
      setStatus(`Cloned voice "${res.name}" assigned to ${activeCharConfig.name}. Click Save Settings to persist.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Voice upload failed');
    } finally {
      setUploadingVoice(false);
    }
  };

  const toggleSampleRecording = async () => {
    if (recordingSample) {
      if (sampleTimerRef.current) {
        window.clearInterval(sampleTimerRef.current);
        sampleTimerRef.current = null;
      }
      setRecordingSample(false);
      const session = sampleSessionRef.current;
      sampleSessionRef.current = null;
      if (!session) return;

      const blob = await session.stop();
      const voiceName = (newVoiceName.trim() || `${activeCharConfig.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_voice`);
      const file = new File([blob], `${voiceName}.wav`, { type: 'audio/wav' });
      setUploadingVoice(true);
      setStatus('Cloning recorded voice sample...');
      try {
        const res = await api.uploadCustomVoice(voiceName, file);
        await loadCustomVoices();
        updateActiveCharacterConfig({
          ttsEngine: 'OPENVOICE',
          customVoice: res.name,
        });
        setNewVoiceName('');
        setStatus(`Recorded & cloned voice "${res.name}" assigned to ${activeCharConfig.name}.`);
      } catch (err) {
        setStatus(err instanceof Error ? err.message : 'Voice cloning failed');
      } finally {
        setUploadingVoice(false);
      }
      return;
    }

    try {
      const session = await startWavRecording();
      sampleSessionRef.current = session;
      setRecordingSample(true);
      setSampleSeconds(0);
      sampleTimerRef.current = window.setInterval(() => {
        setSampleSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setStatus(`Microphone error: ${err instanceof Error ? err.message : 'Permission denied'}`);
    }
  };

  const handleDeleteCustomVoice = async (name: string) => {
    await api.deleteCustomVoice(name);
    await loadCustomVoices();
    if (activeCharConfig.customVoice === name) {
      updateActiveCharacterConfig({ customVoice: '' });
    }
  };

  const handleTestVoice = async () => {
    setTestingVoice(true);
    setStatus(null);
    try {
      const voice =
        activeCharConfig.ttsEngine === 'OPENVOICE'
          ? activeCharConfig.customVoice
          : activeCharConfig.piperVoice;
      const blob = await api.synthesizeTts(
        `Hello! I am ${activeCharConfig.name}.`,
        voice,
        activeCharConfig.ttsSpeed,
        activeCharConfig.ttsEngine
      );
      if (!blob) {
        setStatus('Voice synthesis failed (check TTS service logs).');
        return;
      }
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = ttsVolume;
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Voice preview failed');
    } finally {
      setTestingVoice(false);
    }
  };

  const isPiperPreset = PIPER_VOICE_OPTIONS.some((v) => v.id === activeCharConfig.piperVoice);

  return (
    <section
      className={`card settings-shell ${
        settingsTab === 'characters' && editingCharOpen ? 'studio-expanded' : ''
      }`}
    >
      <div className="card-header">
        <div>
          <h2>Settings</h2>
          <p className="muted-sub">Customize your AI character, voice, and LLM provider</p>
        </div>
        <div className="nav-tabs" role="tablist" aria-label="Settings sections">
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'characters'}
            className={`nav-tab ${settingsTab === 'characters' ? 'active' : ''}`}
            onClick={() => setSettingsTab('characters')}
          >
            <Users size={14} aria-hidden="true" />
            <span>Characters &amp; Voice</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'memory'}
            className={`nav-tab ${settingsTab === 'memory' ? 'active' : ''}`}
            onClick={() => {
              setSettingsTab('memory');
              void loadMemories();
            }}
          >
            <Brain size={14} aria-hidden="true" />
            <span>Memory ({memories.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'llm'}
            className={`nav-tab ${settingsTab === 'llm' ? 'active' : ''}`}
            onClick={() => setSettingsTab('llm')}
          >
            <Cpu size={14} aria-hidden="true" />
            <span>LLM &amp; Provider</span>
          </button>
        </div>
      </div>

      {settingsTab === 'memory' ? (
        <div className="stack-form">
          <div className="settings-group">
            <div className="studio-header">
              <div>
                <h3>Long-Term User Memory</h3>
                <p className="muted-sub">
                  Facts and preferences remembered across chats. Characters learn these automatically or you can add them here.
                </p>
              </div>
              {memories.length > 0 && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void handleClearMemories()}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>Clear All</span>
                </button>
              )}
            </div>

            <div className="memory-add-row">
              <select
                value={memoryCategory}
                aria-label="Memory category"
                onChange={(e) =>
                  setMemoryCategory(e.target.value as 'fact' | 'preference' | 'workflow' | 'relationship')
                }
              >
                <option value="fact">Fact</option>
                <option value="preference">Preference</option>
                <option value="workflow">Workflow</option>
                <option value="relationship">Relationship</option>
              </select>
              <input
                type="text"
                value={memoryInput}
                aria-label="New memory content"
                onChange={(e) => setMemoryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddMemory();
                  }
                }}
                placeholder="e.g. I use VS Code and Firefox on workspace 2"
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleAddMemory()}
                disabled={!memoryInput.trim()}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            <div className="memory-filter-row">
              <div className="search-box" style={{ flex: 1 }}>
                <Search size={15} aria-hidden="true" />
                <input
                  type="text"
                  value={memorySearch}
                  aria-label="Search memories"
                  onChange={(e) => setMemorySearch(e.target.value)}
                  placeholder="Filter saved memories..."
                />
              </div>
              <select
                value={memoryCharacterFilter}
                aria-label="Filter memories by character"
                onChange={(e) => setMemoryCharacterFilter(e.target.value)}
              >
                <option value="ALL">All Characters</option>
                <option value="GLOBAL">Shared (All)</option>
                {allPresets.map((p) => {
                  const charName = settings.characterConfigs?.[p.id]?.name || p.defaultName;
                  return (
                    <option key={p.id} value={p.id}>
                      {charName}
                    </option>
                  );
                })}
              </select>
            </div>

            {memories.length === 0 ? (
              <div className="empty-state">
                No memories saved yet. Tell your assistant something to remember (e.g. &ldquo;Remember that I prefer concise answers&rdquo;) or add one above.
              </div>
            ) : (
              <div className="item-list">
                {memories
                  .filter((m) => {
                    if (memoryCharacterFilter === 'GLOBAL' && m.characterId) return false;
                    if (
                      memoryCharacterFilter !== 'ALL' &&
                      memoryCharacterFilter !== 'GLOBAL' &&
                      (m.characterId || '').toLowerCase() !== memoryCharacterFilter.toLowerCase()
                    ) {
                      return false;
                    }
                    if (!memorySearch.trim()) return true;
                    const q = memorySearch.trim().toLowerCase();
                    return (
                      m.content.toLowerCase().includes(q) ||
                      (m.category ?? '').toLowerCase().includes(q)
                    );
                  })
                  .map((m) => {
                    const charLabel = m.characterId
                      ? settings.characterConfigs?.[m.characterId]?.name ||
                        allPresets.find((p) => p.id === m.characterId)?.defaultName ||
                        m.characterId
                      : 'Shared';
                    return (
                      <div key={m.id} className="routine-card memory-item-card">
                        <div className="memory-item-body">
                          <div className="row-inline">
                            <span className="tag">{m.category || 'fact'}</span>
                            <span className="tag">{charLabel}</span>
                            <span className="mono-dim tabular">
                              {new Date(m.updatedAt || m.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="memory-item-text">{m.content}</p>
                        </div>
                        <button
                          type="button"
                          className="icon-btn danger"
                          onClick={() => void handleDeleteMemory(m.id)}
                          aria-label={`Delete memory: ${m.content}`}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
          {status && (
            <span className="notice-pill" role="status" aria-live="polite">
              {status}
            </span>
          )}
        </div>
      ) : (
      <form className="stack-form" onSubmit={handleSave}>
        {settingsTab === 'llm' ? (
          <>
            <div className="settings-group">
              <h3>Language &amp; Speech Recognition</h3>
              <label>
                <span>Spoken &amp; Reply Language</span>
                <select
                  value={settings.language || 'auto'}
                  onChange={(e) => setSettings({ ...settings, language: e.target.value })}
                >
                  <option value="auto">Auto-detect (speak or type in any language)</option>
                  <option value="en">English (en)</option>
                  <option value="fa">Persian / فارسی (fa)</option>
                  <option value="es">Spanish / Español (es)</option>
                  <option value="fr">French / Français (fr)</option>
                  <option value="de">German / Deutsch (de)</option>
                  <option value="ar">Arabic / العربية (ar)</option>
                  <option value="tr">Turkish / Türkçe (tr)</option>
                  <option value="ru">Russian / Русский (ru)</option>
                  <option value="it">Italian / Italiano (it)</option>
                  <option value="pt">Portuguese / Português (pt)</option>
                  <option value="zh">Chinese / 中文 (zh)</option>
                  <option value="ja">Japanese / 日本語 (ja)</option>
                  <option value="nl">Dutch / Nederlands (nl)</option>
                  <option value="pl">Polish / Polski (pl)</option>
                  <option value="uk">Ukrainian / Українська (uk)</option>
                </select>
              </label>
            </div>

            <div className="settings-group">
              <div className="studio-header">
                <h3>Active LLM Provider</h3>
                <span className="muted-sub">Select a provider to activate &amp; configure</span>
              </div>
              <div className="provider-cards">
                <button
                  type="button"
                  aria-pressed={settings.activeProvider === 'GEMINI'}
                  className={`provider-card ${settings.activeProvider === 'GEMINI' ? 'selected' : ''}`}
                  onClick={() => setSettings({ ...settings, activeProvider: 'GEMINI' })}
                >
                  <Cloud size={20} aria-hidden="true" />
                  <div className="provider-card-body">
                    <div className="provider-card-top">
                      <strong>Gemini</strong>
                      <span className={`tag ${settings.geminiApiKey ? 'status-success' : ''}`}>
                        {settings.geminiApiKey ? 'Configured' : 'Needs Key'}
                      </span>
                    </div>
                    <p>Google AI Studio · {settings.geminiModel || 'gemini-3.5-flash-lite'}</p>
                  </div>
                </button>

                <button
                  type="button"
                  aria-pressed={settings.activeProvider === 'OLLAMA'}
                  className={`provider-card ${settings.activeProvider === 'OLLAMA' ? 'selected' : ''}`}
                  onClick={() => setSettings({ ...settings, activeProvider: 'OLLAMA' })}
                >
                  <Cpu size={20} aria-hidden="true" />
                  <div className="provider-card-body">
                    <div className="provider-card-top">
                      <strong>Ollama</strong>
                      <span className="tag status-success">Local</span>
                    </div>
                    <p>Offline GPU/CPU · {settings.ollamaModel || 'qwen2.5:7b'}</p>
                  </div>
                </button>

                <button
                  type="button"
                  aria-pressed={settings.activeProvider === 'GROQ'}
                  className={`provider-card ${settings.activeProvider === 'GROQ' ? 'selected' : ''}`}
                  onClick={() => setSettings({ ...settings, activeProvider: 'GROQ' })}
                >
                  <Zap size={20} aria-hidden="true" />
                  <div className="provider-card-body">
                    <div className="provider-card-top">
                      <strong>Groq</strong>
                      <span className={`tag ${settings.groqApiKey ? 'status-success' : ''}`}>
                        {settings.groqApiKey ? 'Configured' : 'Needs Key'}
                      </span>
                    </div>
                    <p>Ultra-fast free tier · {settings.groqModel || 'llama-3.3-70b-versatile'}</p>
                  </div>
                </button>

                <button
                  type="button"
                  aria-pressed={settings.activeProvider === 'OPENROUTER'}
                  className={`provider-card ${settings.activeProvider === 'OPENROUTER' ? 'selected' : ''}`}
                  onClick={() => setSettings({ ...settings, activeProvider: 'OPENROUTER' })}
                >
                  <Globe size={20} aria-hidden="true" />
                  <div className="provider-card-body">
                    <div className="provider-card-top">
                      <strong>OpenRouter</strong>
                      <span className={`tag ${settings.openrouterApiKey ? 'status-success' : ''}`}>
                        {settings.openrouterApiKey ? 'Configured' : 'Needs Key'}
                      </span>
                    </div>
                    <p>Multi-model router · {settings.openrouterModel || 'openrouter/free'}</p>
                  </div>
                </button>

                <button
                  type="button"
                  aria-pressed={settings.activeProvider === 'OPENCODE'}
                  className={`provider-card ${settings.activeProvider === 'OPENCODE' ? 'selected' : ''}`}
                  onClick={() => setSettings({ ...settings, activeProvider: 'OPENCODE' })}
                >
                  <Terminal size={20} aria-hidden="true" />
                  <div className="provider-card-body">
                    <div className="provider-card-top">
                      <strong>OpenCode Zen</strong>
                      <span className={`tag ${settings.opencodeApiKey ? 'status-success' : ''}`}>
                        {settings.opencodeApiKey ? 'Configured' : 'Needs Key'}
                      </span>
                    </div>
                    <p>Zen gateway · {settings.opencodeModel || 'big-pickle'}</p>
                  </div>
                </button>
              </div>
            </div>

            {settings.activeProvider === 'GEMINI' && (
              <div className="settings-group">
                <h3>Gemini Configuration</h3>
                <label>
                  <span>Gemini API Key (BYOK)</span>
                  <input
                    type="password"
                    value={settings.geminiApiKey}
                    onChange={(e) => setSettings({ ...settings, geminiApiKey: e.target.value })}
                    placeholder="AIza..."
                  />
                </label>
                <label>
                  <span>Gemini Model</span>
                  <input
                    type="text"
                    value={settings.geminiModel}
                    onChange={(e) => setSettings({ ...settings, geminiModel: e.target.value })}
                    placeholder="gemini-3.5-flash-lite"
                  />
                </label>
              </div>
            )}

            {settings.activeProvider === 'OLLAMA' && (
              <div className="settings-group">
                <h3>Ollama Configuration</h3>
                <label>
                  <span>Ollama Base URL</span>
                  <input
                    type="text"
                    value={settings.ollamaBaseUrl}
                    onChange={(e) => setSettings({ ...settings, ollamaBaseUrl: e.target.value })}
                    placeholder="http://localhost:11434"
                  />
                </label>
                <label>
                  <span>Ollama Model</span>
                  <input
                    type="text"
                    value={settings.ollamaModel}
                    onChange={(e) => setSettings({ ...settings, ollamaModel: e.target.value })}
                    placeholder="qwen2.5:7b"
                  />
                </label>
              </div>
            )}

            {settings.activeProvider === 'GROQ' && (
              <div className="settings-group">
                <h3>Groq Configuration</h3>
                <label>
                  <span>Groq API Key (BYOK)</span>
                  <input
                    type="password"
                    value={settings.groqApiKey}
                    onChange={(e) => setSettings({ ...settings, groqApiKey: e.target.value })}
                    placeholder="gsk_..."
                  />
                </label>
                <label>
                  <span>Groq Model</span>
                  <input
                    type="text"
                    value={settings.groqModel}
                    onChange={(e) => setSettings({ ...settings, groqModel: e.target.value })}
                    placeholder="llama-3.3-70b-versatile"
                  />
                </label>
              </div>
            )}

            {settings.activeProvider === 'OPENROUTER' && (
              <div className="settings-group">
                <h3>OpenRouter Configuration</h3>
                <label>
                  <span>OpenRouter API Key (BYOK)</span>
                  <input
                    type="password"
                    value={settings.openrouterApiKey}
                    onChange={(e) => setSettings({ ...settings, openrouterApiKey: e.target.value })}
                    placeholder="sk-or-v1-..."
                  />
                </label>
                <label>
                  <span>OpenRouter Model</span>
                  <input
                    type="text"
                    value={settings.openrouterModel}
                    onChange={(e) => setSettings({ ...settings, openrouterModel: e.target.value })}
                    placeholder="openrouter/free"
                  />
                </label>
              </div>
            )}

            {settings.activeProvider === 'OPENCODE' && (
              <div className="settings-group">
                <h3>OpenCode Zen Configuration</h3>
                <label>
                  <span>OpenCode API Key (BYOK)</span>
                  <input
                    type="password"
                    value={settings.opencodeApiKey}
                    onChange={(e) => setSettings({ ...settings, opencodeApiKey: e.target.value })}
                    placeholder="sk-..."
                  />
                </label>
                <label>
                  <span>OpenCode Model</span>
                  <input
                    type="text"
                    value={settings.opencodeModel}
                    onChange={(e) => setSettings({ ...settings, opencodeModel: e.target.value })}
                    placeholder="big-pickle"
                  />
                </label>
              </div>
            )}
          </>
        ) : (
          <div className={`studio-split ${editingCharOpen ? 'with-editor' : ''}`}>
            <div className="settings-group studio-list-pane">
              <div className="studio-header">
                <h3>Choose Character</h3>
                <div className="row-inline">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void createCustomCharacter()}
                  >
                    <Plus size={14} />
                    <span>Create Character</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => packInputRef.current?.click()}
                  >
                    <Upload size={14} />
                    <span>Import Pack</span>
                  </button>
                  <input
                    ref={packInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportPack(f);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>
              <div className="avatar-grid">
                {allPresets.map((preset) => {
                  const cfg = buildCharacterConfig(preset, settings.characterConfigs?.[preset.id]);
                  const selected = activeCharId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      role="button"
                      tabIndex={0}
                      className={`avatar-option ${selected ? 'selected' : ''}`}
                      onClick={() => void selectCharacter(preset.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void selectCharacter(preset.id);
                        }
                      }}
                    >
                      <img src={cfg.avatarDataUrl || preset.src} alt={cfg.name} className="avatar-thumb" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="row-inline" style={{ justifyContent: 'space-between' }}>
                          <strong>{cfg.name}</strong>
                          {preset.custom && (
                            <button
                              type="button"
                              className="icon-btn danger"
                              title={`Delete ${cfg.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                void deleteCustomCharacter(preset.id);
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                        <span>{cfg.vibe || preset.vibe}</span>
                        <span className="tag" style={{ marginTop: '0.25rem' }}>
                          {cfg.ttsEngine === 'OPENVOICE' ? `Clone: ${cfg.customVoice || 'Base'}` : 'Piper'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {editingCharOpen && (
            <div className="settings-group studio-editor-pane">
              <div className="studio-header">
                <div className="row-inline">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm studio-back-btn"
                    onClick={() => setEditingCharOpen(false)}
                  >
                    <ArrowLeft size={14} />
                    <span>Characters</span>
                  </button>
                  <h3>Customize: {activeCharConfig.name}</h3>
                </div>
                <div className="row-inline">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => portraitInputRef.current?.click()}
                  >
                    <ImagePlus size={14} />
                    <span>Upload Portrait</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setCalibratingMouth((v) => !v)}
                  >
                    <span>{calibratingMouth ? 'Hide Calibrator' : 'Calibrate Mouth'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleExportPack()}
                    title="Export portable character pack (.json)"
                  >
                    <Download size={14} />
                    <span>Export Pack</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn studio-close-btn"
                    onClick={() => setEditingCharOpen(false)}
                    title="Close editor"
                    aria-label="Close editor"
                  >
                    <X size={15} />
                  </button>
                  <input
                    ref={portraitInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePortraitUpload(f);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              {calibratingMouth && (
                <div className="calibrator-card">
                  <div
                    className="calibrator-stage"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pct = Math.max(25, Math.min(75, ((e.clientY - rect.top) / rect.height) * 100));
                      updateActiveCharacterConfig({ mouthTop: `${pct.toFixed(1)}%` });
                    }}
                    title="Click on the character's mouth to align lip-sync"
                  >
                    <img
                      src={activeCharConfig.avatarDataUrl || activePreset.src}
                      alt={activeCharConfig.name}
                      className="avatar-portrait-img"
                    />
                    <div
                      className="calibrator-line"
                      style={{ top: activeCharConfig.mouthTop || activePreset.mouthTop }}
                    />
                    <svg
                      className="avatar-mouth-svg"
                      viewBox="0 0 40 28"
                      preserveAspectRatio="none"
                      style={{
                        top: activeCharConfig.mouthTop || activePreset.mouthTop,
                        width: '6.8%',
                        height: previewMouthOpen ? '3.6%' : '1.8%',
                      }}
                    >
                      <path
                        d="M 3 8 Q 20 4 37 8 Q 36 25 20 26 Q 4 25 3 8 Z"
                        fill="#5b1526"
                        stroke="#3b161e"
                        strokeWidth="2.1"
                      />
                    </svg>
                  </div>
                  <div className="calibrator-controls">
                    <span className="kv-label">
                      Click the portrait or adjust slider to align mouth ({activeCharConfig.mouthTop || activePreset.mouthTop})
                    </span>
                    <input
                      type="range"
                      min={25}
                      max={75}
                      step={0.2}
                      value={parseFloat(activeCharConfig.mouthTop || activePreset.mouthTop) || 45}
                      onChange={(e) => updateActiveCharacterConfig({ mouthTop: `${Number(e.target.value).toFixed(1)}%` })}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setPreviewMouthOpen((v) => !v)}
                    >
                      <span>{previewMouthOpen ? 'Close Preview Mouth' : 'Open Preview Mouth'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="row-2">
                <label>
                  <span>Character Name (shown above messages &amp; avatar)</span>
                  <input
                    type="text"
                    value={activeCharConfig.name}
                    onChange={(e) => updateActiveCharacterConfig({ name: e.target.value })}
                    placeholder={activePreset.defaultName}
                  />
                </label>
                <label>
                  <span>Vibe / Tagline</span>
                  <input
                    type="text"
                    value={activeCharConfig.vibe ?? activePreset.vibe}
                    onChange={(e) => updateActiveCharacterConfig({ vibe: e.target.value })}
                    placeholder="e.g. Witty Tech Genius"
                  />
                </label>
              </div>

              <label>
                <span>Personality / System Prompt (optional)</span>
                <textarea
                  rows={3}
                  value={activeCharConfig.systemPrompt || ''}
                  onChange={(e) => updateActiveCharacterConfig({ systemPrompt: e.target.value })}
                  placeholder="Describe how this character speaks and behaves (e.g. Speak like a calm British butler with dry wit...)"
                />
              </label>

              <div className="behavior-mode-field">
                <span className="field-label-text">Character Behavior Mode</span>
                <div className="provider-cards">
                  <button
                    type="button"
                    aria-pressed={(activeCharConfig.behaviorMode || 'STRICT') === 'STRICT'}
                    className={`provider-card ${(activeCharConfig.behaviorMode || 'STRICT') === 'STRICT' ? 'selected' : ''}`}
                    onClick={() => updateActiveCharacterConfig({ behaviorMode: 'STRICT' })}
                  >
                    <Shield size={18} aria-hidden="true" />
                    <div>
                      <strong>Strict Assistant</strong>
                      <p>Stays within assistant boundaries, declines off-topic requests, and focuses on Linux routines</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeCharConfig.behaviorMode === 'IMMERSIVE'}
                    className={`provider-card ${activeCharConfig.behaviorMode === 'IMMERSIVE' ? 'selected' : ''}`}
                    onClick={() => updateActiveCharacterConfig({ behaviorMode: 'IMMERSIVE' })}
                  >
                    <Heart size={18} aria-hidden="true" />
                    <div>
                      <strong>Immersive Companion</strong>
                      <p>Fully embodies persona &amp; human dynamic without AI disclaimers, while still running routines and tracking relationship memory</p>
                    </div>
                  </button>
                </div>
              </div>

              <label className="check-label">
                <input
                  type="checkbox"
                  checked={settings.ttsEnabled}
                  onChange={(e) => setSettings({ ...settings, ttsEnabled: e.target.checked })}
                />
                <span>Enable TTS Audio Synthesis</span>
              </label>

              <div className="provider-cards">
                <button
                  type="button"
                  className={`provider-card ${activeCharConfig.ttsEngine === 'PIPER' ? 'selected' : ''}`}
                  onClick={() => updateActiveCharacterConfig({ ttsEngine: 'PIPER' })}
                >
                  <Volume2 size={18} />
                  <div>
                    <strong>Piper (Fast CPU)</strong>
                    <p>Instant ~100ms pre-trained voices</p>
                  </div>
                </button>
                <button
                  type="button"
                  className={`provider-card ${activeCharConfig.ttsEngine === 'OPENVOICE' ? 'selected' : ''}`}
                  onClick={() => updateActiveCharacterConfig({ ttsEngine: 'OPENVOICE' })}
                >
                  <Mic size={18} />
                  <div>
                    <strong>OpenVoice v2 (Voice Clone)</strong>
                    <p>Clone any voice from a 5–15s sample</p>
                  </div>
                </button>
              </div>

              {activeCharConfig.ttsEngine === 'PIPER' ? (
                <>
                  <label>
                    <span>Piper Voice Preset</span>
                    <select
                      value={isPiperPreset ? activeCharConfig.piperVoice : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          updateActiveCharacterConfig({ piperVoice: e.target.value });
                        }
                      }}
                    >
                      {PIPER_VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                      {!isPiperPreset && (
                        <option value="__custom__">Custom ({activeCharConfig.piperVoice})</option>
                      )}
                    </select>
                  </label>

                  <label>
                    <span>Piper Voice ID</span>
                    <input
                      type="text"
                      value={activeCharConfig.piperVoice}
                      onChange={(e) => updateActiveCharacterConfig({ piperVoice: e.target.value })}
                      placeholder={activePreset.defaultPiperVoice}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    <span>Assigned Cloned Voice</span>
                    <select
                      value={activeCharConfig.customVoice}
                      onChange={(e) => updateActiveCharacterConfig({ customVoice: e.target.value })}
                    >
                      <option value="">Default OpenVoice Base</option>
                      {customVoices.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>

                  {customVoices.length > 0 && (
                    <div className="suggestions-row" style={{ marginBottom: 0 }}>
                      {customVoices.map((v) => (
                        <span key={v} className="tag">
                          {v}
                          <button
                            type="button"
                            className="volume-icon-btn"
                            onClick={() => void handleDeleteCustomVoice(v)}
                            title={`Delete ${v}`}
                          >
                            <Trash2 size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="dynamic-card">
                    <span className="kv-label">Add Custom OpenVoice v2 Voice (record 5–15s or upload .wav / .mp3)</span>
                    <div className="row-2">
                      <input
                        type="text"
                        placeholder="Voice name (e.g. anime_girl_1)"
                        value={newVoiceName}
                        onChange={(e) => setNewVoiceName(e.target.value)}
                      />
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={(e) => setNewVoiceFile(e.target.files?.[0] ?? null)}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleUploadVoice()}
                        disabled={uploadingVoice || recordingSample || !newVoiceName.trim() || !newVoiceFile}
                      >
                        <Upload size={13} />
                        <span>{uploadingVoice ? 'Cloning...' : 'Upload'}</span>
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${recordingSample ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => void toggleSampleRecording()}
                        disabled={uploadingVoice}
                      >
                        {recordingSample ? <Square size={13} /> : <Mic size={13} />}
                        <span>{recordingSample ? `Stop & Clone (${sampleSeconds}s)` : 'Record Sample'}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}

              <label>
                <span>Speech Speed: {activeCharConfig.ttsSpeed.toFixed(2)}x</span>
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.05}
                  value={activeCharConfig.ttsSpeed}
                  onChange={(e) => updateActiveCharacterConfig({ ttsSpeed: Number(e.target.value) })}
                />
              </label>

              <label>
                <span>Voice Volume: {Math.round(ttsVolume * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={ttsVolume}
                  onChange={(e) => updateVolume(Number(e.target.value))}
                />
              </label>

              <div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleTestVoice}
                  disabled={testingVoice}
                >
                  <Volume2 size={14} />
                  <span>{testingVoice ? 'Synthesizing...' : `Test ${activeCharConfig.name}'s Voice`}</span>
                </button>
              </div>
            </div>
            )}
          </div>
        )}

        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={15} aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
          {status && (
            <span className="notice-pill" role="status" aria-live="polite">
              {status}
            </span>
          )}
        </div>
      </form>
      )}
    </section>
  );
}
