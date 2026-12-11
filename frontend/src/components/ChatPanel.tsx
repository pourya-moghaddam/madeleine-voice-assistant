import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Loader2,
  MessageSquare,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Send,
  ShieldAlert,
  Square,
  Terminal,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  getCachedActiveCharacter,
  publishActiveCharacter,
  resolveActiveCharacter,
  type ActiveCharacterState,
} from '../avatars';
import type { ChatMessageEntry, ChatResponse, ChatSession } from '../types';
import { startWavRecording, type WavRecordingSession } from '../utils/wavRecorder';
import { MadeleineAvatar } from './MadeleineAvatar';
import { RecordingWaveform } from './RecordingWaveform';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'TEXT' | 'VOICE';
  response?: Partial<ChatResponse>;
  error?: boolean;
}

const SUGGESTIONS = [
  'How is my system doing?',
  'Check disk space',
  'What is the weather in London?',
  'Good morning',
];

const WELCOME_MSG: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  text: 'Ready. Type a command or click the microphone to speak.',
};

function mapStoredMessages(entries: ChatMessageEntry[]): ChatMessage[] {
  if (!entries || entries.length === 0) return [WELCOME_MSG];
  return entries.map((e) => ({
    id: e.id,
    role: e.role,
    text: e.text,
    source: e.source,
    response:
      e.role === 'assistant'
        ? {
            reply: e.text,
            matchedRoutine: e.matchedRoutine,
            status: e.status,
            extractedArgs: e.extractedArgs,
            stepResults: e.stepResults,
            durationMs: e.durationMs ?? 0,
          }
        : undefined,
  }));
}

