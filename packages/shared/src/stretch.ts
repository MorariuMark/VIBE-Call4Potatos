import type {
  CropId,
  FishingCatchDef,
  FishingSnapshot,
  SeasonalEventSnapshot,
  SeasonalThemeId,
  SeasonalTierDef,
} from './types.js';

export const FISHING_COOLDOWN_SECONDS = 30;
export const FISHING_DAILY_CAP = 10;
export const WEEK_MS = 7 * 86_400_000;

export const FISHING_CATCH_TABLE: readonly FishingCatchDef[] = [
  { id: 'river_perch', label: 'River Perch', weight: 35, baseBucks: 12, baseXp: 8, wood: 0 },
  { id: 'brook_trout', label: 'Brook Trout', weight: 25, baseBucks: 18, baseXp: 12, wood: 0 },
  { id: 'driftwood_log', label: 'Driftwood Log', weight: 20, baseBucks: 6, baseXp: 6, wood: 4 },
  { id: 'sunken_chest', label: 'Sunken Supply Crate', weight: 10, baseBucks: 35, baseXp: 18, wood: 2 },
  { id: 'tangled_weed', label: 'River Kelp', weight: 10, baseBucks: 5, baseXp: 5, wood: 0 },
];

export function pickFishingCatch(
  roll0To99: number,
  timingScore0To100: number,
): {
  catchItem: FishingCatchDef;
  timingScore: number;
  bucksGained: number;
  xpGained: number;
  woodGained: number;
} {
  const roll = Math.abs(Math.floor(roll0To99)) % 100;
  let picked = FISHING_CATCH_TABLE[FISHING_CATCH_TABLE.length - 1]!;
  let acc = 0;
  for (const item of FISHING_CATCH_TABLE) {
    acc += item.weight;
    if (roll < acc) {
      picked = item;
      break;
    }
  }

  const timingScore = Math.max(0, Math.min(100, Math.round(timingScore0To100)));
  const mult = 1 + (timingScore / 100) * 0.5;
  return {
    catchItem: picked,
    timingScore,
    bucksGained: Math.round(picked.baseBucks * mult),
    xpGained: Math.round(picked.baseXp * mult),
    woodGained: picked.wood,
  };
}

export function evaluateFishingStatus(
  lastCastAtMs: number | null,
  castsToday: number,
  nowMs: number,
): FishingSnapshot {
  const nextAtMs =
    lastCastAtMs === null ? null : lastCastAtMs + FISHING_COOLDOWN_SECONDS * 1000;
  const remainingMs = nextAtMs === null ? 0 : Math.max(0, nextAtMs - nowMs);
  const clampedToday = Math.max(0, Math.floor(castsToday));
  const castsRemaining = Math.max(0, FISHING_DAILY_CAP - clampedToday);

  return {
    cooldownSeconds: FISHING_COOLDOWN_SECONDS,
    ready: remainingMs === 0 && castsRemaining > 0,
    remainingSeconds: Math.ceil(remainingMs / 1000),
    castsToday: clampedToday,
    dailyCap: FISHING_DAILY_CAP,
    castsRemaining,
    table: FISHING_CATCH_TABLE.map((t) => ({ ...t })),
  };
}

interface SeasonalThemeConfig {
  themeId: SeasonalThemeId;
  title: string;
  subtitle: string;
  seedCropId: CropId;
}

export const SEASONAL_THEMES: readonly SeasonalThemeConfig[] = [
  {
    themeId: 'spring_blossom',
    title: 'Spring Blossom Festival',
    subtitle: 'Harvest crops, deliver Truck Orders & cast at the River Dock for Spring points!',
    seedCropId: 'wheat',
  },
  {
    themeId: 'summer_berry',
    title: 'Summer Berry Jamboree',
    subtitle: 'Sweet summer yields bring extra Farm Bucks & Free Water!',
    seedCropId: 'strawberry',
  },
  {
    themeId: 'autumn_harvest',
    title: 'Autumn Harvest Fair',
    subtitle: 'Cozy crisp harvests count toward golden valley supply crates!',
    seedCropId: 'carrot',
  },
  {
    themeId: 'winter_frost',
    title: 'Winter Solstice Market',
    subtitle: 'Hearty winter deliveries earn cozy Hearth rewards!',
    seedCropId: 'potato',
  },
];

export function getUtcWeekInfo(nowMs: number): {
  weekKey: string;
  weekIndex: number;
  endsAtMs: number;
} {
  const weekIndex = Math.max(0, Math.floor(nowMs / WEEK_MS));
  return {
    weekKey: `week_${weekIndex}`,
    weekIndex,
    endsAtMs: (weekIndex + 1) * WEEK_MS,
  };
}

export function evaluateSeasonalEventStatus(
  points: number,
  claimedTierIndices: readonly number[],
  nowMs: number,
): SeasonalEventSnapshot {
  const { weekKey, weekIndex, endsAtMs } = getUtcWeekInfo(nowMs);
  const theme = SEASONAL_THEMES[weekIndex % SEASONAL_THEMES.length]!;
  const claimedSet = new Set(claimedTierIndices);

  const tiers: SeasonalTierDef[] = [
    {
      tierIndex: 0,
      label: 'Bronze Helper',
      requiredPoints: 5,
      rewardBucks: 40,
      rewardFreeWater: 0.3,
      rewardSeedCropId: theme.seedCropId,
      rewardSeedQty: 2,
      claimed: claimedSet.has(0),
    },
    {
      tierIndex: 1,
      label: 'Silver Steward',
      requiredPoints: 15,
      rewardBucks: 80,
      rewardFreeWater: 0.5,
      rewardSeedCropId: theme.seedCropId,
      rewardSeedQty: 3,
      claimed: claimedSet.has(1),
    },
    {
      tierIndex: 2,
      label: 'Festival Champion',
      requiredPoints: 30,
      rewardBucks: 160,
      rewardFreeWater: 1.0,
      rewardSeedCropId: theme.seedCropId,
      rewardSeedQty: 5,
      claimed: claimedSet.has(2),
    },
  ];

  return {
    weekKey,
    themeId: theme.themeId,
    title: theme.title,
    subtitle: theme.subtitle,
    points: Math.max(0, Math.floor(points)),
    endsAtMs,
    remainingSeconds: Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000)),
    tiers,
  };
}
