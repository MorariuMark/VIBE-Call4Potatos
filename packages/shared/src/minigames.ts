import type { PlayableMinigameId } from './types.js';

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
