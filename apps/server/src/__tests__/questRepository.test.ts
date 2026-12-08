import { ACHIEVEMENT_QUEST_DEFS, getUtcDayKey } from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { DomainError, FarmRepository } from '../repositories/FarmRepository.js';
import { QuestRepository } from '../repositories/QuestRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('QuestRepository Tutorial, Daily Tasks, Streaks & Achievements (S2.3)', () => {
  it('enforces tutorial prerequisite gating, atomic claims, and double-claim rejection', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      let nowMs = 1_700_000_000_000;
      const base = createSeededRuntime(5, nowMs);
      const runtime = {
        now: () => nowMs,
        randomUUID: () => base.randomUUID(),
        randomInt: (min: number, max: number) => base.randomInt(min, max),
      };
      const farmRepo = new FarmRepository(db, runtime);
      const questRepo = new QuestRepository(db, farmRepo, runtime);
      const profile = farmRepo.createProfile('QuestTester', nowMs);

      expect(ACHIEVEMENT_QUEST_DEFS).toHaveLength(30);
      expect(profile.quests.tutorial).toHaveLength(10);
      expect(profile.quests.daily).toHaveLength(3);
      expect(profile.quests.achievements).toHaveLength(30);

      // Cannot claim tut_02 before tut_01 is claimed
      expect(() => questRepo.claimQuest(profile.id, 'tut_02', undefined, nowMs)).toThrowError(
        DomainError,
      );

      // Plant triggers tut_01, does NOT yet advance tut_02 until tut_01 is claimed
      const planted = farmRepo.plantCrop(profile.id, 'plot_1', 'wheat', nowMs);
      expect(planted.quests.tutorial[0].completed).toBe(true);
      expect(planted.quests.tutorial[0].claimed).toBe(false);
      expect(planted.quests.tutorial[1].unlocked).toBe(false);

      // Watering while tut_01 unclaimed does NOT satisfy locked tut_02
      farmRepo.waterPlot(profile.id, 'plot_1', nowMs + 500);

      // Claim tut_01 -> awards 5 B + 5 XP and unlocks tut_02; second claim fails 409
      const afterClaim1 = questRepo.claimQuest(profile.id, 'tut_01', undefined, nowMs + 1000);
      expect(afterClaim1.profile.farmBucks).toBe(25);
      expect(afterClaim1.profile.xp).toBe(5);
      expect(afterClaim1.profile.quests.tutorial[0].claimed).toBe(true);
      expect(afterClaim1.profile.quests.tutorial[1].unlocked).toBe(true);
      expect(afterClaim1.profile.quests.tutorial[1].completed).toBe(false);
      expect(() =>
        questRepo.claimQuest(profile.id, 'tut_01', undefined, nowMs + 1100),
      ).toThrowError(/already been claimed/);

      // Plant + water plot_2 -> completes unlocked tut_02 cleanly
      farmRepo.plantCrop(profile.id, 'plot_2', 'wheat', nowMs + 2000);
      const watered2 = farmRepo.waterPlot(profile.id, 'plot_2', nowMs + 2500);
      expect(watered2.quests.tutorial[1].completed).toBe(true);
    } finally {
      db.close();
    }
  });

  it('handles UTC daily rollover, 7-day login streak increment + break, and double-claim rejection', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      let nowMs = Date.UTC(2026, 5, 1, 10, 0, 0);
      const base = createSeededRuntime(9, nowMs);
      const runtime = {
        now: () => nowMs,
        randomUUID: () => base.randomUUID(),
        randomInt: (min: number, max: number) => base.randomInt(min, max),
      };
      const farmRepo = new FarmRepository(db, runtime);
      const questRepo = new QuestRepository(db, farmRepo, runtime);
      const profile = farmRepo.createProfile('StreakTester', nowMs);

      // Claim Day 1
      const d1 = questRepo.claimDailyStreak(profile.id, nowMs);
      expect(d1.day).toBe(1);
      expect(d1.profile.quests.dailyStreak.currentStreak).toBe(1);
      expect(d1.profile.quests.dailyStreak.canClaimToday).toBe(false);
      expect(d1.profile.farmBucks).toBe(40); // 20 + 20
      expect(d1.profile.inventory['seed:wheat']).toBe(7); // 5 + 2
      expect(d1.profile.backedWaterBalance).toBeCloseTo(6.0, 4);

      // Same UTC day re-claim rejected
      expect(() => questRepo.claimDailyStreak(profile.id, nowMs + 3_600_000)).toThrowError(
        /already been claimed/,
      );

      // Next UTC day -> Day 2 streak increments & grants free non-backed water
      nowMs += 86_400_000;
      const d2 = questRepo.claimDailyStreak(profile.id, nowMs);
      expect(d2.day).toBe(2);
      expect(d2.profile.water).toBeCloseTo(6.5, 4);
      expect(d2.profile.backedWaterBalance).toBeCloseTo(6.0, 4);

      // Daily tasks refresh deterministically on new UTC day
      expect(d2.profile.quests.daily[0].periodKey).toBe(getUtcDayKey(nowMs));

      // Skip 2 UTC days -> streak breaks cleanly back to Day 1
      nowMs += 2 * 86_400_000;
      const broken = questRepo.claimDailyStreak(profile.id, nowMs);
      expect(broken.day).toBe(1);
      expect(broken.profile.quests.dailyStreak.currentStreak).toBe(1);
    } finally {
      db.close();
    }
  });

  it('evaluates achievements retroactively and exposes quest/streak HTTP endpoints', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'QuestHttp' },
      });
      const profileId = created.json().profile.id as string;

      // Dev-patch barn repaired & Lv 5 -> achievements become immediately claimable
      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${profileId}`,
        payload: { level: 5, barnRepaired: true, farmBucks: 50 },
      });

      const claimBarn = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/quests/ach_barn_repaired/claim`,
        payload: {},
      });
      expect(claimBarn.statusCode).toBe(200);
      expect(claimBarn.json().profile.farmBucks).toBe(150);

      const claimStreak = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/daily-streak/claim`,
      });
      expect(claimStreak.statusCode).toBe(200);
      expect(claimStreak.json().day).toBe(1);

      const skipRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/tutorial/skip`,
      });
      expect(skipRes.statusCode).toBe(200);
      expect(skipRes.json().profile.quests.tutorialSkipped).toBe(true);
    } finally {
      await app.close();
    }
  });
});
