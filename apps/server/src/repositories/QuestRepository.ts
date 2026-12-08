import type { DatabaseSync } from 'node:sqlite';
import {
  ACHIEVEMENT_QUEST_DEFS,
  DAILY_STREAK_REWARDS,
  TUTORIAL_QUEST_DEFS,
  findQuestDef,
  getDailyQuestDefsForUtcDay,
  getUtcDayKey,
  levelForXp,
  type DailyStreakDayReward,
  type GameEventType,
  type ProfileStatsSnapshot,
  type QuestDef,
  type QuestProgressSnapshot,
  type QuestReward,
  type QuestStateSnapshot,
  type ProfileSnapshot,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { creditFreeWaterInTx } from './solvency.js';

const EVENT_STAT_COL: Partial<Record<GameEventType, string>> = {
  plant_crop: 'crops_planted',
  water_plot: 'plots_watered',
  harvest_crop: 'crops_harvested',
  golden_harvest: 'golden_harvests',
  sell_crop: 'crops_sold',
  buy_seed: 'seeds_bought',
  chop_tree: 'trees_chopped',
  rain_barrel_collect: 'rain_barrels_collected',
  truck_order_complete: 'truck_orders_completed',
  boat_crate_loaded: 'boat_crates_loaded',
  boat_contract_complete: 'boat_contracts_completed',
  minigame_complete: 'minigames_completed',
  buy_plot: 'plots_bought',
  unlock_zone: 'zones_unlocked',
};

function readStatsRow(db: DatabaseSync, profileId: string): ProfileStatsSnapshot {
  const r = db.prepare('SELECT * FROM profile_stats WHERE profile_id = ?').get(profileId) as
    | Record<string, unknown>
    | undefined;
  return {
    cropsPlanted: Number(r?.crops_planted ?? 0),
    plotsWatered: Number(r?.plots_watered ?? 0),
    cropsHarvested: Number(r?.crops_harvested ?? 0),
    goldenHarvests: Number(r?.golden_harvests ?? 0),
    cropsSold: Number(r?.crops_sold ?? 0),
    seedsBought: Number(r?.seeds_bought ?? 0),
    treesChopped: Number(r?.trees_chopped ?? 0),
    rainBarrelsCollected: Number(r?.rain_barrels_collected ?? 0),
    truckOrdersCompleted: Number(r?.truck_orders_completed ?? 0),
    boatCratesLoaded: Number(r?.boat_crates_loaded ?? 0),
    boatContractsCompleted: Number(r?.boat_contracts_completed ?? 0),
    minigamesCompleted: Number(r?.minigames_completed ?? 0),
    plotsBought: Number(r?.plots_bought ?? 0),
    zonesUnlocked: Number(r?.zones_unlocked ?? 0),
  };
}

function evaluateAchievementProgress(
  def: QuestDef,
  stats: ProfileStatsSnapshot,
  profileMeta: { level: number; shedTier: number; barnRepaired: boolean },
  rowProgress: number,
): number {
  let derived = rowProgress;
  if (def.statKey) {
    derived = Math.max(derived, stats[def.statKey]);
  }
  if (def.minLevel !== undefined) {
    derived = Math.max(derived, Math.min(profileMeta.level, def.targetCount));
  }
  if (def.minShedTier !== undefined) {
    derived = Math.max(derived, profileMeta.shedTier >= def.minShedTier ? def.targetCount : 0);
  }
  if (def.requiresBarnRepaired) {
    derived = Math.max(derived, profileMeta.barnRepaired ? def.targetCount : 0);
  }
  return Math.min(def.targetCount, derived);
}

/**
 * Records a lifetime stat increment and advances unlocked Tutorial + Daily quests
 * inside the caller's active SQLite BEGIN IMMEDIATE transaction.
 */
export function emitGameEventInTx(
  db: DatabaseSync,
  profileId: string,
  eventType: GameEventType,
  count: number,
  nowMs: number,
): void {
  const cleanCount = Math.max(1, Math.floor(count));

  const statCol = EVENT_STAT_COL[eventType];
  if (statCol) {
    db.prepare(
      `INSERT INTO profile_stats (profile_id, ${statCol}) VALUES (?, ?)
       ON CONFLICT(profile_id) DO UPDATE SET ${statCol} = profile_stats.${statCol} + excluded.${statCol}`,
    ).run(profileId, cleanCount);
  }

  const upsertProgress = db.prepare(
    `INSERT INTO quest_progress (profile_id, quest_id, period_key, progress, completed_at_ms, claimed_at_ms)
     VALUES (?, ?, ?, ?, ?, NULL)
     ON CONFLICT(profile_id, quest_id, period_key) DO UPDATE SET
       progress = MIN(?, quest_progress.progress + excluded.progress),
       completed_at_ms = CASE
         WHEN quest_progress.completed_at_ms IS NOT NULL THEN quest_progress.completed_at_ms
         WHEN MIN(?, quest_progress.progress + excluded.progress) >= ? THEN ?
         ELSE NULL
       END`,
  );

  // Advance active Tutorial step(s) only once unlocked (prerequisite claimed)
  for (const def of TUTORIAL_QUEST_DEFS) {
    if (def.eventType !== eventType) continue;
    if (def.prerequisiteQuestId) {
      const prereq = db
        .prepare(
          `SELECT claimed_at_ms FROM quest_progress
           WHERE profile_id = ? AND quest_id = ? AND period_key = 'lifetime'`,
        )
        .get(profileId, def.prerequisiteQuestId) as { claimed_at_ms?: number | null } | undefined;
      if (!prereq || prereq.claimed_at_ms === null || prereq.claimed_at_ms === undefined) {
        continue;
      }
    }
    const capped = Math.min(def.targetCount, cleanCount);
    const completedAt = capped >= def.targetCount ? nowMs : null;
    upsertProgress.run(
      profileId,
      def.id,
      'lifetime',
      capped,
      completedAt,
      def.targetCount,
      def.targetCount,
      def.targetCount,
      nowMs,
    );
  }

  // Advance today's UTC Daily tasks matching eventType
  const utcDay = getUtcDayKey(nowMs);
  for (const def of getDailyQuestDefsForUtcDay(utcDay)) {
    if (def.eventType !== eventType) continue;
    const capped = Math.min(def.targetCount, cleanCount);
    const completedAt = capped >= def.targetCount ? nowMs : null;
    upsertProgress.run(
      profileId,
      def.id,
      utcDay,
      capped,
      completedAt,
      def.targetCount,
      def.targetCount,
      def.targetCount,
      nowMs,
    );
  }
}

export function loadQuestStateSnapshot(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
): QuestStateSnapshot {
  const pRow = db
    .prepare('SELECT level, shed_tier, barn_repaired, tutorial_skipped FROM profiles WHERE id = ?')
    .get(profileId) as
    | {
        level: number;
        shed_tier: number;
        barn_repaired: number;
        tutorial_skipped: number;
      }
    | undefined;
  const profileMeta = {
    level: Number(pRow?.level ?? 1),
    shedTier: Number(pRow?.shed_tier ?? 1),
    barnRepaired: Boolean(pRow?.barn_repaired ?? 0),
  };

  const stats = readStatsRow(db, profileId);
  const progressRows = db
    .prepare(
      'SELECT quest_id, period_key, progress, claimed_at_ms FROM quest_progress WHERE profile_id = ?',
    )
    .all(profileId) as Array<{
    quest_id: string;
    period_key: string;
    progress: number;
    claimed_at_ms: number | null;
  }>;

  const byKey = new Map<string, { progress: number; claimed: boolean }>();
  for (const r of progressRows) {
    byKey.set(`${r.quest_id}::${r.period_key}`, {
      progress: Number(r.progress),
      claimed: r.claimed_at_ms !== null && r.claimed_at_ms !== undefined,
    });
  }

  const tutorial: QuestProgressSnapshot[] = TUTORIAL_QUEST_DEFS.map((def) => {
    const rec = byKey.get(`${def.id}::lifetime`);
    const prereqClaimed = def.prerequisiteQuestId
      ? Boolean(byKey.get(`${def.prerequisiteQuestId}::lifetime`)?.claimed)
      : true;
    const progress = Math.min(def.targetCount, rec?.progress ?? 0);
    const claimed = Boolean(rec?.claimed);
    return {
      questId: def.id,
      periodKey: 'lifetime',
      category: def.category,
      stepNumber: def.stepNumber,
      title: def.title,
      description: def.description,
      hint: def.hint,
      focusTarget: def.focusTarget,
      progress,
      targetCount: def.targetCount,
      unlocked: prereqClaimed,
      completed: progress >= def.targetCount,
      claimed,
      reward: def.reward,
    };
  });

  const utcToday = getUtcDayKey(nowMs);
  const daily: QuestProgressSnapshot[] = getDailyQuestDefsForUtcDay(utcToday).map((def) => {
    const rec = byKey.get(`${def.id}::${utcToday}`);
    const progress = Math.min(def.targetCount, rec?.progress ?? 0);
    const claimed = Boolean(rec?.claimed);
    return {
      questId: def.id,
      periodKey: utcToday,
      category: def.category,
      title: def.title,
      description: def.description,
      hint: def.hint,
      focusTarget: def.focusTarget,
      progress,
      targetCount: def.targetCount,
      unlocked: true,
      completed: progress >= def.targetCount,
      claimed,
      reward: def.reward,
    };
  });

  const achievements: QuestProgressSnapshot[] = ACHIEVEMENT_QUEST_DEFS.map((def) => {
    const rec = byKey.get(`${def.id}::lifetime`);
    const progress = evaluateAchievementProgress(def, stats, profileMeta, rec?.progress ?? 0);
    const claimed = Boolean(rec?.claimed);
    return {
      questId: def.id,
      periodKey: 'lifetime',
      category: def.category,
      title: def.title,
      description: def.description,
      hint: def.hint,
      focusTarget: def.focusTarget,
      progress,
      targetCount: def.targetCount,
      unlocked: true,
      completed: progress >= def.targetCount,
      claimed,
      reward: def.reward,
    };
  });

  const streakRow = db
    .prepare('SELECT current_streak, last_claim_utc_day FROM daily_streaks WHERE profile_id = ?')
    .get(profileId) as { current_streak: number; last_claim_utc_day: string | null } | undefined;

  const lastClaimUtcDay = streakRow?.last_claim_utc_day ? String(streakRow.last_claim_utc_day) : null;
  const savedStreak = Number(streakRow?.current_streak ?? 0);
  const utcYesterday = getUtcDayKey(nowMs - 86_400_000);
  const canClaimToday = lastClaimUtcDay !== utcToday;
  const activeStreak =
    lastClaimUtcDay === utcToday || lastClaimUtcDay === utcYesterday ? savedStreak : 0;
  const nextDayNumber = canClaimToday
    ? ((activeStreak % DAILY_STREAK_REWARDS.length) + 1)
    : Math.max(1, activeStreak);

  const unlockedCosmetics = (
    db
      .prepare('SELECT cosmetic_id FROM unlocked_cosmetics WHERE profile_id = ? ORDER BY unlocked_at_ms ASC')
      .all(profileId) as Array<{ cosmetic_id: string }>
  ).map((r) => String(r.cosmetic_id));

  return {
    tutorialSkipped: Boolean(pRow?.tutorial_skipped ?? 0),
    tutorial,
    daily,
    achievements,
    dailyStreak: {
      currentStreak: activeStreak,
      canClaimToday,
      nextDayNumber,
      utcToday,
      lastClaimUtcDay,
      rewards: [...DAILY_STREAK_REWARDS],
    },
    stats,
    unlockedCosmetics,
  };
}

/**
 * Handles idempotent Quest/Achievement claims, tutorial skip, and 7-day UTC login streaks.
 */
export class QuestRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  claimQuest(
    profileId: string,
    questId: string,
    requestedPeriodKey?: string,
    nowMs = this.runtime.now(),
  ): { profile: ProfileSnapshot; reward: QuestReward } {
    const def = findQuestDef(questId);
    if (!def) {
      throw new DomainError(400, 'INVALID_QUEST', `Unknown quest: ${questId}`);
    }

    const periodKey =
      def.category === 'daily' ? requestedPeriodKey ?? getUtcDayKey(nowMs) : 'lifetime';

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, xp, level, shed_tier, barn_repaired FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; xp: number; level: number; shed_tier: number; barn_repaired: number }
        | undefined;
      if (!p) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      if (def.category === 'daily') {
        const utcToday = getUtcDayKey(nowMs);
        if (periodKey !== utcToday) {
          throw new DomainError(400, 'EXPIRED_DAILY_QUEST', 'Daily quest is only valid for the current UTC day');
        }
        const activeToday = getDailyQuestDefsForUtcDay(utcToday).some((d) => d.id === def.id);
        if (!activeToday) {
          throw new DomainError(400, 'QUEST_NOT_ACTIVE_TODAY', 'Daily quest is not active today');
        }
      }

      if (def.prerequisiteQuestId) {
        const prereq = this.db
          .prepare(
            `SELECT claimed_at_ms FROM quest_progress
             WHERE profile_id = ? AND quest_id = ? AND period_key = 'lifetime'`,
          )
          .get(profileId, def.prerequisiteQuestId) as { claimed_at_ms?: number | null } | undefined;
        if (!prereq || prereq.claimed_at_ms === null || prereq.claimed_at_ms === undefined) {
          throw new DomainError(
            409,
            'QUEST_PREREQUISITE_NOT_MET',
            'Complete and claim the previous step first',
          );
        }
      }

      const row = this.db
        .prepare(
          `SELECT progress, claimed_at_ms FROM quest_progress
           WHERE profile_id = ? AND quest_id = ? AND period_key = ?`,
        )
        .get(profileId, def.id, periodKey) as
        | { progress: number; claimed_at_ms: number | null }
        | undefined;

      if (row?.claimed_at_ms !== null && row?.claimed_at_ms !== undefined) {
        throw new DomainError(409, 'QUEST_ALREADY_CLAIMED', 'Quest reward has already been claimed');
      }

      const stats = readStatsRow(this.db, profileId);
      const progress =
        def.category === 'achievement'
          ? evaluateAchievementProgress(
              def,
              stats,
              {
                level: Number(p.level),
                shedTier: Number(p.shed_tier),
                barnRepaired: Boolean(p.barn_repaired),
              },
              Number(row?.progress ?? 0),
            )
          : Number(row?.progress ?? 0);

      if (progress < def.targetCount) {
        throw new DomainError(
          409,
          'QUEST_NOT_COMPLETED',
          `Quest incomplete (${progress}/${def.targetCount})`,
        );
      }

      this.db
        .prepare(
          `INSERT INTO quest_progress (profile_id, quest_id, period_key, progress, completed_at_ms, claimed_at_ms)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(profile_id, quest_id, period_key) DO UPDATE SET
             progress = MAX(quest_progress.progress, excluded.progress),
             completed_at_ms = COALESCE(quest_progress.completed_at_ms, excluded.completed_at_ms),
             claimed_at_ms = excluded.claimed_at_ms`,
        )
        .run(profileId, def.id, periodKey, Math.max(def.targetCount, progress), nowMs, nowMs);

      this.grantRewardInTx(profileId, def.reward, 'quest_claim', { questId: def.id, periodKey }, nowMs);
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      reward: def.reward,
    };
  }

  skipTutorial(profileId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      const p = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      this.db
        .prepare('UPDATE profiles SET tutorial_skipped = 1, updated_at_ms = ? WHERE id = ?')
        .run(nowMs, profileId);
    });
    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }

  claimDailyStreak(
    profileId: string,
    nowMs = this.runtime.now(),
  ): { profile: ProfileSnapshot; day: number; reward: DailyStreakDayReward } {
    let day = 1;
    let dayReward: DailyStreakDayReward = DAILY_STREAK_REWARDS[0];

    runImmediateTransaction(this.db, () => {
      const p = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!p) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');

      const utcToday = getUtcDayKey(nowMs);
      const utcYesterday = getUtcDayKey(nowMs - 86_400_000);
      const streakRow = this.db
        .prepare('SELECT current_streak, last_claim_utc_day FROM daily_streaks WHERE profile_id = ?')
        .get(profileId) as
        | { current_streak: number; last_claim_utc_day: string | null }
        | undefined;

      const lastClaimDay = streakRow?.last_claim_utc_day
        ? String(streakRow.last_claim_utc_day)
        : null;
      if (lastClaimDay === utcToday) {
        throw new DomainError(
          409,
          'STREAK_ALREADY_CLAIMED',
          'Today’s Daily Reward has already been claimed! Come back tomorrow UTC.',
        );
      }

      const prevStreak = Number(streakRow?.current_streak ?? 0);
      day = lastClaimDay === utcYesterday ? (prevStreak % DAILY_STREAK_REWARDS.length) + 1 : 1;
      dayReward = DAILY_STREAK_REWARDS[day - 1] ?? DAILY_STREAK_REWARDS[0];

      this.db
        .prepare(
          `INSERT INTO daily_streaks (profile_id, current_streak, last_claim_utc_day, last_claim_at_ms)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(profile_id) DO UPDATE SET
             current_streak = excluded.current_streak,
             last_claim_utc_day = excluded.last_claim_utc_day,
             last_claim_at_ms = excluded.last_claim_at_ms`,
        )
        .run(profileId, day, utcToday, nowMs);

      this.grantRewardInTx(
        profileId,
        {
          bucks: dayReward.bucks,
          xp: 10,
          freeWater: dayReward.freeWater,
          seeds: dayReward.seeds,
          cosmeticId: dayReward.cosmeticId,
        },
        'daily_streak_claim',
        { day, utcToday },
        nowMs,
      );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      day,
      reward: dayReward,
    };
  }

  private grantRewardInTx(
    profileId: string,
    reward: QuestReward,
    ledgerType: string,
    meta: Record<string, unknown>,
    nowMs: number,
  ): void {
    const row = this.db
      .prepare('SELECT xp FROM profiles WHERE id = ?')
      .get(profileId) as { xp: number };
    const nextXp = Number(row.xp) + Math.max(0, Math.floor(reward.xp));
    const nextLevel = levelForXp(nextXp);

    this.db
      .prepare(
        'UPDATE profiles SET farm_bucks = farm_bucks + ?, xp = ?, level = ?, updated_at_ms = ? WHERE id = ?',
      )
      .run(reward.bucks, nextXp, nextLevel, nowMs, profileId);

    if (reward.freeWater > 0) {
      creditFreeWaterInTx(this.db, profileId, reward.freeWater, nowMs);
    }

    if (reward.seeds) {
      const upsertSeed = this.db.prepare(
        `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
         ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = inventory_items.quantity + excluded.quantity`,
      );
      for (const [cropId, qty] of Object.entries(reward.seeds)) {
        if (!qty || qty <= 0) continue;
        upsertSeed.run(profileId, `seed:${cropId}`, qty);
      }
    }

    if (reward.cosmeticId) {
      this.db
        .prepare(
          `INSERT INTO unlocked_cosmetics (profile_id, cosmetic_id, unlocked_at_ms)
           VALUES (?, ?, ?)
           ON CONFLICT(profile_id, cosmetic_id) DO NOTHING`,
        )
        .run(profileId, reward.cosmeticId, nowMs);
    }

    this.db
      .prepare(
        `INSERT INTO ledger_events (
          id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      )
      .run(
        this.runtime.randomUUID(),
        profileId,
        ledgerType,
        reward.freeWater,
        reward.bucks,
        JSON.stringify({ ...meta, xp: reward.xp, seeds: reward.seeds, cosmeticId: reward.cosmeticId }),
        nowMs,
      );
  }
}
