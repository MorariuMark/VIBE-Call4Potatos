import { describe, expect, it } from 'vitest';
import {
  AUDIO_SETTINGS_STORAGE_KEY,
  DEFAULT_AUDIO_SETTINGS,
  clampVolume,
  loadAudioSettings,
  normalizeAudioSettings,
  saveAudioSettings,
} from '../audioSettings.js';

describe('audioSettings persistence and validation', () => {
  it('clamps volumes into [0, 1] and falls back cleanly on invalid input', () => {
    expect(clampVolume(-0.4, 0.5)).toBe(0);
    expect(clampVolume(1.8, 0.5)).toBe(1);
    expect(clampVolume(Number.NaN, 0.5)).toBe(0.5);
    expect(clampVolume(0.456, 0.5)).toBe(0.46);

    expect(
      normalizeAudioSettings({ muted: true, masterVolume: 2, sfxVolume: -1, musicVolume: 0.25 }),
    ).toEqual({
      muted: true,
      masterVolume: 1,
      sfxVolume: 0,
      musicVolume: 0.25,
    });
  });

  it('round-trips settings through Storage and tolerates corrupt JSON', () => {
    const map = new Map<string, string>();
    const fakeStorage: Storage = {
      length: 0,
      clear: () => map.clear(),
      key: () => null,
      removeItem: (k) => {
        map.delete(k);
      },
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
    };

    expect(loadAudioSettings(fakeStorage)).toEqual(DEFAULT_AUDIO_SETTINGS);

    saveAudioSettings({ muted: true, masterVolume: 0.5, sfxVolume: 0.9, musicVolume: 0.1 }, fakeStorage);
    expect(loadAudioSettings(fakeStorage)).toEqual({
      muted: true,
      masterVolume: 0.5,
      sfxVolume: 0.9,
      musicVolume: 0.1,
    });

    map.set(AUDIO_SETTINGS_STORAGE_KEY, '{bad-json');
    expect(loadAudioSettings(fakeStorage)).toEqual(DEFAULT_AUDIO_SETTINGS);
  });
});
