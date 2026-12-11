import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Mic, Pin, PinOff, Send, Square, X } from 'lucide-react';
import { api } from '../api';
import {
  getCachedActiveCharacter,
  publishActiveCharacter,
  resolveActiveCharacter,
  type ActiveCharacterState,
} from '../avatars';
import type { ChatResponse } from '../types';
import { startWavRecording, type WavRecordingSession } from '../utils/wavRecorder';
import { MadeleineAvatar } from './MadeleineAvatar';

export function CompanionOverlay() {
  const [character, setCharacter] = useState<ActiveCharacterState>(getCachedActiveCharacter);
  const [caption, setCaption] = useState<string>('Listening...');
  const [transcript, setTranscript] = useState<string>('');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [mouthOpen, setMouthOpen] = useState(0);
  const [mouthSpread, setMouthSpread] = useState(0.35);

  const recSessionRef = useRef<WavRecordingSession | null>(null);
  const audioQueueRef = useRef<string[]>([]);
  const playingQueueRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const companionSessionIdRef = useRef<string | null>(
    typeof window !== 'undefined' ? localStorage.getItem('madeleine-companion-session-id') : null
  );
  const stopRecordingAndSendRef = useRef<() => Promise<void>>(async () => {});
  const pinnedRef = useRef(pinned);
  pinnedRef.current = pinned;

  const getCompanionSessionId = useCallback(async (): Promise<string | null> => {
    try {
      const sessions = await api.listSessions();
      const cached = companionSessionIdRef.current;
      if (cached && sessions.some((s) => s.id === cached)) {
        return cached;
      }
      const existing = sessions.find((s) => s.title === 'Quick Companion');
      if (existing) {
        companionSessionIdRef.current = existing.id;
        localStorage.setItem('madeleine-companion-session-id', existing.id);
        return existing.id;
      }
      const created = await api.createSession('Quick Companion');
      companionSessionIdRef.current = created.id;
      localStorage.setItem('madeleine-companion-session-id', created.id);
      return created.id;
    } catch {
      return companionSessionIdRef.current;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    if (pinnedRef.current) return;
    autoHideTimerRef.current = window.setTimeout(() => {
      if (!pinnedRef.current) {
        void window.electronAPI?.hideOverlay?.();
      }
    }, 5500);
  }, []);

  const clearAutoHide = useCallback(() => {
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('overlay-mode');
    void api.getSettings().then((s) => {
      const resolved = resolveActiveCharacter(s);
      setCharacter(resolved);
      publishActiveCharacter(resolved);
    }).catch(() => {});
    return () => {
      document.documentElement.classList.remove('overlay-mode');
    };
  }, []);

  const getVolume = () => {
    const raw = localStorage.getItem('madeleine-tts-volume');
    const saved = raw === null ? 0.85 : Number(raw);
    return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
  };

  const playNextInQueue = useCallback(async () => {
    if (playingQueueRef.current) return;
    const next = audioQueueRef.current.shift();
    if (!next) {
      setSpeaking(false);
      setMouthOpen(0);
      window.electronAPI?.setTtsSpeaking?.(false);
      scheduleAutoHide();
      return;
    }

    playingQueueRef.current = true;
    clearAutoHide();
    setSpeaking(true);
    window.electronAPI?.setTtsSpeaking?.(true);

    try {
      const byteStr = atob(next);
      const bytes = new Uint8Array(byteStr.length);
      for (let i = 0; i < byteStr.length; i++) bytes[i] = byteStr.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = getVolume();

      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') await ctx.resume();

      const src = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      analyser.connect(ctx.destination);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        let high = 0;
        for (let i = 0; i < data.length; i++) {
          sum += data[i];
          if (i > data.length * 0.35) high += data[i];
        }
        const avg = sum / Math.max(1, data.length) / 255;
        const spread = high / Math.max(1, data.length * 0.65) / 255;
        setMouthOpen(Math.min(1, avg * 2.8));
        setMouthSpread(Math.min(1, 0.25 + spread * 2.2));
        rafRef.current = requestAnimationFrame(tick);
      };

      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        rafRef.current = requestAnimationFrame(tick);
        void audio.play().catch(() => resolve());
      });

      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore playback errors
    } finally {
      playingQueueRef.current = false;
      void playNextInQueue();
    }
  }, [clearAutoHide, scheduleAutoHide]);

  const enqueueAudio = useCallback(
    (b64: string) => {
      audioQueueRef.current.push(b64);
      void playNextInQueue();
    },
    [playNextInQueue]
  );

  const runSideEffects = useCallback((res: Partial<ChatResponse>) => {
    for (const step of res.stepResults ?? []) {
      if (!step.success || !step.stdout) continue;
      if (step.type === 'OPEN_URL' && step.detail?.startsWith('URL ready for client:')) {
        if (window.electronAPI?.openUrl) {
          void window.electronAPI.openUrl(step.stdout);
        } else {
          window.open(step.stdout, '_blank', 'noopener,noreferrer');
        }
      } else if (step.type === 'HOST_ACTION') {
        try {
          const parsed = JSON.parse(step.stdout) as { command?: string; workspace?: string };
          if (parsed.command) {
            void window.electronAPI?.runHostAction({
              command: parsed.command,
              workspace: parsed.workspace,
            });
          }
        } catch {
          // Ignore malformed host action
        }
      }
    }
  }, []);

  const sendCommand = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      clearAutoHide();
      setTranscript(trimmed);
      setCaption('Thinking...');
      setLoading(true);
      let streamed = '';
      try {
        const sid = await getCompanionSessionId();
        const res = await api.streamChat(trimmed, null, true, sid, {
          onToken: (delta) => {
            streamed += delta;
            setCaption(streamed);
          },
          onSentenceAudio: (b64) => {
            enqueueAudio(b64);
          },
        });
        setCaption(res.reply || streamed || 'Done.');
        runSideEffects(res);
        if (!playingQueueRef.current && audioQueueRef.current.length === 0) {
          scheduleAutoHide();
        }
      } catch (err) {
        setCaption(err instanceof Error ? err.message : 'Request failed');
        scheduleAutoHide();
      } finally {
        setLoading(false);
      }
    },
    [clearAutoHide, enqueueAudio, getCompanionSessionId, runSideEffects, scheduleAutoHide]
  );

  const stopRecordingAndSend = useCallback(async () => {
    const sess = recSessionRef.current;
    recSessionRef.current = null;
    setRecording(false);
    if (!sess) return;
    const blob = await sess.stop();
    if (!blob || blob.size < 800) {
      setCaption('Ready');
      scheduleAutoHide();
      return;
    }
    setLoading(true);
    setCaption('Transcribing...');
    try {
      const sid = await getCompanionSessionId();
      const res = await api.sendVoice(blob, null, sid);
      setTranscript(res.transcript || '');
      setCaption(res.reply || 'Done.');
      runSideEffects(res);
      if (res.audioBase64) {
        enqueueAudio(res.audioBase64);
      } else {
        scheduleAutoHide();
      }
    } catch (err) {
      setCaption(err instanceof Error ? err.message : 'Voice failed');
      scheduleAutoHide();
    } finally {
      setLoading(false);
    }
  }, [enqueueAudio, getCompanionSessionId, runSideEffects, scheduleAutoHide]);

  stopRecordingAndSendRef.current = stopRecordingAndSend;

  const startRecording = useCallback(async () => {
    if (recording || loading) return;
    clearAutoHide();
    try {
      const sess = await startWavRecording({
        onAutoStop: () => {
          void stopRecordingAndSendRef.current();
        },
      });
      recSessionRef.current = sess;
      setRecording(true);
      setTranscript('');
      setCaption('Listening...');
    } catch {
      setCaption('Microphone unavailable');
    }
  }, [clearAutoHide, loading, recording]);

  const cancelRecording = useCallback(() => {
    const sess = recSessionRef.current;
    recSessionRef.current = null;
    setRecording(false);
    if (sess) {
      void sess.stop().catch(() => {});
    }
    setCaption('Ready');
  }, []);

  useEffect(() => {
    if (!window.electronAPI) return;
    return window.electronAPI.onWakeTriggered((payload) => {
      clearAutoHide();
      if (payload?.command) {
        void sendCommand(payload.command);
      } else {
        void startRecording();
      }
    });
  }, [clearAutoHide, sendCommand, startRecording]);

  return (
    <div className="companion-overlay">
      <div className="overlay-header">
        <span className="overlay-title">{character.name}</span>
        <div className="overlay-actions">
          <button
            type="button"
            className={`icon-btn overlay-icon-btn ${pinned ? 'active' : ''}`}
            onClick={() => {
              setPinned((p) => !p);
              clearAutoHide();
            }}
            aria-label={pinned ? 'Unpin companion' : 'Pin companion'}
            aria-pressed={pinned}
          >
            {pinned ? <PinOff size={13} aria-hidden="true" /> : <Pin size={13} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="icon-btn overlay-icon-btn"
            onClick={() => {
              cancelRecording();
              clearAutoHide();
              void window.electronAPI?.expandMainWindow?.();
            }}
            aria-label="Open full window"
          >
            <Maximize2 size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn overlay-icon-btn"
            onClick={() => {
              cancelRecording();
              clearAutoHide();
              void window.electronAPI?.hideOverlay?.();
            }}
            aria-label="Hide companion"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="overlay-avatar-wrap">
        <MadeleineAvatar
          mouthOpen={mouthOpen}
          mouthSpread={mouthSpread}
          speaking={speaking}
          listening={recording}
          thinking={loading}
        />
      </div>

      <div className="overlay-caption" aria-live="polite">
        {transcript && <div className="overlay-transcript">“{transcript}”</div>}
        <div className="overlay-reply">{caption}</div>
      </div>

      <form
        className="overlay-controls"
        onSubmit={(e) => {
          e.preventDefault();
          const val = input.trim();
          if (!val) return;
          setInput('');
          void sendCommand(val);
        }}
      >
        <button
          type="button"
          className={`mic-btn overlay-mic-btn ${recording ? 'recording' : ''}`}
          onClick={() => (recording ? void stopRecordingAndSend() : void startRecording())}
          disabled={loading}
          aria-label={recording ? 'Stop and send voice' : 'Start voice command'}
        >
          {recording ? <Square size={15} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
        </button>
        <textarea
          rows={1}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${Math.min(e.target.scrollHeight, 84)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              const val = input.trim();
              if (!val || loading || recording) return;
              setInput('');
              (e.target as HTMLTextAreaElement).style.height = 'auto';
              void sendCommand(val);
            }
          }}
          placeholder={`Ask ${character.name}...`}
          aria-label="Quick command"
          disabled={loading || recording}
        />
        <button
          type="submit"
          className="btn btn-primary overlay-send-btn"
          disabled={!input.trim() || loading || recording}
          aria-label="Send command"
        >
          <Send size={14} aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
