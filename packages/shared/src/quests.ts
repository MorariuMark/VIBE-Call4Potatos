import type { CropId } from './types.js';

export type GameEventType =
  | 'plant_crop'
  | 'water_plot'
  | 'harvest_crop'
  | 'golden_harvest'
  | 'sell_crop'
  | 'buy_seed'
  | 'chop_tree'
  | 'rain_barrel_collect'
  | 'truck_order_complete'
  | 'boat_crate_loaded'
  | 'boat_contract_complete'
  | 'minigame_complete'
  | 'buy_plot'
  | 'upgrade_shed'
  | 'repair_barn'
  | 'unlock_zone';

export type QuestCategory = 'tutorial' | 'daily' | 'achievement';

export type QuestFocusTarget =
  | 'plots'
  | 'market'
  | 'forest'
  | 'rain_barrel'
  | 'orders'
  | 'well'
  | 'shed'
  | 'barn'
  | 'boat';

export interface ProfileStatsSnapshot {
  cropsPlanted: number;
  plotsWatered: number;
  cropsHarvested: number;
  goldenHarvests: number;
  cropsSold: number;
  seedsBought: number;
  treesChopped: number;
  rainBarrelsCollected: number;
  truckOrdersCompleted: number;
  boatCratesLoaded: number;
  boatContractsCompleted: number;
  minigamesCompleted: number;
  plotsBought: number;
  zonesUnlocked: number;
}

export interface QuestReward {
  bucks: number;
  xp: number;
  freeWater: number;
  seeds?: Partial<Record<CropId, number>>;
  cosmeticId?: string;
}

export interface QuestDef {
  id: string;
  category: QuestCategory;
  stepNumber?: number;
  title: string;
  description: string;
  hint: string;
  eventType: GameEventType;
  targetCount: number;
  prerequisiteQuestId?: string;
  focusTarget: QuestFocusTarget;
  reward: QuestReward;
  statKey?: keyof ProfileStatsSnapshot;
  minLevel?: number;
  minShedTier?: number;
  requiresBarnRepaired?: boolean;
}

export interface QuestProgressSnapshot {
  questId: string;
  periodKey: string;
  category: QuestCategory;
  stepNumber?: number;
  title: string;
  description: string;
  hint: string;
  focusTarget: QuestFocusTarget;
  progress: number;
  targetCount: number;
  unlocked: boolean;
  completed: boolean;
  claimed: boolean;
  reward: QuestReward;
}

export interface DailyStreakDayReward {
  day: number;
  bucks: number;
  freeWater: number;
  seeds?: Partial<Record<CropId, number>>;
  cosmeticId?: string;
  label: string;
}

export interface DailyStreakSnapshot {
  currentStreak: number;
  canClaimToday: boolean;
  nextDayNumber: number;
  utcToday: string;
  lastClaimUtcDay: string | null;
  rewards: DailyStreakDayReward[];
}

export interface QuestStateSnapshot {
  tutorialSkipped: boolean;
  tutorial: QuestProgressSnapshot[];
  daily: QuestProgressSnapshot[];
  achievements: QuestProgressSnapshot[];
  dailyStreak: DailyStreakSnapshot;
  stats: ProfileStatsSnapshot;
  unlockedCosmetics: string[];
}

