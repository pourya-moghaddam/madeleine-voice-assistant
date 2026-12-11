import type { AssistantSettings, CharacterConfig } from './types';

export interface CharacterPreset {
  id: string;
  defaultName: string;
  gender: 'girl' | 'boy' | 'custom';
  vibe: string;
  src: string;
  mouthTop: string;
  defaultPiperVoice: string;
  custom?: boolean;
}

export const CHARACTER_PRESETS: CharacterPreset[] = [
  // Girls
  {
    id: 'amy',
    defaultName: 'Amy',
    gender: 'girl',
    vibe: 'Warm & Classic',
    src: './madeleine-avatar.jpg',
    mouthTop: '40.3%',
    defaultPiperVoice: 'en_US-amy-medium',
  },
  {
    id: 'kristin',
    defaultName: 'Kristin',
    gender: 'girl',
    vibe: 'Cyberpunk Tech',
    src: './avatar-cyber.jpg',
    mouthTop: '46.8%',
    defaultPiperVoice: 'en_US-kristin-medium',
  },
  {
    id: 'cori',
    defaultName: 'Cori',
    gender: 'girl',
    vibe: 'Cozy & Gentle',
    src: './avatar-cozy.jpg',
    mouthTop: '43.2%',
    defaultPiperVoice: 'en_GB-cori-medium',
  },
  {
    id: 'lessac',
    defaultName: 'Lessac',
    gender: 'girl',
    vibe: 'Gothic Kuudere',
    src: './avatar-gothic.jpg',
    mouthTop: '45.2%',
    defaultPiperVoice: 'en_US-lessac-medium',
  },
  {
    id: 'scarlett',
    defaultName: 'Scarlett',
    gender: 'girl',
    vibe: 'Redhead Glam',
    src: './avatar-scarlett.jpg',
    mouthTop: '43.2%',
    defaultPiperVoice: 'en_US-kristin-medium',
  },
  {
    id: 'chloe',
    defaultName: 'Chloe',
    gender: 'girl',
    vibe: 'Golden Lace',
    src: './avatar-chloe.jpg',
    mouthTop: '43.2%',
    defaultPiperVoice: 'en_US-amy-medium',
  },
  // Boys
  {
    id: 'ryan',
    defaultName: 'Ryan',
    gender: 'boy',
    vibe: 'Cool Strategist',
    src: './avatar-ryan.jpg',
    mouthTop: '46.8%',
    defaultPiperVoice: 'en_US-ryan-medium',
  },
  {
    id: 'joe',
    defaultName: 'Joe',
    gender: 'boy',
    vibe: 'Friendly Hoodie',
    src: './avatar-joe.jpg',
    mouthTop: '48.2%',
    defaultPiperVoice: 'en_US-joe-medium',
  },
  {
    id: 'alan',
    defaultName: 'Alan',
    gender: 'boy',
    vibe: 'British Scholar',
    src: './avatar-alan.jpg',
    mouthTop: '45.8%',
    defaultPiperVoice: 'en_GB-alan-medium',
  },
  {
    id: 'bryce',
    defaultName: 'Bryce',
    gender: 'boy',
    vibe: 'Cyber Runner',
    src: './avatar-bryce.jpg',
    mouthTop: '48.8%',
    defaultPiperVoice: 'en_US-bryce-medium',
  },
];

export const PIPER_VOICE_OPTIONS = [
  { id: 'en_US-amy-medium', label: 'Amy (US, Female)' },
  { id: 'en_US-kristin-medium', label: 'Kristin (US, Female)' },
  { id: 'en_GB-cori-medium', label: 'Cori (UK, Female)' },
  { id: 'en_US-lessac-medium', label: 'Lessac (US, Neutral)' },
  { id: 'en_US-ryan-medium', label: 'Ryan (US, Male)' },
  { id: 'en_US-joe-medium', label: 'Joe (US, Male)' },
  { id: 'en_GB-alan-medium', label: 'Alan (UK, Male)' },
  { id: 'en_US-bryce-medium', label: 'Bryce (US, Male)' },
];

export interface ActiveCharacterState {
  id: string;
  name: string;
  src: string;
  mouthTop: string;
  vibe: string;
  config: CharacterConfig;
}

const STORAGE_KEY = 'madeleine-character-state';

