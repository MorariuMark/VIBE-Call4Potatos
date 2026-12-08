export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
}

export const AUDIO_SETTINGS_STORAGE_KEY = 'valleyyield:audio_settings';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  masterVolume: 0.7,
  sfxVolume: 0.85,
  musicVolume: 0.35,
};

export function clampVolume(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, Math.round(val * 100) / 100));
}

export function normalizeAudioSettings(raw: Partial<AudioSettings> | null | undefined): AudioSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
  return {
    muted: typeof raw.muted === 'boolean' ? raw.muted : DEFAULT_AUDIO_SETTINGS.muted,
    masterVolume: clampVolume(raw.masterVolume, DEFAULT_AUDIO_SETTINGS.masterVolume),
    sfxVolume: clampVolume(raw.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume),
    musicVolume: clampVolume(raw.musicVolume, DEFAULT_AUDIO_SETTINGS.musicVolume),
  };
}

export function loadAudioSettings(storage?: Pick<Storage, 'getItem'>): AudioSettings {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) return { ...DEFAULT_AUDIO_SETTINGS };
  try {
    const raw = store.getItem(AUDIO_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return normalizeAudioSettings(parsed);
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

export function saveAudioSettings(
  settings: AudioSettings,
  storage?: Pick<Storage, 'setItem'>,
): AudioSettings {
  const clean = normalizeAudioSettings(settings);
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (store) {
    try {
      store.setItem(AUDIO_SETTINGS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota/storage errors
    }
  }
  return clean;
}