export function getUtcDayKey(nowMs: number): string {
  const d = new Date(nowMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const TUTORIAL_QUEST_DEFS: readonly QuestDef[] = [
  {
    id: 'tut_01',
    category: 'tutorial',
    stepNumber: 1,
    title: 'Plant Your First Crop',
    description: 'Tap a dirt plot with Wheat Seeds equipped to plant.',
    hint: 'Click one of your 3 dirt plots in the Starter Yard!',
    eventType: 'plant_crop',
    targetCount: 1,
    focusTarget: 'plots',
    reward: { bucks: 5, xp: 5, freeWater: 0 },
  },
  {
    id: 'tut_02',
    category: 'tutorial',
    stepNumber: 2,
    title: 'Water the Sprouts',
    description: 'Tap the planted plot again to water your Wheat (grows in 60s!).',
    hint: 'Watered crops turn golden fast — keep an eye on the bubble!',
    eventType: 'water_plot',
    targetCount: 1,
    prerequisiteQuestId: 'tut_01',
    focusTarget: 'plots',
    reward: { bucks: 5, xp: 5, freeWater: 0 },
  },
  {
    id: 'tut_03',
    category: 'tutorial',
    stepNumber: 3,
    title: 'Harvest Ripe Wheat',
    description: 'Tap the green Ready bubble or use Harvest All to collect.',
    hint: 'Wheat matures in just 60 seconds!',
    eventType: 'harvest_crop',
    targetCount: 1,
    prerequisiteQuestId: 'tut_02',
    focusTarget: 'plots',
    reward: { bucks: 10, xp: 10, freeWater: 0 },
  },
  {
    id: 'tut_04',
    category: 'tutorial',
    stepNumber: 4,
    title: 'Sell at Village Market',
    description: 'Open Market and sell harvested crops for Farm Bucks.',
    hint: 'Farm Bucks fund seeds, new plots, and buildings.',
    eventType: 'sell_crop',
    targetCount: 1,
    prerequisiteQuestId: 'tut_03',
    focusTarget: 'market',
    reward: { bucks: 15, xp: 10, freeWater: 0 },
  },
  {
    id: 'tut_05',
    category: 'tutorial',
    stepNumber: 5,
    title: 'Buy More Seeds',
    description: 'Restock Wheat or Potato seeds from Village Market.',
    hint: 'Potatoes yield higher Bucks & XP over 15 minutes!',
    eventType: 'buy_seed',
    targetCount: 1,
    prerequisiteQuestId: 'tut_04',
    focusTarget: 'market',
    reward: { bucks: 10, xp: 10, freeWater: 0, seeds: { wheat: 2 } },
  },
  {
    id: 'tut_06',
    category: 'tutorial',
    stepNumber: 6,
    title: 'Chop Pine Timber',
    description: 'Click a Pine Tree on the hillside to gather Wood (3s).',
    hint: 'Wood upgrades your Shed and repairs the Broken Barn!',
    eventType: 'chop_tree',
    targetCount: 1,
    prerequisiteQuestId: 'tut_05',
    focusTarget: 'forest',
    reward: { bucks: 15, xp: 12, freeWater: 0 },
  },
  {
    id: 'tut_07',
    category: 'tutorial',
    stepNumber: 7,
    title: 'Collect Rain Barrel Water',
    description: 'Open your Rain Barrel beside the Farmhouse and collect free water.',
    hint: 'Rain Barrels refill passively while you farm!',
    eventType: 'rain_barrel_collect',
    targetCount: 1,
    prerequisiteQuestId: 'tut_06',
    focusTarget: 'rain_barrel',
    reward: { bucks: 15, xp: 10, freeWater: 0 },
  },
  {
    id: 'tut_08',
    category: 'tutorial',
    stepNumber: 8,
    title: 'Complete a Truck Order',
    description: 'Deliver crops at the Order Board / Delivery Truck.',
    hint: 'Truck orders pay generous Farm Bucks + XP bonuses!',
    eventType: 'truck_order_complete',
    targetCount: 1,
    prerequisiteQuestId: 'tut_07',
    focusTarget: 'orders',
    reward: { bucks: 25, xp: 15, freeWater: 0 },
  },
  {
    id: 'tut_09',
    category: 'tutorial',
    stepNumber: 9,
    title: 'Draw Well Water',
    description: 'Open the Stone Well and finish any mini-game for backed water.',
    hint: 'Mini-game water lets crops mint Harvest Gold!',
    eventType: 'minigame_complete',
    targetCount: 1,
    prerequisiteQuestId: 'tut_08',
    focusTarget: 'well',
    reward: { bucks: 25, xp: 15, freeWater: 0 },
  },
  {
    id: 'tut_10',
    category: 'tutorial',
    stepNumber: 10,
    title: 'Expand Your Plots',
    description: 'Open Build Shop and place a 4th dirt plot in the yard.',
    hint: 'More plots mean faster harvests and level-ups!',
    eventType: 'buy_plot',
    targetCount: 1,
    prerequisiteQuestId: 'tut_09',
    focusTarget: 'shed',
    reward: { bucks: 40, xp: 25, freeWater: 0, seeds: { potato: 3 } },
  },
];

export const DAILY_QUEST_TEMPLATES: readonly QuestDef[] = [
  {
    id: 'daily_plant_6',
    category: 'daily',
    title: 'Daily Sower',
    description: 'Plant 6 crops across your plots today.',
    hint: 'Equip seeds in your hotbar and tap empty dirt plots.',
    eventType: 'plant_crop',
    targetCount: 6,
    focusTarget: 'plots',
    reward: { bucks: 25, xp: 20, freeWater: 0.5 },
  },
  {
    id: 'daily_water_6',
    category: 'daily',
    title: 'Morning Dew',
    description: 'Water 6 crops today.',
    hint: 'Use Water All or sprinklers to hydrate dry plots.',
    eventType: 'water_plot',
    targetCount: 6,
    focusTarget: 'plots',
    reward: { bucks: 25, xp: 20, freeWater: 0.5 },
  },
  {
    id: 'daily_harvest_6',
    category: 'daily',
    title: 'Daily Basket',
    description: 'Harvest 6 plots today.',
    hint: 'Watch for the green Ready chip at the top right!',
    eventType: 'harvest_crop',
    targetCount: 6,
    focusTarget: 'plots',
    reward: { bucks: 35, xp: 25, freeWater: 0.5 },
  },
  {
    id: 'daily_sell_5',
    category: 'daily',
    title: 'Market Day',
    description: 'Sell 5 harvested crops at Village Market.',
    hint: 'Convert surplus Wheat or Potatoes into Farm Bucks.',
    eventType: 'sell_crop',
    targetCount: 5,
    focusTarget: 'market',
    reward: { bucks: 30, xp: 20, freeWater: 0 },
  },
  {
    id: 'daily_chop_2',
    category: 'daily',
    title: 'Forest Forehand',
    description: 'Chop 2 pine trees for timber.',
    hint: 'Each chop takes 3s and awards Wood + 8 XP.',
    eventType: 'chop_tree',
    targetCount: 2,
    focusTarget: 'forest',
    reward: { bucks: 25, xp: 18, freeWater: 0 },
  },
  {
    id: 'daily_order_1',
    category: 'daily',
    title: 'Town Delivery',
    description: 'Complete 1 Truck Order today.',
    hint: 'Check Orders for easy Wheat or Potato deliveries.',
    eventType: 'truck_order_complete',
    targetCount: 1,
    focusTarget: 'orders',
    reward: { bucks: 40, xp: 30, freeWater: 0.5 },
  },
  {
    id: 'daily_barrel_1',
    category: 'daily',
    title: 'Rain Saver',
    description: 'Collect free water from your Rain Barrel.',
    hint: 'Collect whenever at least 0.50 W has filled.',
    eventType: 'rain_barrel_collect',
    targetCount: 1,
    focusTarget: 'rain_barrel',
    reward: { bucks: 20, xp: 15, freeWater: 0.5 },
  },
  {
    id: 'daily_minigame_1',
    category: 'daily',
    title: 'Well Keeper',
    description: 'Complete 1 mini-game round at the Stone Well.',
    hint: 'Well mini-games grant backed water for Harvest Gold!',
    eventType: 'minigame_complete',
    targetCount: 1,
    focusTarget: 'well',
    reward: { bucks: 30, xp: 20, freeWater: 0 },
  },
];

export function getDailyQuestDefsForUtcDay(utcDayKey: string): QuestDef[] {
  let hash = 2166136261;
  for (let i = 0; i < utcDayKey.length; i++) {
    hash ^= utcDayKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const pool = [...DAILY_QUEST_TEMPLATES];
  const picked: QuestDef[] = [];
  let state = hash >>> 0;
  while (picked.length < 3 && pool.length > 0) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const idx = state % pool.length;
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

export const ACHIEVEMENT_QUEST_DEFS: readonly QuestDef[] = [
  { id: 'ach_plant_10', category: 'achievement', title: 'Green Thumb I', description: 'Plant 10 crops.', hint: 'Keep seeding!', eventType: 'plant_crop', targetCount: 10, focusTarget: 'plots', statKey: 'cropsPlanted', reward: { bucks: 20, xp: 15, freeWater: 0 } },
  { id: 'ach_plant_50', category: 'achievement', title: 'Green Thumb II', description: 'Plant 50 crops.', hint: 'Steady grower!', eventType: 'plant_crop', targetCount: 50, focusTarget: 'plots', statKey: 'cropsPlanted', reward: { bucks: 60, xp: 40, freeWater: 0.5 } },
  { id: 'ach_plant_200', category: 'achievement', title: 'Master Planter', description: 'Plant 200 crops.', hint: 'True valley Steward.', eventType: 'plant_crop', targetCount: 200, focusTarget: 'plots', statKey: 'cropsPlanted', reward: { bucks: 150, xp: 90, freeWater: 1.0, cosmeticId: 'cosmetic_straw_hat' } },

  { id: 'ach_water_10', category: 'achievement', title: 'Water Bearer I', description: 'Water 10 crops.', hint: 'Keep sprouts hydrated.', eventType: 'water_plot', targetCount: 10, focusTarget: 'plots', statKey: 'plotsWatered', reward: { bucks: 20, xp: 15, freeWater: 0 } },
  { id: 'ach_water_50', category: 'achievement', title: 'Water Bearer II', description: 'Water 50 crops.', hint: 'Try sprinklers for auto-watering!', eventType: 'water_plot', targetCount: 50, focusTarget: 'plots', statKey: 'plotsWatered', reward: { bucks: 60, xp: 40, freeWater: 0.5 } },
  { id: 'ach_water_200', category: 'achievement', title: 'Irrigation Pro', description: 'Water 200 crops.', hint: 'Nothing goes dry on your watch.', eventType: 'water_plot', targetCount: 200, focusTarget: 'plots', statKey: 'plotsWatered', reward: { bucks: 150, xp: 90, freeWater: 1.0 } },

  { id: 'ach_harvest_10', category: 'achievement', title: 'First Sheaves', description: 'Harvest 10 plots.', hint: 'Reap what you sow!', eventType: 'harvest_crop', targetCount: 10, focusTarget: 'plots', statKey: 'cropsHarvested', reward: { bucks: 25, xp: 20, freeWater: 0 } },
  { id: 'ach_harvest_50', category: 'achievement', title: 'Bountiful Shed', description: 'Harvest 50 plots.', hint: 'Upgrade the Shed to store big hauls.', eventType: 'harvest_crop', targetCount: 50, focusTarget: 'plots', statKey: 'cropsHarvested', reward: { bucks: 75, xp: 50, freeWater: 0.5 } },
  { id: 'ach_harvest_250', category: 'achievement', title: 'Harvest Legend', description: 'Harvest 250 plots.', hint: 'Valley Harvest Hall of Fame.', eventType: 'harvest_crop', targetCount: 250, focusTarget: 'plots', statKey: 'cropsHarvested', reward: { bucks: 200, xp: 120, freeWater: 1.0, cosmeticId: 'cosmetic_amber_shirt' } },

  { id: 'ach_golden_1', category: 'achievement', title: 'Lucky Spark', description: 'Trigger 1 Golden Harvest.', hint: '6% chance on every crop harvest!', eventType: 'golden_harvest', targetCount: 1, focusTarget: 'plots', statKey: 'goldenHarvests', reward: { bucks: 30, xp: 20, freeWater: 0 } },
  { id: 'ach_golden_5', category: 'achievement', title: 'Midas Field', description: 'Trigger 5 Golden Harvests.', hint: 'Farm more plots for higher odds.', eventType: 'golden_harvest', targetCount: 5, focusTarget: 'plots', statKey: 'goldenHarvests', reward: { bucks: 100, xp: 60, freeWater: 0.5 } },

  { id: 'ach_sell_25', category: 'achievement', title: 'Shop Regular', description: 'Sell 25 crops at Market.', hint: 'Keep Market stalls busy.', eventType: 'sell_crop', targetCount: 25, focusTarget: 'market', statKey: 'cropsSold', reward: { bucks: 30, xp: 20, freeWater: 0 } },
  { id: 'ach_sell_100', category: 'achievement', title: 'Market Tycoon', description: 'Sell 100 crops at Market.', hint: 'Huge crop turnovers!', eventType: 'sell_crop', targetCount: 100, focusTarget: 'market', statKey: 'cropsSold', reward: { bucks: 90, xp: 60, freeWater: 0 } },

  { id: 'ach_seeds_25', category: 'achievement', title: 'Seed Collector', description: 'Buy 25 seeds.', hint: 'Diversify crop tiers.', eventType: 'buy_seed', targetCount: 25, focusTarget: 'market', statKey: 'seedsBought', reward: { bucks: 25, xp: 15, freeWater: 0 } },
  { id: 'ach_seeds_100', category: 'achievement', title: 'Granary Stocked', description: 'Buy 100 seeds.', hint: 'Ready for every season.', eventType: 'buy_seed', targetCount: 100, focusTarget: 'market', statKey: 'seedsBought', reward: { bucks: 80, xp: 50, freeWater: 0, seeds: { tomato: 4 } } },

  { id: 'ach_chop_5', category: 'achievement', title: 'Lumberjack I', description: 'Chop 5 pine trees.', hint: 'Trees regrow every 15 minutes.', eventType: 'chop_tree', targetCount: 5, focusTarget: 'forest', statKey: 'treesChopped', reward: { bucks: 25, xp: 20, freeWater: 0 } },
  { id: 'ach_chop_25', category: 'achievement', title: 'Lumberjack II', description: 'Chop 25 pine trees.', hint: 'Wood feeds Shed & Barn.', eventType: 'chop_tree', targetCount: 25, focusTarget: 'forest', statKey: 'treesChopped', reward: { bucks: 80, xp: 50, freeWater: 0 } },

  { id: 'ach_barrel_3', category: 'achievement', title: 'Rain Catcher', description: 'Collect from Rain Barrel 3 times.', hint: 'Free water waits beside your Farmhouse.', eventType: 'rain_barrel_collect', targetCount: 3, focusTarget: 'rain_barrel', statKey: 'rainBarrelsCollected', reward: { bucks: 30, xp: 20, freeWater: 0.5 } },
  { id: 'ach_barrel_15', category: 'achievement', title: 'Cistern Keeper', description: 'Collect from Rain Barrel 15 times.', hint: 'Upgrade the Rain Barrel for 12 W capacity!', eventType: 'rain_barrel_collect', targetCount: 15, focusTarget: 'rain_barrel', statKey: 'rainBarrelsCollected', reward: { bucks: 90, xp: 60, freeWater: 1.0 } },

  { id: 'ach_order_1', category: 'achievement', title: 'First Delivery', description: 'Complete 1 Truck Order.', hint: 'Check the Order Board.', eventType: 'truck_order_complete', targetCount: 1, focusTarget: 'orders', statKey: 'truckOrdersCompleted', reward: { bucks: 25, xp: 20, freeWater: 0 } },
  { id: 'ach_order_10', category: 'achievement', title: 'Reliable Courier', description: 'Complete 10 Truck Orders.', hint: 'Premium orders boost rewards!', eventType: 'truck_order_complete', targetCount: 10, focusTarget: 'orders', statKey: 'truckOrdersCompleted', reward: { bucks: 100, xp: 70, freeWater: 0.5 } },
  { id: 'ach_order_30', category: 'achievement', title: 'Freight Partner', description: 'Complete 30 Truck Orders.', hint: 'Every town inn relies on you.', eventType: 'truck_order_complete', targetCount: 30, focusTarget: 'orders', statKey: 'truckOrdersCompleted', reward: { bucks: 220, xp: 140, freeWater: 1.0 } },

  { id: 'ach_boat_crate_5', category: 'achievement', title: 'Dock Loader', description: 'Load 5 Boat Contract crates.', hint: 'Visit River Dock anytime!', eventType: 'boat_crate_loaded', targetCount: 5, focusTarget: 'boat', statKey: 'boatCratesLoaded', reward: { bucks: 45, xp: 35, freeWater: 0 } },
  { id: 'ach_boat_complete_1', category: 'achievement', title: 'Bon Voyage', description: 'Finish 1 full Boat Contract.', hint: 'Fill every crate before the timer expires.', eventType: 'boat_contract_complete', targetCount: 1, focusTarget: 'boat', statKey: 'boatContractsCompleted', reward: { bucks: 120, xp: 80, freeWater: 0.5 } },

  { id: 'ach_minigame_3', category: 'achievement', title: 'Well Apprentice', description: 'Finish 3 Well mini-games.', hint: 'Play mini-games to earn backed water!', eventType: 'minigame_complete', targetCount: 3, focusTarget: 'well', statKey: 'minigamesCompleted', reward: { bucks: 30, xp: 25, freeWater: 0 } },
  { id: 'ach_minigame_15', category: 'achievement', title: 'Well Champion', description: 'Finish 15 Well mini-games.', hint: 'Master Crow Shooter & Whack-a-Mole.', eventType: 'minigame_complete', targetCount: 15, focusTarget: 'well', statKey: 'minigamesCompleted', reward: { bucks: 110, xp: 75, freeWater: 0 } },

  { id: 'ach_shed_2', category: 'achievement', title: 'Room to Grow', description: 'Upgrade your Shed to Tier 2+.', hint: 'Store 50+ crops with a Tier 2 Shed.', eventType: 'upgrade_shed', targetCount: 1, focusTarget: 'shed', minShedTier: 2, reward: { bucks: 40, xp: 30, freeWater: 0 } },
  { id: 'ach_barn_repaired', category: 'achievement', title: 'Barn Raisers', description: 'Repair the Broken Barn at Lv 3.', hint: 'Grants +15 Shed bonus capacity!', eventType: 'repair_barn', targetCount: 1, focusTarget: 'barn', requiresBarnRepaired: true, reward: { bucks: 100, xp: 80, freeWater: 0.5 } },
  { id: 'ach_level_5', category: 'achievement', title: 'Seasoned Farmer', description: 'Reach Farm Level 5.', hint: 'Unlocks Corn Seeds and new zones.', eventType: 'harvest_crop', targetCount: 5, focusTarget: 'plots', minLevel: 5, reward: { bucks: 120, xp: 0, freeWater: 0.5 } },
  { id: 'ach_level_10', category: 'achievement', title: 'Golden Valley Master', description: 'Reach Farm Level 10.', hint: 'Unlocks legendary Golden Berries!', eventType: 'harvest_crop', targetCount: 10, focusTarget: 'plots', minLevel: 10, reward: { bucks: 300, xp: 0, freeWater: 1.5, cosmeticId: 'cosmetic_gold_overall' } },
];

export const ALL_QUEST_DEFS: readonly QuestDef[] = [
  ...TUTORIAL_QUEST_DEFS,
  ...DAILY_QUEST_TEMPLATES,
  ...ACHIEVEMENT_QUEST_DEFS,
];

export function findQuestDef(questId: string): QuestDef | undefined {
  return ALL_QUEST_DEFS.find((q) => q.id === questId);
}

export const DAILY_STREAK_REWARDS: readonly DailyStreakDayReward[] = [
  { day: 1, bucks: 20, freeWater: 0, seeds: { wheat: 2 }, label: '+20 B & 2 Wheat Seeds' },
  { day: 2, bucks: 35, freeWater: 0.5, label: '+35 B & +0.5 W' },
  { day: 3, bucks: 50, freeWater: 0, seeds: { potato: 2 }, label: '+50 B & 2 Potato Seeds' },
  { day: 4, bucks: 75, freeWater: 1.0, label: '+75 B & +1.0 W' },
  { day: 5, bucks: 100, freeWater: 0, seeds: { wheat: 4 }, label: '+100 B & 4 Wheat Seeds' },
  { day: 6, bucks: 150, freeWater: 1.5, label: '+150 B & +1.5 W' },
  {
    day: 7,
    bucks: 250,
    freeWater: 2.0,
    cosmeticId: 'cosmetic_royal_hat',
    label: '+250 B, +2.0 W & Hat Cosmetic',
  },
];
