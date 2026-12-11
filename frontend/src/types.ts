export type ExecutionStatus =
  | 'SUCCESS'
  | 'FAILED'
  | 'PENDING_CONFIRMATION'
  | 'CANCELLED'
  | 'CONVERSATIONAL';

export type StepType = 'SHELL' | 'OPEN_URL' | 'WAIT' | 'SPEAK' | 'HTTP' | 'HOST_ACTION';

export type LlmProviderType = 'GEMINI' | 'OLLAMA' | 'GROQ' | 'OPENROUTER' | 'OPENCODE';

export type TtsEngineType = 'PIPER' | 'OPENVOICE';

export type CharacterBehaviorMode = 'STRICT' | 'IMMERSIVE';

export interface StepExecutionResult {
  stepIndex: number;
  type: StepType;
  success: boolean;
  exitCode?: number | null;
  stdout?: string | null;
  stderr?: string | null;
  detail?: string | null;
  durationMs: number;
}

export interface ChatResponse {
  transcript: string;
  reply: string;
  matchedRoutine?: string | null;
  extractedArgs?: Record<string, string>;
  status: ExecutionStatus;
  requiresConfirmation: boolean;
  confirmToken?: string | null;
  stepResults?: StepExecutionResult[];
  audioBase64?: string | null;
  durationMs: number;
  sessionId?: string | null;
}

export interface ChatMessageEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'TEXT' | 'VOICE';
  matchedRoutine?: string | null;
  status?: ExecutionStatus;
  extractedArgs?: Record<string, string>;
  stepResults?: StepExecutionResult[];
  durationMs?: number;
  createdAt?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessageEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface RoutineParameter {
  name: string;
  description: string;
  defaultValue: string;
  required: boolean;
}

export interface RoutineStep {
  type: StepType;
  command?: string;
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  seconds?: number;
  text?: string;
  workspace?: string;
}

export interface Routine {
  id?: string;
  name: string;
  description: string;
  triggers: string[];
  parameters: RoutineParameter[];
  steps: RoutineStep[];
  requiresConfirmation: boolean;
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExecutionLog {
  id: string;
  source: string;
  transcript: string;
  matchedRoutineId?: string | null;
  matchedRoutineName?: string | null;
  extractedArgs?: Record<string, string>;
  status: ExecutionStatus;
  stepResults?: StepExecutionResult[];
  assistantReply?: string | null;
  durationMs: number;
  createdAt: string;
}

export interface PagedExecutionLogs {
  content: ExecutionLog[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  last: boolean;
}

export interface UserMemory {
  id: string;
  content: string;
  category: string;
  characterId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CharacterConfig {
  name: string;
  ttsEngine: TtsEngineType;
  piperVoice: string;
  customVoice: string;
  ttsSpeed: number;
  systemPrompt?: string;
  vibe?: string;
  avatarDataUrl?: string;
  mouthTop?: string;
  custom?: boolean;
  behaviorMode?: CharacterBehaviorMode;
}

export interface CharacterPack {
  version: 1;
  id: string;
  vibe: string;
  mouthTop: string;
  avatarDataUrl: string;
  config: CharacterConfig;
}

export interface AssistantSettings {
  id?: string;
  activeProvider: LlmProviderType;
  geminiApiKey: string;
  geminiModel: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  groqApiKey: string;
  groqModel: string;
  openrouterApiKey: string;
  openrouterModel: string;
  opencodeApiKey: string;
  opencodeModel: string;
  ttsEnabled: boolean;
  ttsEngine: TtsEngineType;
  ttsVoice: string;
  customVoice: string;
  ttsSpeed: number;
  activeCharacterId?: string;
  language?: string;
  characterConfigs?: Record<string, CharacterConfig>;
  updatedAt?: string;
}

export interface WakeConfig {
  enabled: boolean;
  wakePhrase: string;
  whisperUrl: string;
  overlayEnabled?: boolean;
}

export interface ElectronAPI {
  apiBaseUrl: string;
  openUrl: (url: string) => Promise<void>;
  runHostAction: (payload: { command: string; workspace?: string }) => Promise<{ ok: boolean; error?: string }>;
  getWakeConfig: () => Promise<WakeConfig>;
  setWakeConfig: (patch: Partial<WakeConfig>) => Promise<WakeConfig>;
  showOverlay?: () => Promise<void>;
  hideOverlay?: () => Promise<void>;
  expandMainWindow?: () => Promise<void>;
  setTtsSpeaking?: (speaking: boolean) => void;
  onWakeTriggered: (cb: (payload: { transcript?: string; command?: string }) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