export function getAllCharacterPresets(
  characterConfigs?: Record<string, CharacterConfig>
): CharacterPreset[] {
  if (!characterConfigs) return CHARACTER_PRESETS;
  const builtInIds = new Set(CHARACTER_PRESETS.map((p) => p.id));
  const customs: CharacterPreset[] = [];
  for (const [id, cfg] of Object.entries(characterConfigs)) {
    if (!builtInIds.has(id) && cfg) {
      customs.push({
        id,
        defaultName: cfg.name?.trim() || 'Custom',
        gender: 'custom',
        vibe: cfg.vibe?.trim() || 'Custom Persona',
        src: cfg.avatarDataUrl || './madeleine-avatar.jpg',
        mouthTop: cfg.mouthTop || '45.0%',
        defaultPiperVoice: cfg.piperVoice || 'en_US-amy-medium',
        custom: true,
      });
    }
  }
  return [...CHARACTER_PRESETS, ...customs];
}

export function getCharacterPreset(
  id: string,
  characterConfigs?: Record<string, CharacterConfig>
): CharacterPreset {
  const all = getAllCharacterPresets(characterConfigs);
  return all.find((c) => c.id === id) ?? CHARACTER_PRESETS[0];
}

export function buildCharacterConfig(
  preset: CharacterPreset,
  overrides?: Partial<CharacterConfig>
): CharacterConfig {
  return {
    name: overrides?.name?.trim() || preset.defaultName,
    ttsEngine: overrides?.ttsEngine || 'PIPER',
    piperVoice: overrides?.piperVoice || preset.defaultPiperVoice,
    customVoice: overrides?.customVoice || '',
    ttsSpeed: overrides?.ttsSpeed && overrides.ttsSpeed > 0 ? overrides.ttsSpeed : 1.0,
    systemPrompt: overrides?.systemPrompt ?? '',
    vibe: overrides?.vibe ?? preset.vibe,
    avatarDataUrl: overrides?.avatarDataUrl ?? (preset.custom ? preset.src : ''),
    mouthTop: overrides?.mouthTop || preset.mouthTop,
    custom: overrides?.custom ?? Boolean(preset.custom),
    behaviorMode: overrides?.behaviorMode || 'STRICT',
  };
}

export function resolveActiveCharacter(settings?: Partial<AssistantSettings>): ActiveCharacterState {
  const id = settings?.activeCharacterId || 'amy';
  const preset = getCharacterPreset(id, settings?.characterConfigs);
  const cfg = buildCharacterConfig(preset, settings?.characterConfigs?.[preset.id]);
  return {
    id: preset.id,
    name: cfg.name,
    src: cfg.avatarDataUrl || preset.src,
    mouthTop: cfg.mouthTop || preset.mouthTop,
    vibe: cfg.vibe || preset.vibe,
    config: cfg,
  };
}

export function getCachedActiveCharacter(): ActiveCharacterState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ActiveCharacterState;
      if (parsed?.id && parsed?.src) return parsed;
    }
  } catch {
    // Ignore invalid cache
  }
  return resolveActiveCharacter();
}

export function publishActiveCharacter(state: ActiveCharacterState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  window.dispatchEvent(new CustomEvent('madeleine-character-change', { detail: state }));
}

/**
 * Center-crops and scales an uploaded image File to a lightweight 360x480 (3:4) JPEG data URL.
 */
export function resizeImageToPortraitDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        const targetRatio = 3 / 4;
        const srcRatio = img.width / img.height;
        const rawDataUrl = String(reader.result);

        if (file.size <= 2_500_000 && Math.abs(srcRatio - targetRatio) <= 0.1) {
          resolve(rawDataUrl);
          return;
        }

        const targetW = Math.min(1200, Math.max(768, img.width));
        const targetH = Math.round(targetW / targetRatio);

        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;

        if (srcRatio > targetRatio) {
          sw = img.height * targetRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / targetRatio;
          sy = Math.max(0, (img.height - sh) * 0.25);
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.95));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Converts a local/relative image URL into a JPEG data URL for portable Character Pack export.
 */
export function imageUrlToDataUrl(url: string): Promise<string> {
  if (url.startsWith('data:')) return Promise.resolve(url);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => reject(new Error('Failed to load portrait image'));
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 360;
      canvas.height = img.naturalHeight || 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    img.src = url;
  });
}
