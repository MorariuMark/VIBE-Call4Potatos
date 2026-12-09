import { describe, expect, it } from 'vitest';
import {
  UI_SETTINGS_STORAGE_KEY,
  getLocalClockTimeOfDay,
  loadUiSettings,
  saveUiSettings,
  type UiSettings,
} from '../uiSettings.js';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

describe('uiSettings localStorage persistence (S1.8)', () => {
  it('respects desktop and mobile default filters on first visit', () => {
    const store = createMemoryStorage();
    const desktop = loadUiSettings(1280, store);
    expect(desktop.preset).toBe('overview');
    expect(desktop.filters.bloom).toBe(true);
    expect(desktop.filters.shadows).toBe(true);

    const mobile = loadUiSettings(390, store);
    expect(mobile.preset).toBe('overview');
    expect(mobile.filters.bloom).toBe(false);
    expect(mobile.filters.dof).toBe(false);
    expect(mobile.filters.shadows).toBe(false);
  });

  it('persists and reloads valid filter toggles and camera presets', () => {
    const store = createMemoryStorage();
    const saved: UiSettings = {
      filters: {
        outlines: false,
        ps1Pixel: true,
        dof: false,
        bloom: false,
        shadows: true,
        hud: true,
      },
      preset: 'plots',
      lockToDay: true,
    };
    saveUiSettings(saved, 1280, store);

    const loaded = loadUiSettings(1280, store);
    expect(loaded).toEqual(saved);
  });

  it('falls back safely on corrupt JSON, wrong types, or invalid camera presets', () => {
    const corrupt = createMemoryStorage({ [UI_SETTINGS_STORAGE_KEY]: '{not json' });
    expect(loadUiSettings(1280, corrupt).preset).toBe('overview');

    const badFields = createMemoryStorage({
      [UI_SETTINGS_STORAGE_KEY]: JSON.stringify({
        filters: { outlines: 'yes', ps1Pixel: true },
        preset: 'moon_base',
      }),
    });
    const normalized = loadUiSettings(1280, badFields);
    expect(normalized.preset).toBe('overview');
    expect(normalized.filters.outlines).toBe(true);
    expect(normalized.filters.ps1Pixel).toBe(true);
    expect(normalized.lockToDay).toBe(false);
  });

  it('maps local hours to real-time Day, Sunset, and Night phases (S6.5 / D4)', () => {
    expect(getLocalClockTimeOfDay(new Date(2026, 5, 1, 9, 0))).toBe('day');
    expect(getLocalClockTimeOfDay(new Date(2026, 5, 1, 17, 59))).toBe('day');
    expect(getLocalClockTimeOfDay(new Date(2026, 5, 1, 18, 0))).toBe('sunset');
    expect(getLocalClockTimeOfDay(new Date(2026, 5, 1, 20, 30))).toBe('sunset');
    expect(getLocalClockTimeOfDay(new Date(2026, 5, 1, 21, 0))).toBe('night');
    expect(getLocalClockTimeOfDay(new Date(2026, 5, 1, 3, 15))).toBe('night');
  });
});