export function ChatPanel() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 960 : true
  );
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [includeAudio, setIncludeAudio] = useState(true);
  const [ttsVolume, setTtsVolume] = useState<number>(() => {
    const raw = localStorage.getItem('madeleine-tts-volume');
    if (raw === null) return 0.85;
    const saved = Number(raw);
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
  });
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [confirmToken, setConfirmToken] = useState<string | null>(null);
  const [pendingRoutine, setPendingRoutine] = useState<string | null>(null);
  const [lastResponse, setLastResponse] = useState<Partial<ChatResponse> | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [mouthOpen, setMouthOpen] = useState(0);
  const [mouthSpread, setMouthSpread] = useState(0.35);
  const [rightTab, setRightTab] = useState<'avatar' | 'inspector'>('avatar');
  const [mobileView, setMobileView] = useState<'chat' | 'avatar' | 'inspector'>('chat');
  const switchMobileView = (view: 'chat' | 'avatar' | 'inspector') => {
    setMobileView(view);
    if (view === 'avatar' || view === 'inspector') {
      setRightTab(view);
    }
  };
  const [activeCharacter, setActiveCharacter] = useState<ActiveCharacterState>(getCachedActiveCharacter);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const draftInputRef = useRef<string>('');
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = composerInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [input]);

  const sessionRef = useRef<WavRecordingSession | null>(null);
  const timerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const micLevelRef = useRef<number>(0.06);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const sendTextRef = useRef<(t: string) => Promise<void>>(async () => {});
  const startRecordingRef = useRef<() => Promise<void>>(async () => {});
  const stopAndSendRef = useRef<() => Promise<void>>(async () => {});

  activeSessionIdRef.current = activeSessionId;

  const copyReply = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if ((e.key === '/' && !isInput) || ((e.ctrlKey || e.metaKey) && e.key === '/')) {
        e.preventDefault();
        composerInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshSessions = async (selectLatestIfEmpty = false) => {
    try {
      const list = await api.listSessions();
      setSessions(list);
      if (selectLatestIfEmpty && !activeSessionIdRef.current && list.length > 0) {
        selectSession(list[0]);
      }
    } catch {
      // Ignore initial load error if backend is still starting
    }
  };

  useEffect(() => {
    void refreshSessions(true);
    void api
      .getSettings()
      .then((s) => {
        const resolved = resolveActiveCharacter(s);
        setActiveCharacter(resolved);
        publishActiveCharacter(resolved);
      })
      .catch(() => {});

    const onCharChange = (e: Event) => {
      const next = (e as CustomEvent<ActiveCharacterState>).detail;
      if (next?.id) setActiveCharacter(next);
    };
    window.addEventListener('madeleine-character-change', onCharChange);
    return () => window.removeEventListener('madeleine-character-change', onCharChange);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const isSpeakingRef = useRef(false);
  const lastTtsEndedAtRef = useRef(0);

  useEffect(() => {
    if (isSpeakingRef.current && !speaking) {
      lastTtsEndedAtRef.current = Date.now();
    }
    isSpeakingRef.current = speaking;
    window.electronAPI?.setTtsSpeaking?.(speaking);
  }, [speaking]);

  useEffect(() => {
    if (!window.electronAPI) return;
    const unsub = window.electronAPI.onWakeTriggered(({ command }) => {
      if (
        isSpeakingRef.current ||
        isPlayingQueueRef.current ||
        Date.now() - lastTtsEndedAtRef.current < 2200
      ) {
        return;
      }
      if (command && command.trim()) {
        void sendTextRef.current(command.trim());
      } else {
        void startRecordingRef.current();
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    return () => {
      sessionRef.current?.cancel();
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const selectSession = (s: ChatSession, closeOnMobile = false) => {
    setActiveSessionId(s.id);
    setMessages(mapStoredMessages(s.messages));
    setConfirmToken(null);
    setPendingRoutine(null);
    setHistoryIndex(-1);
    draftInputRef.current = '';
    const lastAssistant = [...(s.messages ?? [])].reverse().find((m) => m.role === 'assistant');
    setLastResponse(
      lastAssistant
        ? {
            reply: lastAssistant.text,
            matchedRoutine: lastAssistant.matchedRoutine,
            status: lastAssistant.status,
            extractedArgs: lastAssistant.extractedArgs,
            stepResults: lastAssistant.stepResults,
            durationMs: lastAssistant.durationMs ?? 0,
          }
        : null
    );
    if (closeOnMobile && window.innerWidth <= 960) {
      setSidebarOpen(false);
    }
  };

  const startNewChat = () => {
    setActiveSessionId(null);
    setMessages([WELCOME_MSG]);
    setConfirmToken(null);
    setPendingRoutine(null);
    setLastResponse(null);
    setHistoryIndex(-1);
    draftInputRef.current = '';
    if (window.innerWidth <= 960) {
      setSidebarOpen(false);
    }
  };

  const handleDeleteSession = async (id: string) => {
    await api.deleteSession(id);
    if (activeSessionId === id) {
      startNewChat();
    }
    await refreshSessions(false);
  };

  const handleRenameSubmit = async (id: string) => {
    if (renameText.trim()) {
      await api.renameSession(id, renameText.trim());
      await refreshSessions(false);
    }
    setRenamingId(null);
  };

  useEffect(() => {
    const onVolumeSync = (e: Event) => {
      const val = (e as CustomEvent<number>).detail;
      if (typeof val === 'number') setTtsVolume(val);
    };
    window.addEventListener('madeleine-volume-change', onVolumeSync);
    return () => window.removeEventListener('madeleine-volume-change', onVolumeSync);
  }, []);

  const updateVolume = (val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    setTtsVolume(clamped);
    localStorage.setItem('madeleine-tts-volume', String(clamped));
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
    window.dispatchEvent(new CustomEvent('madeleine-volume-change', { detail: clamped }));
  };

  const stopLipSync = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setSpeaking(false);
    setMouthOpen(0);
    setMouthSpread(0.35);
  };

  const playWithLipSync = (src: string, onCleanup?: () => void) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    stopLipSync();

    const audio = new Audio(src);
    audio.volume = ttsVolume;
    audioRef.current = audio;

    try {
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);
      analyser.connect(ctx.destination);

      const timeData = new Uint8Array(analyser.frequencyBinCount);
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      let smoothOpen = 0;
      let smoothSpread = 0.35;
      setSpeaking(true);

      const tick = () => {
        if (audio.paused || audio.ended) {
          stopLipSync();
          return;
        }
        analyser.getByteTimeDomainData(timeData);
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < timeData.length; i++) {
          const norm = (timeData[i] - 128) / 128;
          sum += norm * norm;
        }
        const rms = Math.sqrt(sum / timeData.length);

        let lowMid = 0;
        let highMid = 0;
        for (let i = 2; i < 14; i++) lowMid += freqData[i];
        for (let i = 14; i < 36; i++) highMid += freqData[i];
        lowMid /= 12 * 255;
        highMid /= 22 * 255;

        const targetOpen = Math.min(1, Math.max(rms * 4.8, lowMid * 1.45));
        const targetSpread = Math.min(1, Math.max(0.18, highMid * 2.1 + 0.18));
        smoothOpen += (targetOpen - smoothOpen) * 0.42;
        smoothSpread += (targetSpread - smoothSpread) * 0.35;

        setMouthOpen(smoothOpen);
        setMouthSpread(smoothSpread);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setSpeaking(true);
    }

    audio.onended = () => {
      stopLipSync();
      onCleanup?.();
    };
    audio.onpause = () => {
      stopLipSync();
    };
    audio.play().catch((err) => {
      stopLipSync();
      console.warn('Audio playback failed:', err);
    });
  };

  const audioQueueRef = useRef<string[]>([]);
  const isPlayingQueueRef = useRef(false);

  const clearAudioQueue = () => {
    audioQueueRef.current = [];
    isPlayingQueueRef.current = false;
  };

  const playNextInQueue = () => {
    const next = audioQueueRef.current.shift();
    if (!next) {
      isPlayingQueueRef.current = false;
      return;
    }
    isPlayingQueueRef.current = true;
    playWithLipSync(`data:audio/wav;base64,${next}`, () => {
      playNextInQueue();
    });
  };

  const enqueueBase64Audio = (base64?: string | null) => {
    if (!base64 || ttsVolume === 0) return;
    audioQueueRef.current.push(base64);
    if (!isPlayingQueueRef.current) {
      playNextInQueue();
    }
  };

  const playBase64Audio = (base64?: string | null) => {
    if (!base64 || ttsVolume === 0) return;
    clearAudioQueue();
    playWithLipSync(`data:audio/wav;base64,${base64}`);
  };

  const replayTts = async (text: string, existingBase64?: string | null) => {
    if (existingBase64) {
      playBase64Audio(existingBase64);
      return;
    }
    clearAudioQueue();
    const blob = await api.synthesizeTts(text);
    if (!blob) {
      console.warn('TTS returned no audio (check Piper service logs).');
      return;
    }
    const url = URL.createObjectURL(blob);
    playWithLipSync(url, () => URL.revokeObjectURL(url));
  };

  const handleAssistantResponse = (
    data: ChatResponse,
    userMsgId?: string,
    existingAssistantMsgId?: string
  ) => {
    if (data.sessionId) {
      setActiveSessionId(data.sessionId);
    }

    if (userMsgId && data.transcript) {
      setMessages((prev) =>
        prev.map((m) => (m.id === userMsgId ? { ...m, text: data.transcript } : m))
      );
    }

    if (existingAssistantMsgId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === existingAssistantMsgId
            ? { ...m, text: data.reply, response: data }
            : m
        )
      );
    } else {
      const assistantMsg: ChatMessage = {
        id: `${Date.now()}-a`,
        role: 'assistant',
        text: data.reply,
        response: data,
      };
      setMessages((prev) => [...prev.filter((m) => m.id !== 'welcome'), assistantMsg]);
    }
    setLastResponse(data);

    if (data.requiresConfirmation && data.confirmToken) {
      setConfirmToken(data.confirmToken);
      setPendingRoutine(data.matchedRoutine ?? 'routine');
    } else {
      setConfirmToken(null);
      setPendingRoutine(null);
    }

    if (data.audioBase64) {
      enqueueBase64Audio(data.audioBase64);
    }

    data.stepResults
      ?.filter((s) => s.type === 'OPEN_URL' && s.success && s.stdout && s.detail?.startsWith('URL ready for client:'))
      .forEach((s) => {
        if (window.electronAPI?.openUrl) {
          void window.electronAPI.openUrl(s.stdout!);
        } else {
          window.open(s.stdout!, '_blank', 'noopener,noreferrer');
        }
      });

    data.stepResults
      ?.filter((s) => s.type === 'HOST_ACTION' && s.success && s.stdout)
      .forEach((s) => {
        if (!window.electronAPI?.runHostAction) return;
        try {
          const payload = JSON.parse(s.stdout!) as { command: string; workspace?: string };
          void window.electronAPI.runHostAction(payload);
        } catch {
          // Ignore malformed host action payload
        }
      });

    void refreshSessions(false);
  };

  const cancelThinking = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    clearAudioQueue();
    if (audioRef.current) {
      audioRef.current.pause();
    }
    stopLipSync();
    setLoading(false);
  };

  const sendText = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    clearAudioQueue();

    const streamMsgId = `${Date.now()}-a`;
    let streamBubbleCreated = false;

    setMessages((prev) => [
      ...prev.filter((m) => m.id !== 'welcome'),
      { id: `${Date.now()}-u`, role: 'user', text: trimmed, source: 'TEXT' },
    ]);
    setInput('');
    setHistoryIndex(-1);
    draftInputRef.current = '';
    setLoading(true);

    try {
      const data = await api.streamChat(
        trimmed,
        confirmToken,
        includeAudio,
        activeSessionIdRef.current,
        {
          onToken: (delta) => {
            if (!streamBubbleCreated) {
              streamBubbleCreated = true;
              setMessages((prev) => [
                ...prev.filter((m) => m.id !== 'welcome'),
                { id: streamMsgId, role: 'assistant', text: delta },
              ]);
            } else {
              setMessages((prev) =>
                prev.map((m) => (m.id === streamMsgId ? { ...m, text: m.text + delta } : m))
              );
            }
          },
          onSentenceAudio: (audioBase64) => {
            enqueueBase64Audio(audioBase64);
          },
        },
        controller.signal
      );
      handleAssistantResponse(data, undefined, streamBubbleCreated ? streamMsgId : undefined);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (!streamBubbleCreated) {
          setMessages((prev) => [
            ...prev,
            {
              id: `${Date.now()}-cancel`,
              role: 'assistant',
              text: 'Request cancelled.',
            },
          ]);
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-err`,
            role: 'assistant',
            text: err instanceof Error ? err.message : 'Request failed',
            error: true,
          },
        ]);
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setLoading(false);
    }
  };
  sendTextRef.current = sendText;

  const clearRecordTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopAndSendRecording = async () => {
    clearRecordTimer();
    setRecording(false);
    micLevelRef.current = 0.06;

    const session = sessionRef.current;
    sessionRef.current = null;
    if (!session) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const userMsgId = `${Date.now()}-voice-u`;
    setMessages((prev) => [
      ...prev.filter((m) => m.id !== 'welcome'),
      { id: userMsgId, role: 'user', text: 'Transcribing voice...', source: 'VOICE' },
    ]);
    setLoading(true);

    try {
      const wavBlob = await session.stop();
      const data = await api.sendVoice(
        wavBlob,
        confirmToken,
        activeSessionIdRef.current,
        controller.signal
      );
      handleAssistantResponse(data, userMsgId);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) => (m.id === userMsgId ? { ...m, text: '(Voice request cancelled)' } : m))
        );
      } else {
        setMessages((prev) => [
          ...prev.map((m) => (m.id === userMsgId ? { ...m, text: '(Voice upload failed)' } : m)),
          {
            id: `${Date.now()}-err`,
            role: 'assistant',
            text: err instanceof Error ? err.message : 'Voice request failed',
            error: true,
          },
        ]);
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setLoading(false);
    }
  };
  stopAndSendRef.current = stopAndSendRecording;

  const cancelRecording = () => {
    clearRecordTimer();
    setRecording(false);
    micLevelRef.current = 0.06;
    const session = sessionRef.current;
    sessionRef.current = null;
    session?.cancel();
  };

  const toggleRecording = async () => {
    if (loading) return;

    if (!recording) {
      try {
        // Stop any active TTS playback so speaker audio cannot bleed into the mic
        clearAudioQueue();
        const wasPlaying = Boolean(audioRef.current && !audioRef.current.paused);
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
        }
        stopLipSync();
        if (wasPlaying) {
          await new Promise((r) => window.setTimeout(r, 120));
        }

        micLevelRef.current = 0.06;
        const session = await startWavRecording({
          onLevel: (lvl) => {
            micLevelRef.current = Math.max(0.06, Math.min(1, lvl));
          },
          onAutoStop: () => {
            void stopAndSendRef.current();
          },
        });
        sessionRef.current = session;
        setRecording(true);
        setRecordSeconds(0);
        timerRef.current = window.setInterval(() => {
          setRecordSeconds((s) => s + 1);
        }, 1000);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-mic-err`,
            role: 'assistant',
            text: `Microphone access failed: ${err instanceof Error ? err.message : 'Permission denied'}`,
            error: true,
          },
        ]);
      }
      return;
    }

    await stopAndSendRecording();
  };
  startRecordingRef.current = async () => {
    if (!recording && !loading) {
      await toggleRecording();
    }
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className={`chat-workspace ${sidebarOpen ? 'with-sidebar' : ''} mobile-view-${mobileView}`}>
      <div className="mobile-view-bar">
        <div className="mobile-view-left">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setSidebarOpen(true)}
            title="Show chat history"
            aria-label="Show chat history"
          >
            <PanelLeftOpen size={15} />
          </button>
          <button
            type="button"
            className={`mobile-char-pill ${speaking ? 'speaking' : recording ? 'listening' : ''}`}
            onClick={() => switchMobileView(mobileView === 'avatar' ? 'chat' : 'avatar')}
            title={mobileView === 'avatar' ? 'Back to Chat' : `View ${activeCharacter.name}`}
          >
            <img src={activeCharacter.src} alt={activeCharacter.name} className="mobile-char-thumb" />
            <span>{activeCharacter.name}</span>
          </button>
        </div>

        <div className="mobile-view-tabs" role="tablist" aria-label="Workspace view">
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === 'chat'}
            className={`mobile-view-tab ${mobileView === 'chat' ? 'active' : ''}`}
            onClick={() => switchMobileView('chat')}
          >
            Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === 'avatar'}
            className={`mobile-view-tab ${mobileView === 'avatar' ? 'active' : ''}`}
            onClick={() => switchMobileView('avatar')}
          >
            Avatar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === 'inspector'}
            className={`mobile-view-tab ${mobileView === 'inspector' ? 'active' : ''}`}
            onClick={() => switchMobileView('inspector')}
          >
            Inspector
          </button>
        </div>
      </div>

      {sidebarOpen && (
        <>
          <div
            className="sidebar-backdrop"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="card sessions-sidebar">
          <div className="sidebar-top">
            <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={startNewChat}>
              <Plus size={14} />
              <span>New Chat</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSidebarOpen(false)}
              title="Collapse chat history"
            >
              <PanelLeftClose size={15} />
            </button>
          </div>

          <div className="sessions-list">
            {sessions.length === 0 ? (
              <div className="empty-state" style={{ padding: '1rem 0.25rem' }}>
                No saved chats yet.
              </div>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  className={`session-item ${activeSessionId === s.id ? 'active' : ''}`}
                  onClick={() => renamingId !== s.id && selectSession(s, true)}
                >
                  {renamingId === s.id ? (
                    <form
                      className="row-inline"
                      style={{ width: '100%' }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleRenameSubmit(s.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setRenamingId(null);
                          }
                        }}
                        autoFocus
                        style={{ padding: '0.25rem 0.45rem', fontSize: '0.8rem' }}
                      />
                      <button type="submit" className="icon-btn" title="Save title" aria-label="Save title">
                        <Check size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Cancel rename"
                        aria-label="Cancel rename"
                        onClick={() => setRenamingId(null)}
                      >
                        <X size={13} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <MessageSquare size={14} className="session-icon" />
                      <span className="session-title" title={s.title}>
                        {s.title}
                      </span>
                      <div className="session-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Rename chat"
                          onClick={() => {
                            setRenamingId(s.id);
                            setRenameText(s.title);
                          }}
                        >
                          <Edit3 size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Delete chat"
                          onClick={() => void handleDeleteSession(s.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </aside>
        </>
      )}

      <section className="card chat-shell">
        <div className="card-header">
          <div className="row-inline">
            {!sidebarOpen && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSidebarOpen(true)}
                title="Show chat history"
              >
                <PanelLeftOpen size={15} />
              </button>
            )}
            <div>
              <h2>{activeCharacter.name}</h2>
              <p className="muted-sub">{activeCharacter.vibe || 'Voice & text assistant'}</p>
            </div>
          </div>
          <div className="audio-controls">
            <div
              className="volume-pill"
              title="Voice output volume (scroll to adjust)"
              onWheel={(e) => {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.05 : -0.05;
                const base = includeAudio ? ttsVolume : 0;
                const next = Math.max(0, Math.min(1, Math.round((base + delta) * 100) / 100));
                if (next > 0 && !includeAudio) setIncludeAudio(true);
                updateVolume(next);
              }}
            >
              <button
                type="button"
                className="volume-icon-btn"
                onClick={() => setIncludeAudio((v) => !v)}
                title={includeAudio ? 'Mute TTS' : 'Unmute TTS'}
              >
                {!includeAudio || ttsVolume === 0 ? (
                  <VolumeX size={15} />
                ) : ttsVolume < 0.5 ? (
                  <Volume1 size={15} />
                ) : (
                  <Volume2 size={15} />
                )}
              </button>
              <input
                type="range"
                className="volume-slider"
                min={0}
                max={1}
                step={0.05}
                value={includeAudio ? ttsVolume : 0}
                style={{
                  background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${
                    includeAudio ? Math.round(ttsVolume * 100) : 0
                  }%, var(--surface-2) ${includeAudio ? Math.round(ttsVolume * 100) : 0}%, var(--surface-2) 100%)`,
                }}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v > 0 && !includeAudio) setIncludeAudio(true);
                  updateVolume(v);
                }}
                aria-label="Voice volume"
              />
              <span className="volume-pct">{includeAudio ? Math.round(ttsVolume * 100) : 0}%</span>
            </div>
          </div>
        </div>

        {!(messages.length === 1 && messages[0].id === 'welcome') && (
          <div className="suggestions-row">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className="chip"
                onClick={() => sendText(s)}
                disabled={loading || recording}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        <div ref={scrollRef} className="chat-feed">
          {messages.length === 1 && messages[0].id === 'welcome' ? (
            <div className="chat-hero-welcome">
              <div className="hero-avatar-ring">
                {activeCharacter.src ? (
                  <img src={activeCharacter.src} alt={activeCharacter.name} />
                ) : (
                  <MessageSquare size={26} aria-hidden="true" />
                )}
              </div>
              <div className="hero-text">
                <h3>Talk with {activeCharacter.name}</h3>
                <p>{activeCharacter.vibe || 'Ready to assist with routines, voice commands, and quick answers.'}</p>
              </div>
              <div className="hero-prompts">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="hero-prompt-card"
                    onClick={() => sendText(s)}
                    disabled={loading || recording}
                  >
                    <span>{s}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`bubble-wrap ${m.role}`}>
                <div className={`bubble ${m.role} ${m.error ? 'error' : ''}`}>
                  <div className="bubble-meta">
                    <span>{m.role === 'user' ? (m.source === 'VOICE' ? 'You (Voice)' : 'You') : activeCharacter.name}</span>
                    {m.response?.matchedRoutine && (
                      <span className="tag">{m.response.matchedRoutine}</span>
                    )}
                    {m.response?.status && (
                      <span className={`tag status-${m.response.status.toLowerCase()}`}>
                        {m.response.status}
                      </span>
                    )}
                    {m.response?.durationMs != null && (
                      <span className="mono-dim tabular">{m.response.durationMs}ms</span>
                    )}
                  </div>
                  <div className="bubble-text">{m.text}</div>
                  {m.role === 'assistant' && !m.error && (
                    <div className="bubble-actions">
                      <button
                        type="button"
                        className="speak-btn"
                        onClick={() => replayTts(m.text, m.response?.audioBase64)}
                        aria-label="Play TTS audio"
                      >
                        <Volume2 size={13} aria-hidden="true" />
                        <span>Speak</span>
                      </button>
                      <button
                        type="button"
                        className="speak-btn"
                        onClick={() => void copyReply(m.id, m.text)}
                        aria-label="Copy reply text"
                      >
                        {copiedId === m.id ? (
                          <Check size={13} aria-hidden="true" />
                        ) : (
                          <Copy size={13} aria-hidden="true" />
                        )}
                        <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="bubble-wrap assistant">
              <div className="bubble assistant thinking">
                <Loader2 size={16} className="spin" aria-hidden="true" />
                <span>Thinking &amp; running routine...</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm stop-inline-btn"
                  onClick={cancelThinking}
                  aria-label="Stop generating"
                >
                  <Square size={11} aria-hidden="true" />
                  <span>Stop</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {confirmToken && (
          <div className="confirm-banner" role="alert">
            <div className="row-inline">
              <ShieldAlert size={16} aria-hidden="true" />
              <span>
                <strong>Confirmation Required:</strong> Run <code>{pendingRoutine}</code>?
              </span>
            </div>
            <div className="confirm-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => sendText('yes')}
                disabled={loading}
              >
                <Check size={14} aria-hidden="true" /> Confirm
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => sendText('no')}
                disabled={loading}
              >
                <X size={14} aria-hidden="true" /> Cancel
              </button>
            </div>
          </div>
        )}

        {recording ? (
          <div className="composer recording-inline">
            <div className="rec-inline-status">
              <span className="rec-dot" aria-hidden="true" />
              <span className="rec-label tabular">{formatTimer(recordSeconds)}</span>
            </div>
            <RecordingWaveform levelRef={micLevelRef} />
            <div className="rec-inline-actions">
              <button
                type="button"
                className="icon-btn rec-trash-btn"
                onClick={cancelRecording}
                aria-label="Discard recording"
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-primary rec-send-btn"
                onClick={() => void stopAndSendRecording()}
                aria-label="Send voice message"
              >
                <Send size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendText(input);
            }}
          >
            <button
              type="button"
              className="mic-btn"
              onClick={toggleRecording}
              disabled={loading}
              aria-label="Record voice command"
            >
              <Mic size={18} aria-hidden="true" />
            </button>
            <textarea
              ref={composerInputRef}
              rows={1}
              value={input}
              aria-label="Message or command"
              onChange={(e) => {
                setInput(e.target.value);
                if (historyIndex !== -1) setHistoryIndex(-1);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (input.trim() && !loading) {
                    sendText(input);
                  }
                  return;
                }
                if (input.includes('\n')) return;
                const userHistory = messages.filter((m) => m.role === 'user').map((m) => m.text);
                if (e.key === 'ArrowUp') {
                  if (userHistory.length === 0) return;
                  e.preventDefault();
                  if (historyIndex === -1) {
                    draftInputRef.current = input;
                  }
                  const nextIdx = Math.min(userHistory.length - 1, historyIndex + 1);
                  setHistoryIndex(nextIdx);
                  setInput(userHistory[userHistory.length - 1 - nextIdx]);
                } else if (e.key === 'ArrowDown') {
                  if (historyIndex === -1) return;
                  e.preventDefault();
                  if (historyIndex === 0) {
                    setHistoryIndex(-1);
                    setInput(draftInputRef.current);
                  } else {
                    const nextIdx = historyIndex - 1;
                    setHistoryIndex(nextIdx);
                    setInput(userHistory[userHistory.length - 1 - nextIdx]);
                  }
                }
              }}
              placeholder={loading ? 'Thinking...' : `Message ${activeCharacter.name} (Shift+Enter for new line, / to focus)...`}
              disabled={loading}
            />
            {loading ? (
              <button
                type="button"
                className="btn btn-secondary composer-round-btn"
                onClick={cancelThinking}
                aria-label="Stop generating"
              >
                <Square size={15} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-primary composer-round-btn"
                disabled={!input.trim()}
                aria-label="Send message"
              >
                <Send size={16} aria-hidden="true" />
              </button>
            )}
          </form>
        )}
      </section>

      <aside className="card inspector-shell">
        <div className="card-header">
          <div className="nav-tabs" style={{ width: '100%', justifyContent: 'space-between' }}>
            <button
              type="button"
              className={`nav-tab ${rightTab === 'avatar' ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => setRightTab('avatar')}
            >
              <span>{activeCharacter.name}</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${rightTab === 'inspector' ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => setRightTab('inspector')}
            >
              <Terminal size={14} />
              <span>Inspector</span>
            </button>
          </div>
        </div>

        {rightTab === 'avatar' ? (
          <>
            <MadeleineAvatar
              mouthOpen={mouthOpen}
              mouthSpread={mouthSpread}
              speaking={speaking}
              listening={recording}
              thinking={loading}
            />
            <div className="mobile-avatar-controls">
              <button
                type="button"
                className={`mic-btn mobile-avatar-mic ${recording ? 'recording' : ''}`}
                onClick={toggleRecording}
                disabled={loading}
                title={recording ? 'Stop recording & send' : 'Tap to speak'}
              >
                {recording ? <Square size={20} /> : <Mic size={20} />}
              </button>
              <span className="mobile-avatar-hint">
                {recording
                  ? `Listening ${formatTimer(recordSeconds)} · Tap to send`
                  : loading
                    ? 'Thinking...'
                    : `Tap mic to talk to ${activeCharacter.name}`}
              </span>
            </div>
          </>
        ) : !lastResponse ? (
          <div className="empty-state">
            Run a voice or text command to inspect matched routines, extracted arguments, and step output.
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.6rem' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowRawJson((v) => !v)}
              >
                {showRawJson ? 'Structured' : 'Raw JSON'}
              </button>
            </div>
            {showRawJson ? (
              <pre className="code-box">
                {JSON.stringify(
                  { ...lastResponse, audioBase64: lastResponse.audioBase64 ? '[base64 wav]' : null },
                  null,
                  2
                )}
              </pre>
            ) : (
              <div className="inspector-body">
                <div className="kv-grid">
                  <div>
                    <span className="kv-label">Status</span>
                    <span className={`tag status-${(lastResponse.status ?? 'CONVERSATIONAL').toLowerCase()}`}>
                      {lastResponse.status}
                    </span>
                  </div>
                  <div>
                    <span className="kv-label">Routine</span>
                    <code>{lastResponse.matchedRoutine ?? 'none (conversational)'}</code>
                  </div>
                  <div>
                    <span className="kv-label">Duration</span>
                    <span>{lastResponse.durationMs ?? 0} ms</span>
                  </div>
                </div>

                {lastResponse.extractedArgs && Object.keys(lastResponse.extractedArgs).length > 0 && (
                  <div className="inspector-section">
                    <h3>Extracted Arguments</h3>
                    <pre className="code-box">{JSON.stringify(lastResponse.extractedArgs, null, 2)}</pre>
                  </div>
                )}

                {lastResponse.stepResults && lastResponse.stepResults.length > 0 && (
                  <div className="inspector-section">
                    <h3>Step Results</h3>
                    <div className="step-results-list">
                      {lastResponse.stepResults.map((step) => (
                        <div key={step.stepIndex} className={`step-result-card ${step.success ? 'ok' : 'fail'}`}>
                          <div className="step-result-head">
                            <span>
                              #{step.stepIndex + 1} · <strong>{step.type}</strong>
                            </span>
                            <span className="mono-dim">
                              {step.exitCode != null ? `exit ${step.exitCode} · ` : ''}
                              {step.durationMs}ms
                            </span>
                          </div>
                          {step.stdout && <pre className="step-io">{step.stdout}</pre>}
                          {step.stderr && <pre className="step-io err">{step.stderr}</pre>}
                          {step.detail && <div className="step-detail">{step.detail}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </aside>
    </div>
  );
}
