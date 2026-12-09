import type { CameraPresetId, TimeOfDay, VisualFilterSettings } from '@valleyyield/shared';
import { getInitialVisualSettings } from '../scene/PostFxPipeline.js';

export const UI_SETTINGS_STORAGE_KEY = 'valleyyield:ui_settings';

export interface UiSettings {
  filters: VisualFilterSettings;
  preset: CameraPresetId;
  lockToDay: boolean;
}

/**
 * Maps local wall-clock hour into ValleyYield's 3-phase ambient atmosphere (D4).
 */
export function getLocalClockTimeOfDay(date: Date = new Date()): TimeOfDay {
  const hour = date.getHours();
  if (hour >= 6 && hour < 18) return 'day';
  if (hour >= 18 && hour < 21) return 'sunset';
  return 'night';
}

const VALID_CAMERA_PRESETS: ReadonlySet<CameraPresetId> = new Set<CameraPresetId>([
  'overview',
  'homestead',
  'plots',
  'farmer',
  'barn',
  'forest',
  'windmill',
  'mine',
  'dock',
  'market',
  'orders',
]);

export function isValidCameraPreset(val: unknown): val is CameraPresetId {
  return typeof val === 'string' && VALID_CAMERA_PRESETS.has(val as CameraPresetId);
}

export function normalizeUiSettings(
  raw: { filters?: Partial<VisualFilterSettings> | null; preset?: unknown; lockToDay?: unknown } | null | undefined,
  viewportWidth: number,
): UiSettings {
  const defaults = getInitialVisualSettings(viewportWidth);
  if (!raw || typeof raw !== 'object') {
    return { filters: defaults, preset: 'overview', lockToDay: false };
  }
  const f = raw.filters && typeof raw.filters === 'object' ? raw.filters : {};
  const filters: VisualFilterSettings = {
    outlines: typeof f.outlines === 'boolean' ? f.outlines : defaults.outlines,
    ps1Pixel: typeof f.ps1Pixel === 'boolean' ? f.ps1Pixel : defaults.ps1Pixel,
    dof: typeof f.dof === 'boolean' ? f.dof : defaults.dof,
    bloom: typeof f.bloom === 'boolean' ? f.bloom : defaults.bloom,
    shadows: typeof f.shadows === 'boolean' ? f.shadows : defaults.shadows,
    hud: typeof f.hud === 'boolean' ? f.hud : defaults.hud,
  };
  return {
    filters,
    preset: isValidCameraPreset(raw.preset) ? raw.preset : 'overview',
    lockToDay: typeof raw.lockToDay === 'boolean' ? raw.lockToDay : false,
  };
}

export function loadUiSettings(
  viewportWidth: number,
  storage?: Pick<Storage, 'getItem'>,
): UiSettings {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) {
    return { filters: getInitialVisualSettings(viewportWidth), preset: 'overview', lockToDay: false };
  }
  try {
    const raw = store.getItem(UI_SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { filters: getInitialVisualSettings(viewportWidth), preset: 'overview', lockToDay: false };
    }
    const parsed = JSON.parse(raw) as {
      filters?: Partial<VisualFilterSettings> | null;
      preset?: unknown;
      lockToDay?: unknown;
    };
    return normalizeUiSettings(parsed, viewportWidth);
  } catch {
    return { filters: getInitialVisualSettings(viewportWidth), preset: 'overview', lockToDay: false };
  }
}

export function saveUiSettings(
  settings: UiSettings,
  viewportWidth = 1280,
  storage?: Pick<Storage, 'setItem'>,
): UiSettings {
  const clean = normalizeUiSettings(settings, viewportWidth);
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (store) {
    try {
      store.setItem(UI_SETTINGS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota/storage errors
    }
  }
  return clean;
}
