import type { GeoRpmTier, PlayableMinigameId } from './types.js';

export const PLAYABLE_MINIGAME_IDS: readonly PlayableMinigameId[] = [
  'rain_catcher',
  'well_pump',
  'crow_scare',
  'whack_a_mole',
  'farm_memory',
  'crop_crush',
] as const;

export const MINIGAME_DAILY_CAP = 15;
export const MINIGAME_COOLDOWN_SECONDS = 45;
export const AD_MIN_WATCH_SECONDS = 5;
export const FIRST_PLAY_DAILY_BUCKS_BONUS = 15;
export const FEATURED_GAME_BUCKS_BONUS = 5;

export const GEO_RPM_WATER_CAPS: Record<GeoRpmTier, number> = {
  tier1: 0.8,
  tier2: 0.41,
  tier3: 0.18,
};

export const GEO_RPM_MULTIPLIERS: Record<GeoRpmTier, number> = {
  tier1: 1.0,
  tier2: 0.52,
  tier3: 0.24,
};

export interface MinigameConfig {
  id: PlayableMinigameId;
  title: string;
  minDurationSeconds: number;
  maxScore: number;
}

export const MINIGAME_CONFIGS: Record<PlayableMinigameId, MinigameConfig> = {
  rain_catcher: {
    id: 'rain_catcher',
    title: 'Rain Catcher',
    minDurationSeconds: 5,
    maxScore: 40,
  },
  well_pump: {
    id: 'well_pump',
    title: 'Well Pump Rhythm',
    minDurationSeconds: 5,
    maxScore: 40,
  },
  crow_scare: {
    id: 'crow_scare',
    title: 'Crow Shooter',
    minDurationSeconds: 5,
    maxScore: 40,
  },
  whack_a_mole: {
    id: 'whack_a_mole',
    title: 'Whack-a-Mole',
    minDurationSeconds: 8,
    maxScore: 40,
  },
  farm_memory: {
    id: 'farm_memory',
    title: 'Farm Memory',
    minDurationSeconds: 5,
    maxScore: 40,
  },
  crop_crush: {
    id: 'crop_crush',
    title: 'Crop Crush',
    minDurationSeconds: 8,
    maxScore: 40,
  },
};

export function isPlayableMinigameId(id: string): id is PlayableMinigameId {
  return (PLAYABLE_MINIGAME_IDS as readonly string[]).includes(id);
}

export function getUtcDayBoundsMs(nowMs: number): { startMs: number; endMs: number } {
  const d = new Date(nowMs);
  const startMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return { startMs, endMs: startMs + 86_400_000 };
}

export function getDailyFeaturedMinigameId(nowMs: number): PlayableMinigameId {
  const dayNumber = Math.floor(nowMs / 86_400_000);
  const idx = Math.abs(dayNumber) % PLAYABLE_MINIGAME_IDS.length;
  return PLAYABLE_MINIGAME_IDS[idx];
}

export function normalizeGeoRpmTier(raw: string | undefined | null): GeoRpmTier {
  if (raw === 'tier2' || raw === 'tier3') return raw;
  return 'tier1';
}

/**
 * Calculates Geo/RPM-scaled backed water reward strictly bounded by GEO_RPM_WATER_CAPS[tier].
 */
export function calculateMinigameWaterReward(
  score: number | undefined,
  maxScore: number,
  geoTier: GeoRpmTier,
): number {
  const clamped =
    score !== undefined ? Math.max(0, Math.min(maxScore, Math.floor(score))) : undefined;
  const baseTier1 =
    clamped !== undefined ? 0.55 + Math.min(0.2, clamped * 0.01) : 0.6;
  const scaled = Math.round(baseTier1 * GEO_RPM_MULTIPLIERS[geoTier] * 10000) / 10000;
  return Math.min(GEO_RPM_WATER_CAPS[geoTier], scaled);
}
