import type { AssistantSettings, ChatResponse, ChatSession, ExecutionLog, Routine } from './types';

const API_BASE: string =
  (typeof window !== 'undefined' &&
    (window as unknown as { electronAPI?: { apiBaseUrl?: string } }).electronAPI?.apiBaseUrl) ||
  '';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, init);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let message = `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(text);
      if (parsed.message) message = parsed.message;
    } catch {
      if (text) message = text.slice(0, 200);
    }
    throw new Error(message);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  sendChat(
    message: string,
    confirmToken: string | null,
    includeAudio: boolean,
    sessionId: string | null = null,
    signal?: AbortSignal
  ): Promise<ChatResponse> {
    return request<ChatResponse>('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, confirmToken, includeAudio, sessionId }),
      signal,
    });
  },

  async streamChat(
    message: string,
    confirmToken: string | null,
    includeAudio: boolean,
    sessionId: string | null,
    handlers: {
      onToken?: (delta: string) => void;
      onSentenceAudio?: (audioBase64: string, text: string) => void;
    },
    signal?: AbortSignal
  ): Promise<ChatResponse> {
    const res = await fetch(`${API_BASE}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, confirmToken, includeAudio, sessionId }),
      signal,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text || `HTTP ${res.status}`);
    }
    if (!res.body) {
      return api.sendChat(message, confirmToken, includeAudio, sessionId, signal);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResponse: ChatResponse | null = null;

    const processEventBlock = (block: string) => {
      const lines = block.split('\n');
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      const dataStr = dataLines.join('\n');
      if (!dataStr) return;

      if (eventName === 'token') {
        const parsed = JSON.parse(dataStr) as { text?: string };
        if (parsed.text) handlers.onToken?.(parsed.text);
      } else if (eventName === 'sentence_audio') {
        const parsed = JSON.parse(dataStr) as { audioBase64?: string; text?: string };
        if (parsed.audioBase64) {
          handlers.onSentenceAudio?.(parsed.audioBase64, parsed.text || '');
        }
      } else if (eventName === 'done') {
        finalResponse = JSON.parse(dataStr) as ChatResponse;
      } else if (eventName === 'error') {
        const parsed = JSON.parse(dataStr) as { message?: string };
        throw new Error(parsed.message || 'Stream error');
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 2);
        if (block) processEventBlock(block);
      }
    }
    if (buffer.trim()) {
      processEventBlock(buffer.trim());
    }
    if (!finalResponse) {
      throw new Error('Stream ended without a final response');
    }
    return finalResponse;
  },

  sendVoice(
    wavBlob: Blob,
    confirmToken: string | null,
    sessionId: string | null = null,
    signal?: AbortSignal
  ): Promise<ChatResponse> {
    const form = new FormData();
    form.append('file', wavBlob, 'recording.wav');
    if (confirmToken) {
      form.append('confirmToken', confirmToken);
    }
    if (sessionId) {
      form.append('sessionId', sessionId);
    }
    return request<ChatResponse>('/api/voice', {
      method: 'POST',
      body: form,
      signal,
    });
  },

  listSessions(): Promise<ChatSession[]> {
    return request<ChatSession[]>('/api/sessions');
  },

  createSession(title?: string): Promise<ChatSession> {
    return request<ChatSession>('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(title ? { title } : {}),
    });
  },

  renameSession(id: string, title: string): Promise<ChatSession> {
    return request<ChatSession>(`/api/sessions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
  },

  deleteSession(id: string): Promise<void> {
    return request<void>(`/api/sessions/${id}`, { method: 'DELETE' });
  },

  async synthesizeTts(
    text: string,
    voice?: string,
    speed?: number,
    engine?: 'PIPER' | 'OPENVOICE'
  ): Promise<Blob | null> {
    const res = await fetch(`${API_BASE}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        ...(engine ? { engine } : {}),
        ...(voice ? { voice } : {}),
        ...(speed ? { speed } : {}),
      }),
    });
    if (res.status === 204 || !res.ok) return null;
    return res.blob();
  },

  listCustomVoices(): Promise<string[]> {
    return request<string[]>('/api/voices/custom');
  },

  uploadCustomVoice(name: string, file: File): Promise<{ name: string; status: string }> {
    const form = new FormData();
    form.append('name', name);
    form.append('file', file);
    return request<{ name: string; status: string }>('/api/voices/custom', {
      method: 'POST',
      body: form,
    });
  },

  deleteCustomVoice(name: string): Promise<void> {
    return request<void>(`/api/voices/custom/${encodeURIComponent(name)}`, { method: 'DELETE' });
  },

  listRoutines(): Promise<Routine[]> {
    return request<Routine[]>('/api/routines');
  },

  createRoutine(routine: Routine): Promise<Routine> {
    return request<Routine>('/api/routines', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(routine),
    });
  },

  updateRoutine(id: string, routine: Routine): Promise<Routine> {
    return request<Routine>(`/api/routines/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(routine),
    });
  },

  deleteRoutine(id: string): Promise<void> {
    return request<void>(`/api/routines/${id}`, { method: 'DELETE' });
  },

  listLogs(limit = 50): Promise<ExecutionLog[]> {
    return request<ExecutionLog[]>(`/api/logs?limit=${limit}`);
  },

  listLogsPaged(page = 0, size = 25): Promise<import('./types').PagedExecutionLogs> {
    return request<import('./types').PagedExecutionLogs>(`/api/logs/paged?page=${page}&size=${size}`);
  },

  listMemories(): Promise<import('./types').UserMemory[]> {
    return request<import('./types').UserMemory[]>('/api/memories');
  },

  createMemory(
    content: string,
    category = 'fact',
    characterId: string | null = null
  ): Promise<import('./types').UserMemory> {
    return request<import('./types').UserMemory>('/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, category, characterId }),
    });
  },

  deleteMemory(id: string): Promise<void> {
    return request<void>(`/api/memories/${id}`, { method: 'DELETE' });
  },

  clearMemories(): Promise<void> {
    return request<void>('/api/memories', { method: 'DELETE' });
  },

  getSettings(): Promise<AssistantSettings> {
    return request<AssistantSettings>('/api/settings');
  },

  updateSettings(settings: Partial<AssistantSettings>): Promise<AssistantSettings> {
    return request<AssistantSettings>('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
  },
};
